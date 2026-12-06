"""
Midas hesap ekstrelerini (PDF) analiz edilebilir CSV + SQLite'a çevirir.

Kullanım:
    .venv/bin/python scripts/parse_statements.py data/raw/*.pdf

Çıktılar (data/processed/):
    trades.csv          - Tüm emirler (BIST + ABD), gerçekleşen / iptal / süresi dolan
    cash_movements.csv  - Para yatırma/çekme, döviz alım-satım, nema, stopaj
    dividends.csv       - Temettüler
    transfers.csv       - Hisse virmanları
    holdings_us.csv     - ABD portföy özeti (ekstre tarihindeki pozisyonlar)
    midas.db            - Yukarıdakilerin hepsi SQLite tabloları olarak

Kişisel veriler (ad, TCKN, adres, IBAN) çıktılara YAZILMAZ.
IBAN'lar "ZIRAAT_1" gibi takma adlara çevrilir.
"""
from __future__ import annotations

import re
import sqlite3
import sys
from pathlib import Path

import pandas as pd
import pdfplumber

OUT = Path(__file__).resolve().parent.parent / "data" / "processed"

# ---------- yardımcılar ----------------------------------------------------

def num(s: str | None) -> float | None:
    """Türkçe sayı formatı: '1.505,72' -> 1505.72, '−$0,12' -> -0.12, '-' -> None"""
    if s is None:
        return None
    s = s.strip().replace("$", "").replace("€", "").replace("₺", "").replace("−", "-")
    if s in {"", "-"}:
        return None
    return float(s.replace(".", "").replace(",", "."))


def dt(s: str) -> pd.Timestamp:
    fmt = "%d/%m/%y %H:%M:%S" if s.count(":") == 2 else ("%d/%m/%y %H:%M" if ":" in s else "%d/%m/%y")
    return pd.to_datetime(s, format=fmt)


_iban_alias: dict[str, str] = {}


def anonymize(desc: str) -> tuple[str, str | None]:
    """'Ziraat Bankası - TR34...' -> ('Ziraat Bankası', 'ZIRAAT_1')"""
    m = re.match(r"(.+?) - (TR\d{24})", desc)
    if not m:
        return desc, None
    bank, iban = m.groups()
    if iban not in _iban_alias:
        prefix = re.sub(r"[^A-Z]", "", bank.upper().replace("İ", "I"))[:6] or "BANK"
        n = sum(1 for v in _iban_alias.values() if v.startswith(prefix)) + 1
        _iban_alias[iban] = f"{prefix}_{n}"
    return bank, _iban_alias[iban]


STATUS_MAP = {
    "gerçekleşti": "filled",
    "iptal edildi": "cancelled",
    "süresi doldu": "expired",
    "kalanın süresi doldu": "partially_filled",
}
SIDE_MAP = {"alış": "buy", "satış": "sell"}
ORDER_MAP = {"limit emri": "limit", "piyasa emri": "market", "fon emri": "fund"}


def lower_tr(s: str) -> str:
    return s.replace("I", "ı").replace("İ", "i").lower()


# ---------- satır kalıpları -------------------------------------------------
D = r"\d\d/\d\d/\d\d"
T = r"\d\d:\d\d(?::\d\d)?"
N = r"[−\-]?\$?[\d.,]+|-"

RE_TRADE = re.compile(
    rf"^({D} {T}) (Limit [Ee]mri|Piyasa [Ee]mri|Fon [Ee]mri) (\S+) (Alış|Satış) (.+?)"
    rf"(?: (TRY))? ({N}) ({N}) ({N}) ({N}) ({N}) ({N})$"
)
RE_CASH = re.compile(
    rf"^({D} {T}) ({D} {T}) (Para [Yy]atırma|Para [Çç]ekme|Döviz [Aa]lış|Döviz [Ss]atış|Diğer [Gg]ider|Diğer [Gg]elir) "
    rf"(.+) (Gerçekleşti|İptal [Ee]dildi) ({N})(?: TRY)?$"
)
RE_DIV_BIST = re.compile(rf"^({D}) (\S+) - (.+?) ({N}) TRY ({N}) TRY ({N}) TRY$")
RE_DIV_US = re.compile(rf"^({D}) (\S+) (.+?) ({N}) ({N}) ({N})$")
RE_TRANSFER = re.compile(rf"^({D} {T}) (\S+) (\d+) (.+) (Gerçekleşti)$")
RE_HOLDING = re.compile(rf"^(\S+) (.+?) ([\d.,]+) (\$[\d.,]+) ([+−\-]\$[\d.,]+) (\$[\d.,]+)$")
RE_FX = re.compile(r"([\d.,]+) USD/TRY kurundan ([\d.,]+) (lira|dolar)")

SECTION_KEYS = {
    "yatırım işlemleri": "trades",
    "hesap işlemleri": "cash",
    "temettü işlemleri": "dividends",
    "hisse transferleri": "transfers",
    "portföy özeti": "holdings",
}

# işlem tipi -> nakit hesabına etkisi (+ giriş / - çıkış)
CASH_SIGN = {
    ("BIST", "para yatırma"): 1, ("BIST", "para çekme"): -1,
    ("BIST", "döviz alış"): -1, ("BIST", "döviz satış"): 1,  # TL hesabından bakış
    ("BIST", "diğer gider"): 1,  # tutar zaten negatif
    ("US", "para yatırma"): 1, ("US", "para çekme"): -1,
    ("US", "döviz alış"): 1, ("US", "döviz satış"): -1,     # USD hesabından bakış
    ("US", "diğer gelir"): 1,
}


def parse_pdf(path: Path):
    with pdfplumber.open(path) as pdf:
        lines = [ln for pg in pdf.pages for ln in (pg.extract_text() or "").splitlines()]

    text = "\n".join(lines)
    market = "US" if "Amerikan Borsaları" in text else "BIST"
    ccy = "USD" if market == "US" else "TRY"

    trades, cash, divs, transfers, holdings = [], [], [], [], []
    section = None
    for ln in lines:
        low = lower_tr(ln)
        for k, v in SECTION_KEYS.items():
            if low.startswith(k):
                section = v
        if section == "trades" and (m := RE_TRADE.match(ln)):
            (d, otype, sym, side, status, _try, oqty, oamt, fqty, avgp, fee, total) = m.groups()
            trades.append(dict(
                market=market, datetime=dt(d), order_type=ORDER_MAP[lower_tr(otype)],
                symbol=sym, side=SIDE_MAP[lower_tr(side)],
                status=STATUS_MAP.get(lower_tr(status), status),
                currency=ccy, order_qty=num(oqty), order_amount=num(oamt),
                filled_qty=num(fqty) or 0.0, avg_price=num(avgp),
                fee=num(fee) or 0.0, gross_amount=num(total) or 0.0,
            ))
        elif section == "cash" and (m := RE_CASH.match(ln)):
            req, exe, typ, desc, status, amt = m.groups()
            typ_l = lower_tr(typ)
            bank, alias = anonymize(desc)
            fx = RE_FX.search(desc)
            amount = num(amt)
            cash.append(dict(
                market=market, request_dt=dt(req), exec_dt=dt(exe), type=typ_l,
                description=bank if alias else (None if desc.strip("- ") == "" else desc), account_alias=alias,
                status=STATUS_MAP.get(lower_tr(status), status), currency=ccy,
                amount=abs(amount) if typ_l != "diğer gider" else amount,
                signed_amount=CASH_SIGN.get((market, typ_l), 1) * (abs(amount) if typ_l != "diğer gider" else amount),
                usdtry_rate=num(fx.group(1)) if fx else None,
            ))
        elif section == "dividends":
            m = RE_DIV_BIST.match(ln) if market == "BIST" else RE_DIV_US.match(ln)
            if m:
                d, sym, name, gross, wht, net = m.groups()
                divs.append(dict(market=market, pay_date=dt(d), symbol=sym, name=name.strip(),
                                 currency=ccy, gross=num(gross), withholding=num(wht), net=num(net)))
        elif section == "transfers" and (m := RE_TRANSFER.match(ln)):
            d, sym, qty, desc, status = m.groups()
            transfers.append(dict(market=market, datetime=dt(d), symbol=sym, qty=int(qty),
                                  description=desc, status=STATUS_MAP.get(lower_tr(status), status)))
        elif section == "holdings" and (m := RE_HOLDING.match(ln)):
            sym, name, qty, cost, pnl, value = m.groups()
            holdings.append(dict(market=market, symbol=sym, name=name, qty=num(qty),
                                 avg_cost=num(cost), unrealized_pnl=num(pnl), market_value=num(value)))
    return market, trades, cash, divs, transfers, holdings


def main(paths: list[str]):
    OUT.mkdir(parents=True, exist_ok=True)
    acc = {k: [] for k in ["trades", "cash_movements", "dividends", "transfers", "holdings_us"]}
    for p in paths:
        market, tr, ca, dv, tf, hd = parse_pdf(Path(p))
        acc["trades"] += tr
        acc["cash_movements"] += ca
        acc["dividends"] += dv
        acc["transfers"] += tf
        acc["holdings_us"] += hd
        print(f"{Path(p).name}: {market} -> trades={len(tr)} cash={len(ca)} div={len(dv)} transfers={len(tf)} holdings={len(hd)}")

    sort_keys = {"trades": "datetime", "cash_movements": "exec_dt", "dividends": "pay_date",
                 "transfers": "datetime", "holdings_us": "symbol"}
    con = sqlite3.connect(OUT / "midas.db")
    for name, rows in acc.items():
        df = pd.DataFrame(rows).sort_values(sort_keys[name]).reset_index(drop=True)
        if name == "trades":
            df["net_cash_flow"] = df.apply(
                lambda r: 0.0 if r.filled_qty == 0 else
                (-r.gross_amount if r.side == "buy" else r.gross_amount) - r.fee,
                axis=1)
        df.to_csv(OUT / f"{name}.csv", index=False)
        df.to_sql(name, con, if_exists="replace", index=False)
    con.close()
    print(f"-> {OUT}")


if __name__ == "__main__":
    main(sys.argv[1:])
