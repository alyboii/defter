"""Twitter/Open Graph önizleme görseli: site/og.png (1200x630)

    .venv/bin/python scripts/make_og_image.py

site/data/site.json'daki rakamlarla bir HTML kart üretir ve Chrome headless ile PNG'ye çevirir.
"""
from __future__ import annotations

import json
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "site" / "data" / "site.json"
OUT = ROOT / "site" / "og.png"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


def tr(v: float, d: int = 0) -> str:
    s = f"{abs(v):,.{d}f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return s


def signed(v: float, d: int = 1) -> str:
    return ("+" if v > 0 else "−" if v < 0 else "") + "%" + tr(v, d)


def path(vals: list[float], w: float, h: float, vmax: float) -> str:
    n = len(vals)
    return "".join(f"{'L' if i else 'M'}{i / (n - 1) * w:.1f},{h - v / vmax * h:.1f}" for i, v in enumerate(vals))


def build_html(S: dict) -> str:
    W, I, sm = S["wrapped"], S["insights"], S["summary"]
    ser = S["series"]
    step = max(1, len(ser["date"]) // 160)
    val = [v or 0 for v in ser["value"][::step]] + [ser["value"][-1]]
    inv = [v or 0 for v in ser["invested"][::step]] + [ser["invested"][-1]]
    vmax = max(val + inv) * 1.06
    cw, ch = 470, 210
    line, dash = path(val, cw, ch, vmax), path(inv, cw, ch, vmax)
    beat = W["ytd"] - W["sp_ytd"]
    return f"""<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Bricolage+Grotesque:opsz,wght@12..96,700;12..96,800&display=block" rel="stylesheet">
<style>
* {{ box-sizing: border-box; margin: 0; }}
html, body {{ width: 1200px; height: 630px; background: #0b0e0d; overflow: hidden; }}
body {{ font-family: Geist, sans-serif; color: #e9efec; padding: 56px 64px; position: relative; font-feature-settings: "tnum" 1; }}
.brand {{ display: flex; align-items: center; gap: 12px; font-weight: 700; font-size: 28px; letter-spacing: -0.01em; }}
.left {{ position: absolute; left: 64px; top: 140px; width: 560px; }}
.kick {{ font-size: 26px; color: #a3afa8; font-weight: 500; }}
.big {{ font: 800 168px/.9 "Bricolage Grotesque", sans-serif; letter-spacing: -0.05em; color: #2fbf4a; margin: 14px 0 18px; }}
.sub {{ font-size: 27px; line-height: 1.35; color: #e9efec; font-weight: 500; }}
.sub b {{ font-weight: 700; }}
.url {{ position: absolute; left: 64px; bottom: 52px; font-size: 22px; color: #7d8a83; }}
.card {{ position: absolute; right: 64px; top: 56px; width: 520px; background: #121614; border: 1px solid #27302c; border-radius: 26px; padding: 26px 24px 22px; }}
.card .t {{ display: flex; justify-content: space-between; font-size: 18px; color: #a3afa8; }}
.card .t b {{ color: #e9efec; font-size: 30px; font-weight: 600; letter-spacing: -0.03em; }}
svg {{ display: block; margin: 14px 0 18px; overflow: visible; }}
.tiles {{ display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }}
.tiles div {{ border-radius: 16px; padding: 14px 14px 12px; color: #0b0e0d; }}
.tiles b {{ display: block; font: 800 34px/1 "Bricolage Grotesque", sans-serif; letter-spacing: -0.02em; }}
.tiles span {{ font-size: 15px; font-weight: 600; opacity: .8; }}
</style></head><body>
<div class="brand"><svg width="34" height="34" viewBox="0 0 22 22" style="margin:0"><rect x="1" y="1" width="20" height="20" rx="6" fill="#338ced"/><path d="M6 15.5 9.5 11l3 2.5L16.5 7" fill="none" stroke="#0b0e0d" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>defter.</div>
<div class="left">
  <div class="kick">{W["year"]} yatırım getirim</div>
  <div class="big">{signed(W["ytd"])}</div>
  <div class="sub">S&amp;P 500'ü <b>{tr(beat, 1)} puan</b> geçtim.<br>Kendi ekstrelerimden, pandas ve SQL ile.</div>
</div>
<div class="card">
  <div class="t"><span>Portföy değeri<br><b>₺{tr(sm["value_try"])}</b></span><span style="text-align:right">Net yatırılan<br><b style="color:#a3afa8">₺{tr(sm["invested_try"])}</b></span></div>
  <svg width="{cw}" height="{ch}" viewBox="0 0 {cw} {ch}">
    <defs><linearGradient id="g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#338ced" stop-opacity=".35"/><stop offset="1" stop-color="#338ced" stop-opacity="0"/></linearGradient></defs>
    <path d="{line}L{cw},{ch}L0,{ch}Z" fill="url(#g)"/>
    <path d="{dash}" fill="none" stroke="#6f7a75" stroke-width="2" stroke-dasharray="6 6"/>
    <path d="{line}" fill="none" stroke="#338ced" stroke-width="3" stroke-linejoin="round"/>
  </svg>
  <div class="tiles">
    <div style="background:#338ced"><b>%{tr(I["wins"]["rate"])}</b><span>kârlı işlem</span></div>
    <div style="background:#e76624"><b>{W["top_symbol"]}</b><span>yılın hissesi</span></div>
    <div style="background:#00a888"><b>{len(S["events"])}</b><span>dünya olayı</span></div>
  </div>
</div>
<div class="url">alyboii.github.io/defter</div>
</body></html>"""


def main():
    S = json.loads(DATA.read_text())
    with tempfile.TemporaryDirectory() as tmp:
        html = Path(tmp) / "og.html"
        html.write_text(build_html(S))
        subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1",
                        "--window-size=1200,630", "--virtual-time-budget=6000", f"--screenshot={OUT}", html.as_uri()],
                       check=True, capture_output=True)
    print(f"-> {OUT} ({OUT.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
