# Şifacı AI — Yapılanlar ve Yapılacaklar

> **Projeyi bu dosyaya göre adım adım ilerletiyoruz.** Sıradaki iş, işaretlenmemiş ilk adımdır.
> Biten adım `[x]` olur; ayrıntılı raporu [GELISIM_GUNLUGU.md](GELISIM_GUNLUGU.md) dosyasına yazılır.
>
> - **Ana belge:** [kapsam belgesi](docs/Sifaci_AI_Mobil_Uygulama_Proje_Dosyasi.docx) (amaç, ekranlar, iş akışları, özellikler)
> - **2209-A:** yalnızca teknoloji seçimleri için
> - **Teknik ayrıntı:** [YOL_HARITASI.md](YOL_HARITASI.md). Sıra konusunda **bu dosya** geçerlidir.
>
> **Kim yapar?** 🔧 Claude · 📱 Sen (Claude öğretir ve inceler) · ✋ Yalnızca sen

Son güncelleme: 17 Aralık 2026

---

## 1. Şu an

**Sıradaki iş:** 🔧 **1.8 Alerji kayıtları**

**Arka planda süren iş:** Kalan ilaç belgelerinin işlenmesi (0.8). Tahmini 6–10 gün.

**Senden beklenenler ✋**
- [ ] Hatırlatıcılar PR'ını birleştir ("Create a merge commit")
- [ ] Belgeler işlenirken bilgisayarı açık ve fişe takılı bırak (işlem sürerken uyku kendiliğinden engelleniyor)
- [ ] Danışmana sor: kullanıcı testleri ve anket için etik kurul onayı gerekiyor mu? (3.8'den önce)

---

## 2. Yapılanlar ✅

### İlaç bilgi motoru (bilgisayarda çalışıyor)
- [x] 0.1 TİTCK'ten ilaç listesi ve KÜB/KT belgelerini indirme, OCR, bölümlere ayırma
- [x] 0.2 Kaynak gösteren soru-cevap: ilaç adını bulma, embedding + FTS5 araması, yapay zekâ cevabı
- [x] 0.3 FastAPI servisi ve eski web arayüzleri (Streamlit, Next.js)

### Hazırlık
- [x] 0.4 GitHub deposu, otomatik testler, testlerin gerçek veriden ayrılması
- [x] 0.5 Motor rehberi ([docs/ilac_motoru.md](docs/ilac_motoru.md)) ve uygulama akışı ([docs/uygulama_akisi.md](docs/uygulama_akisi.md))
- [x] 0.6 İşlemeyi durduran bellek hatasının çözümü; ekran kartıyla yaklaşık 3 kat hız;
      bağlantı kopması ve uyku artık işlemi durdurmuyor

### Verilen kararlar
- [x] 0.7 Kişisel veri ve hesap yalnızca telefonda · Giriş/Kayıt ekranı var · KVKK onay ekranı var ·
      uygulama kilidi isteğe bağlı · erteleme süresini kullanıcı seçer · yapay zekâ **tüm ilaçlara** cevap verir ·
      şifre unutulursa **kurtarma kodu** · zorunlu profil alanları: yaş, alerji durumu, gebelik/emzirme,
      böbrek/karaciğer hastalığı ("Bilmiyorum" ve "Belirtmek istemiyorum" seçenekleriyle)

---

## 3. Yapılacaklar

### Sürüyor: tüm ilaçlar
- [ ] 0.8 ⏳ 🔧 Kalan bütün KÜB/KT belgelerini embedding'leriyle işle
- [ ] 0.9 🔧 Cevap kalitesi: Admiraz uyarı sorusu cevapsız kalıyor; Abstral, Actiq ve Aclasta'da
      "uyarıları nelerdir?" cevabı anlamsız. Düzelt ve test ekle
- [ ] 0.10 🔧 Bütün veriyle hız ve doğruluk testi

### AŞAMA 1 — Çalışan ilk sürüm

**Backend 🔧** (TypeScript ile telefonda çalışır; veri telefondaki SQLite'ta durur)
- [x] 1.1 Kişisel veri tabanı: kapsam belgesi bölüm 7 ve 11'deki tablolar, sürüm geçişleri
- [x] 1.2 Hesap: kayıt, giriş, çıkış, şifre değiştirme, tüm verilerimi sil
- [x] 1.3 Şifre unutulursa kurtarma kodu
- [x] 1.4 Sağlık profili: zorunlu ve isteğe bağlı alanlar
- [x] 1.5 İlaçlarım: ekleme, doz, sıklık, saatler, aktif/geçmiş
- [x] 1.6 Stok: alınınca düşme, bitiş tahmini, bitişe 3 gün kala uyarı
- [x] 1.7 Doz planı ve hatırlatıcılar: alındı, gecikti, atlandı, ertelendi
  (telefonun bildirimini kurmak 1.22'de)
- [ ] 1.8 Alerji kayıtları
- [ ] 1.9 Ana sayfa verisi: bugünkü ilaçlar, yaklaşan görevler, uyarılar

**Yapay zekânın telefona taşınması 🔧**
- [ ] 1.10 Modeli telefonda çalıştırma kanıtı (Samsung A35): hız, bellek, ısınma ⚠️ *en riskli adım*
- [ ] 1.11 Bütün ilaçların ve embedding'lerin telefona sığması için paket tasarımı ⚠️
- [ ] 1.12 Soru-cevap motorunu telefona çevirme; bilgisayardakiyle aynı testlerden geçirme
- [ ] 1.13 Paket ve model indirme, doğrulama, güncelleme

**Dersler ve ekranlar 📱**
- [ ] 1.14 M1 JavaScript temelleri *(hemen başlanabilir)*
- [ ] 1.15 M2 TypeScript
- [ ] 1.16 M3 React temelleri
- [ ] 1.17 M4 Expo kurulumu, uygulamayı A35'te açma
- [ ] 1.18 Ekran 01 Açılış ve tema renkleri
- [ ] 1.19 Alt menü ve Ekran 04 Menü
- [ ] 1.20 KVKK onayı, Ekran 02 Giriş/Kayıt, sağlık profili
- [ ] 1.21 Ekran 07 İlaç Ekle, Ekran 06 İlaç Takibi
- [ ] 1.22 Ekran 08 Hatırlatıcılar, bildirimler, Ekran 03 Ana Sayfa
- [ ] 1.23 Ekran 13 Alerji Kayıtları
- [ ] 1.24 Ekran 05 Şifacı AI

**Veri güvenliği 🔧**
- [ ] 1.25 Telefondaki veritabanını şifreleme, anahtarı güvenli depoda saklama, A35'te kanıtlama *(1.17'den sonra)*

✅ **Aşama 1 ne zaman biter?** A35'te hesap açıp ilaç ekleyebildiğinde, bildirim aldığında ve
internetsiz ilaç sorusu sorabildiğinde.

### AŞAMA 2 — Veri analizi
- [ ] 2.1 🔧 Rapor okuma: PDF metni veya OCR ile test adı, değer, birim, referans aralığı, tarih
- [ ] 2.2 🔧 Test adı ve birimleri ortak biçime getirme
- [ ] 2.3 📱 Ekran 10 Raporlar ve **okunan verileri doğrulama** ekranı
- [ ] 2.4 🔧 Aynı testin zaman içindeki mutlak ve yüzde değişimi
- [ ] 2.5 📱 Ekran 11 Rapor Karşılaştırma grafikleri *(projenin ayırt edici modülü)*
- [ ] 2.6 🔧📱 Ekran 12 Boy-Kilo: ölçümler, BMI, hedef, grafik
- [ ] 2.7 🔧📱 Ekran 09 Rutin Kontroller ve yaklaşan kontrol uyarısı

### AŞAMA 3 — Akıllı modüller ve kanıt
- [ ] 3.1 🔧 Alerji ↔ etken madde uyarısı, kaynaklı
- [ ] 3.2 🔧 İlaç etkileşimi uyarısı, kaynaklı
- [ ] 3.3 🔧📱 Semptom günlüğü ve ilaçlarla ortak zaman çizelgesi
- [ ] 3.4 🔧📱 Kullanım alışkanlıkları: günlük ve haftalık dağılım
- [ ] 3.5 🔧📱 Doktora paylaşılabilir sağlık özeti ve semptom PDF'i
- [ ] 3.6 📱 Uygulama kilidi, iPhone'da deneme
- [ ] 3.7 🔧 Kişisel verinin telefondan çıkmadığını ağ trafiği testiyle kanıtlama
- [ ] 3.8 🔧✋ Doğruluk ölçümleri, kullanıcı testi ve sonuç tabloları

### İsteğe bağlı (sonra)
- Tansiyon ve kan şekeri takibi, etki/yan etki günlüğü
- Cihazlar arası eşitleme *(sunucu gerektirir; bugünkü kararla uyuşmaz)*
- Doktor randevuları ve reçete okuma *(yalnızca 2209-A'da geçiyor, kapsam belgesinde yok)*

---

## 4. Kapsam belgesi ↔ yol haritası karşılaştırması

13 ekranın ve 3 aşamanın hepsinin yukarıda karşılığı var. Bulunan farklar:

| Konu | Kapsam belgesi | Yol haritasında | Sonuç |
|------|----------------|-----------------|-------|
| İş sırası | Önce hesap, ilaç, hatırlatma, alerji | Önce paket ve model kanıtı | Belgenin sırasına geçildi |
| Hesap, bildirim ve denetim kaydı tabloları | Var | Yoktu | 1.1'e eklendi |
| Kaynaklı ilaç etkileşimi uyarısı | Aşama 3'te var | Yoktu | 3.2 olarak eklendi |
| Semptom–ilaç bağlantısı, önce/sonra analizi, semptom PDF'i | Var | Eksikti | 3.3 ve 3.5'e eklendi |
| Randevu ve reçete okuma | Yok | 2209-A'dan alınmıştı | İsteğe bağlıya taşındı |
| API ve veri tabanı | FastAPI + PostgreSQL; prototipte SQLite | Telefonda SQLite | Teknoloji konusu: 2209-A geçerli |
| Sağlık profili | İsteğe bağlı | Önemli alanlar zorunlu | 13 Aralık kararın geçerli |

---

## 5. 2209-A'daki teknolojiler

| Alan | 2209-A'da yazan | Durum |
|------|-----------------|-------|
| Mobil uygulama | React Native + Expo (development build) | ⬜ Başlanmadı |
| Yapay zekâyı çalıştırma | Microsoft ONNX Runtime GenAI, cihazda ve internetsiz | 🟡 Bilgisayarda Foundry Local üzerinden; telefonda yok |
| Telefon köprüsü | Yerel (native) kod ile JavaScript arasında köprü | ⬜ Başlanmadı |
| Dil modeli | Yerel LLM; gerekirse küçük veya nicemlenmiş (quantized). Model adı verilmemiş | 🟡 Qwen2.5-0.5B bilgisayarda çalışıyor |
| Soru-cevap | TİTCK KÜB/KT belgeleriyle RAG | 🟡 Bilgisayarda çalışıyor, belgeler işleniyor |
| Arama | Vektör indeksi, anlamsal benzerlik | 🟡 Bilgisayarda çalışıyor |
| Rapor okuma | PDF metin katmanı; yoksa OCR (Tesseract kaynak gösterilmiş) | 🟡 İlaç belgelerinde var, tahlil raporlarında yok |
| Veri tabanı | SQLite, WAL modu, cihaz içinde | 🟡 İlaç verisinde var; kişisel veri tabanı bilgisayarda test edildi, telefonda denenmedi |
| Servis | Python + FastAPI, yalnızca bilgisayardaki prototip ve testler | ✅ Var |
| PostgreSQL | Yalnızca ileride çevrim içi sürüm olursa | ➖ Kullanılmıyor |
| Grafik | Zaman serisi analizi | ⬜ Başlanmadı |
| Gizlilik kanıtı | Ağ trafiği testleri ve uygulama kayıtları | ⬜ Başlanmadı |

**2209-A'da adı geçmeyen, bizim seçtiklerimiz:** TypeScript, FTS5, SQLCipher (şifreleme), Qwen modelleri, Kotlin ve Swift.
