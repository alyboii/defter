# Kâr/zarar, nihayet doğru — kısa tasarım

## Neden
Midas'ın App Store'daki son 482 yorumunda komisyon dışında en sık istenen şey, doğru ve ayrıntılı
kâr/zarar görünümü (~33 yorum): satıp yeniden alınca eski zararın maliyetten düşmesi, kârla
"zararın azalması"nın karışması, aylık / yılbaşından beri / özel tarih aralığının olmaması, reel getiri.
Defter bu sorunun motorunu zaten içeriyor (işlem işlem yeniden kurulan, ekstreyle eşleşen portföy).
Amaç: Twitter'da "kullanıcıların en çok istediğini analiz ettim → kendi verimle yaptım" demek.

## Hedefler
- Hisse bazında, seçilen tarih aralığında kâr/zarar: Bu ay · Yılbaşından beri · 2025 · Tümü · Özel aralık.
- Her hissenin **ömür boyu sonucu** ve **başa baş fiyatı**: geçmişte gerçekleşen kâr/zarar dahil
  (satıp yeniden alınca zarar kaybolmaz). Midas'ın ortalama maliyetiyle yan yana.
- Değişimi doğru etiketlemek: "kâr ettim" ile "zararım azaldı" ayrı.
- Para birimi: TL ve hissenin kendi para birimi (USD). Reel getiri yalnızca tam yıl / yılbaşından beri
  seçeneklerinde (aylık TÜFE verimiz yok).
- Yanında yorum analizi: hangi istek kaç yorumda geçiyor, grafik + PNG (tweet için).

## Hedef dışı
- Kişisel veri, ekstre yükleme, gerçek Midas arayüzünü taklit etme.

## Yaklaşım (benim kararım)
Aralık kârı = (dönem sonu değer − dönem başı değer) + dönemdeki satışlar + temettüler − dönemdeki alışlar.
Maliyet yönteminden bağımsız ve aralık toplanabilir. Python günlük seriyi (hisse başına değer ve kümülatif
nakit akışı, kendi para birimi + TL) üretir; tarayıcı her aralığı bu iki sayının farkıyla hesaplar.
Sayfa: `site/kar-zarar/`, mevcut stil ve veri hattı.
