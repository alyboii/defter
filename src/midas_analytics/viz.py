"""Tüm notebook'larda ortak grafik stili (plotly).

    from midas_analytics import viz
    viz.setup()                     # bir kez çağır
    fig.update_traces(marker_color=viz.MARKET["US"])
"""
from __future__ import annotations

import plotly.graph_objects as go
import plotly.io as pio

# Doğrulanmış kategorik palet (renk körlüğü testinden geçti). Sırayla kullan, döndürme.
SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"]
MARKET = {"BIST": SERIES[0], "US": SERIES[1]}   # renk varlığı takip eder, sırasını değil
BENCH = "#9c9c9c"                                # kıyas endeksleri: nötr gri
GAIN, LOSS, NEUTRAL = "#257de0", "#ec4647", "#efefef"  # ıraksak çift: mavi <-> kırmızı
SEQ = ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"]  # tek ton, açık->koyu

TEXT, TEXT2, GRID = "#191919", "#666666", "#ececec"


def setup() -> None:
    t = go.layout.Template()
    t.layout = go.Layout(
        font=dict(family="Inter, -apple-system, Helvetica, Arial", size=13, color=TEXT),
        title=dict(font=dict(size=17), x=0, xanchor="left"),
        colorway=SERIES,
        paper_bgcolor="#ffffff", plot_bgcolor="#ffffff",
        xaxis=dict(showgrid=False, linecolor=GRID, tickfont=dict(color=TEXT2)),
        yaxis=dict(gridcolor=GRID, zeroline=False, tickfont=dict(color=TEXT2)),
        hovermode="x unified",
        legend=dict(orientation="h", y=1.02, yanchor="bottom", x=0, xanchor="left"),
        margin=dict(l=50, r=20, t=70, b=40),
        bargap=0.25,
    )
    t.data.scatter = [go.Scatter(line=dict(width=2))]
    t.data.bar = [go.Bar(marker=dict(line=dict(width=2, color="#ffffff")))]
    pio.templates["midas"] = t
    pio.templates.default = "midas"


def money(x: float, ccy: str = "TRY") -> str:
    sym = {"TRY": "₺", "USD": "$"}[ccy]
    return f"{sym}{x:,.0f}".replace(",", ".") if abs(x) >= 100 else f"{sym}{x:,.2f}".replace(".", "#").replace(",", ".").replace("#", ",")
