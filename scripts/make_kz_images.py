"""Kâr/zarar sayfasının paylaşım görselleri.

    .venv/bin/python scripts/make_kz_images.py

Üretir:
    site/kar-zarar/og.png              1200x630  bağlantı önizlemesi (yorum analizi)
    paylasim/kar-zarar/1-yorumlar.png  1600x900  tweet görseli: kullanıcılar ne istiyor
    paylasim/kar-zarar/2-arac.png      sayfadaki araç, "Bu ay" görünümü
    paylasim/kar-zarar/3-basa-bas.png  ortalama maliyet - başa baş karşılaştırması
"""
from __future__ import annotations

import json
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "site"
SHARE = ROOT / "paylasim" / "kar-zarar"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
FONTS = ROOT / "video" / "assets" / "fonts"


def chrome(url: str, out: Path, w: int, h: int, scale: int = 2):
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars",
                    f"--force-device-scale-factor={scale}", f"--window-size={w},{h}",
                    "--virtual-time-budget=4000", f"--screenshot={out}", url],
                   check=True, capture_output=True)


def card_html(R: dict, w: int, h: int) -> str:
    cats = R["cats"]
    mx = max(c["n"] for c in cats)
    k = w / 1200
    bars = "".join(f"""
      <div class="b{' top' if i == 0 else ''}"><span>{c['name']}</span><i><u style="width:{c['n'] / mx * 100:.1f}%"></u></i><b>{c['n']}</b></div>"""
                   for i, c in enumerate(cats))
    font = lambda wt: f"url({(FONTS / f'geist-latin-{wt}-normal.woff2').as_uri()}), url({(FONTS / f'geist-latin-ext-{wt}-normal.woff2').as_uri()})"
    return f"""<!doctype html><meta charset="utf-8"><style>
@font-face {{ font-family: G; font-weight: 500; src: {font(500)}; }}
@font-face {{ font-family: G; font-weight: 600; src: {font(600)}; }}
@font-face {{ font-family: G; font-weight: 700; src: {font(700)}; }}
@font-face {{ font-family: B; font-weight: 800; src: url({(FONTS / 'bricolage-grotesque-latin-800-normal.woff2').as_uri()}), url({(FONTS / 'bricolage-grotesque-latin-ext-800-normal.woff2').as_uri()}); }}
* {{ margin: 0; box-sizing: border-box; }}
html, body {{ width: {w}px; height: {h}px; background: #0b0e0d; color: #e9efec; font-family: G, sans-serif; overflow: hidden; }}
.wrap {{ position: absolute; inset: {56 * k}px {64 * k}px; display: grid; grid-template-columns: 1fr 1.15fr; gap: {56 * k}px; align-items: center; }}
.kick {{ color: #338ced; font-weight: 600; font-size: {19 * k}px; margin-bottom: {18 * k}px; }}
h1 {{ font: 800 {58 * k}px/1.0 B, G, sans-serif; letter-spacing: -0.03em; }}
p {{ color: #a3afa8; font-size: {20 * k}px; line-height: 1.45; margin-top: {20 * k}px; }}
p b {{ color: #e9efec; }}
.bars {{ display: grid; gap: {13 * k}px; }}
.b {{ display: grid; grid-template-columns: {250 * k}px 1fr {34 * k}px; align-items: center; gap: {14 * k}px; font-size: {16 * k}px; color: #a3afa8; }}
.b i {{ height: {14 * k}px; background: #19201d; border-radius: 4px; overflow: hidden; display: block; }}
.b u {{ display: block; height: 100%; background: #56625c; border-radius: 4px; }}
.b b {{ text-align: right; color: #e9efec; font-weight: 600; font-variant-numeric: tabular-nums; }}
.b.top {{ color: #e9efec; font-weight: 600; font-size: {17 * k}px; }}
.b.top u {{ background: #338ced; }}
.b.top b {{ color: #338ced; }}
.src {{ color: #7d8a83; font-size: {14 * k}px; margin-top: {6 * k}px; }}
</style>
<div class="wrap">
  <div>
    <div class="kick">Midas · {R['total']} App Store yorumu</div>
    <h1>Kullanıcılar en çok ne istiyor?</h1>
    <p>Bir özellik isteyen yorumları tek tek okudum. Birinci sırada <b>doğru ve ayrıntılı kâr/zarar</b> var. Kendi işlem verimle yaptım.</p>
  </div>
  <div class="bars">{bars}
    <div class="src">Özellik isteyen yorum sayısı · {R['period']}</div>
  </div>
</div>"""


def free_port() -> int:
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p


def crop(src: Path, out: Path, y0: int, y1: int, w: int = 1440, scale: int = 2, pad: int = 40):
    """Tam sayfa görüntüsünden bir dikey bölümü kesip kenarlara boşluk bırakır."""
    top = max(0, y0 - pad) * scale
    hh = (y1 - y0 + 2 * pad) * scale
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-vf",
                    f"crop={(w - 2 * 120) * scale}:{hh}:{120 * scale}:{top}", str(out)], check=True)


def main():
    R = json.loads((SITE / "data" / "reviews.json").read_text())
    SHARE.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        td = Path(td)
        for (w, h, out) in [(1200, 630, SITE / "kar-zarar" / "og.png"), (1600, 900, SHARE / "1-yorumlar.png")]:
            f = td / f"card-{w}.html"
            f.write_text(card_html(R, w, h))
            chrome(f.as_uri(), out, w, h, scale=1 if out.name == "og.png" else 2)
            print("yazıldı:", out.relative_to(ROOT))

        # sayfanın kendisi: yerel bir sunucudan tam sayfa görüntü, sonra bölümleri kes
        port = free_port()
        srv = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--directory", str(SITE)],
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            time.sleep(0.8)
            full = td / "full.png"
            chrome(f"http://127.0.0.1:{port}/kar-zarar/?r=month", full, 1440, 2400)
        finally:
            srv.terminate()
        # bölüm sınırları (1440 genişlikte, ?r=month): araç 868-1412, karşılaştırma 1484-1886
        crop(full, SHARE / "2-arac.png", 868, 1412)
        crop(full, SHARE / "3-basa-bas.png", 1484, 1886)
        print("yazıldı:", (SHARE / "2-arac.png").relative_to(ROOT), (SHARE / "3-basa-bas.png").relative_to(ROOT))


if __name__ == "__main__":
    main()
