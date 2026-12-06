"""Piyasa olayları (savaş, seçim, kriz...) etrafında portföy davranışı.

Olay listesi data/reference/events.csv dosyasında. Yeni olay eklemek için o dosyaya satır ekle.
"""
from __future__ import annotations

import pandas as pd

from . import data, prices
from .data import ROOT

EVENTS_CSV = ROOT / "data" / "reference" / "events.csv"


def load() -> pd.DataFrame:
    return pd.read_csv(EVENTS_CSV, parse_dates=["date"]).sort_values("date").reset_index(drop=True)


def window_change(series: pd.Series, date, before: int = 5, after: int = 10) -> float:
    """Olaydan `before` gün önceki son değerden `after` gün sonraki değere % değişim."""
    s = series.dropna()
    a = s[:pd.Timestamp(date) - pd.Timedelta(days=before)]
    b = s[:pd.Timestamp(date) + pd.Timedelta(days=after)]
    if a.empty or b.empty or a.iloc[-1] == 0:
        return float("nan")
    return b.iloc[-1] / a.iloc[-1] - 1


def event_study(daily: pd.DataFrame, before: int = 5, after: int = 10) -> pd.DataFrame:
    """Her olay için: benim portföyüm (TWR) vs BIST100 / S&P500 / USDTRY, ve o pencerede ne yaptım."""
    ev = load()
    twr_index = 1 + daily["twr"]
    bench = {k: prices.history(k) for k in ["BIST100", "SP500", "NASDAQ100", "USDTRY", "GOLD", "BRENT"]}
    t = data.trades(filled_only=True)
    cm = data.cash_movements()

    rows = []
    for e in ev.itertuples():
        lo, hi = e.date - pd.Timedelta(days=before), e.date + pd.Timedelta(days=after)
        tw = t[(t.datetime >= lo) & (t.datetime <= hi)]
        dep = cm[(cm.exec_dt >= lo) & (cm.exec_dt <= hi) & (cm.type == "para yatırma")]
        val = daily.total_try.asof(e.date) if e.date >= daily.index[0] else float("nan")
        rows.append(dict(
            date=e.date.date(), event=e.event, category=e.category,
            portfolio_try=round(val, 0),
            my_return=window_change(twr_index, e.date, before, after),
            **{f"{k}_chg": window_change(v, e.date, before, after) for k, v in bench.items()},
            buys=int((tw.side == "buy").sum()), sells=int((tw.side == "sell").sum()),
            deposits_try=dep[dep.market == "BIST"].amount.sum(),
            symbols_traded=", ".join(sorted(tw.symbol.unique())),
        ))
    return pd.DataFrame(rows)
