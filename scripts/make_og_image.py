"""Twitter/Open Graph önizleme görseli: site/og.png (1200x630), Wrapped tarzı yıl özeti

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


AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"]


def build_html(S: dict) -> str:
    """Wrapped paylaşım kartı tarzında yıl özeti. Sol alt boş: X sayfa başlığını oraya yazıyor."""
    W = S["wrapped"]
    beat = W["ytd"] - W["sp_ytd"]
    vs = W.get("vs")
    times = f"×{tr(vs[1]['avg'] / vs[0]['avg'], 1)}" if vs else f"{W['active_days']}"
    times_l = "ortalama emrim büyüdü" if vs else "aktif gün"
    vol = vs[1]["volume"] if vs else W["volume_try"]
    hero = [("#338ced", f"{W['trades']}", "işlem"), ("#e76624", W["top_symbol"], "yılın hissesi")]
    small = [
        ("#00a888", AYLAR[W["best_month"]["m"] - 1], f"en iyi ay, {signed(W['best_month']['pct'])}"),
        ("#d9960a", W["night"]["dt"][-5:], f"en geç emrim, {W['night']['symbol']}"),
        ("#e9efec", times, times_l),
        ("#338ced", f"₺{tr(vol / 1000)} bin", "işlem hacmi"),
    ]
    tile = lambda c, v, l: f'<div style="background:{c}"><b>{v}</b><span>{l}</span></div>'
    hero_html = "".join(tile(*t) for t in hero)
    small_html = "".join(tile(*t) for t in small)
    return f"""<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Bricolage+Grotesque:opsz,wght@12..96,700;12..96,800&display=block" rel="stylesheet">
<style>
* {{ box-sizing: border-box; margin: 0; }}
html, body {{ width: 1200px; height: 630px; background: #0b0e0d; overflow: hidden; }}
body {{ font-family: Geist, sans-serif; color: #e9efec; position: relative; font-feature-settings: "tnum" 1; }}
.shapes i {{ position: absolute; display: block; }}
.brand {{ position: absolute; left: 60px; top: 52px; display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 24px; }}
.left {{ position: absolute; left: 60px; top: 150px; width: 470px; }}
.year {{ font: 800 30px/1 "Bricolage Grotesque", sans-serif; color: #a3afa8; letter-spacing: -0.01em; }}
h1 {{ font: 800 76px/.95 "Bricolage Grotesque", sans-serif; letter-spacing: -0.04em; margin: 10px 0 26px; }}
.big {{ font: 800 112px/.9 "Bricolage Grotesque", sans-serif; letter-spacing: -0.05em; color: #2fbf4a; }}
.sub {{ font-size: 23px; line-height: 1.35; color: #a3afa8; font-weight: 500; margin-top: 14px; }}
.sub b {{ color: #e9efec; font-weight: 700; }}
.panel {{ position: absolute; right: 52px; top: 44px; width: 590px; height: 542px; border-radius: 30px; background: #121614; border: 1px solid #27302c; padding: 22px 22px 22px; }}
.prog {{ display: flex; gap: 5px; margin-bottom: 18px; }}
.prog i {{ flex: 1; height: 4px; border-radius: 2px; background: #e9efec; }}
.prog i.off {{ background: #27302c; }}
.hero, .small {{ display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }}
.hero {{ height: 262px; margin-bottom: 12px; }}
.small {{ height: 196px; }}
.hero div, .small div {{ border-radius: 20px; color: #0b0e0d; display: flex; flex-direction: column; justify-content: space-between; position: relative; overflow: hidden; }}
.hero div {{ padding: 20px 22px 18px; }}
.small div {{ padding: 12px 16px 12px; border-radius: 16px; }}
.hero div::after {{ content: ""; position: absolute; width: 190px; height: 190px; right: -70px; top: -80px; border-radius: 50%; border: 22px solid rgb(255 255 255 / .16); }}
.hero b {{ font: 800 104px/.9 "Bricolage Grotesque", sans-serif; letter-spacing: -0.05em; position: relative; z-index: 1; }}
.hero span {{ font-size: 22px; font-weight: 700; opacity: .8; }}
.small b {{ font: 800 36px/1 "Bricolage Grotesque", sans-serif; letter-spacing: -0.03em; }}
.small span {{ font-size: 15px; font-weight: 600; opacity: .75; }}
.url {{ position: absolute; right: 52px; top: 8px; font-size: 15px; color: #7d8a83; }}
</style></head><body>
<div class="shapes" aria-hidden="true">
  <i style="left:-70px;bottom:-90px;width:230px;height:230px;border-radius:50%;background:#338ced;opacity:.12"></i>
</div>
<div class="brand"><svg width="30" height="30" viewBox="0 0 22 22"><rect x="1" y="1" width="20" height="20" rx="6" fill="#338ced"/><path d="M6 15.5 9.5 11l3 2.5L16.5 7" fill="none" stroke="#0b0e0d" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>defter.</div>
<div class="left">
  <div class="year">{W["year"]}</div>
  <h1>Midas<br>Recap'im</h1>
  <div class="big">{signed(W["ytd"])}</div>
  <div class="sub">yıllık getiri. S&amp;P 500'ü <b>{tr(beat, 1)} puan</b> geçtim.</div>
</div>
<div class="panel">
  <div class="prog">{'<i></i>' * 7}{'<i class="off"></i>' * 3}</div>
  <div class="hero">{hero_html}</div>
  <div class="small">{small_html}</div>
</div>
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
