# KAPS — Deep Orbit

Bu geliştirme dalında Oyun Merkezi üzerinden Deep Orbit açılır. Doğrudan yol `/oyunlar?oyun=deeporbit` adresidir. Oda oluşturup Antrenman ile üç bot ekleyebilir veya oda kodunu paylaşabilirsin.

WASD, yön tuşları veya dokunmatik çubuk ile ilerle. M haritayı açar. Sarı işaretli terminalin yanında E ile görev başlatılır. R yakınındaki olayı bildirir. Toplantı için merkezdeki SOS noktasına git.

## Tarayıcı denemesi

Chromium'da gerçek çizim ve arayüz modülleri, yerel simülasyon ve taklit bağlantıyla çalıştırıldı. Görev ekranlarına geçmek için testte karakterin konumu ayarlandı.

| Helios Ark · 1280 × 720 | Vesper Outpost · 390 × 844 |
| --- | --- |
| ![Helios](screen1280.webp) | ![Vesper](screen390.webp) |
| ![Sinyal](task1280.webp) | ![Depo](task390.webp) |

## Doğrulama kapsamı

`node --test tests/orbit.test.js` ile yedi test çalışır. Bağlantı testi EventEmitter kullanır. İstemci ve sunucu modülleri esbuild ile ayrı derlendi. 15 sabit karakterle 2.000 simülasyon adımı ve her iki adımda bir oyuncu başına JSON üretimi, adım başına yaklaşık 0,10 ms ve ileti başına 1,55 kB verdi. Ağ trafiği ve tarayıcı çizim süresi ölçüme dahil değildir.

Tam uygulama derlemesi, tip denetimi, iki gerçek hesapla davet, yeniden bağlanma ve mobil PWA henüz doğrulanmadı. Sunucu odaları bellekte tutar. Yeniden başlatma maçları sonlandırır. Görevler yedi temel etkileşim biçimini paylaşır. Karakter özelleştirmesi tulum rengiyle sınırlıdır. Bazı gelişmiş ayarlar, kapsamlı eğitim, sesler, ara sahneler ve davet durumlarının takibi henüz tamamlanmadı.
