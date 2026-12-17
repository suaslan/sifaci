# Şifacı AI — Uygulama Akışı

> **Bu belge ne?** Uygulamanın açıldığı andan itibaren ne yaptığını, kullanıcının gözünden ve
> perde arkasından anlatır. Ekranlar yazılırken ve tezde başvuru belgesi olarak kullanılır.
> Kaynaklar: 2209-A önerisi, kapsam belgesi, tasarım panosu, 13 ve 16 Aralık 2026 kararları.
> Ekran numaraları (01–13) [tasarım panosuna](tasarim_panosu.png) aittir.

---

## 1. İlk açılış (yalnızca bir kez)

```
Açılış → Bilgilendirme ve onay → Kayıt → Sağlık profili → Bildirim izni → Ana Sayfa
```

1. **Açılış ekranı (01):** Logo ve "Sağlığın Her Zaman Yanında" sloganı görünür.
   - *Perde arkası:* Şifreli veritabanı (SQLCipher) oluşturulur. Anahtar telefonun güvenli
     kasasında (Android Keystore / iOS Keychain) saklanır.
2. **Bilgilendirme ve onay:** ✅ *karar: kalıyor*
   - Uygulama **teşhis koymaz ve tedavi önermez.**
   - **Sağlık verileri yalnızca bu telefonda saklanır**, hiçbir sunucuya gönderilmez.
   - KVKK kapsamında özel nitelikli verinin işlenmesine açık onay alınır. Onay verilmeden devam edilmez.
3. **Kayıt (02):** ✅ *karar (16 Aralık): hesap var ve yalnızca telefonda durur.*
   - Kullanıcı e-posta veya telefon numarası ile bir şifre belirler.
   - *Perde arkası:* Bilgiler şifreli veritabanına yazılır, hiçbir yere gönderilmez. Şifrenin kendisi değil,
     geri çevrilemeyen özeti saklanır. Doğrulama e-postası veya SMS'i gönderilmez.
   - Sunucu olmadığı için başka telefondan giriş ve e-postayla şifre sıfırlama yoktur; ekranda açıkça yazılır.
   - *Öneri, onay bekliyor:* Şifre unutulursa kullanmak için kayıtta bir kez **kurtarma kodu** gösterilir.
   - **Sağlık profili:** Kayıttan hemen sonra doldurulur.
   - ✅ *karar:* **Sağlık açısından önemli alanlar zorunlu**, diğerleri isteğe bağlı (bkz. bölüm 6).
   - **Uygulama kilidi** (PIN veya parmak izi): ✅ *karar: isteğe bağlı.* Burada önerilir, sonradan Ayarlar'dan açılıp kapatılabilir.
4. **Bildirim izni:** İlaç, kontrol ve randevu hatırlatmaları için istenir. Reddedilirse uygulama
   çalışır, ama Ana Sayfa'da "bildirimler kapalı" uyarısı görünür.
5. **İlaç bilgi paketi:** İlaç ekleme sırasında ad önerisi verebilmek için gereklidir. Kişisel veri
   gönderilmeden bir kez indirilir; indirilen dosya parmak iziyle (SHA-256) doğrulanır.
   *(Paketin tamamı mı yoksa bir kısmı mı ilk kurulumda inecek: bkz. bölüm 7, tam kapsam gereksinimi.)*
6. **Yapay zekâ modeli ilk kurulumda İNMEZ.** ✅ *karar:* Kullanıcı **Şifacı AI'ı ilk kez açtığında** indirilir (bkz. bölüm 4.3).

## 2. Sonraki açılışlar

Kullanıcı çıkış yapmadıysa oturum açık kalır; çıkış yaptıysa **Giriş (02)** ekranında şifresini yazar.
Kilit açıksa PIN veya parmak izi istenir, ardından **Ana Sayfa** açılır. **İnternet gerekmez.**

## 3. Ana Sayfa (03) ve gezinme

- "Merhaba {ad}" selamı. Ad girilmemişse yalnızca "Merhaba".
- **Bugünkü ilaçlar:** "2/4 alındı" ilerleme çubuğu. Her doz için saat ve durum: ✅ Alındı, 🔔 Hatırlatılıyor, ⏳ Bekliyor, ⏭ Atlandı.
- **Uyarılar:** stok bitişi (3 gün kala), yaklaşan kontrol, yaklaşan randevu, bildirimlerin kapalı olması.
- **Kısayollar:** İlaç Takibi · Şifacı AI · Raporlarım · Hatırlatıcılar.

**Alt menü (5 sekme):** Ana Sayfa · İlaçlarım · Şifacı AI · Raporlar · Profil

**Menü (04):** Hatırlatıcılar · Alerjiler · Boy-Kilo · Rutin Kontroller · Randevular · Semptom Günlüğü · Ayarlar

---

## 4. Kullanıcı işlemleri ve perde arkası

### 4.1 💊 İlaç ekleme (07) ve İlaçlarım (06)
1. Kullanıcı "Par…" yazar. **Telefondaki ilaç paketinden** "PAROL 500 MG TABLET" önerilir.
2. Doz, kullanım sıklığı, saatler (ör. 08:00, 13:00, 20:00), mevcut stok, başlangıç ve (varsa) bitiş tarihi girilir.
3. **Kaydedince:**
   - Günlük doz planı üretilir.
   - Yerel bildirimler kurulur.
   - Stok bitiş tarihi hesaplanır.
   - İlacın etken maddesi kullanıcının **alerjileriyle karşılaştırılır.** Eşleşme varsa kaynaklı uyarı verilir. "Uyarı yok" demek "güvenli" demek değildir.
4. İlaçlarım ekranında **Aktif** ve **Geçmiş** sekmeleri vardır: "15 tablet kaldı · Bitiş: 20 Nis".

### 4.2 🔔 Hatırlatma çaldığında (08)
1. "08:00 · Tansiyon ilacı" bildirimi gelir. Seçenekler: **Alındı**, **Ertele**, **Atla**.
2. ✅ *karar:* **Erteleme süresini kullanıcı seçer.**
   - Ertele'ye basınca süre seçenekleri sunulur (ör. 5 / 10 / 15 / 30 / 60 dk).
   - Varsayılan süre Ayarlar'dan değiştirilebilir.
   - Erteleme sayısı kaydedilir; kullanım alışkanlıkları analizine "gecikti" olarak yansır.
3. "Alındı" seçilirse doz kaydı düşülür ve **stok 1 azalır**. Bitişe 3 gün kala uyarı verilir.

### 4.3 🤖 Şifacı AI (05): internetsiz soru-cevap
**İlk giriş:** ✅ *karar:* Model burada indirilir.
- "Şifacı AI'ı kullanmak için yapay zekâ modelinin (~400–500 MB) bir kez indirilmesi gerekiyor. Wi-Fi önerilir." mesajı gösterilir.
- İlerleme çubuğu, duraklat/devam seçeneği ve parmak izi doğrulaması vardır.
- **Model inerken bile soru sorulabilir.** Net prospektüs soruları modelsiz cevaplandığı için asistan hemen çalışır; serbest sorular model bitince açılır.

**Bir sorunun yolculuğu:** "Parol'un yan etkileri nelerdir?"
1. **Niyet tespiti:** "yan etki" sorusu.
2. **İlaç bulma:** PAROL.
3. **Arama:** paketteki KÜB/KT parçaları içinde.
4. **Güvenlik kapısı:**
   - Kaynak yoksa: "Bu bilgi veri tabanında bulunmuyor."
   - Kişiye özel doz sorusu ("70 kiloyum kaç tane alayım") cevaplanmaz; kullanıcı doktora veya eczacıya yönlendirilir.
5. **Cevap:**
   - Net soru → **modelsiz**, doğrudan prospektüsten, anında.
   - Serbest soru → ONNX Runtime GenAI modeli, kelime kelime.
6. **Son kontrol:** Kaynakta olmayan doz veya sayı içeren cevap reddedilir. Kaynakta ciddi yan etki varsa uyarı eklenir.
7. **Ekranda:** cevap · kaynak kartı (TİTCK KÜB/KT ve tarihi) · "tıbbi değerlendirme yerine geçmez" notu · önerilen sorular.

### 4.4 📄 Raporlar (10) ve karşılaştırma (11)
1. PDF yüklenir veya fotoğraf çekilir.
2. **Telefonda** okunur: PDF'te metin varsa doğrudan alınır, yoksa OCR uygulanır.
3. Test adı, değer, birim, referans aralığı ve tarih çıkarılır; adlar ve birimler standartlaştırılır.
4. **"Okunan Verileri Doğrula" ekranı:** Kullanıcı düzeltir ve onaylar. Onaysız kayıt yapılmaz.
5. **Karşılaştırma:** "Hemoglobin: 12,1 → 12,8 → 13,4 · Referans aralığında". Yalnızca betimleme yapılır; yorum ya da tanı yoktur.

### 4.5 Diğer modüller
- **Alerjiler (13):** alerjen, reaksiyon, şiddet, "acil durumda göster".
- **Boy-Kilo (12):** ölçüm geçmişi, BMI, hedef, grafik.
- **Rutin kontroller (09) ve Randevular:** tekrar aralığından sonraki tarih hesaplanır ve bildirim kurulur.
- **Semptom günlüğü:** belirti, 1–10 şiddet, süre, not. İlaçlarla aynı zaman çizelgesinde gösterilir. Sabit not: "Birlikte görülmesi, ilacın neden olduğunu kanıtlamaz."

### 4.6 👤 Profil ve Ayarlar
- Profil bilgilerini düzenleme
- Çıkış yap, şifre değiştir
- Uygulama kilidi aç/kapat
- Varsayılan erteleme süresi
- **Doktora sağlık özeti PDF'i:** telefonda üretilir, kullanıcı kendisi paylaşır
- İlaç paketini güncelleme
- **"Tüm verilerimi sil"**

---

## 5. Uygulamanın asla yapmadıkları
- ❌ Teşhis, tedavi önerisi, kişiye özel doz hesabı
- ❌ Sağlık verisini telefon dışına göndermek (ağ trafiği testiyle kanıtlanacak)
- ❌ Hesap açtırmak, reklam, kullanım verisi toplama

**İnternet yalnızca şunlar için kullanılır:** ilaç paketi ve model indirme/güncelleme. Bu isteklerde kişisel veri yoktur.

---

## 6. Profil alanları

Zorunlu alanlar yalnızca **kaynaktaki ilgili uyarıları göstermek** için kullanılır, **asla kişisel doz
hesabı için kullanılmaz.** Yanlış bilgi girilmesini önlemek için her zorunlu alanda "Bilmiyorum" ya da
"Belirtmek istemiyorum" seçeneği bulunur.

| Alan | Durum | Neden? |
|------|-------|--------|
| Doğum tarihi (yaş) | 🔴 Zorunlu *(öneri)* | Çocuk ve yaşlı kullanıcılara ilişkin prospektüs uyarıları |
| Alerji durumu | 🔴 Zorunlu *(öneri)* | En az bir seçim: alerji listesi ya da açıkça "Bilinen alerjim yok". Alerji ↔ etken madde uyarısı |
| Gebelik / emzirme durumu | 🔴 Zorunlu *(öneri)* | Gebelik ve emzirme uyarıları ("Geçerli değil" seçeneği var) |
| Böbrek / karaciğer hastalığı | 🔴 Zorunlu *(öneri)* | Özel popülasyon uyarıları (Var / Yok / Bilmiyorum) |
| Ad | ⚪ İsteğe bağlı | Yalnızca selamlama için |
| Boy, kilo | ⚪ İsteğe bağlı | BMI ve Boy-Kilo modülü |
| Kronik hastalıklar, kan grubu | ⚪ İsteğe bağlı | Sağlık özeti PDF'i |

> ⏳ **Onay bekliyor:** "Sağlık açısından önemli olanlar zorunlu" kararına göre hazırlanmış bir
> öneridir. Kesin liste bir sonraki çalışmada onaylanacak.

---

## 7. Tam kapsam gereksinimi (13 Aralık 2026)

> **Karar:** Şifacı AI, TİTCK listesindeki **tüm ilaçlar ve tüm KÜB/KT belgeleri** üzerinde sorunsuz
> çalışmalıdır. Aktarım RAM yetersizliğinden yarım kalmıştı; sorun 16 Aralık'ta çözüldü ve
> kalan belgelerin işlenmesi başladı.

**Bilinen rakamlar (13 Aralık ölçümü):**
| | Değer |
|-|-------|
| Katalogdaki ilaç | 37.824 |
| KÜB/KT belge kaydı | 30.454 (belgesi olan ilaç: 15.263) |
| İndirilmiş belge | 601 (`data/documents` = 301 MB) |
| Ortalama belge metni | 21,6 KB → tüm belgeler için ~660 MB ham metin |
| Ortalama parça | ~2.100 karakter, ilaç başına ~8 parça |
| Disk | **D: 710 GB boş** · **C: %99 dolu (3,2 GB boş)** |

Bu gereksinimin teknik planı ve tasarımı bir sonraki çalışmada yapılacak. Ayrıntılar yol haritasında (bölüm 11, adım A0).
