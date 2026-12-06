"""Yahoo Finance'ten günlük kapanış fiyatları (diskte önbellekli).

Fiyatlar "işlem gördüğü haliyle" döner: hisse bölünmesi / bedelsiz sonrası
geriye dönük düzeltme GERİ ALINIR, böylece ekstredeki adetlerle doğrudan çarpılabilir.
"""
from __future__ import annotations

import time
import warnings

import pandas as pd

from .data import ROOT

CACHE = ROOT / "data" / "cache"

# Ekstredeki sembol -> Yahoo sembolü
YAHOO = {
    # BIST
    "THYAO": "THYAO.IS", "SASA": "SASA.IS", "SISE": "SISE.IS", "SOKM": "SOKM.IS",
    "FROTO": "FROTO.IS", "KCHOL": "KCHOL.IS", "AKSA": "AKSA.IS", "TUPRS": "TUPRS.IS",
    "ENJSA": "ENJSA.IS", "SAHOL": "SAHOL.IS", "CGCAM": "CGCAM.IS", "NETGL": "NETGL.IS",
    # ABD
    "ROIV": "ROIV", "CPG": "CPG", "QQQM": "QQQM", "SLV": "SLV", "VOO": "VOO",
    "NVDA": "NVDA", "SMH": "SMH", "NASA": "NASA", "SPCX": "SPCX", "ANT": "ANT",
    # Kıyas / makro
    "BIST100": "XU100.IS", "SP500": "^GSPC", "NASDAQ100": "^NDX", "USDTRY": "USDTRY=X",
    "GOLD": "GC=F", "BRENT": "BZ=F",
}
# AFT bir TEFAS fonu, Yahoo'da yok -> portfolio modülü işlem fiyatlarından doldurur.


def _download_one(ticker: str, start: str, end: str, retries: int = 3) -> pd.DataFrame:
    import yfinance as yf

    for i in range(retries):
        try:
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                tk = yf.Ticker(ticker)
                h = tk.history(start=start, end=end, auto_adjust=False, actions=True)
            if len(h):
                h.index = h.index.tz_localize(None).normalize()
                return h[["Close", "Stock Splits"]]
        except Exception:  # ağ hatası / rate limit
            pass
        time.sleep(1.5 * (i + 1))
    return pd.DataFrame(columns=["Close", "Stock Splits"])


def history(symbol: str, start: str = "2024-01-01", end: str | None = None,
            refresh: bool = False) -> pd.Series:
    """Tek sembol için işlem-gördüğü-haliyle kapanış serisi."""
    end = end or pd.Timestamp.today().strftime("%Y-%m-%d")
    ticker = YAHOO.get(symbol, symbol)
    path = CACHE / f"{ticker.replace('^', '_').replace('=', '_')}.csv"
    missing = path.with_suffix(".missing")
    if missing.exists() and not refresh:
        return pd.Series(dtype=float, name=symbol)
    if path.exists() and not refresh:
        h = pd.read_csv(path, index_col=0, parse_dates=True)
    else:
        h = _download_one(ticker, start, end)
        CACHE.mkdir(parents=True, exist_ok=True)
        if len(h):
            h.to_csv(path)
        elif symbol in {"CPG"}:  # bilinen: Yahoo'da artık yok, tekrar deneme
            missing.touch()
    if h.empty:
        return pd.Series(dtype=float, name=symbol)

    # Yahoo "Close" bölünmeye göre düzeltilmiş gelir; ekstredeki adetlerle eşleşsin diye geri al.
    splits = h["Stock Splits"].replace(0, 1).fillna(1)
    factor_after = splits[::-1].cumprod()[::-1].shift(-1).fillna(1)  # o günden SONRAKİ bölünmeler
    return (h["Close"] * factor_after).rename(symbol)


def histories(symbols, **kw) -> pd.DataFrame:
    return pd.concat({s: history(s, **kw) for s in symbols}, axis=1).sort_index()
