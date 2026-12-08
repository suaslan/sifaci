# Şifacı AI — Yol Haritası

**Proje adı:** Microsoft ONNX Runtime GenAI ve RAG Tabanlı Mobil Sağlık ve İlaç Yönetim Asistanı

> Bu dosya projenin pusulasıdır. Her adım bitince işaretlenir (`[x]`),
> yapılanların ayrıntılı raporu `GELISIM_GUNLUGU.md` dosyasına yazılır.
> Kaynak: [docs/Sifaci_AI_Mobil_Uygulama_Proje_Dosyasi.docx](docs/Sifaci_AI_Mobil_Uygulama_Proje_Dosyasi.docx)
> (14 Ekim 2026), tasarım: [docs/tasarim_panosu.png](docs/tasarim_panosu.png)

---

## 1. Proje ne yapıyor?

Android ve iPhone için bir **mobil sağlık asistanı**. Üç parçası var:

1. **Şifacı AI (ilaç bilgi asistanı):** TİTCK onaylı prospektüslere (KÜB/KT) dayanarak,
   kaynak göstererek soru cevaplar. **Telefonun içinde, internetsiz çalışır.**
2. **Kişisel sağlık asistanı:** İlaçlarım, hatırlatıcılar, stok takibi, alerjiler,
   boy-kilo ve rutin kontroller. **Veriler sunucuda tutulur, hesapla giriş yapılır.**
3. **Sağlık verisi analizi:** Laboratuvar raporlarını OCR ile okuma, kullanıcı onayı,
   tarihsel karşılaştırma ve grafik. Bitirme projesinin ayırt edici modülü budur.

## 2. Mimari

```
 ┌─────────────────────────────── TELEFON (Android + iPhone) ───────────────────────────────┐
 │  React Native + Expo + TypeScript                                                         │
 │                                                                                           │
 │  EKRANLAR (sen yazarsın)        İLAÇ MOTORU (Claude yazar, internetsiz)                   │
 │  13 ekran, 5 sekme       ─────► ilaç adı çözümleme → FTS5 arama → güvenlik kuralları       │
 │  yerel bildirimler              → ONNX Runtime GenAI (Qwen2.5-0.5B, int4) → kaynaklı cevap │
 │         │                       veri: ilaç paketi (sıkıştırılmış SQLite)                   │
 └─────────┼─────────────────────────────────────────▲──────────────────────────────────────┘
           │ HTTPS + JWT (ilaçlarım, hatırlatma,      │ ilk açılışta bir kez indirilir
           │  alerji, ölçüm, raporlar)                │ (ilaç paketi + model)
           ▼                                          │
 ┌───────────────────────────────┐        ┌───────────┴──────────────────────────────────┐
 │  SUNUCU (yeni, server/)       │        │  VERİ FABRİKASI (eski kod, yapısı korunur)   │
 │  FastAPI                      │        │  Python, bilgisayarda çalışır                │
 │  auth, kullanıcı verileri,    │        │  TİTCK → PDF → OCR → bölümleme → embedding   │
 │  rapor OCR (Tesseract)        │        │  → medicines.db                              │
 │  app.db (SQLite → Postgres)   │        │  → YENİ: mobil ilaç paketi üretimi           │
 └───────────────────────────────┘        └──────────────────────────────────────────────┘
```

### Neden böyle?
- **Python telefonda çalışmaz.** Eski motorun soru cevaplayan kısmı (ilaç adı çözümleme,
  arama, güvenlik kuralları) TypeScript'e **çevrilir**. Python'daki modül adları ve
  fonksiyon yapısı aynen korunur, böylece iki tarafı yan yana okuyabilirsin.
  Ağır işler (TİTCK indirme, PDF ayrıştırma, OCR, embedding) Python'da kalır.
- **Foundry Local telefonda çalışmaz, ama altındaki motor çalışır.** Foundry Local, modelleri
  zaten **ONNX Runtime GenAI** ile çalıştırıyor. Bu motorun resmi Android ve iOS sürümleri var.
  Böylece bilgisayarda ve telefonda aynı Microsoft altyapısı ve aynı ONNX model biçimi kullanılır.
- **Hazır bir React Native bağlantısı yok.** ONNX Runtime GenAI için resmi bir React Native
  paketi bulunmuyor. Bu yüzden ince bir **Expo yerel modülü** yazılacak: Android tarafı Kotlin,
  iOS tarafı Swift olacak ve ikisi de resmi GenAI kütüphanesini çağıracak. Bu kısmı Claude yazar.
- **Model telefona göre hazırlanır.** Foundry'nin indirdiği modeller masaüstü içindir
  (OpenVINO, GPU). Telefon için aynı model, ONNX Runtime GenAI'nin model oluşturucusuyla
  **int4 / CPU** biçiminde yeniden üretilir.
- **Embedding modeli ilk aşamada telefona konmaz.** 600 MB daha eder. Eski motor zaten
  "FTS5, varsa embedding" diye çalışıyor; telefonda önce FTS5 ile başlanır, küçük bir
  embedding modeli sonra değerlendirilir.
- **Model ve ilaç paketi uygulamanın içine gömülmez.** İlk açılışta indirilir. Uygulama
  mağazadan küçük iner ve ilaç bilgisi uygulama güncellemesi beklemeden yenilenebilir.
- **Model çalışmazsa bile cevap verilir.** Model indirilmemişse ya da telefon zayıfsa,
  motor bulduğu prospektüs bölümlerini doğrudan gösterir. Güvenlik kuralları modelden
  bağımsızdır ve her durumda çalışır.

### Risk (dürüst not)
Belgenin kendisi de "modelin telefonda çalışması ayrıca kanıtlanmalıdır" diyor.
Bu yüzden **Faz 3 bir kanıt çalışmasıdır**: Model senin Android telefonunda ölçülür
(yükleme süresi, hız, bellek). Sonuca göre model boyutu ya da yedek plan seçilir.

## 2.1 Mevcut kod ve depo

**Depo:** [github.com/suaslan/sifaci](https://github.com/suaslan/sifaci) (herkese açık). Tüm çalışma buraya gönderilir.

| Yer | İçerik |
|-----|--------|
| `main` dalı | Eski ve basit sürüm: Streamlit + JSON'dan RAG (Ağustos) |
| `agent/proje-son-kontrol` dalı | **En güncel sürüm** (14 Eylül). `main`'e birleştirilmemiş ~21.000 satır var |
| `C:\Users\aslan\.vscode\udemy.jsdersleri\şifacı\` | Aynı dalın yerel kopyası |

**Eski kodun yapısı korunur.** `api.py`, `app.py` (Streamlit), `config.py`, `src/`,
`scripts/`, `tests/`, `pages/` ve `frontend/` (Next.js) yerinde kalır. Yeni parçalar
yanlarına eklenir:

```
sifaci/
├── src/, scripts/, tests/, api.py, config.py ...   ← eski kod (veri fabrikası), korunur
│   └── + src/mobile_pack.py, scripts/export_mobile_pack.py   ← tek ekleme: paket üretimi
├── server/        ← YENİ: kullanıcı verisi API'si (FastAPI)
├── mobile/        ← YENİ: Expo uygulaması
│   ├── app/            ekranlar (sen)
│   └── src/engine/     telefon ilaç motoru (Claude)
├── shared/        ← YENİ: Python ve TypeScript motorunun ortak test senaryoları
└── docs/
```

**Veri durumu:**
- Katalogda 37.824 ilaç var.
- Bunlardan yalnızca **220'si** soru-cevaba hazır: PDF'i işlenmiş ve embedding'i üretilmiş.
- 29.852 belge hâlâ indirilmeyi bekliyor.

**Depoya girecekler ve girmeyecekler:**
- ✅ Kod, testler, belgeler, örnek veriler
- ❌ `medicines.db` (100 MB), PDF'ler, modeller, `.venv`, mobil paket dosyası
  (GitHub Release olarak ayrıca yayınlanır)
- ❌ **`app.db`, kullanıcı sağlık verileri ve `.env` içindeki gizli anahtarlar: asla.**

**Git akışı:**
- Her faz kendi dalında yapılır.
- Faz bitince Pull Request (PR) açılır. **Sen inceleyip `main`'e birleştirirsin.**
- GitHub Actions her PR'da testleri otomatik çalıştırır. Testleri kırmızı olan PR birleştirilmez.

## 3. Çalışma kuralları

### 3.1 Her adımın raporu (sabit format)
Her adım bitince sohbette ve `GELISIM_GUNLUGU.md` dosyasında şu başlıklar olur:
**Ne yaptım / Neden / Dosyalar / Nasıl denersin / Öğrenme notu / Sonraki adım**

### 3.2 Kod yazım kuralları
- Her dosyanın en üstünde: **bu dosya ne işe yarar, kim kullanır.**
- Her fonksiyonda Türkçe açıklama: **ne alır, ne döndürür, neden var.**
- Yorumlar "ne" değil **"neden"** anlatır.
- Değişken ve fonksiyon adları İngilizce, açıklamalar Türkçe.
- Bir dosya tek bir iş yapar; dosyalar kısa tutulur.

### 3.3 Sağlamlık kuralları (teslim tarihi belirsiz, kod sağlam olmalı)
- Her yeni özellik testleriyle birlikte gelir. Test yoksa iş bitmiş sayılmaz.
- Python ve TypeScript motoru **aynı ortak senaryolardan** geçer
  (`shared/rag_scenarios.json`). İki tarafın farklı davranması test hatasıdır.
- Tip denetimi açık: TypeScript `strict`, Python'da tip ipuçları.
- Kullanıcıdan gelen her veri doğrulanır (Pydantic veya Zod).

### 3.4 İş bölümü
- **Claude yazar:** veri fabrikası eklemeleri, sunucu (`server/`), telefon ilaç motoru
  (`mobile/src/engine/`), paket ve model indirme yöneticisi.
- **Sen yazarsın, Claude öğretir ve inceler:** ekranlar, bileşenler, gezinme, formlar,
  API'ye bağlanma.
- Bir mobil derse başlamadan önce o dersin ihtiyaç duyduğu backend hazır olur.

---

## 4. BACKEND yol haritası (Claude yazar)

### Faz 0 — Keşif ve kararlar
- [x] Ortam keşfi, kapsam belgesi, eski kodun incelenmesi
- [x] Mimari kararlar: motor telefonda, kullanıcı verisi sunucuda, eski yapı korunur
- [ ] PR [#2](https://github.com/suaslan/sifaci/pull/2): Eylül sürümü → `main`. Açıldı, **senin birleştirmeni bekliyor**
- [x] `D:\SifaciAI` klasörünü deponun çalışma kopyası yap, `.gitignore` güncelle
- [x] GitHub Actions: her PR'da testleri çalıştır. İlk çalıştırmada **151/151 test geçti**
- [ ] PR [#3](https://github.com/suaslan/sifaci/pull/3): Faz 0 değişiklikleri. #2'den sonra birleştirilecek

### Faz 1 — Eski motoru sağlamlaştırma
- [ ] Küçük düzeltme: testlerin gerçek veritabanına dokunmaması için `config.py`'de
      veri klasörü ayarının ortam değişkeniyle değiştirilebilmesi (şu an Windows'ta sabit)
- [x] Tüm testleri yalıtılmış veritabanıyla çalıştır: Linux'ta (CI) 151/151 geçti
- [ ] Aynı yalıtımı Windows'ta yerel çalıştırma için de sağla
- [ ] `docs/ilac_motoru.md`: eski motorun Türkçe "nasıl çalışır" rehberi (modül modül)

### Faz 2 — Mobil ilaç paketi (veri fabrikasına tek ekleme)
- [ ] `scripts/export_mobile_pack.py`: `medicines.db`'den telefona uygun küçük SQLite üret
      (katalog, takma adlar, hazır chunk'lar, FTS5 indeksi; ham PDF metni ve JSON vektörleri hariç)
- [ ] `manifest.json`: sürüm, boyut, SHA-256 özeti (indirmenin bozulmadığını doğrulamak için)
- [ ] Kararlı ilaç kimliği: paket yenilense bile "ilaçlarım"daki kayıtlar aynı ilacı göstersin
- [ ] Paket boyutunu ölç ve raporla, GitHub Release olarak yayınla
- [ ] Veri kapsamı: TİTCK senkronizasyonunu sürdürüp hazır ilaç sayısını artır (şu an 220)

### Faz 3 — Telefon motoru kanıt çalışması ⚠️ kritik risk
- [ ] Modeli telefon için üret: ONNX Runtime GenAI model oluşturucusu ile Qwen2.5-0.5B-Instruct → int4/CPU
- [ ] İnce Expo yerel modülü (`mobile/modules/onnx-genai`): Android (Kotlin) tarafı önce yazılır
- [ ] Küçük deneme uygulaması: modülü senin Android telefonunda çalıştır
- [ ] Ölçümler: yükleme süresi, saniyedeki kelime (token) sayısı, bellek kullanımı
- [ ] expo-sqlite ile paket üzerinde FTS5 sorgusu
- [ ] **Karar raporu:** 0.5B mi, 1.5B mi, yoksa modelsiz (yalnızca kaynak gösteren) mod mu

### Faz 4 — Telefon ilaç motoru (Python → TypeScript)
Python modül yapısı korunur, her TS dosyası karşılığı olan Python dosyasını belirtir.
- [ ] `medicine_names.ts`: Türkçe karakter ve ilaç adı normalizasyonu
- [ ] `intents.ts`: soru niyeti (yan etki, kullanım, uyarı, etkileşim...)
- [ ] `medicine_resolution.ts`: sorudan ilacı ve etken maddeyi bulma
- [ ] `retrieval.ts`: FTS5 arama + isim önceliği
- [ ] `rag.ts`: güvenlik kuralları (kişisel doz engeli, kaynakta olmayan sayı denetimi), prompt
- [ ] `llm.ts`: ONNX Runtime GenAI modülüyle yerel model, akışlı cevap; model yoksa kaynak bölümlerini gösteren yedek mod
- [ ] Yerel modülün iOS (Swift) tarafı
- [ ] `pack_manager.ts`: paket ve model indirme, ilerleme, özet doğrulama, sürüm güncelleme
- [ ] `shared/rag_scenarios.json`: Python ve TS motorunun aynı sonucu verdiğini doğrulayan testler

### Faz 5 — Sunucu iskeleti (`server/`)
- [ ] FastAPI uygulaması, ayarlar (`.env`), loglama, `GET /health`
- [ ] SQLAlchemy + Alembic (veritabanı göçleri), `app.db`
- [ ] Hata biçimi standardı, test altyapısı (pytest + test veritabanı)

### Faz 6 — Kimlik doğrulama · *Ekran 02*
- [ ] `users` ve `profiles` tabloları
- [ ] Kayıt, giriş, erişim (access) ve yenileme (refresh) token'ları, `GET /me`
- [ ] Şifre özetleme (Argon2), giriş denemesi sınırlama
- [ ] Google/Apple ile giriş: sonraki aşamaya bırakıldı

### Faz 7 — İlaçlarım · *Ekran 06, 07*
- [ ] `user_medications`: kararlı ilaç kimliği, doz, sıklık, saatler, stok, başlangıç ve bitiş
- [ ] CRUD, aktif/geçmiş ayrımı, stok bitiş tahmini ve 3 gün kala uyarı

### Faz 8 — Hatırlatıcılar ve Ana Sayfa · *Ekran 03, 08*
- [ ] `dose_events`: planlanan saat, gerçekleşen saat, durum (alındı/atlandı/ertelendi)
- [ ] Alındı işaretlenince stoğun düşmesi
- [ ] `GET /home/today`: bugünün ilaçları, yaklaşan görevler, uyarılar
- [ ] Bildirimler telefonda yerel olarak kurulur, böylece internet yokken de çalar

### Faz 9 — Alerjiler, Boy-Kilo, Rutin Kontroller · *Ekran 09, 12, 13*
- [ ] `allergies`, `measurements` (BMI, hedef), `checkups` (sonraki kontrol tarihi hesabı)

### ━━━ AŞAMA 2: Veri Analizi ━━━

### Faz 10 — Rapor yükleme ve OCR · *Ekran 10*
- [ ] Dosya yükleme ve doğrulama (tür, boyut)
- [ ] OCR: eski koddaki PyMuPDF + Tesseract kullanılır
- [ ] Test adı, değer, birim, referans aralığı çıkarımı → **kullanıcı onayı** → `lab_results`
- [ ] Test adı ve birim normalizasyonu

### Faz 11 — Rapor karşılaştırma · *Ekran 11*
- [ ] Zaman serisi, mutlak ve yüzdesel değişim, referans aralığı durumu

### ━━━ AŞAMA 3: Gelişmiş Modüller ━━━

### Faz 12 — Akıllı modüller
- [ ] Alerji ↔ etken madde uyarısı: telefonda paket ile sunucudaki alerjiler eşleştirilir
      ("uyarı yok" demek "güvenli" demek değildir)
- [ ] Kullanım alışkanlıkları, semptom günlüğü, PDF sağlık özeti

### Faz 13 — Güvenlik, KVKK ve yayına alma
- [ ] Hesap silme, verileri dışa aktarma, audit log
- [ ] Sunucunun internete açılması (barındırma): iPhone kullanıcıları ev ağında olmayacak
- [ ] HTTPS, gizli anahtar yönetimi, yedekleme

---

## 5. MOBİL yol haritası (birlikte, öğrenerek)

Teknoloji: **React Native + Expo + TypeScript**. Aynı kod Android ve iPhone'da çalışır.
- **İlk dersler:** **Expo Go** ile çalışılır. En kolay yol budur, telefona uygulama kurmak yeterli.
- **M13'ten sonra:** yerel model modülü (ONNX Runtime GenAI) Expo Go'da çalışmadığı için
  **development build**'e geçilir. Bu, uygulamanın kendi test sürümünü telefona bir kez kurmak demektir.

| Ders | Konu | Ortaya çıkan ekran | Gerekli backend |
|------|------|--------------------|-----------------|
| M1 | JavaScript temelleri: değişken, fonksiyon, dizi/obje, `async/await` | — | — |
| M2 | TypeScript: tipler neden var | — | — |
| M3 | React temelleri: component, props, JSX, state | — | — |
| M4 | Expo kurulumu, Android telefonda Expo Go ile çalıştırma | Boş uygulama | — |
| M5 | Bileşenler ve stil, tema renkleri | 01 Açılış | — |
| M6 | Navigasyon: Expo Router, 5 sekmeli alt menü | İskelet, 04 Menü | — |
| M7 | Formlar ve doğrulama | 02 Giriş/Kayıt (görünüm) | — |
| M8 | Sunucuya bağlanma, token'ı güvenli saklama, oturum | 02 Giriş çalışır | Faz 6 |
| M9 | Listeler (`FlatList`) | 06 İlaçlarım, 07 İlaç Ekle | Faz 7 |
| M10 | Ana sayfa verisi, durum güncelleme | 03 Ana Sayfa, 08 Hatırlatıcılar | Faz 8 |
| M11 | Yerel bildirimler | Hatırlatma bildirimleri | Faz 8 |
| M12 | Pekiştirme: aynı kalıpları sen tek başına uygularsın | 09, 12, 13 | Faz 9 |
| M13 | Development build: neden gerekli, nasıl kurulur | — | Faz 3 |
| M14 | Paket/model indirme ekranı, ilerleme çubuğu | İlk kurulum ekranı | Faz 4 |
| M15 | Sohbet arayüzü, kaynak kartları, önerilen sorular | 05 Şifacı AI | Faz 4 |
| M16 | İlaç adı otomatik tamamlama (telefondaki paketten) | 07'ye ekleme | Faz 4 |
| M17 | Dosya/fotoğraf seçme ve yükleme, onay formu | 10 Raporlar | Faz 10 |
| M18 | Grafikler | 11 Karşılaştırma, 12 Boy-Kilo grafiği | Faz 11 |
| M19 | iPhone'da test, platform farkları (izinler, bildirim, klavye) | — | — |

**Tema renkleri** (belgeden): ana `#A81932`, vurgu `#E66C7C`, zemin `#FFF1F2`, kartlar beyaz.
**Alt gezinme:** Ana Sayfa · İlaçlarım · Şifacı AI · Raporlar · Profil

---

## 6. Açık sorular
- [x] Eski kod nerede? → GitHub `suaslan/sifaci`, `agent/proje-son-kontrol` dalı
- [x] Eski motor kullanılacak mı? → evet, yapısı korunarak
- [x] Motor nerede çalışacak? → telefonda, internetsiz
- [x] Kullanıcı verisi nerede? → sunucuda
- [x] Platform? → Android'de test edilir, Android + iPhone desteklenir
- [x] JavaScript düzeyi? → az, açıklamalı ilerlenir
- [x] Teslim tarihi? → belirsiz, öncelik sağlam kod
- [ ] Android telefonunun modeli ve RAM'i? (Faz 3'teki ölçüm için)
- [ ] Sunucu nerede barındırılacak? (Faz 13'e kadar karar gerekmez)

## 7. Bilinçli kararlar
- Sunucu veritabanı önce **SQLite**, yayına alırken PostgreSQL.
- MVP'de giriş **e-posta + şifre** ile. Google/Apple ile giriş sonra.
- Hatırlatma bildirimleri **telefonda yerel** kurulur.
- Telefonda önce **FTS5** araması kullanılır. Embedding sonra değerlendirilir.
- Telefonda çıkarım motoru **ONNX Runtime GenAI**. Proje adıyla ve bilgisayardaki Foundry Local ile aynı altyapı.
- Model ve ilaç paketi **ilk açılışta indirilir**, uygulamaya gömülmez.
- Model çalışmazsa **kaynak gösteren yedek mod** devreye girer. Güvenlik kuralları her zaman çalışır.
- Eski kodun yapısı korunur, Streamlit ve Next.js de dahil. Yeni kod `server/`, `mobile/` ve `shared/` altına yazılır.
- Mağaza notu (ileride): Google Play için tek seferlik 25$, Apple App Store için yıllık 99$ geliştirici hesabı gerekir.
