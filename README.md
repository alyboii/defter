# defter.

Kendi aracı kurum ekstrelerimden (BIST + ABD, Ocak 2024 – Aralık 2026) kurduğum bir portföy analizi:
PDF'ten SQL'e veri hattı, pandas ve SQL ile analiz, ve sonuçları anlatan etkileşimli bir pano.

**Canlı site:** https://alyboii.github.io/defter/

## Öne çıkanlar

| Soru | Cevap |
|---|---|
| Her yatırdığım lirayı o gün S&P 500'e koysaydım? | ₺173.307 olurdu. Portföyüm ₺178.251: endeksi ₺4.944 geçti. |
| 2026 getirim? | +%31,4 (zaman ağırlıklı). Aynı dönemde S&P 500, TL bazında +%26,5. |
| Kazananları mı tutuyorum, kaybedenleri mi? | 19 kapanan işlemin 16'sı kârlı. Kazananlar medyan 359 gün, kaybedenler 12 gün tutuldu. |
| TL kârı gerçek mi? | TL ile +%23,5, dolar ile +%7,9. Kârın büyük kısmı kurdan. |
| Komisyon ne kadar yiyor? | $100 altı emirlerde ortalama %4,0, büyük emirlerde %0,67. |
| Dünya olaylarında ne oldu? | 23 olay (savaş, Fed, Japonya Merkez Bankası, seçim, tarifeler) için 5 gün önce / 10 gün sonra karşılaştırması. |

## Veri hattı

```
data/raw/*.pdf ─► scripts/parse_statements.py ─► data/processed/*.csv + midas.db
 (repoda yok)                                     (kişisel veri yok)
                                                       │
     Yahoo Finance fiyatları ─► src/midas_analytics ◄──┘
                                       │
              notebooks/*.ipynb ◄──────┼──────► scripts/export_site_data.py ─► site/data/site.json ─► site/
```

**Doğrulama:** Ayrıştırılan hareketlerden yeniden kurulan bakiye ekstreyle tutuyor
(toplam ₺178.251,10, ekstre ₺178.251,12; ABD nakit $2.536,27, ekstre $2.536,25). İşlem hacimleri birebir aynı.

## Tablolar (`data/processed/midas.db`)

| Tablo | İçerik |
|---|---|
| `trades` | Tüm emirler. `status`: filled / cancelled / expired / partially_filled. `net_cash_flow` komisyon dahil nakit etkisi |
| `cash_movements` | Para yatırma/çekme, döviz alım-satım (`usdtry_rate`), nema, stopaj |
| `dividends` | Temettüler (brüt, stopaj, net) |
| `transfers` | Hisse virmanları |
| `holdings_us` | Ekstre tarihindeki ABD pozisyonları |

## Yöntem

- **Günlük portföy:** Pozisyonlar işlem geçmişinden günlük olarak yeniden kuruldu, Yahoo Finance kapanışlarıyla değerlendi (bölünmeler geri alınarak, işlem anındaki fiyatlarla).
- **Getiri:** Zaman ağırlıklı getiri (TWR). Para giriş-çıkışları getiriyi şişirmesin diye ayıklanır.
- **Kâr/zarar:** FIFO, komisyonlar dahil.
- **Olay çalışması:** Her olay için olaydan 5 işlem günü öncesinden 10 işlem günü sonrasına değişim. Olay listesi `data/reference/events.csv`.
- **Gerçek getiri:** Yıllık TWR, TÜİK TÜFE'nin yılbaşından son açıklanan aya kümülatif artışıyla arındırıldı: (1 + getiri) / (1 + enflasyon) − 1. Dolar bazında getiri, günlük getirinin USD/TRY değişimiyle düzeltilmesiyle hesaplandı. Enflasyon rakamları `scripts/export_site_data.py` içinde (`CPI_TR`).
- **"Aynı parayla" karşılaştırması:** Her nakit girişi aynı gün, aynı tutarla endekse yatırılmış gibi simüle edildi.

## Çalıştırma

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt && .venv/bin/pip install -e .
.venv/bin/python scripts/parse_statements.py data/raw/*.pdf   # kendi ekstrelerinle
.venv/bin/python scripts/export_site_data.py                  # site/data/site.json
.venv/bin/python scripts/export_method_data.py                # site/data/ekstre.json + defter.db (ham PDF gerekir)
.venv/bin/python scripts/make_og_image.py                     # site/og.png (Twitter önizlemesi)
.venv/bin/python scripts/export_pnl.py                        # site/data/pnl.json (Kâr/zarar sayfası)
.venv/bin/python scripts/make_kz_images.py                    # kar-zarar/og.png ve paylaşım görselleri
.venv/bin/python -m http.server 8000 --directory site         # http://localhost:8000
```

Notebook'lar DataSpell için hazır: yorumlayıcı `.venv`, kernel `Python (Midas)`, veritabanı bağlantısı `midas.db`.

| Notebook | İçerik |
|---|---|
| `01_midas_wrapped.ipynb` | Yıl özeti (`YEAR` değişkeni ile) |
| `02_portfolio_and_events.ipynb` | Günlük portföy, piyasayla kıyas, olay çalışması |
| `03_sql_playground.ipynb` | `%%sql` hücreleriyle SQLite sorguları |
| `04_sandbox.ipynb` | Serbest çalışma alanı |

## Site

Derleme adımı olmayan statik bir site: `site/index.html`, `site/assets/style.css` ve
`site/assets/js/` altında bölüm başına bir ES modülü (`overview`, `insights`, `wrapped`, `events`, `method`).
Yöntem bölümünde iki etkileşimli parça var: three.js ile çizilen 3D ekstre (`paper3d.js`; bir satıra basınca ham satır, ayrıştırılmış sütunlar ve grafikteki yeri görünür) ve tarayıcıda çalışan SQL kutusu ([sql.js](https://github.com/sql-js/sql.js), `site/vendor/` altında; veri yalnızca işlemler ve günlük portföy değeri).
`site/hikaye/` kaydırmayla ilerleyen ayrı bir hikâye sayfası: portföy gün gün çizilirken arkada dünya olayları akıyor; three.js ile çizilen 3D küre her olayın yerine dönüp oradan İstanbul'a ışık yayı çiziyor (kıta verisi: Natural Earth, world-atlas). Olay fotoğrafları Wikimedia Commons'tan, sitede her birinin sahibi ve lisansı yazıyor; liste `site/data/photos.json`.
Tüm rakamlar tek bir JSON'dan (`site/data/site.json`) okunur. GitHub Pages'e
`.github/workflows/pages.yml` ile yayınlanır.

## Gizlilik

Ham PDF'ler repoda yok. Ad, TCKN, adres ve hesap numaraları ayrıştırma sırasında atıldı;
banka hesapları `ZIRAAT_1` gibi takma adlarla tutuluyor.

---

Kişisel bir veri projesi. Yatırım tavsiyesi değildir. Midas ile resmi bir bağı yoktur.
