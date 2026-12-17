"""Kâr/zarar sayfası için hisse bazında günlük seri üretir: site/data/pnl.json

    .venv/bin/python scripts/export_pnl.py

Fikir: bir tarih aralığındaki kâr/zarar
    (dönem sonu değer - dönem başı değer) + dönemdeki satışlar + temettüler - dönemdeki alışlar.
Bunu her aralık için tarayıcıda hesaplayabilmek için her hisseye iki günlük seri yeterli:
    v = elde tutulan pozisyonun değeri, c = o güne kadarki kümülatif nakit akışı (alış -, satış +,
    temettü +, başka kuruma virman çıkışı o günün fiyatıyla +). Aralık kârı = (v+c)[son] - (v+c)[baş].
Ömür boyu sonuç = v + c (ilk alımdan beri). Başa baş fiyatı = -c / adet.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd

from midas_analytics import data, load, portfolio

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "site" / "data" / "pnl.json"
CPI_TR = {2025: dict(pct=30.89, through="Aralık 2025"), 2026: dict(pct=28.94, through="Kasım 2026")}


def rnd(a, n):
    return [None if not np.isfinite(x) else round(float(x), n) for x in a]


def main():
    pos = portfolio.daily_positions()
    px = portfolio.symbol_prices()
    fx = portfolio.usdtry()
    daily = portfolio.daily_value()
    idx = pos.index

    t = data.trades(filled_only=True)
    t = t.assign(date=t.datetime.dt.normalize())
    dv = data.dividends().assign(date=lambda x: x.pay_date)
    tr = data.transfers().assign(date=lambda x: x.datetime.dt.normalize())
    names = dict(zip(dv.symbol, dv.name)) | {r.symbol: r.name for r in load.holdings_us().itertuples()}
    fifo = portfolio.realized_pnl_fifo().groupby("symbol").pnl.sum()
    # Ekstrenin (Midas'ın) gösterdiği ortalama maliyet ve açık kâr/zarar; yanına geçmiş satışların gerçekleşen kârı
    midas_cost = {r.symbol: dict(avg=float(r.avg_cost), pnl=float(r.unrealized_pnl),
                                 realized=round(float(fifo.get(r.symbol, 0.0)), 2))
                  for r in load.holdings_us().itertuples()}

    syms = []
    for (mkt, sym) in pos.columns:
        q = pos[(mkt, sym)]
        price = px[sym]
        flows = pd.concat([
            t[(t.market == mkt) & (t.symbol == sym)].set_index("date").net_cash_flow,
            dv[(dv.market == mkt) & (dv.symbol == sym)].set_index("date").net,
            tr[(tr.market == mkt) & (tr.symbol == sym)].assign(
                v=lambda x: [float(qq) * price.at[d] for d, qq in zip(x.date, x.qty)]).set_index("date").v,
        ])
        f = flows.groupby(level=0).sum().reindex(idx).fillna(0.0)
        c = f.cumsum()
        v = q * price
        # TL karşılığı: ABD hisselerinde her akış kendi günündeki kurla çevrilir
        rate = fx if mkt == "US" else pd.Series(1.0, index=idx)
        c_tl = (f * rate).cumsum()
        v_tl = v * rate

        active = (q.abs() > 1e-9) | (f != 0)
        first = int(np.argmax(active.values))
        last = len(idx) - 1 - int(np.argmax(active.values[::-1]))
        end = len(idx) - 1 if q.iloc[-1] > 1e-9 else min(last + 1, len(idx) - 1)
        sl = slice(first, end + 1)
        transferred = bool(len(tr[(tr.market == mkt) & (tr.symbol == sym)]))
        item = dict(s=sym, m=mkt, name=names.get(sym, sym), ccy="USD" if mkt == "US" else "TRY",
                    i0=first, q=rnd(q.values[sl], 6), v=rnd(v.values[sl], 2), c=rnd(c.values[sl], 2),
                    moved=transferred)
        if mkt == "US":
            item |= dict(vt=rnd(v_tl.values[sl], 0), ct=rnd(c_tl.values[sl], 0))
        if sym in midas_cost:
            item["midas"] = midas_cost[sym]
        syms.append(item)

    out = dict(
        start=str(idx[0].date()), days=len(idx),
        fx=rnd(fx.values, 4),
        twr=rnd(daily.twr.values, 5),
        cpi=CPI_TR,
        symbols=sorted(syms, key=lambda x: (x["m"] != "US", x["i0"])),
    )
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    print(f"{OUT.relative_to(ROOT)}: {OUT.stat().st_size/1024:.0f} KB, {len(syms)} hisse")


if __name__ == "__main__":
    main()
