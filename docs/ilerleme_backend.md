# Şifacı AI — Backend İlerleme Özeti

**Tarih:** 17 Aralık 2026

Uygulamanın ekranları henüz yazılmadı. Bu özet, ekranların üzerine kurulacağı backend'i anlatır.

## Mimari

Tasarım, 2209-A'daki gizlilik hedefini izler: **kişisel sağlık verisi telefondan çıkmaz.**

| Katman | Nerede çalışır | Teknoloji |
|--------|----------------|-----------|
| İlaç bilgi motoru (RAG) | Bilgisayarda üretilir, telefona taşınacak | Python, TİTCK KÜB/KT belgeleri, embedding + FTS5, yerel dil modeli |
| Kişisel veri ve hesap | Telefonda | TypeScript, SQLite (WAL) |
| Masaüstü API'si | Yalnızca bilgisayarda (prototip ve testler) | FastAPI |

## 1. İlaç bilgi motoru

- **Ne yapıyor:** TİTCK'in yayımladığı KÜB/KT belgelerini indirir, metne çevirir, bölümlere ayırır ve
  anlamsal arama için vektörlere (embedding) dönüştürür. Sorulara kaynak göstererek cevap verir.
- **Kapsam:** Katalogda 37.824 ilaç kaydı var; bunların 15.263'ünün KÜB/KT belgesi var (toplam 30.454 belge).
- **Bu dönem çözülen sorun:** Belgelerin işlenmesi bellek yetersizliğinden yarıda kalıyordu.
  - Bellek azaldığında sistem artık bekliyor ve gerekirse güvenle duraklıyor.
  - İşlemeyi ekran kartına taşıyarak yaklaşık 3 kat hız sağlandı. Ekran kartında üretilen
    vektörler kayıtlı vektörlerle ortalama 0,99 benzerlikte.
  - Bağlantı kopmaları ve bilgisayarın uykuya geçmesi artık işlemi durdurmuyor.
- **Durum:** 366 ilaç soruya hazır. Kalan belgeler işleniyor; bilgisayar kesintisiz çalışırsa
  yaklaşık 7–10 gün sürecek.
- **Açık sorunlar:** Uyarılarla ilgili bazı sorular kaynak olduğu hâlde cevapsız kalıyor; bazı
  cevaplar anlamsız. Bunlar düzeltilecek.

## 2. Telefondaki kişisel veri tabanı

- Kapsam belgesindeki veri modeli kuruldu: hesap, sağlık profili, ilaçlar, dozlar, alerjiler,
  kontroller, raporlar, ölçümler, bildirimler, semptomlar, denetim kaydı.
- **Güncellemeler veriyi korur:** Uygulama yeni sürüme geçince eski kayıtlar kalır; güncelleme
  yarıda kalırsa geri alınır.
- **Hatalı kayıt girilemez:** Negatif stok, geçersiz saat veya 1–10 dışındaki semptom şiddeti
  veritabanı düzeyinde reddedilir.
- **Silme:** "Tüm verilerimi sil" denince o kişinin bütün kayıtları silinir; silinen veri disk
  dosyasında da kalmaz.

## 3. Hesap sistemi

- E-posta veya telefon numarasıyla kayıt. **KVKK onayı verilmeden hiçbir şey kaydedilmez.**
- **Şifre saklanmaz:** Yalnızca geri çevrilemeyen özeti (scrypt) tutulur.
- **Tahmin denemesine karşı koruma:** 5 yanlış denemeden sonra bekleme süresi başlar.
  "Hesap yok" ile "şifre yanlış" aynı mesajı verir.
- **Şifremi unuttum:** Sunucu olmadığı için kayıtta bir kez gösterilen kurtarma kodu kullanılır.
  Kod tek kullanımlıktır.
- **Denetim kaydı:** Giriş, çıkış ve şifre değişikliği gibi olaylar kaydedilir; sağlık verisi bu kayda yazılmaz.

## 4. Sağlık profili

- Zorunlu alanlar: yaş, alerji durumu, gebelik/emzirme, böbrek ve karaciğer hastalığı. Hepsinde
  "Bilmiyorum" ve "Belirtmek istemiyorum" seçeneği var.
- Gelecekteki doğum tarihi ve 31 Şubat gibi var olmayan tarihler reddediliyor. Eksik alanların
  hepsi tek seferde bildiriliyor.
- Bu bilgiler yalnızca kaynaktaki ilgili uyarıları öne çıkarmak için kullanılacak; kişiye özel doz
  hesabı yapılmayacak.

## 5. İlaçlarım

- İlaç adı, doz birimi, plan, saatler, stok, başlangıç ve bitiş tarihi kaydedilir.
- Dört plan türü: her gün, haftanın seçilen günleri, N günde bir, gerektiğinde.
- Farklı saatlerde farklı miktar girilebilir (ör. sabah yarım, akşam 2 tablet).
- Bırakılan ilaç silinmez, "Geçmiş" sekmesine taşınır. Bitiş tarihi geçen ilaç kendiliğinden geçmişe düşer.
- Her kullanıcı yalnızca kendi ilaçlarını görebilir ve değiştirebilir.

## 6. Stok ve bitiş uyarısı

- İlaç alındıkça stok düşer, yeni kutu eklenince artar. Yanlışlıkla "alındı" denirse geri alınabilir.
- Bitiş tarihi planı gün gün ileri sararak hesaplanır. Haftada iki gün veya 3 günde bir alınan
  ilaçlarda "ortalama" yanlış gün gösterirdi; gün gün sayım her planda doğrudur.
- Bitişe 3 gün veya daha az kalınca ana sayfa uyarısı oluşur (kapsam belgesindeki kural).
- Stok girilmemişse uyarı verilmez: bilinmeyen bir şeyi "bitiyor" diye göstermek yanıltıcı olurdu.

## 7. Doz planı ve hatırlatıcılar

- Plan, 7 gün ilerisi için tek tek doz kayıtlarına dönüştürülür. Her doz için "alındı", "geç alındı",
  "atlandı", "ertelendi" durumu tutulur; doktora gösterilecek uyum özeti bu kayıtlara dayanacak.
- "Alındı" denince stok aynı işlemde düşer. Planlanan saatten 60 dakika sonra alınan doz "geç" sayılır.
- Erteleme süresini kullanıcı seçer (5–240 dakika); hatırlatma o ana kayar.
- Yanlış dokunuş geri alınabilir; alınmış dozun miktarı stoğa geri eklenir.
- Plan değişince ya da ilaç bırakılınca gelecekteki hatırlatmalar yenilenir, geçmiş kayıtlar korunur.
  Öğlen eklenen ilaç, sabahki dozu "kaçırıldı" diye göstermez.
- Önümüzdeki saatlerin hatırlatma listesi ve stok uyarıları hazır. Telefonun bildirimini kurmak 1.22'de.

## Doğrulama

| Test grubu | Sonuç |
|------------|-------|
| İlaç motoru (Python) | 163 test geçti |
| Telefon backend'i (TypeScript) | 70 test geçti |
| GitHub otomatik testleri | Her değişiklikte iki grup da çalışır |

Testlerde yalnızca uydurma (sentetik) veri kullanılır.

## Canlı gösterim

```powershell
cd D:\SifaciAI\mobile
npm run demo
```

Gösterim sırası:
1. KVKK onaysız kaydın reddi
2. Onaylı kayıt ve kurtarma kodu
3. Sağlık profili: eksik alanların bildirilmesi ve "bilmiyorum" seçenekleri
4. İlaç ekleme, aktif ve geçmiş ilaçlar
5. Stok düşünce 3 gün kala uyarının çıkması, kutu eklenince kalkması
6. Günün dozları, hatırlatmalar, erteleme, "alındı" ve geri alma
7. Veritabanında şifre yerine özetinin durduğu
8. Yanlış denemelerde kilit
9. Kurtarma koduyla şifre yenileme ve kodun ikinci kez geçmemesi
10. Hesap silinince sağlık kayıtlarının da silinmesi

## Henüz yapılmayanlar

- Veritabanı şifrelemesi (SQLCipher) ve telefonda deneme
- Yapay zekâ modelinin telefonda (ONNX Runtime GenAI) çalıştırılması
- Ekranlar

## Sıradaki adımlar

1. Alerji kayıtları
2. Ana sayfa verisi

Ayrıntılı iş listesi: [YAPILACAKLAR.md](../YAPILACAKLAR.md)
