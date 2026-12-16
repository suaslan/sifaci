# Şifacı AI — Yol Haritası

**Proje adı:** Şifacı AI — Microsoft ONNX Runtime GenAI ve RAG Tabanlı Mobil Sağlık ve İlaç Yönetim Asistanı
**Kurum:** Malatya Turgut Özal Üniversitesi · **Çerçeve:** TÜBİTAK 2209-A araştırma önerisi + bitirme projesi

> **Yapılan ve yapılacak işler, sırasıyla: [YAPILACAKLAR.md](YAPILACAKLAR.md).** Sıra konusunda o dosya geçerlidir;
> bu dosya teknik ayrıntıyı anlatır. Her adım bitince işaretlenir (`[x]`),
> yapılanların ayrıntılı raporu `GELISIM_GUNLUGU.md` dosyasına yazılır.

**Kaynak belgeler**
| Belge | Yer | Rolü |
|-------|-----|------|
| 2209-A araştırma önerisi (V4) | Yerel, **depoda değil** (kişisel bilgi içerir) | **Yalnızca teknoloji** için esas (ör. ONNX Runtime GenAI, cihazda çalışma) |
| Mobil uygulama kapsam belgesi | [docs/Sifaci_AI_Mobil_Uygulama_Proje_Dosyasi.docx](docs/Sifaci_AI_Mobil_Uygulama_Proje_Dosyasi.docx) | **Ana belge.** Amaç, ekranlar, iş akışları, özellikler, veri modeli |
| Tasarım panosu | [docs/tasarim_panosu.png](docs/tasarim_panosu.png) | Kavramsal arayüz taslağı (nihai ekranlar değil) |

**Kural (16 Aralık 2026):** Projenin amacı, ekranları ve işleyişi **kapsam belgesine** uyar. 2209-A'dan yalnızca
teknoloji kısımları alınır. Temel amaç değişmez: yapay zekâ **tüm ilaçlarla** ilgili soruları, embedding +
FTS5 aramasıyla, bugün hazır olan ilaçlarda olduğu gibi cevaplar.

---

## 1. Proje ne yapıyor?

Android ve iPhone için **tamamen cihaz içinde, internetsiz çalışan** bir mobil sağlık asistanı:

1. **Şifacı AI (ilaç bilgi asistanı):** TİTCK KÜB/KT belgelerine dayanarak, kaynak göstererek
   soru cevaplayan RAG asistanı. Model cihazda **ONNX Runtime GenAI** ile çalışır.
2. **Kişisel sağlık yönetimi:** İlaçlarım, doz hatırlatıcıları, akıllı stok uyarıları, alerjiler,
   semptom günlüğü, boy-kilo, rutin kontroller ve doktor randevuları.
3. **Sağlık verisi analizi:** Laboratuvar raporlarını (PDF veya fotoğraf) cihaz içinde OCR ile
   okuma, **kullanıcı doğrulaması**, birim normalizasyonu, zaman serisi grafikleri.

### Değişmez ilkeler (2209-A'dan)
- 🔒 **Kişisel sağlık verisi cihazdan çıkmaz.** Bu iddia ağ trafiği testleri ve uygulama
  loglarıyla kanıtlanacak.
- 🩺 **Teşhis yok, tedavi önerisi yok.** Uygulama yalnızca güvenilir kaynaklarla bilgilendirir.
- 📊 Kullanıcı testlerinden klinik sonuç (ör. "tedaviye uyumu artırdı") **iddia edilmez**.

### Araştırma sorusu (2209-A)
> İnternet tabanlı bulut API'lerine ihtiyaç duymadan geliştirilecek ONNX Runtime GenAI tabanlı
> RAG ve OCR bütünleşik mimarisi; kaynaklı ilaç bilgisi sunma, laboratuvar raporlarından veri
> çıkarma ve sağlık verilerini cihaz içinde tutma hedeflerini teknik testlerde karşılayabilir mi?

Kodun her parçası bu soruya cevap üretecek şekilde **ölçülebilir** yazılır (bkz. bölüm 6).

---

## 2. Mimari

```
 ┌──────────────────────── TELEFON (Android + iPhone) — her şey burada ────────────────────────┐
 │  React Native + Expo (development build) + TypeScript                                       │
 │                                                                                             │
 │  EKRANLAR (sen yazarsın)                                                                    │
 │      │                                                                                      │
 │      ├─▶ İLAÇ MOTORU (src/engine)      ilaç adı çözümleme → FTS5 → güvenlik kuralları        │
 │      │        └─▶ ONNX Runtime GenAI   yerel köprü modülü → Qwen2.5-0.5B (int4)             │
 │      ├─▶ OCR MODÜLÜ (modules/ocr)      PDF metin katmanı / Tesseract → alan çıkarımı        │
 │      ├─▶ İŞ MANTIĞI (src/domain)       stok tahmini, hatırlatma planı, BMI, trendler        │
 │      ├─▶ KİŞİSEL VERİ (src/data)       şifreli SQLite (WAL) — ilaçlar, alerjiler, raporlar  │
 │      └─▶ YEREL BİLDİRİMLER             doz, stok, kontrol, randevu hatırlatmaları           │
 └──────────────────────────────────────────────▲──────────────────────────────────────────────┘
                                                │ yalnızca kişisel veri İÇERMEYEN indirme:
                                                │ ilaç paketi + model (ilk kurulumda bir kez)
 ┌──────────────── BİLGİSAYAR (geliştirme ve doğrulama) ──────────────────────────┴────────────┐
 │  VERİ FABRİKASI (eski kod, yapısı korunur)                                                  │
 │    TİTCK → PDF → OCR → bölümleme → embedding → medicines.db → YENİ: mobil ilaç paketi        │
 │  FastAPI (api.py) — masaüstü prototip ve otomatik API/değerlendirme testleri (localhost)     │
 │  Model hazırlama — ONNX Runtime GenAI model oluşturucu → telefon için int4 model             │
 └─────────────────────────────────────────────────────────────────────────────────────────────┘
```

### Neden böyle?
- **Python telefonda çalışmaz.** Eski motorun soru cevaplayan kısmı TypeScript'e **çevrilir**.
  Modül adları korunur (`intents.py` → `intents.ts`). Ağır işler Python'da kalır.
- **Hesap var, sunucu yok.** Giriş/Kayıt ekranı (Ekran 02) kapsam belgesindeki gibi durur: e-posta veya
  telefon + şifre. Hesap **yalnızca telefonda** tutulur, hiçbir yere gönderilmez. Şifrenin kendisi değil,
  geri çevrilemeyen özeti saklanır. **Uygulama kilidi** (PIN veya parmak izi) isteğe bağlı olarak kalır.
- **Veri telefonda şifreli durur.** SQLite, SQLCipher ile şifrelenir; anahtar telefonun güvenli
  deposunda (Android Keystore / iOS Keychain) tutulur.
- **ONNX Runtime GenAI için hazır React Native paketi yok.** Bu yüzden ince bir Expo yerel
  modülü yazılır: Android tarafı Kotlin, iOS tarafı Swift. 2209-A'da da "köprü geliştirilecek"
  diye yazıyor.
- **Model çalışmasa da cevap verilir.** Eski motor net prospektüs sorularını zaten modelsiz
  cevaplıyor. Model yavaşsa ya da yoksa motor kaynak bölümlerini doğrudan gösterir.
  Bu, 2209-A'daki B planının ta kendisi.
- **Telefonda da aynı arama mantığı hedeflenir:** embedding + FTS5. Embedding modelinin (~500 MB) ve vektörlerin
  telefona nasıl sığacağı A0.6'da ölçülüp kararlaştırılacak.
- **FastAPI'nin rolü:** 2209-A'ya göre FastAPI masaüstü prototipte ve otomatik testlerde
  kullanılır. Mobil sürümde sunucu yoktur.

---

## 3. Mevcut kod ve depo

**Depo:** [github.com/suaslan/sifaci](https://github.com/suaslan/sifaci) (herkese açık).
`main` dalı Eylül sürümünü (TİTCK hattı, RAG motoru, FastAPI, Next.js, Streamlit) ve Faz 0'ı içerir.

**Eski kodun yapısı korunur.** Yeni parçalar yanına eklenir:

```
sifaci/
├── src/, scripts/, tests/, api.py, config.py, app.py, frontend/   ← eski kod, korunur
│   └── + src/mobile_pack.py, scripts/export_mobile_pack.py        ← tek ekleme: paket üretimi
├── mobile/                      ← YENİ: Expo uygulaması
│   ├── app/                       ekranlar (sen)
│   ├── src/components/            ortak bileşenler (sen)
│   ├── src/engine/                ilaç motoru, Python'dan çeviri (Claude)
│   ├── src/data/                  şifreli SQLite, şema, göçler (Claude)
│   ├── src/domain/                stok, hatırlatma, BMI, trend hesapları (Claude)
│   └── modules/onnx-genai, ocr/   Kotlin + Swift yerel köprüler (Claude)
├── shared/                      ← YENİ: Python ve TS ortak test senaryoları, değerlendirme setleri
├── evaluation/                  ← YENİ: ölçüm betikleri ve sonuç tabloları (makale için)
└── docs/
```

**Veri durumu:**
- Katalogda 37.824 ilaç var.
- Bunlardan yalnızca **220'si** soru-cevaba hazır. Kapsam Faz 2'de artırılacak.

**Depoya girmeyecekler (depo herkese açık):**
- Veritabanları, PDF'ler, modeller, `.venv`
- **Kişisel veri içeren her şey.** Testlerde **yalnızca sentetik (uydurma) veri** kullanılır;
  2209-A da sentetik veriden söz ediyor. Gerçek tahlil raporları depoya asla konmaz.
- 2209-A belgesi (başvuru sahibi ve danışman adları içerir)

**Git akışı:** Her iş için `main`'den yeni dal açılır. PR doğrudan `main`'e açılır.
Testler yeşilse **sen** birleştirirsin.

---

## 4. Çalışma kuralları

### 4.1 Her adımın raporu
Her adım bitince sohbette ve `GELISIM_GUNLUGU.md` dosyasında şu başlıklar olur:
**Ne yaptım / Neden / Dosyalar / Nasıl denersin / Öğrenme notu / Sonraki adım**

### 4.2 Kod yazım kuralları
- Her dosyanın en üstünde: **bu dosya ne işe yarar, kim kullanır.**
- Her fonksiyonda Türkçe açıklama: **ne alır, ne döndürür, neden var.**
- Yorumlar "ne" değil **"neden"** anlatır.
- Değişken ve fonksiyon adları İngilizce, açıklamalar Türkçe. Dosyalar kısa, tek görevli.

### 4.3 Sağlamlık kuralları
- Her özellik testleriyle gelir. Test yoksa iş bitmiş sayılmaz.
- Python ve TypeScript motoru **aynı ortak senaryolardan** geçer (`shared/`).
- TypeScript `strict`. Kullanıcıdan gelen her veri doğrulanır (Zod).
- Veritabanı şeması **göçlerle (migration)** değişir. Uygulama güncellenince eski veri kaybolmaz.

### 4.4 Gizlilik kuralları (hipotezin dayanağı)
- Uygulama kodunda kişisel veriyi ağa gönderen **hiçbir çağrı yoktur.** Ağ yalnızca
  ilaç paketini ve modeli indirmek için kullanılır, bu istekler de kişisel veri taşımaz.
- **Analitik, reklam ve çökme raporlama SDK'sı yoktur.** Eklenen her üçüncü taraf kütüphane
  ağ davranışı açısından gözden geçirilir ve `docs/ucuncu_taraf_kutuphaneler.md` dosyasına yazılır.
- Kullanıcı tüm verisini tek dokunuşla **silebilir**. Veri yalnızca kullanıcı isterse
  dışa aktarılır (ör. doktora PDF özeti).

### 4.5 İş bölümü
- **Claude yazar:** veri fabrikası eklemeleri, ilaç motoru, yerel köprü modülleri, kişisel veri
  katmanı, iş mantığı, OCR hattı, değerlendirme araçları.
- **Sen yazarsın, Claude öğretir ve inceler:** ekranlar, bileşenler, gezinme, formlar, grafikler.

---

## 5. 2209-A iş paketleri ↔ yol haritası

Takvim 7 aydır. Başlangıç ayı henüz belli değil (bkz. bölüm 9).

| İP | Ay | 2209-A başarı ölçütü | Karşılığı |
|----|----|----------------------|-----------|
| **İP1** Mimari ve yerel altyapı | 1–2 | Veri tabanı mimarisi eksiksiz; **ONNX Runtime GenAI modeli cihazda çalışıyor** | Faz 1, 2, 3, 5 · M1–M4 |
| **İP2** Arayüz ve API | 2–4 | Ana Sayfa, İlaç Takibi, Profil kodlanmış; API uç noktaları sorunsuz | Faz 4, 6, 7, 8 · M5–M16 |
| **İP3** OCR ve RAG | 5–6 | OCR test adı/değer/birim doğruluğu; RAG kanıta dayalı doğru yanıt | Faz 4 (RAG), 9, 10 · M17–M18 |
| **İP4** Entegrasyon, test, optimizasyon | 6–7 | **Sağlık verisinin dış ağa sızmadığı loglarla doğrulanmış**; gecikme kabul edilebilir | Faz 11, 12 · M19 |

---

## 6. Değerlendirme planı (2209-A "Araştırma Değişkenleri")

Ölçümler baştan tasarlanır. Her faz kendi ölçüm aracını da üretir ve sonuçlar
`evaluation/` altında makale için tablo olarak saklanır.

| Bağımsız değişken | Bağımlı değişken (ölçülen) | Nasıl ölçülecek | Faz |
|-------------------|----------------------------|-----------------|-----|
| Soru türü (yan etki, doz, uyarı, etkileşim, serbest) | Doğru parçayı getirme, kaynak tutarlılığı, yanıt doğruluğu | Etiketli soru seti, Python ve telefonda aynı set | 4, 12 |
| Rapor biçimi (metinli PDF, taranmış PDF, fotoğraf) | Alan bazında OCR doğruluğu (test adı, değer, birim, referans, tarih) | Sentetik rapor seti + doğru cevap anahtarı | 9, 12 |
| Çevrimdışı / çevrim içi koşul | Çıkarım gecikmesi (ilk kelime, toplam), bellek, ağ trafiği | Cihaz içi ölçüm, PCAPdroid/mitmproxy ağ kaydı | 3, 12 |
| — | Hatırlatıcı zamanlama doğruluğu, stok uyarısı doğruluğu | Otomatik testler + cihazda senaryo | 7, 12 |
| — | Kullanıcıların bilgiyi anlama puanı, kullanılabilirlik | Anlama görevleri + kullanılabilirlik anketi (SUS), tanımlayıcı istatistik | 12 |

---

## 7. MOTOR VE VERİ yol haritası (Claude yazar)

### Faz 0 — Keşif ve kurulum ✅
- [x] Ortam, kapsam belgesi, 2209-A ve eski kodun incelenmesi; mimari kararlar
- [x] Eylül sürümü `main`'e alındı (PR #2), depo kurulumu ve CI (PR #4); 151/151 test geçti

### ━━━ İP1: Mimari ve yerel altyapı (Ay 1–2) ━━━

### Faz 1 — Eski motoru sağlamlaştırma ✅
- [x] `config.py`: veri klasörü Windows'ta da ortam değişkeniyle değiştirilebiliyor; `tests/conftest.py`
      testleri her zaman yalıtıyor. Windows'ta 154/154 test geçti, `medicines.db` özeti değişmedi
- [x] `docs/ilac_motoru.md`: eski motorun Türkçe rehberi ve telefona taşıma için 6 bulgu
- [x] FastAPI (`api.py`): 3 uç nokta da testli; eksik olan "aşırı uzun soru" testi eklendi

### Faz 2 — Mobil ilaç paketi
- [ ] `scripts/export_mobile_pack.py`: telefona uygun küçük SQLite (katalog, takma adlar, chunk'lar, FTS5)
- [ ] `manifest.json`: sürüm, boyut, SHA-256 özeti; kararlı ilaç kimliği
- [ ] Paket boyutunu ölç; GitHub Release olarak yayınla
- [ ] Veri kapsamı: TİTCK senkronizasyonunu sürdürüp hazır ilaç sayısını artır (şu an 220)

### Faz 3 — Telefon motoru kanıtı ⚠️ İP1'in başarı ölçütü
- [ ] Modeli telefon için üret: ONNX Runtime GenAI model oluşturucu ile Qwen2.5-0.5B-Instruct → int4/CPU
- [ ] İnce Expo yerel modülü `mobile/modules/onnx-genai`: önce Android (Kotlin)
- [ ] Samsung Galaxy A35'te ölçüm: yükleme süresi, ilk kelime gecikmesi, saniyedeki token, bellek, ısınma
- [ ] **Karar raporu:** model boyutu ve bağlam uzunluğu; gerekirse B planı (modelsiz kaynak gösterme)

### Faz 5 — Cihaz içi kişisel veri katmanı (İP1: "veri tabanı mimarisi")
- [ ] Şifreli SQLite (expo-sqlite + SQLCipher), WAL modu, anahtar güvenli depoda
- [x] Şema ve göç sistemi (`mobile/src/data/`)
- [x] Tablolar: `users`, `profiles`, `user_medications`, `dose_events`, `allergies`, `checkups`, `measurements`,
      `reports`, `lab_results`, `notifications`, `symptom_events`, `symptom_medication_links`, `audit_log`
- [ ] Repository modülleri ve sentetik veriyle testler
- [ ] "Tüm verilerimi sil" işlevi

### ━━━ İP2: Arayüz ve uygulama işlevleri (Ay 2–4) ━━━

### Faz 4 — Telefon ilaç motoru (Python → TypeScript)
- [ ] `medicine_names.ts`, `intents.ts`, `medicine_resolution.ts`, `dosage_parser.ts`
- [ ] `retrieval.ts` (FTS5 + isim önceliği), `rag.ts` (güvenlik kuralları, doğrudan cevap, prompt)
- [ ] `llm.ts`: ONNX Runtime GenAI ile akışlı cevap; model yoksa kaynak gösteren mod
- [ ] `pack_manager.ts`: paket ve model indirme, ilerleme, özet doğrulama, güncelleme
- [ ] `shared/rag_scenarios.json`: Python ve TS motorunun aynı davrandığını doğrulayan testler
- [ ] Yerel modülün iOS (Swift) tarafı

### Faz 6 — İlaçlarım (Ekran 06, 07)
- [ ] İlaç ekleme (paketten ilaç seçimi), doz, sıklık, saatler, stok, başlangıç ve bitiş
- [ ] Stok bitiş tahmini ve bitişe 3 gün kala uyarı

### Faz 7 — Hatırlatıcılar ve Ana Sayfa (Ekran 03, 08)
- [ ] Günlük doz planı üretimi; alındı, atlandı, ertelendi, gecikti durumları; alınınca stok düşer
- [ ] Yerel bildirim planlayıcısı (saat dilimi, telefon yeniden başlatılması, ertelenme)
- [ ] Ana sayfa verisi: bugünkü ilaçlar, yaklaşan görevler, uyarılar

### Faz 8 — Alerjiler, Boy-Kilo, Kontroller, Randevular, Semptom Günlüğü (Ekran 09, 12, 13 + yeni)
- [ ] Alerjiler (acil durumda göster), boy-kilo (BMI, hedef), rutin kontroller (sonraki tarih)
- [ ] (İsteğe bağlı) Doktor randevuları: yalnızca 2209-A'da var, kapsam belgesinde yok
- [ ] **Semptom günlüğü**: belirti türü, başlangıç-bitiş, 1–10 şiddet, not; ilaçla aynı zaman çizelgesi
      (dil kuralı: "birlikte görülmek, ilacın neden olduğunu kanıtlamaz")

### ━━━ İP3: OCR ve RAG (Ay 5–6) ━━━

### Faz 9 — Cihaz içi rapor okuma (Ekran 10)
- [ ] OCR kanıtı: cihaz içi Tesseract (2209-A'nın dayandığı motor) ile Google ML Kit'i karşılaştır;
      ağ davranışını da ölç ve seçimi raporla
- [ ] PDF metin katmanı varsa doğrudan oku, yoksa OCR uygula (yerel modül)
- [ ] Test adı, değer, birim, referans aralığı ve tarih çıkarımı; test adı ve birim normalizasyonu
- [ ] **"Okunan verileri doğrula" ekranı için veri yapısı**: düzeltmeden kayıt olmaz
- [ ] Sentetik rapor seti ve OCR doğruluk ölçümü
- [ ] (Uzatma) Reçete okuma: 2209-A'da geçiyor, laboratuvar raporundan sonra değerlendirilir

### Faz 10 — Rapor karşılaştırma (Ekran 11)
- [ ] Aynı testin zaman serisi; mutlak ve yüzdesel değişim; referans aralığı durumu
- [ ] Dil kuralı: yalnızca betimleme yapılır, yorum, tanı ya da tedavi önerisi yapılmaz

### ━━━ İP4: Entegrasyon, test ve optimizasyon (Ay 6–7) ━━━

### Faz 11 — Akıllı modüller
- [ ] Alerji ↔ etken madde uyarısı, kaynaklı ("uyarı yok" demek "güvenli" demek değildir)
- [ ] İlaç etkileşimi uyarısı, kaynaklı (kapsam belgesi, Aşama 3)
- [ ] Semptom analizi: ilaca başlamadan önceki ve sonraki sıklık; semptom özeti PDF'i
- [ ] Kullanım alışkanlıkları (alındı, gecikti, atlandı dağılımı)
- [ ] Doktora paylaşılabilir sağlık özeti PDF'i: cihazda üretilir, kullanıcı kendisi paylaşır

### Faz 12 — Değerlendirme ve gizlilik kanıtı
- [ ] **Ağ trafiği testi:** tanımlı senaryolarda kişisel verinin dışarı çıkmadığının PCAPdroid/mitmproxy kaydı ve uygulama loglarıyla kanıtı
- [ ] Üçüncü taraf kütüphane denetimi, uygulama kilidi, veri silme testleri (KVKK kontrol listesi)
- [ ] RAG ve OCR doğruluk ölçümlerinin son çalıştırması; gecikme ve bellek optimizasyonu
- [ ] Kullanıcı testi materyalleri: anlama görevleri, kullanılabilirlik anketi; sonuç tabloları

---

## 8. MOBİL yol haritası (birlikte, öğrenerek)

Teknoloji: **React Native + Expo + TypeScript**. Aynı kod Android ve iPhone'da çalışır.
- **M1–M12:** **Expo Go** ile çalışılır.
- **M13'ten sonra:** yerel modüller (ONNX, OCR, şifreli SQLite) Expo Go'da çalışmadığı için
  **development build**'e geçilir.

| Ders | Konu | Ortaya çıkan ekran | Gerekli |
|------|------|--------------------|---------|
| M1 | JavaScript temelleri: değişken, fonksiyon, dizi/obje, `async/await` | — | — |
| M2 | TypeScript: tipler neden var | — | — |
| M3 | React temelleri: component, props, JSX, state | — | — |
| M4 | Expo kurulumu, Samsung A35'te Expo Go ile çalıştırma | Boş uygulama | — |
| M5 | Bileşenler ve stil, tema renkleri | 01 Açılış | — |
| M6 | Navigasyon: Expo Router, 5 sekmeli alt menü | İskelet, 04 Menü | — |
| M7 | Formlar ve doğrulama | 07 İlaç Ekle (görünüm), 02 Profil oluşturma | — |
| M8 | Veri katmanını kullanma: async veri okuma/yazma, hook'lar | 06 İlaçlarım | Faz 5–6 |
| M9 | Listeler (`FlatList`), sekmeler (Aktif/Geçmiş) | 06 İlaçlarım tamam | Faz 6 |
| M10 | Ana sayfa, durum güncelleme (alındı, atlandı) | 03 Ana Sayfa, 08 Hatırlatıcılar | Faz 7 |
| M11 | Yerel bildirimler ve izinler | Hatırlatma bildirimleri | Faz 7 |
| M12 | Pekiştirme: aynı kalıplarla tek başına çalışma | 09, 12, 13, Randevular, Semptom günlüğü | Faz 8 |
| M13 | Development build: neden gerekli, A35'e kurulum | — | Faz 3 |
| M14 | İlk kurulum ekranı: paket ve model indirme, ilerleme | Kurulum sihirbazı | Faz 4 |
| M15 | Sohbet arayüzü, akışlı cevap, kaynak kartları, önerilen sorular | 05 Şifacı AI | Faz 4 |
| M16 | Otomatik tamamlama (telefondaki ilaç paketinden) | 07'ye ekleme | Faz 4 |
| M17 | Kamera ve dosya seçme, **doğrulama formu** | 10 Raporlar | Faz 9 |
| M18 | Grafikler | 11 Karşılaştırma, 12 Boy-Kilo grafiği | Faz 10 |
| M19 | Uygulama kilidi (biyometrik), iPhone'da test, platform farkları | 02 Giriş/Kayıt, kilit | Faz 12 |

**Tema renkleri:** ana `#A81932`, vurgu `#E66C7C`, zemin `#FFF1F2`, kartlar beyaz.
**Alt gezinme:** Ana Sayfa · İlaçlarım · Şifacı AI · Raporlar · Profil
**Tasarım notu:** Panodaki "Google/Apple ile devam et" butonları kaldırılır, çünkü bunlar
internet ve dış hizmet ister; hesap yalnızca telefonda durur.

---

## 9. Riskler ve B planları

| Risk | Kaynak | B planı |
|------|--------|---------|
| Model A35'te yavaş çalışır veya ısınır | 2209-A İP3 | Daha küçük veya daha çok sıkıştırılmış model, kısa bağlam; yine yetmezse kaynak gösteren modelsiz mod |
| OCR birim veya tabloyu yanlış okur | 2209-A İP3 | Kaydetmeden önce "Okunan Verileri Doğrula" ekranı (insan onayı) |
| ONNX Runtime GenAI köprüsü iOS'ta sorun çıkarır | Bizim analiz | Önce Android'de tamamla; iOS'u ayrı iş olarak planla |
| Bir kütüphane gizlice ağ isteği yapar | 2209-A KVKK | Her kütüphane denetlenir, ağ trafiği testi CI'dan bağımsız tekrarlanır |
| Telefon kaybolursa veri gider | Bizim analiz | Kullanıcının kendi başlattığı şifreli dışa aktarma (Aşama 3, isteğe bağlı) |
| Hazır ilaç sayısı az kalır (220) | Bizim analiz | Faz 2'de senkronizasyonu sürdürmek |

---

## 10. Açık sorular
- [x] Kişisel veri nerede? → **telefonda** (2209-A'ya uyuldu, 13 Aralık)
- [ ] Danışmana sorulacak: kullanıcı testleri ve anketler için **etik kurul onayı** gerekiyor mu?
- [ ] 2209-A'daki İP2 ölçütü "FastAPI üzerinden veri tabanıyla haberleşen API uç noktaları" diyor;
      mobil sürümde sunucu yok. Bu cümlenin "masaüstü prototip API'si" olarak netleştirilmesi önerilir.
- [ ] 7 aylık takvimin başlangıç ayı?
- [ ] Sunucu barındırma sorusu kapandı: sunucu yok.
- [x] Profilde zorunlu sağlık alanlarının kesin listesi → onaylandı (16 Aralık) ([docs/uygulama_akisi.md](docs/uygulama_akisi.md) bölüm 6'daki öneri)
- [x] Giriş/Kayıt ekranı (Ekran 02) → **geri geldi**, hesap yalnızca telefonda (16 Aralık)
- [x] Şifre unutulursa → kayıtta bir kez gösterilen **kurtarma kodu** (16 Aralık)

## 11. Faz 1'den sonra: adım adım plan

İki hat **paralel** ilerler:
- 🔧 **Motor hattı:** Claude yazar, sen incelersin.
- 📱 **Ders hattı:** Claude öğretir, sen yazarsın.

Ders hattı ilk haftalarda backend beklemez. Her adımın sonunda bir PR açılır ve sen birleştirirsin.

### Bölüm A0 — 🎯 TAM KAPSAM: tüm TİTCK ve KÜB/KT verisi (öncelik 1, 13 Aralık kararı)

> **Gereksinim:** Şifacı AI, TİTCK listesindeki **tüm ilaçlar ve tüm KÜB/KT belgeleri** üzerinde
> sorunsuz çalışmalı. Ölçümler: 30.454 belge, belgesi olan 15.263 ilaç, ~660 MB ham metin.
> **Yarım kalmanın nedeni disk değil RAM'di** (16 Aralık): model tek metinde anlık ~2 GB ek bellek istiyor.

| # | Ne yapılacak | Neden |
|---|--------------|-------|
| A0.1 ✅ | **Bellek sorununu çöz:** bellek azsa bekle, hata olursa modeli yeniden yükle, her belgeyi hemen kaydet, açılmazsa güvenle duraklat; işlemeyi ekran kartına al | Bellek hatası belgeleri başarısız sayıyordu; ekran kartı ~3 kat hızlı |
| A0.2 ⏳ | **Tüm veriyi işle:** 30.454 belge aynı modelle, embedding'leriyle işlenir; `--resume` ile sürer, hatalar sınıflandırılır | Tam kapsamın ön koşulu |
| A0.3 | **Saklama politikası:** PDF'ten metin çıkarıldıktan sonra PDF'i tutma veya silme seçeneği; içerik özetiyle değişiklik takibi | Disk kullanımını öngörülebilir kılmak |
| A0.4 | **Tekilleştirme:** Aynı içerikli belgeleri (ör. aynı firmanın farklı ambalajları) tek kopya olarak sakla | Bilgisayarda ve telefonda yer kazanmak |
| A0.5 | **Cevap kalitesi:** "Admiraz 1 mg kullanmadan önce…" sorusu kaynak varken cevapsız kalıyor; bazı "uyarıları nelerdir?" cevapları anlamsız. Nedenlerini bul, düzelt, senaryo testi ekle | Embedding **zorunlu kalır** (16 Aralık); hedef her ilaca düzgün cevap |
| A0.6 | **Telefon paketi boyut stratejisi:** yalnızca gerekli bölümler, sıkıştırma, tekilleştirme, FTS indeks boyutu; hedef boyut belirleme | ~660 MB ham metin telefona olduğu gibi sığmaz |
| A0.7 | **Ölçek testleri:** Tüm veriyle ilaç bulma ve arama süresi (bilgisayarda ve A35'te), doğruluk örneklemi | "Sorunsuz çalışma" iddiasını ölçmek |

> 🔒 **Gizlilik notu (A0.6):** "Kullanıcının sorduğu ilacı o an indir" yaklaşımı **kullanılmaz.**
> İndirme isteği hangi ilaca bakıldığını dışarıya söyler; bu, 2209-A'nın "veri dışarı çıkmaz"
> hipoteziyle çelişir. Paket bütün olarak (gerekirse sıkıştırılmış parçalar hâlinde) indirilir.

### Bölüm A — İlaç paketi ve ilk dersler (İP1, Ay 1)

| # | Hat | Ne yapılacak | Çıktı | Nasıl kontrol edersin |
|---|-----|--------------|-------|------------------------|
| A1 | 🔧 | **Paket tasarımı:** telefona hangi tablo ve sütunların gideceği; kararlı ilaç kimliği (barkod mu, ruhsat no mu?); önceden normalize edilmiş etken madde sütunu | `docs/mobil_paket.md` + karar | Belgeyi oku, kimlik seçimini onayla |
| A2 | 📱 | **M1 – JavaScript temelleri:** değişken, fonksiyon, dizi/obje, `async/await` | `dersler/M1/` alıştırmaları | Alıştırmaları sen yazarsın, Claude inceler |
| A3 | 🔧 | **Paket üretim betiği** (`scripts/export_mobile_pack.py`) + sentetik veriyle testler | Gerçek veriden ilk paket, boyut raporu | `python -m scripts.export_mobile_pack` komutunu çalıştır, çıkan boyutu gör |
| A4 | 📱 | **M2 – TypeScript:** tipler, arayüzler, neden `strict` | `dersler/M2/` | Tip hatalarını sen düzeltirsin |
| A5 | 🔧 | **Veri kapsamı:** A0 kapsamında **tümü** hedeflenir (hedef sayı seçme kalktı, 13 Aralık) | Hazır ilaç sayısı 220 → belgesi olan tüm ilaçlar | `/health` ve `data_coverage.py` ile önce/sonra sayısı |
| A6 | 🔧 | **Paketi yayınlama:** GitHub Release `pack-v0.1` + `manifest.json` (SHA-256) | İndirilebilir paket | Release sayfasında dosyayı gör |

### Bölüm B — Telefonda model kanıtı (İP1'in başarı ölçütü, Ay 1–2)

| # | Hat | Ne yapılacak | Çıktı | Nasıl kontrol edersin |
|---|-----|--------------|-------|------------------------|
| B1 | 🔧 | **Modeli telefon için üretme:** ONNX Runtime GenAI model oluşturucu ile Qwen2.5-0.5B → int4/CPU. Önce bilgisayarda aynı motorla Türkçe kalite denemesi | `models/` altında telefon modeli + kısa kalite raporu | Aynı 10 soruyu Foundry ve ONNX ile karşılaştıran tabloyu oku |
| B2 | 📱 | **M3 – React temelleri:** component, props, state | `dersler/M3/` | — |
| B3 | 📱 | **M4 – Expo kurulumu:** `mobile/` projesini **sen** oluşturursun; A35'e Expo Go kurulur, ilk ekran telefonda açılır | Telefonunda çalışan boş uygulama | Kendi gözünle telefonda gör 🎉 |
| B4 | 🔧 | **Yerel köprü modülü** `mobile/modules/onnx-genai` (Android, Kotlin): modeli yükle, soru gönder, cevabı akışla al | Köprü + test ekranı | — |
| B5 | 📱🔧 | **M13 – Development build:** A35'te geliştirici seçeneklerini ve USB hata ayıklamayı açarsın, uygulamanın kendi test sürümü kurulur | A35'te modelin ilk cevabı | Telefonda soruya cevap geldiğini gör |
| B6 | 🔧 | **Ölçüm ve karar raporu:** yükleme süresi, ilk kelime gecikmesi, token/sn, bellek, ısınma | `evaluation/faz3_cihaz_olcumu.md` | **İP1'in "model cihazda çalışıyor" ölçütü burada karşılanır** |

> B5 için senden: ücretsiz bir **Expo hesabı** ve A35'te geliştirici seçeneklerini açmak
> (Ayarlar → Telefon hakkında → Yazılım bilgileri → "Yapım numarası"na 7 kez dokun).
> Hazırlığı adım geldiğinde birlikte yaparız.

### Bölüm C — Kişisel veri ve ilk gerçek ekranlar (İP1 → İP2, Ay 2–3)

| # | Hat | Ne yapılacak | Çıktı |
|---|-----|--------------|-------|
| C1 | 🔧 | **Faz 5 — Şifreli SQLite veri katmanı:** şema, göçler, repository'ler, "tüm verimi sil" | `mobile/src/data/` + testler |
| C2 | 📱 | **M5 – Bileşenler ve tema** → 01 Açılış ekranı | İlk tasarım ekranın |
| C3 | 📱 | **M6 – Navigasyon** → 5 sekmeli alt menü, 04 Menü | Uygulama iskeleti |
| C4 | 🔧 | **Faz 6 — İlaçlarım iş mantığı:** ekleme, stok, bitiş tahmini | `mobile/src/domain/` + testler |
| C5 | 📱 | **M7 – Formlar** → 07 İlaç Ekle, 02 Profil | — |
| C6 | 📱 | **M8–M9 – Veri katmanını kullanma, listeler** → 06 İlaçlarım **gerçek veriyle** | İlk çalışan özellik |

### Bölüm D ve sonrası (özet)
- **D – Hatırlatıcılar:** Faz 7 + M10–M11. Bildirimler A35'te çalar.
- **E – Şifacı AI ekranı:** Faz 4 (motorun TypeScript'e çevrilmesi) + M14–M16. **Telefonda internetsiz soru-cevap.**
- **F – Diğer modüller:** Faz 8 + M12 (alerji, boy-kilo, kontrol, randevu, semptom günlüğü).
- **G – Raporlar ve OCR:** Faz 9–10 + M17–M18 (İP3).
- **H – Kanıt ve test:** Faz 11–12 + M19 (İP4): ağ trafiği testi, ölçümler, kullanıcı testleri.

**Neden bu sıra?**
1. En büyük teknik risk (modelin telefonda çalışması) en başta çözülür. Sorun çıkarsa erken öğreniriz.
2. İP1'in iki başarı ölçütü ("veri tabanı mimarisi" ve "model cihazda") ilk iki ayda karşılanır.
3. Dersler ilk günden başlar. B3'te uygulamayı kendi telefonunda görürsün.

## 12. Bilinçli kararlar
- Her şey cihazda: ilaç motoru, OCR ve kişisel veri. Sunucu yok; **kullanıcı hesabı yalnızca telefonda** (16 Aralık).
- Çıkarım motoru **ONNX Runtime GenAI** (Kotlin + Swift köprü), model Qwen2.5-0.5B int4.
- Kişisel veri **şifreli SQLite** (SQLCipher), WAL modu.
- Eski kodun yapısı korunur (Streamlit ve Next.js dahil); FastAPI masaüstü prototip ve test katmanıdır.
- Arama mantığı değişmez: embedding + FTS5. Telefondaki boyut çözümü A0.6'da belirlenir.
- Model ve ilaç paketi ilk açılışta indirilir; bu indirmeler kişisel veri taşımaz.
- Testlerde yalnızca sentetik veri kullanılır.
- Mağaza notu (ileride): Google Play için tek seferlik 25$, Apple için yıllık 99$ geliştirici hesabı.

### Uygulama akışı kararları (13 Aralık) — ayrıntı: [docs/uygulama_akisi.md](docs/uygulama_akisi.md)
- İlk açılışta **bilgilendirme ve KVKK onay ekranı** var.
- Profilde **sağlık açısından önemli alanlar zorunlu** (her birinde "Bilmiyorum" seçeneği var), diğerleri isteğe bağlı.
- Yapay zekâ modeli **Şifacı AI ilk kez açıldığında** indirilir, ilk kurulumda değil.
- **Uygulama kilidi isteğe bağlı.**
- **Erteleme süresini kullanıcı seçer**; varsayılan süre Ayarlar'dan değiştirilebilir.
- Şifacı AI **tüm TİTCK ve KÜB/KT verisi** üzerinde çalışmalı (bkz. adım A0).
