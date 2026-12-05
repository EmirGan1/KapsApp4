# KapsCraft Minecraft yönetim paneli

Emirgan Panel → **MC Sunucu**. Yalnızca doğrulanmış `emirgan` ve `ROOT` hesapları erişebilir. Normal uygulama yöneticisi yetkisi tek başına yeterli değildir. Kullanıcı adı başlığına güvenilmez; mevcut oturum doğrulaması kullanılır.

## VDS kurulumu

Bu modül Minecraft ile aynı Linux makinesinde çalışan KapsApp içindir. SSH bilgisi veya uzak sunucu ajanı kullanmaz. Varsayılanlar:

| Değişken            | Varsayılan                                              | Açıklama                                                                        |
| ------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `MC_SERVER_DIR`     | `/opt/minecraft`                                        | Gerçek Minecraft klasörü; sembolik bağlantı olamaz                              |
| `MC_SERVICE`        | `minecraft.service`                                     | systemd servis adı                                                              |
| `MC_PANEL_DATA_DIR` | `data/minecraft-panel` (KapsApp çalışma dizini altında) | Kalıcı yedek, otomasyon ve işlem kayıtları; Minecraft klasörünün dışında olmalı |
| `MC_PUBLIC_ADDRESS` | boş                                                     | Oyunculara gösterilecek mevcut IP veya DNS adı, gerekirse portuyla              |
| `MC_RCON_PASSWORD`  | `server.properties` içindeki parola                     | İsteğe bağlı ortam değişkeni; Minecraft tarafındaki parolayla aynı olmalı       |

1. Sunucuyu durdur ve tamamen kapanmasını bekle: `systemctl stop minecraft.service`.
2. `/opt/minecraft/server.properties` içindeki ilgili satırları güncelle (aynı anahtarı tekrar ekleme):

```properties
enable-rcon=true
rcon.port=25575
rcon.password=UZUN_BENZERSIZ_PAROLAYLA_DEGISTIR
broadcast-rcon-to-ops=false
```

3. **25575/TCP dışarıya açık olmamalı.** Panel `127.0.0.1` adresine bağlanır. Minecraft RCON sürüme göre tüm arayüzlerde dinleyebilir. Mevcut güvenlik duvarında ve sağlayıcı güvenlik grubunda bu portu dış erişime kapat; eski allow kurallarını da kontrol et. Bu adımı atlama. Sunucunun oyuncu portu (genelde 25565) ayrı kalır.
4. KapsApp ortamına `MC_PUBLIC_ADDRESS` ekle. Minecraft klasörü dışındaki kalıcı ve yedek için yeterli alanı olan bir konumu `MC_PANEL_DATA_DIR` olarak kullan. Bu klasör Nginx veya Express statik dosya servisine dahil edilmemeli.
5. `systemctl start minecraft.service` çalıştır.
6. KapsApp değişikliklerini yayınla:

```sh
npm ci
npm run lint
npm run test:minecraft
npm run build
pm2 restart kapsapp-production --update-env
```

Yeni ortam değişkenlerini mevcut PM2 ecosystem dosyasının production env bölümüne ekleyebilir veya mevcut deployment yöntemini kullanabilirsin. Parolaları git'e ekleme.

Panel → Bağlantı bölümündeki dört kontrol hazır olmalı. Çevrim dışı sunucuda son RCON kontrolünün beklemesi normaldir. Konsol ve oyuncu komutları yalnızca sunucu çalışırken kullanılabilir.

## İşletim sistemi izinleri

Panelin çalıştığı KapsApp kullanıcısı:

- Minecraft klasörünü ve alt dosyalarını okuyup güncelleyebilmeli.
- Minecraft klasörünün **üst dizininde** geri yükleme için klasör oluşturup yeniden adlandırabilmeli. Bu yetkiyi vermek istemiyorsan geri yüklemeyi VDS üzerinde elle yap; panelin diğer işlevleri kullanılabilir.
- Panel veri klasörünü oluşturup yazabilmeli.
- Etkileşimli parola olmadan yalnızca `minecraft.service` için başlatma, durdurma ve yeniden başlatma yapabilmeli.
- `systemctl`, GNU `tar` ve `du` komutlarını PATH üzerinden kullanabilmeli.

Kod shell kullanmaz; `execFile` ile sabit komut ve bağımsız argümanlar gönderir. Servis adı ortamdan alınır ve doğrulanır. Sunucu sistemiyle aynı kullanıcı veya mevcut servis için sınırlı bir polkit kuralı kullan. Bütün KapsApp sürecine sınırsız sudo verme. `systemctl --no-ask-password --no-block start minecraft.service` komutunu KapsApp kullanıcısıyla test et. Yetki verilmemişse panel hata gösterir, işlem başarılıymış gibi davranmaz.

Tek PM2 instance kullanılır. İşlem kilidi ve otomasyon zamanlayıcısı süreç içindedir; birden fazla KapsApp worker'ı aynı Minecraft klasörünü yönetmemeli. PM2 cluster / birden fazla replica gerekiyorsa yönetim modülünü tek worker'a ayırmadan bu özelliği etkinleştirme.

## Kapsam

- Canlı systemd durumu, servis belleği ve oyuncu sayısı; 5 saniyede bir yenileme.
- Başlat / durdur / yeniden başlat, geçiş durumlarının izlenmesi.
- `latest.log` son 300 satırı, arama, otomatik kaydırma; 4 saniyede bir yenileme.
- Minecraft RCON komutları ve gerçek komut yanıtları. RCON, TCP parçalanmasını ve birden fazla yanıt paketini işler, bağlantı zaman aşımı uygular.
- Beyaz liste, bilinen oyuncular, operatör ve ban listeleri; kick, ban, pardon, op, deop, whitelist ekle/çıkar.
- Dünya klasörleri ve boyutları; zaman, hava, zorluk ve yaygın oyun kuralları; seed / datapack listesi sorgulama. Komut desteği Minecraft sürümüne bağlıdır; sunucunun cevabı gösterilir.
- 17 sunucu ayarı; sınırlar, aç/kapat ve seçenek doğrulaması. RCON parolası, ağ portları ve güvenlik ayarları API'ye verilmez.
- Bukkit, Spigot ve Paper YAML dosyalarında 256 KB sınırıyla düzenleme. YAML semantiği doğrulanmaz; çalıştırmadan önce sunucu sürümünün şemasını kontrol et. Dosya yolları izin listesiyle sınırlı, sembolik bağlantılar reddedilir.
- Yüklü `.jar` eklentilerini listeleme ve etkinleştirme/devre dışı bırakma. Dosya yükleme, internetten JAR indirme veya sürüm kurma yoktur; bunlar VDS üzerinde yapılır.
- Tam kapalı sunucu yedeği, indirme ve geri yükleme. İşlemler arka planda yürür ve panelde sonucu görünür.
- Her gün İstanbul saatine göre bir yedekleme veya yeniden başlatma görevi. Yedekleme yalnızca kapalı sunucuda çalışır; sunucu açıkken hata kaydedilir. Zamanlayıcı oyuncuları sessizce atmaz. Yeniden başlatma görevi açıkça seçilirse oyuncuları ayırır. KapsApp kapalıyken kaçırılan görevler sonradan çalıştırılmaz.
- Son 100 kalıcı işlem kaydı. Konsol komutunun yalnızca ilk kelimesi kaydedilir; tam komut veya parola kayda yazılmaz.

## Veri koruma ve geri yükleme

Ayar ve dosya değişiklikleri sunucu kapalıyken yapılır. SHA-256 revizyonu ile eski editörün yeni değişikliği ezmesi engellenir. Önceki dosya `.panel.bak` olarak saklanır. Bu dosyalar da parola içerebilir ve web üzerinden servis edilmemelidir.

Yedekler `MC_PANEL_DATA_DIR/backups` altında `.tar.gz` olarak tutulur. Loglar, cache ve `.git` hariç tüm sunucu klasörü alınır. Yedekler parolalar ve IP gibi özel bilgiler içerebilir; API yalnızca yetkili hesaplara indirme sağlar. Büyük yedek indirmeleri tarayıcı belleğini kullanır. Çok büyük sunucularda dosyaları VDS üzerinden taşı.

Geri yüklemede:

1. Sunucu tamamen kapalı olmalı.
2. Seçilen dosya yalnızca panelin oluşturduğu isim düzenine uyan yerel yedek olabilir; dışarıdan arşiv yüklenemez.
3. Arşiv üye yolları doğrulanır.
4. Mevcut sunucunun yeni tam güvenlik yedeği alınır.
5. Arşiv yan klasöre açılır ve klasörler değiştirilir. Eski klasör ayrıca `<MC_SERVER_DIR>.previous-<id>` olarak korunur. Yeni duruma ait fazla dosyalar geri yüklenen dünyaya sızmaz.
6. Sunucu kendiliğinden başlatılmaz. Panelden başlatıp konsolu kontrol et.

Eski yedekler ve `.previous-*` klasörler otomatik silinmez. Disk alanını izle; doğruladıktan sonra VDS'den kaldır. Klasör değişimi sırasında Minecraft'ı panel dışından başlatma. `MC_SERVER_DIR` ayrı bir mount noktasıysa klasör yeniden adlandırma çalışmayabilir; bu kurulumda geri yüklemeyi elle yap.

## Doğrulama

`npm run test:minecraft`: ayar enjeksiyonu / sınırlar, parola maskeleme, eski revizyon reddi, symlink / path traversal, gerçek tar ile dünya geri yükleme, eklenti çakışmaları, eşzamanlı işlem kilidi, parçalı RCON paketleri, başarısız RCON doğrulaması ve HTTP yetkilendirmesi.

`npm run test:minecraft:browser`: izole gerçek bileşen, deterministik API fixture'ları ile masaüstü / mobil taşma, sekmeler, güç onayı, konsol komutu, dosya ve ayar düzenleme, hata ve çevrim dışı durumları. Gerçek VDS'ye bağlanmaz ve üretim dünyasını değiştirmez.
