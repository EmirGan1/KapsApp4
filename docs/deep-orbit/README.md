# KAPS — Deep Orbit

KapsApp Oyun Merkezi üzerinden Deep Orbit’i aç. Doğrudan yol `/oyunlar?oyun=deeporbit`. Hızlı oyna açık bir lobiye girer, yer yoksa yeni açık oda oluşturur. Botlarla oyna üç botla antrenman başlatır.

![Chromium denemelerinden 17 ekran](controls.webp)

## Kontroller

WASD, yön tuşları veya dokunmatik çubuk ile hareket et. Hangarda E ile dolabı veya uçuş konsolunu aç. Kod düğmesi davet bağlantısını kopyalar. Arkadaşlar düğmesi çevrimiçi KapsApp arkadaşlarına davet gönderir. Davet 60 saniye içinde yanıtlanır. Oda bağlantısı ayrı olarak paylaşılabilir.

M haritayı açar. Sarı işaretli bölgedeki terminale yaklaş ve E ile görev başlat. İki aşamalı görevde birinci adımı bitirince aynı konsolu yeniden aç. Kapatılan görevin ilerlemesi aynı maçta korunur. Sızmacının sahte görevleri ekip sayacını artırmaz. Yakındaki olayı R ile bildir. Toplantı için merkezdeki SOS noktasına yaklaş. İletişim kesilince önce iletişim arızasını gider.

## İçerik

30 görev noktasında 22 farklı etkileşim bulunur. Dalga eşleme, sürgü ayarı, bağlı dişliler, anahtarlar, sıralı seçim, kasa takası, farklı öğe bulma, kod girişi, basınç dengeleme, kablo eşleme, hafıza çiftleri, komşu hücreleri değiştirme, koşullu seçim, ağırlık toplama, kayar bulmaca, ikili kod, yol çizme, pompa, zamanlı kilit, yön çevirme, sıvı aktarımı ve basılı tutma.

Klasik, Hızlı Oyun, Rekabetçi ve Arkadaşlarla Eğlence hazır ayarları elle değiştirilebilir. Maç anons dili sonuç ve toplantı mesajlarını etkiler. Arayüz Türkçedir. Geçit süresini sıfıra getirmek geçitleri kapatır. Bölgeye özgü kriz seçilince Helios’ta reaktör, Vesper’da oksijen krizi kullanılabilir.

İstemci Canvas 2D kullanır. Sunucu maçları bellekte 20 Hz hızında simüle eder ve saniyede 10 kez oyuncuya özel durum gönderir. Kısa kopmalarda 45 saniye yeniden bağlanma süresi vardır. Sunucu yeniden başlarsa maçlar kaybolur.

## Doğrulama

`node --test tests/orbit.test.js` ile 10 test çalıştırıldı. Her görev noktası sekiz farklı başlangıç değeriyle çözüldü. Davet ve yeniden bağlanma testlerinde olay iletimini EventEmitter, arkadaş sorgularını örnek veriler temsil etti. Chromium denemelerinde oyun modülleri yerel simülasyona bağlandı. Görsel kontroller için konumlar, roller, arıza ve oylama durumları ayarlandı. 390 × 844 dokunmatik denemesinde Hızlı Oyun, Vesper, depo görevi, pas oyu ve aynı odada ikinci maç kontrol edildi.

15 sabit karakterle 2.000 simülasyon adımı ve her iki adımda oyuncu başına JSON üretimi yaklaşık 0,30 ms/adım ve 2,39 kB/ileti verdi. Ölçüm ağ ve çizim maliyetini kapsamaz.

İstemci ve sunucu modülleri esbuild ile ayrı derlendi. Tam uygulama derlemesi, proje genelindeki TypeScript denetimi, gerçek hesaplar arasında davet ve cihazda PWA doğrulanmadı.
