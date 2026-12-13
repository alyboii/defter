"""Site için tek bir JSON üretir: site/data/site.json

    .venv/bin/python scripts/export_site_data.py
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd

from midas_analytics import events, load, portfolio, prices

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "site" / "data" / "site.json"
BENCH_START = "2025-06-26"
WRAPPED_YEAR = 2026


def r(x, n=2):
    return None if x is None or (isinstance(x, float) and np.isnan(x)) else round(float(x), n)


def build_insights(daily, fx, fills, fifo):
    """Sitedeki 'İçgörüler' bölümü için türetilmiş rakamlar."""
    act = daily[daily.total_try > 50]

    # 1) Aynı parayı, yatırdığım gün bir endekse koysaydım?
    flows = portfolio.external_flows_try(fx).reindex(daily.index).fillna(0)

    def what_if(px_try):
        px = px_try.reindex(daily.index).ffill().bfill()
        return float(((flows / px).cumsum() * px).iloc[-1])

    what = {
        "Benim portföyüm": float(daily.total_try.iloc[-1]),
        "S&P 500": what_if(prices.history("SP500") * fx),
        "Nasdaq 100": what_if(prices.history("NASDAQ100") * fx),
        "Dolar": what_if(fx),
        "Altın": what_if(prices.history("GOLD") * fx),
    }

    # 2) Aylık getiri ısı haritası (portföy boşken None)
    ret = act.daily_return.fillna(0)
    monthly = (1 + ret).resample("ME").prod() - 1
    alive = act.total_try.resample("ME").count() > 0
    first_active = act.index[0]
    months = [dict(y=int(ix.year), m=int(ix.month),
                   pct=r(v * 100, 1) if alive.get(ix, False) and act.loc[ix.strftime("%Y-%m")].total_try.mean() > 500 else None)
              for ix, v in monthly.items() if ix >= first_active]

    # 3) En derin düşüş (zaman ağırlıklı)
    tw = 1 + act.twr
    dd = tw / tw.cummax() - 1
    trough = dd.idxmin()
    peak = tw[:trough].idxmax()
    rec = tw[trough:][tw[trough:] >= tw[peak]]
    under = dd.resample("W").min().ffill()

    # 4) Kazananlar / kaybedenler
    w = fifo.pnl_pct > 0

    # 5) Dolar bazında
    inv_usd = float((flows / fx.reindex(daily.index).ffill()).cumsum().iloc[-1])

    # 6) Komisyon
    us = fills[fills.market == "US"]
    small = us[us.gross_amount < 100]
    big = us[us.gross_amount >= 100]

    r_ = act.daily_return.dropna()
    return dict(
        what_if={k: r(v, 0) for k, v in what.items()},
        invested_try=r(daily.invested_try.iloc[-1], 0),
        monthly=months,
        drawdown=dict(pct=r(dd.min() * 100, 1), peak=peak.strftime("%Y-%m-%d"), trough=trough.strftime("%Y-%m-%d"),
                      recovered=rec.index[0].strftime("%Y-%m-%d") if len(rec) else None,
                      days=int((rec.index[0] - trough).days) if len(rec) else None,
                      series=[r(v * 100, 1) for v in under], start=under.index[0].strftime("%Y-%m-%d")),
        wins=dict(n=int(len(fifo)), won=int(w.sum()), rate=r(w.mean() * 100, 0),
                  avg_win=r(fifo[w].pnl_pct.mean() * 100, 1), avg_loss=r(fifo[~w].pnl_pct.mean() * 100, 1),
                  hold_win=int(fifo[w].holding_days.median()), hold_loss=int(fifo[~w].holding_days.median())),
        usd=dict(invested=r(inv_usd, 0), value=r(daily.total_usd.iloc[-1], 0),
                 pct=r((daily.total_usd.iloc[-1] / inv_usd - 1) * 100, 1)),
        fees=dict(total_usd=r(us.fee.sum(), 2), volume_usd=r(us.gross_amount.sum(), 0),
                  avg_pct=r(us.fee.sum() / us.gross_amount.sum() * 100, 2),
                  small_pct=r((small.fee / small.gross_amount).mean() * 100, 1), small_n=int(len(small)),
                  big_pct=r((big.fee / big.gross_amount).mean() * 100, 2)),
        days=dict(best=dict(date=r_.idxmax().strftime("%Y-%m-%d"), pct=r(r_.max() * 100, 1)),
                  worst=dict(date=r_.idxmin().strftime("%Y-%m-%d"), pct=r(r_.min() * 100, 1)),
                  up=r((r_ > 0).mean() * 100, 0)),
    )


def last_price(symbol):
    try:
        h = prices.history(symbol).dropna()
    except Exception:
        return None
    return None if h.empty else float(h.iloc[-1])


def build_notes(fx, fills):
    """'Kenar notları': en büyük satış günü ve sattıktan sonra yükselenler."""
    sells = fills[fills.side == "sell"].copy()
    sells["now"] = [last_price(s) for s in sells.symbol]
    sells = sells.dropna(subset=["now"])
    sells["after"] = sells.now / sells.avg_price - 1

    # 1) ABD tarafında en büyük satış günü: satmasaydım bugün ne olurdu? (satış parası dolar nakitte kaldı)
    us = sells[sells.market == "US"]
    day = us.groupby(us.datetime.dt.date).gross_amount.sum().idxmax()
    big = us[us.datetime.dt.date == day]
    sold, now = big.gross_amount.sum(), (big.filled_qty * big.now).sum()
    n_day = int((fills.datetime.dt.date == day).sum())
    big_sale = dict(date=str(day), n=n_day, sold_usd=r(sold, 0), now_usd=r(now, 0), pct=r((now / sold - 1) * 100, 1),
                    saved_try=r((sold - now) * fx.iloc[-1], 0),
                    items=[dict(symbol=x.symbol, usd=r(x.gross_amount, 0), pct=r(x.after * 100, 1))
                           for x in big.sort_values("gross_amount", ascending=False).itertuples()])

    # 2) Sattıktan sonra uçanlar
    up = sells.sort_values("after", ascending=False)
    up = up[up.after > 0.15].drop_duplicates("symbol").head(4)
    regret = [dict(symbol=x.symbol, market=x.market, date=x.datetime.strftime("%Y-%m-%d"), sold=r(x.avg_price),
                   now=r(x.now), pct=r(x.after * 100, 0), ccy=x.currency, qty=r(x.filled_qty, 2)) for x in up.itertuples()]

    return dict(big_sale=big_sale, regret=regret)


def main():
    daily = portfolio.daily_value()
    fx = portfolio.usdtry()
    fills = load.trades(filled_only=True)
    orders = load.trades()
    cash = load.cash_movements()
    divs = load.dividends()
    fifo = portfolio.realized_pnl_fifo()
    hold = load.holdings_us()
    last = daily.iloc[-1]

    # --- günlük seri
    d = daily.loc["2024-01-27":]
    series = {
        "date": [x.strftime("%Y-%m-%d") for x in d.index],
        "value": [r(v, 0) for v in d.total_try],
        "invested": [r(v, 0) for v in d.invested_try],
        "value_usd": [r(v, 2) for v in d.total_usd],
    }

    # --- kıyas (TL bazında, BENCH_START = 100)
    bench = pd.DataFrame({
        "Portföyüm": 1 + daily.twr,
        "Nasdaq 100": prices.history("NASDAQ100") * fx,
        "S&P 500": prices.history("SP500") * fx,
        "Dolar": fx,
    }).ffill().loc[BENCH_START:]
    bench_ret = ((bench.iloc[-1] / bench.iloc[0] - 1) * 100).round(1).to_dict()

    # --- olaylar
    st = events.event_study(daily)
    ev = [dict(date=str(x.date), event=x.event, category=x.category,
               mine=r(x.my_return * 100, 1), bist=r(x.BIST100_chg * 100, 1), sp=r(x.SP500_chg * 100, 1), ndx=r(x.NASDAQ100_chg * 100, 1),
               brent=r(x.BRENT_chg * 100, 1), buys=int(x.buys), sells=int(x.sells),
               symbols=x.symbols_traded, value=r(x.portfolio_try, 0)) for x in st.itertuples()]

    # --- wrapped
    y = WRAPPED_YEAR
    f = fills[fills.datetime.dt.year == y].copy()
    o = orders[orders.datetime.dt.year == y]
    c = cash[cash.exec_dt.dt.year == y]
    f["vol_try"] = np.where(f.currency == "USD", f.gross_amount * fx.reindex(f.datetime.dt.normalize()).values, f.gross_amount)
    fxb = c[(c.type == "döviz alış") & (c.market == "BIST")]
    all_fxb = cash[(cash.type == "döviz alış") & (cash.market == "BIST")]
    avg_rate_all = all_fxb.amount.sum() / (all_fxb.amount / all_fxb.usdtry_rate).sum()
    top = f.symbol.value_counts()
    rr = fifo[fifo.sell_date.dt.year == y].sort_values("pnl_pct", ascending=False)
    us = fills[fills.market == "US"]
    wrapped = dict(
        year=y,
        trades=int(len(f)), orders=int(len(o)), fill_rate=r((o.filled_qty > 0).mean() * 100, 0),
        top_symbol=top.index[0], top_symbol_trades=int(top.iloc[0]),
        top_symbol_volume=r(f[f.symbol == top.index[0]].vol_try.sum(), 0),
        volume_try=r(f.vol_try.sum(), 0),
        deposited_try=r(c[(c.type == "para yatırma") & (c.market == "BIST")].amount.sum(), 0),
        converted_try=r(fxb.amount.sum(), 0), fx_buys=int(len(fxb)),
        avg_rate_all=r(avg_rate_all, 2), rate_now=r(fx.iloc[-1], 2),
        nema_usd=r(c[c.description.eq("Nema Geliri")].amount.sum(), 2),
        fav_hour=int(f.datetime.dt.hour.mode()[0]),
        fav_day=["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"][int(f.datetime.dt.day_of_week.mode()[0])],
        best_trade=dict(symbol=rr.iloc[0].symbol, pct=r(rr.iloc[0].pnl_pct * 100, 0), days=int(rr.iloc[0].holding_days)) if len(rr) else None,
        fees_usd_all=r(us.fee.sum(), 2), small_order_fee_pct=r((us[us.gross_amount < 100].fee / us[us.gross_amount < 100].gross_amount).mean() * 100, 1),
    )

    # --- içgörüler
    insights = build_insights(daily, fx, fills, fifo)
    notes = build_notes(fx, fills)
    act = daily[daily.total_try > 50]
    yr = act.loc[str(y)]
    mret = (1 + yr.daily_return.fillna(0)).resample("ME").prod() - 1
    sp_y = (prices.history("SP500") * fx).ffill().loc[str(y)]
    yd = yr.daily_return.dropna()
    hm = f.groupby([f.datetime.dt.day_of_week, f.datetime.dt.hour]).size()
    wrapped.update(
        ytd=r(((1 + yd).prod() - 1) * 100, 1),
        sp_ytd=r((sp_y.iloc[-1] / sp_y.iloc[0] - 1) * 100, 1),
        best_month=dict(m=int(mret.idxmax().month), pct=r(mret.max() * 100, 1)),
        worst_month=dict(m=int(mret.idxmin().month), pct=r(mret.min() * 100, 1)),
        best_day=dict(date=yd.idxmax().strftime("%Y-%m-%d"), pct=r(yd.max() * 100, 1)),
        up_days=r((yd > 0).mean() * 100, 0), active_days=int(f.datetime.dt.date.nunique()),
        heat=[[int(hm.get((dw, h), 0)) for h in range(10, 24)] for dw in range(5)],
        spark=[r(v, 0) for v in yr.total_try.resample("W").last()],
    )

    # --- wrapped: yılın zaman çizgisi, gece kuşu, yatırımcı tipi
    def at(ts):
        return r(yr.total_try.asof(pd.Timestamp(ts).normalize()), 0)

    tl = [dict(date=yr.index[0].strftime("%Y-%m-%d"), kind="start", value=r(yr.total_try.iloc[0], 0))]
    mile = next((m for m in (100_000, 1_000_000) if yr.total_try.iloc[0] < m <= yr.total_try.max()), None)
    if mile:
        tl.append(dict(date=yr[yr.total_try >= mile].index[0].strftime("%Y-%m-%d"), kind="mile", value=mile))
    before = set(fills[fills.datetime.dt.year < y].symbol)
    for sym, ts in f[f.side == "buy"].groupby("symbol").datetime.min().items():
        if sym not in before:
            tl.append(dict(date=ts.strftime("%Y-%m-%d"), kind="first", symbol=sym, time=ts.strftime("%H:%M")))
    tl.append(dict(date=yd.idxmax().strftime("%Y-%m-%d"), kind="best", pct=r(yd.max() * 100, 1)))
    tl.append(dict(date=yd.idxmin().strftime("%Y-%m-%d"), kind="worst", pct=r(yd.min() * 100, 1)))
    if notes["big_sale"]["date"].startswith(str(y)):
        tl.append(dict(date=notes["big_sale"]["date"], kind="sale", n=notes["big_sale"]["n"]))
    dep = c[(c.type == "para yatırma") & (c.market == "BIST")]
    if len(dep):
        bd = dep.loc[dep.amount.idxmax()]
        tl.append(dict(date=bd.exec_dt.strftime("%Y-%m-%d"), kind="deposit", value=r(bd.amount, 0)))
    tl.append(dict(date=yr.total_try.idxmax().strftime("%Y-%m-%d"), kind="peak", value=r(yr.total_try.max(), 0)))
    for e in tl:
        e["at"] = at(e["date"])
    tl.sort(key=lambda e: e["date"])

    # --- wrapped: geçen yılın sen'i
    def year_stats(yy):
        fy = fills[fills.datetime.dt.year == yy]
        vol = np.where(fy.currency == "USD", fy.gross_amount * fx.reindex(fy.datetime.dt.normalize()).ffill().values, fy.gross_amount)
        dy = daily.loc[str(yy)]
        ry = dy[dy.total_try > 50].daily_return.dropna()
        return dict(year=yy, trades=int(len(fy)), avg=r(vol.mean(), 0), volume=r(vol.sum(), 0),
                    ret=r(((1 + ry).prod() - 1) * 100, 1), end=r(dy.total_try.iloc[-1], 0),
                    top=fy.symbol.value_counts().index[0], hour=int(fy.datetime.dt.hour.mode()[0]))
    vs = [year_stats(y - 1), year_stats(y)] if (fills.datetime.dt.year == y - 1).any() else None

    mins = f.datetime.dt.hour * 60 + f.datetime.dt.minute
    late = f.loc[((mins + 18 * 60) % 1440).idxmax()]  # 06:00'dan en uzak, yani en geç saat
    hr = f.datetime.dt.hour
    night = dict(dt=late.datetime.strftime("%Y-%m-%d %H:%M"), symbol=late.symbol, side=late.side,
                 share=r(((hr >= 22) | (hr < 6)).mean() * 100, 0))
    traits = dict(
        sabir=dict(v=insights["wins"]["hold_win"], s=min(1, insights["wins"]["hold_win"] / 365)),
        kesir=dict(v=r((f.filled_qty % 1 != 0).mean() * 100, 0), s=float((f.filled_qty % 1 != 0).mean())),
        dolar=dict(v=int(len(fxb)), s=min(1, len(fxb) / 24)),
        gece=dict(v=night["share"], s=min(1, night["share"] / 30)),
    )
    wrapped.update(vs=vs, night=night, traits=traits,
                   type=max(traits, key=lambda k: traits[k]["s"]))

    # --- son durum
    holdings = [dict(symbol=h.symbol, name=h.name, qty=r(h.qty, 4), cost=r(h.avg_cost), pnl=r(h.unrealized_pnl),
                     value=r(h.market_value)) for h in hold.itertuples()]
    realized = [dict(symbol=x.symbol, market=x.market, pct=r(x.pnl_pct * 100, 1), pnl=r(x.pnl), ccy=x.currency,
                     days=int(x.holding_days), sold=x.sell_date.strftime("%Y-%m-%d")) for x in fifo.itertuples()]

    # --- portföy şehri: her hisse bir bina (yatırılan TL, ilk alım, son durum, getiri)
    fxs = fx.sort_index()
    def try_amt(t):
        return t.gross_amount * (float(fxs.asof(t.datetime.normalize())) if t.currency == "USD" else 1.0)
    held = {h.symbol: h for h in hold.itertuples()}
    tr_path = Path(__file__).resolve().parents[1] / "data/processed/transfers.csv"
    moved = {}
    if tr_path.exists():
        trf = pd.read_csv(tr_path, parse_dates=["datetime"])
        moved = {t.symbol: t.datetime.strftime("%Y-%m-%d") for t in trf[trf.description.str.contains("Çıkış")].itertuples()}
    city = []
    for sym, g in fills.sort_values("datetime").groupby("symbol"):
        buys = g[g.side == "buy"]
        if buys.empty:
            continue
        lots = fifo[fifo.symbol == sym]
        if sym in held:
            h = held[sym]; basis = h.avg_cost * h.qty
            pct = h.unrealized_pnl / basis * 100 if basis else 0.0
        elif len(lots):
            w = (lots.pnl / lots.pnl_pct.where(lots.pnl_pct != 0)).abs().fillna(0)
            pct = float((lots.pnl_pct * w).sum() / w.sum() * 100) if w.sum() else float(lots.pnl_pct.mean() * 100)
        else:
            pct = 0.0
        sells = g[g.side == "sell"]
        if sym in moved and sells.empty:
            city.append(dict(s=sym, m="tr", inv=r(sum(try_amt(t) for t in buys.itertuples()), 0),
                             a=buys.datetime.min().strftime("%Y-%m-%d"), z=moved[sym], pct=None, n=int(len(g)), moved=True))
            continue
        city.append(dict(s=sym, m="us" if g.market.iloc[0] != "BIST" else "tr",
                         inv=r(sum(try_amt(t) for t in buys.itertuples()), 0),
                         a=buys.datetime.min().strftime("%Y-%m-%d"),
                         z=None if sym in held or sells.empty else sells.datetime.max().strftime("%Y-%m-%d"),
                         pct=r(pct, 1), n=int(len(g))))
    city.sort(key=lambda c: c["a"])

    first_dep = cash[cash.type == "para yatırma"].exec_dt.min()
    summary = dict(
        as_of=daily.index[-1].strftime("%Y-%m-%d"),
        value_try=r(last.total_try, 0), value_usd=r(last.total_usd, 2),
        invested_try=r(last.invested_try, 0), pnl_try=r(last.pnl_try, 0),
        pnl_pct=r(last.pnl_try / last.invested_try * 100, 1),
        cash_usd=r(last.cash_usd, 2), stocks_usd=r(last.us_stocks_usd, 2), cash_try=r(last.cash_try, 2),
        usdtry=r(last.usdtry, 2), since=first_dep.strftime("%Y-%m-%d"),
        n_trades=int(len(fills)), n_symbols=int(fills.symbol.nunique()),
        dividends=divs.groupby("currency").net.sum().round(2).to_dict(),
    )

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(dict(summary=summary, series=series, bench_start=BENCH_START, bench=bench_ret,
                                   events=ev, wrapped=wrapped, holdings=holdings, realized=realized,
                                   insights=insights, notes=notes,
                                   timeline=dict(year=y, items=tl), city=city,
                                   trades=[dict(d=t.datetime.strftime("%Y-%m-%d"), s=t.symbol, side=t.side, m="us" if t.market != "BIST" else "tr")
                                           for t in fills.sort_values("datetime").itertuples()]),
                              ensure_ascii=False, separators=(",", ":")))
    print(f"-> {OUT} ({OUT.stat().st_size / 1024:.0f} KB)")
    short = {k: v for k, v in insights.items() if k not in ("monthly", "drawdown")}
    short["drawdown"] = {k: v for k, v in insights["drawdown"].items() if k != "series"}
    print(json.dumps(dict(summary=summary, wrapped={k: v for k, v in wrapped.items() if k not in ("heat", "spark")},
                          insights=short, notes=notes), ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
