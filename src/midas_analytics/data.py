"""data/processed altındaki tabloları pandas DataFrame olarak yükler."""
from __future__ import annotations

import sqlite3
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
PROCESSED = ROOT / "data" / "processed"
DB_PATH = PROCESSED / "midas.db"

_DATE_COLS = {
    "trades": ["datetime"],
    "cash_movements": ["request_dt", "exec_dt"],
    "dividends": ["pay_date"],
    "transfers": ["datetime"],
    "holdings_us": [],
}


def table(name: str) -> pd.DataFrame:
    df = pd.read_csv(PROCESSED / f"{name}.csv")
    for c in _DATE_COLS.get(name, []):
        df[c] = pd.to_datetime(df[c])
    return df


def trades(filled_only: bool = False) -> pd.DataFrame:
    df = table("trades")
    return df[df.filled_qty > 0].reset_index(drop=True) if filled_only else df


def cash_movements() -> pd.DataFrame:
    return table("cash_movements")


def dividends() -> pd.DataFrame:
    return table("dividends")


def transfers() -> pd.DataFrame:
    return table("transfers")


def holdings_us() -> pd.DataFrame:
    return table("holdings_us")


def sql(query: str) -> pd.DataFrame:
    """midas.db üzerinde SQL çalıştırır:  sql("SELECT * FROM trades LIMIT 5")"""
    with sqlite3.connect(DB_PATH) as con:
        return pd.read_sql_query(query, con)
