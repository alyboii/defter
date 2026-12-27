"""Yöntem bölümünün verisi: ekstredeki işlem satırları ve tarayıcıda sorgulanan küçük veritabanı.

    .venv/bin/python scripts/export_method_data.py

Yalnızca gerçekleşen işlem satırları dışarı çıkar; bu satırlarda ad, hesap ya da banka bilgisi yoktur.
Önce scripts/export_site_data.py çalışmış olmalı.
"""
from __future__ import annotations

import json
import sqlite3
from pathlib import Path

import pdfplumber

from parse_statements import RE_TRADE, dt, num

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "site" / "data"


def main():
    rows = []
    for path in sorted((ROOT / "data" / "raw").rglob("*.pdf")):
        with pdfplumber.open(path) as pdf:
            text = "\n".join(p.extract_text() or "" for p in pdf.pages)
        market = "US" if "Amerikan Borsaları" in text else "BIST"
        for ln in text.splitlines():
            m = RE_TRADE.match(ln)
            if m and (num(m[9]) or 0) > 0:
                rows.append((market, m.groups()))
    rows.sort(key=lambda x: dt(x[1][0]))

    site = json.loads((DATA / "site.json").read_text())
    # site.json'daki TL tutarları (aynı işlemler) eşleştir
    pool = {}
    for t in site["trades"]:
        pool.setdefault((t["d"], t["s"], t["side"]), []).append(t["a"])

    out, table = [], []
    for market, g in rows:
        when, side = dt(g[0]), g[3]
        out.append(dict(m=market, d=when.strftime("%Y-%m-%d"), g=list(g)))
        tl = pool[(when.strftime("%Y-%m-%d"), g[2], "buy" if side == "Alış" else "sell")].pop(0)
        table.append((when.strftime("%Y-%m-%d"), when.strftime("%H:%M"), "ABD" if market == "US" else "BIST", g[2],
                      side.lower(), num(g[8]), num(g[9]), "USD" if market == "US" else "TRY",
                      num(g[11]), num(g[10]) or 0.0, tl))
    assert not any(pool.values()), "eşleşmeyen işlem kaldı"
    (DATA / "ekstre.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))

    db = DATA / "defter.db"
    db.unlink(missing_ok=True)
    con = sqlite3.connect(db)
    con.execute("create table islemler (tarih text, saat text, borsa text, hisse text, yon text, adet real, "
                "fiyat real, para text, tutar real, komisyon real, tutar_tl real)")
    con.executemany("insert into islemler values (?,?,?,?,?,?,?,?,?,?,?)", table)
    con.execute("create table gunluk (tarih text, deger_tl real, yatirilan_tl real)")
    s = site["series"]
    con.executemany("insert into gunluk values (?,?,?)", zip(s["date"], s["value"], s["invested"]))
    con.commit()
    con.execute("vacuum")
    con.close()
    print(len(out), "işlem ·", db.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
