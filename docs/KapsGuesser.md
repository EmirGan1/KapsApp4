# KapsGuesser

KapsApp oyunlar sayfasındaki KapsGuesser kartı veya /oyunlar?oyun=kapsguesser adresi kullanılır.

## Kurulum

1. Mapillary Developers panelindeki uygulamanın yalnızca READ yetkili **Client Access Token** değerini sunucunun .env dosyasındaki MAPILLARY_CLIENT_TOKEN değişkenine ekleyin. Bu değer oyun sırasında tarayıcıya iletilir. Client Secret ya da kişisel OAuth anahtarı kullanmayın.
2. npm ci ve npm run build çalıştırın. Mevcut Node sürecini güncel ortam değişkenleriyle yeniden başlatın.
3. İki ayrı KapsApp hesabıyla özel oda kurun, daveti açın, panoramanın yüklenmesini ve iki tahmin sonrasında puan tablosunu doğrulayın.

Oda durumu tek Node sürecinde bellekte yaşar. Yeniden başlatma açık maçları sonlandırır. Lig ve konum geçmişi mevcut veritabanındaki guesser_stats tablosunda kalır. Birden fazla sunucu süreci için paylaşımlı oda deposu gerekir.

## Konumlar ve kurallar

guesserAtlas.json Mapillary Graph API üzerinden seçilmiş başlangıçları içerir. Satırlar bölge, arama merkezi ve görüntü kimliği / boylam / enlem üçlülerinden oluşur. Aynı çekim dizisinde yaklaşık 3–36 metre uzaklıkta en az iki kare bulunan panoramalar seçildi. Bu ölçüt sokak bağlantısı için bir ön kontroldür. Kaynak görüntüler kaldırılabilir. Fotoğraflar repoda tutulmaz. Kaynak ve katkıcı bilgileri MapillaryJS görüntüleyicisinde, harita atfı Leaflet üzerinde kalmalıdır.

Konum seçimi sunucuda node:crypto randomInt ile yapılır. Bir maçta aynı görüntü iki kez seçilmez. Son konumlar hesap başına saklanır. Geçmiş filtresi havuz daraldığında önceki turu dışarıda tutarak gevşer. Her oyuncunun hedefi başlangıç noktasıdır. Tur puanı en yakın tam sayıya yuvarlanan 5000 × exp(−km/1500) değeridir.

Dereceli özel odalarda 5 tur, 90 saniye ve serbest hareket kullanılır. Başlangıç Elo puanı 1000, K değeri 32. Rakiplere karşı puan farkları ortalanır. İstemciye gerekli Mapillary kimliği iletildiğinden harici sorgulara karşı hile koruması garanti edilmez.

Test komutu: node --import tsx --test tests/guesser.test.ts

## Sokakta ilerleme

Yerdeki oklar ve W/S kameranın baktığı yönü esas alır. Üstteki sağ ve sol oklar çekim sırasını takip eder. Sokağa dokunmak görüntüdeki yatay konuma göre yön seçer. Sürükleme ve iki parmakla yakınlaştırma adım atmaz. Tahmin haritası sadece işaretleme içindir.

Adımlar yaklaşık 5, 30 veya 60 metre hedefler. Yakındaki karelerin koordinatları geldiyse aynı çekim dizisinde hedefe en yakın görüntü seçilir. Kavşaklarda başka bir dizinin bağlantı karesine geçilebilir. Koordinatlar gelmeden önce 1, 5 veya 10 karelik yedek seçim uygulanır. Harici görüntülerin hızı ve kapsama alanı değişebilir.

## Regresyon kontrolleri

- Node 22 veya üzeri ile `node --import tsx --test tests/guesser.test.ts tests/guesser.simulation.test.ts` çalıştırın. Simülasyon yerel HTTP sunucusu, geçici veritabanı ve sanal saat kullanır. Gerçek harici görüntü isteği yapmaz.
- Üretim derlemesinden sonra Chromium ile `node tests/guesser.browser.mjs` çalıştırın. Gerekiyorsa CHROMIUM_PATH tanımlayın. Tarayıcı testi dört ekran boyutunda sokak hareketi, sabit mod, harita ve sonuç ekranını denetler. Harici servisler taklit edilir.

## Açık odalar ve harita

Çok oyunculu ve dereceli maçlarda varsayılan oda özeldir. Herkese açık seçildiğinde oturum açmış oyuncular davet kodu girmeden katılabilir. Oyun ekranındaki liste altı saniyede bir yenilenir. Maç başladığında, kapasite dolduğunda veya kurucudan 45 saniye haber alınmadığında oda listeden kalkar.

Tahmin ve sonuç haritaları OpenFreeMap vektör verilerini MapLibre ile gösterir. Etiketlerde İngilizce ad, yoksa Latin harfli ad kullanılır. Tarayıcıda WebGL ve tiles.openfreemap.org erişimi gerekir.
