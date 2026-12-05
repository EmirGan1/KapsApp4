# Kar tahmini kaynakları ve sınırlar

Deterministik kaynak havuzu 6 modelden 10 modele genişletildi: ECMWF IFS 25 km, IFS HRES 9 km, AIFS, DWD ICON, NOAA GFS, Météo-France ARPEGE, CMC GEM, UKMO, JMA GSM ve CMA GRAPES. Yeni modeller Open-Meteo üzerinden alınır; dört yeni API sağlayıcısı anlamına gelmez. IFS/AIFS aynı ECMWF aile bütçesini paylaşır. JMA/CMA ek bağımsız ailelerdir. Modelin o gün veri döndürmesi ve değişken kapsamı paneldeki etkin durumu belirler.

MET Norway, Türkiye için MGM ve anahtarı varsa WeatherAPI mevcut alternatif servislerdir. WeatherAPI için WEATHERAPI_API_KEY gerekir. Anahtarı olmayan servis etkinmiş gibi gösterilmez. Open-Meteo erişilemezse onun arkasındaki modeller birlikte etkilenebilir; daha fazla model, sağlayıcı kesintisine karşı tam bağımsızlık sağlamaz.

Ensemble üyeleri model ailesine göre eşit toplam ağırlık alır. 50 üyesi olan bir model, 10 üyeli modele sırf üye sayısı yüzünden üstün gelmez. Kontrol üyesi ve model ekli alan isimleri tanınır; boş topluluk yanıtı çevrim içi sayılmaz. Deterministik kaynaklarda da aynı aileye eklenen özdeş kaynaklar aile ağırlığını artırmaz.

Eksik sıcaklık/yağış/kar değerleri kuru hava gibi değerlendirilmez. MGM hadise kodlarından sabit 4/12 cm kar miktarı türetilmez; sayısal miktar belirtilmemişse karşılaştırmada boş kalır. Önbellek koordinat çözünürlüğü 0,01 dereceden 0,001 dereceye daraltılmıştır; bu, meteorolojik model ızgarasını fiziksel olarak inceltmez.

Model taban ağırlıkları uzman kuralı niteliğindedir; yerel gözlemlerle ölçülmüş model becerisi değildir. Paneldeki model uyumu/güven skoru, ölçülmüş tahmin doğruluğu veya garanti değildir. Yeni kaynakların doğruluğu artırdığını göstermek için ileriye dönük tahmin arşivi ve bağımsız istasyon gözlemleriyle tarihsel doğrulama gerekir. Radar/satellit nowcasting, özel istasyon verileri ve ölçümlerle otomatik yeniden eğitim bu değişikliğin kapsamında değildir.

Resmi sağlayıcı belgeleri:
- https://open-meteo.com/en/docs
- https://open-meteo.com/en/docs/ensemble-api
- https://open-meteo.com/en/docs/ecmwf-api
- https://open-meteo.com/en/docs/jma-api
- https://open-meteo.com/en/docs/cma-api

Doğrulama: node --import tsx --test tests/snowForecast.test.ts tests/snowSources.test.ts; npm run lint; npm run build. Canlı örnek sorgular herhangi bir model için garanti edilmiş sürekli erişim veya doğruluk ispatı değildir.
