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
