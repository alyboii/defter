"""Ekstrelerden günlük portföy (pozisyon, nakit, değer, kâr/zarar) yeniden kurulur.

Ana fonksiyon:
    daily = portfolio.daily_value()      # günlük TL ve USD bazında toplam değer, kâr/zarar, getiri
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from . import data, prices

START = "2024-01-27"
END = "2026-12-05"
NON_YAHOO = {"AFT"}  # TEFAS fonu


def _calendar(start=START, end=END) -> pd.DatetimeIndex:
    return pd.date_range(start, end, freq="D")


def position_changes() -> pd.DataFrame:
    """Her adet değişimi tek satır: alış (+), satış (-), virman çıkışı (-)."""
    t = data.trades(filled_only=True)
    t = t.assign(date=t.datetime.dt.normalize(),
                 qty=np.where(t.side == "buy", t.filled_qty, -t.filled_qty))
    tr = data.transfers()
    tr = tr.assign(date=tr.datetime.dt.normalize(), qty=-tr.qty.astype(float))
    return pd.concat([t[["date", "market", "symbol", "qty"]],
                      tr[["date", "market", "symbol", "qty"]]], ignore_index=True)


def daily_positions() -> pd.DataFrame:
    """index=gün, kolonlar=(market, symbol), değer=elde tutulan adet."""
    ch = position_changes()
    pos = ch.pivot_table(index="date", columns=["market", "symbol"], values="qty", aggfunc="sum")
    pos = pos.reindex(_calendar()).fillna(0).cumsum()
    return pos.mask(pos.abs() < 1e-4, 0.0)


def symbol_prices() -> pd.DataFrame:
    """Her sembol için günlük fiyat: Yahoo varsa Yahoo, yoksa son işlem fiyatı."""
    t = data.trades(filled_only=True)
    trade_px = (t.assign(date=t.datetime.dt.normalize())
                  .groupby(["date", "symbol"]).avg_price.mean().unstack())
    idx = _calendar()
    out = {}
    for sym in sorted(t.symbol.unique()):
        s = pd.Series(dtype=float)
        if sym not in NON_YAHOO:
            s = prices.history(sym)
        if sym not in trade_px:
            fallback = pd.Series(index=idx, dtype=float)
        elif sym in NON_YAHOO:  # günlük fiyat yok: işlem fiyatları arasında doğrusal yaklaşım
            fallback = trade_px[sym].reindex(idx).interpolate("time", limit_area="inside").ffill()
        else:
            fallback = trade_px[sym].reindex(idx).ffill()
        s = s.reindex(idx).ffill() if len(s) else pd.Series(index=idx, dtype=float)
        out[sym] = s.combine_first(fallback)
    return pd.DataFrame(out, index=idx).bfill(limit=5)


def usdtry() -> pd.Series:
    s = prices.history("USDTRY")
    cm = data.cash_movements().dropna(subset=["usdtry_rate"])
    fb = cm.set_index(cm.exec_dt.dt.normalize()).usdtry_rate.groupby(level=0).mean()
    idx = _calendar()
    return s.reindex(idx).ffill().combine_first(fb.reindex(idx).ffill()).bfill().rename("USDTRY")


def daily_cash() -> pd.DataFrame:
    """Hesap bazında günlük nakit bakiyesi (BIST: TL, US: USD)."""
    idx = _calendar()
    cm = data.cash_movements()
    t = data.trades(filled_only=True)
    d = data.dividends()
    flows = pd.concat([
        cm.assign(date=cm.exec_dt.dt.normalize(), v=cm.signed_amount)[["date", "market", "v"]],
        t.assign(date=t.datetime.dt.normalize(), v=t.net_cash_flow)[["date", "market", "v"]],
        d.assign(date=d.pay_date, v=d.net)[["date", "market", "v"]],
    ])
    out = flows.pivot_table(index="date", columns="market", values="v", aggfunc="sum")
    return out.reindex(idx).fillna(0).cumsum().rename(columns={"BIST": "cash_try", "US": "cash_usd"})


def external_flows_try(fx: pd.Series) -> pd.Series:
    """Portföye dışarıdan giren (+) / çıkan (-) para, TL cinsinden. Döviz alım-satımı iç transferdir."""
    idx = _calendar()
    cm = data.cash_movements()
    ext = cm[cm.type.isin(["para yatırma", "para çekme"])].copy()
    ext["date"] = ext.exec_dt.dt.normalize()
    ext["try"] = np.where(ext.market == "US", ext.signed_amount * fx.reindex(ext.date).values, ext.signed_amount)
    f = ext.groupby("date")["try"].sum().reindex(idx).fillna(0)

    # Kurum dışı hisse virmanı = portföyden değer çıkışı
    tr = data.transfers()
    if len(tr):
        px = symbol_prices()
        tr["date"] = tr.datetime.dt.normalize()
        tr["try"] = [-q * px.at[dd, s] for dd, s, q in zip(tr.date, tr.symbol, tr.qty)]
        f = f.add(tr.groupby("date")["try"].sum().reindex(idx).fillna(0), fill_value=0)
    return f.rename("net_flow_try")


def daily_value() -> pd.DataFrame:
    """Günlük portföy tablosu.

    Kolonlar: bist_stocks_try, us_stocks_usd, cash_try, cash_usd, usdtry,
              total_try, total_usd, net_flow_try, invested_try (kümülatif net yatırılan),
              pnl_try (değer - yatırılan), twr (zaman ağırlıklı kümülatif getiri)
    """
    pos = daily_positions()
    px = symbol_prices()
    fx = usdtry()
    cash = daily_cash()

    val = pd.DataFrame(index=pos.index)
    for mkt, col in [("BIST", "bist_stocks_try"), ("US", "us_stocks_usd")]:
        p = pos[mkt] if mkt in pos.columns.get_level_values(0) else pd.DataFrame(index=pos.index)
        val[col] = (p * px[p.columns]).sum(axis=1)
    val = val.join(cash)
    val["usdtry"] = fx
    val["total_try"] = val.bist_stocks_try + val.cash_try + (val.us_stocks_usd + val.cash_usd) * fx
    val["total_usd"] = val.total_try / fx
    val["net_flow_try"] = external_flows_try(fx)
    val["invested_try"] = val.net_flow_try.cumsum()
    val["pnl_try"] = val.total_try - val.invested_try

    prev = val.total_try.shift(1)
    r = (val.total_try - val.net_flow_try) / prev - 1
    r = r.where(prev > 50, 0.0).fillna(0.0)  # neredeyse boş portföyde getiri anlamsız
    val["daily_return"] = r
    val["twr"] = (1 + r).cumprod() - 1
    return val


def realized_pnl_fifo() -> pd.DataFrame:
    """FIFO ile her satışın gerçekleşen kâr/zararı (kendi para biriminde, ücretler dahil)."""
    t = data.trades(filled_only=True).sort_values("datetime")
    lots: dict[tuple, list] = {}
    rows = []
    for r in t.itertuples():
        key = (r.market, r.symbol)
        unit_fee = r.fee / r.filled_qty
        if r.side == "buy":
            lots.setdefault(key, []).append([r.filled_qty, r.avg_price + unit_fee, r.datetime])
            continue
        qty, cost, first_buy = r.filled_qty, 0.0, None
        while qty > 1e-9 and lots.get(key):
            lot = lots[key][0]
            take = min(qty, lot[0])
            cost += take * lot[1]
            first_buy = first_buy or lot[2]
            lot[0] -= take
            qty -= take
            if lot[0] <= 1e-9:
                lots[key].pop(0)
        proceeds = r.gross_amount - r.fee
        rows.append(dict(market=r.market, symbol=r.symbol, sell_date=r.datetime, first_buy=first_buy,
                         qty=r.filled_qty, cost=cost, proceeds=proceeds, pnl=proceeds - cost,
                         pnl_pct=(proceeds / cost - 1) if cost else np.nan,
                         holding_days=(r.datetime - first_buy).days if first_buy is not None else np.nan,
                         currency=r.currency))
    return pd.DataFrame(rows)
