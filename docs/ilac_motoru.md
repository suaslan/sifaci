# İlaç Motoru — Nasıl Çalışır?

> **Bu rehber kimin için?** Kodu yazmamış ama sahibi olan, okuyup anlaması ve savunması
> gereken kişi için. Her modülde dört soruya cevap verilir: **Görevi ne?**,
> **Nasıl çalışır?**, **Kim çağırır?**, **Telefona taşınacak mı?**
>
> Kod yolları depo köküne göredir. Fonksiyon adları kodda arama yapabilmen için aynen verilmiştir.

---

## 1. Büyük resim

Motor iki ayrı akıştan oluşur:

| Akış | Ne zaman çalışır? | Nerede çalışacak? |
|------|-------------------|-------------------|
| **A. Veri hazırlama** (TİTCK → veritabanı) | Ara sıra, elle başlatılır; saatler sürebilir | Bilgisayarda kalır ("veri fabrikası") |
| **B. Soru cevaplama** (soru → kaynaklı cevap) | Kullanıcı her soru sorduğunda, saniyeler içinde | **Telefona taşınacak** (TypeScript'e çevrilerek) |

### A. Veri hazırlama akışı

```
TİTCK sitesi: ürün listesi (.xlsx) + KÜB/KT PDF bağlantıları
   │
   ▼
scripts/sync_titck.py ............ başlatıcı (--bootstrap | --update | --resume)
   │  ürünleri ve takma adları kaydeder, belge bağlantılarını toplar
   ▼
src/titck_pipeline.py ............ run_document_pipeline(): 4 aşamalı üretim bandı
   ├─ İNDİR     _download_worker   (6 paralel, yalnızca resmi TİTCK adresleri)
   ├─ AYRIŞTIR  _parse_worker      (PyMuPDF; metni olmayan sayfada Tesseract OCR)
   │              └─ src/leaflet_parser.py: resmi başlıklara göre bölümleme
   ├─ EMBED     _embedding_worker  (32'li gruplar, src/embeddings.py)
   └─ YAZ       _database_writer   (tek yazıcı, 500'lük toplu işlem)
   ▼
data/medicines.db
```

### B. Soru cevaplama akışı

```
"Parol'un yan etkileri nelerdir?"
   │
   ▼
api.py  POST /api/chat
   ▼
src/rag.py  answer_query()  ─────────────── orkestra şefi
   │
   ├─ src/retrieval.py  get_top_chunks()  ── "ilgili parçaları bul"
   │     ├─ src/intents.py      detect_intent()            → "SIDE_EFFECTS"
   │     ├─ src/database.py     find_candidate_medicines() → PAROL ürünleri
   │     ├─ src/dosage_parser.py extract_query_age()       → soruda yaş var mı?
   │     ├─ src/database.py     search_medicine_chunks_fts() (FTS5 araması)
   │     └─ src/embeddings.py   (varsa) anlam benzerliği
   │
   ├─ Güvenlik kapısı: parça yoksa "bilgi yok"; kişiye özel doz sorusuysa engelle
   ├─ Doğrudan cevap: net prospektüs sorusu → MODELSİZ, kaynaktan
   ├─ Model: yalnızca serbest sorularda (src/foundry_client.py)
   └─ Son kontrol: uydurma sayı, "bilgi yok" yanılgısı, ciddi yan etki uyarısı
   ▼
src/response_format.py → cevap + kaynaklar + uyarı → api.py → kullanıcı
```

---

## 2. Veritabanı: hangi tablo ne tutar?

Şema `src/database.py` → `initialize_database()` içinde tanımlıdır.

| Tablo | Ne tutar? | Örnek |
|-------|-----------|-------|
| `medicines` | Her ilaç ürünü (TİTCK listesinden): ad, etken madde, firma, barkod, ruhsat | PAROL 500 MG TABLET · parasetamol |
| `medicine_aliases` | Bir ilacın aranabilir adları, normalize edilmiş | "parol", "parol 500" |
| `documents` | KÜB/KT PDF kayıtları ve indirme/ayrıştırma durumları | KT · PENDING / DONE / FAILED_PERMANENT |
| `document_chunks` | PDF'ten çıkan bölüm parçaları + embedding vektörü (JSON) | `chunk_type = common_side_effects` |
| `medicine_chunks_fts` | `document_chunks` için FTS5 tam metin indeksi | kelime araması |
| `medicine_dosage_rules` | Kaynakta açıkça yazan yaş, sıklık ve yol kuralları | "12 yaş üstü, günde 3 kez" |
| `sync_runs`, `sync_errors`, `sync_state` | TİTCK aktarımının ilerlemesi, hataları, kaldığı yer | `--resume` buradan devam eder |
| `ilacabak_documents` | İkincil kaynak (İlacabak) eşleşmeleri | — |
| `pending_document_links` | Hangi ilaca ait olduğu kesinleşmeyen belgeler | birleştirilmez, incelenir |

**Kaynak önceliği** (`search_medicine_chunks_fts` içinde): KÜB = 500 > KT = 450 > diğer = 300.
Aynı bilgi iki kaynakta varsa resmi KÜB önce gelir.

---

## 3. Modül modül

### 3.1 `config.py` — tüm ayarlar tek yerde
- **Görevi:** Model adları, eşik değerleri, klasör yolları ve sistem prompt'u (`RAG_SYSTEM_PROMPT`).
- **Önemli değerler:** `RETRIEVAL_TOP_K=5`, `MINIMUM_SIMILARITY_SCORE=0.35`,
  `MEDICINE_NAME_BOOST=0.25`, `MAX_CHUNK_CHARS=1200`, `CHAT_TEMPERATURE=0.0`.
- **Veri klasörü:** `SIFACI_STORAGE_ROOT` ortam değişkeni, yoksa Windows'ta `D:\SifaciAI`.
  Testler `tests/conftest.py` sayesinde her zaman geçici bir klasör kullanır.
- **Telefona:** Eşikler ve sabit metinler `mobile/src/engine/config.ts` olarak çevrilir.

### 3.2 `src/medicine_names.py` — ilaç adını standart biçime getirme
- **Görevi:** "PAROL 500 mg", "parol" ve "Parol" ifadelerinin aynı şeye işaret ettiğini anlamak.
- **Fonksiyonlar:**
  - `normalize_medicine_name()`: küçük harf, Türkçe karakter sadeleştirme, gereksiz işaretleri silme
  - `generate_medicine_aliases()`: bir ürün için güvenli takma adlar üretir; farklı doz ve formları **birleştirmez**
  - `fuzzy_name_score()`: 0–1 arası yazım benzerliği (RapidFuzz)
- **Telefona:** Evet. **Dikkat:** Python'un `casefold` ve Unicode davranışı ile JavaScript'inki
  farklıdır ("İ" harfi gibi). Ortak test senaryolarıyla birebir aynı çıktı doğrulanmalı.

### 3.3 `src/intents.py` — soru ne soruyor?
- **Görevi:** Modelsiz, kural tabanlı **soru niyeti** tespiti. 20 niyet var.

| Niyet | Tetikleyen ifadeler (örnek) | Aranan bölümler |
|-------|----------------------------|-----------------|
| `SIDE_EFFECTS` | yan etki, istenmeyen etki | common/serious side effects |
| `SERIOUS_SIDE_EFFECTS` | ciddi/ağır/acil yan etki | serious_side_effects, warnings |
| `DOSAGE` / `FREQUENCY` | doz, kaç mg / günde kaç, kaç kez | dosage, frequency, usage |
| `USAGE` | nasıl kullanılır, aç karnına | usage, route, dosage |
| `INDICATION` | ne için, ne işe yarar | indications |
| `PREGNANCY` / `BREASTFEEDING` | hamile, gebelik / emzirme | pregnancy / breastfeeding |
| `INTERACTION` | etkileşim, birlikte kullan | interactions |
| `MISSED_DOSE` / `OVERDOSE` | dozu unuttum / fazla aldım | missed_dose / overdose |
| … | (tam liste `INTENT_TERMS` içinde) | |
| `GENERAL` | hiçbiri eşleşmezse | hepsi |

- **Nasıl çalışır?** (`detect_intent`)
  1. Metin normalize edilir: "ı"→"i", "ş"→"s", aksanlar silinir, yalnızca harf ve rakam kalır.
  2. "yan etki" özel olarak kontrol edilir; yanında "ciddi/ağır/acil" varsa `SERIOUS_SIDE_EFFECTS` olur.
  3. `INTENT_TERMS` **sırayla** denenir. Sıra önemlidir, çünkü "ciddi yan etki" "yan etki"den önce gelmeli.
  4. Hiçbiri tutmazsa yazım hatalarına karşı bulanık eşleşme yapılır (`fuzz.ratio ≥ 86`, yalnızca 3 niyet için).
- `chunk_supports_intent()`: Bir parçanın o niyete gerçekten cevap verip vermediğini kontrol eder.
- `intent_search_text()`: FTS araması için **kullanıcının kelimeleri yerine niyete özgü kanıt terimlerini** döndürür.
  Örneğin `SIDE_EFFECTS` için "yan etkiler istenmeyen etkiler".
- **Telefona:** Evet, birebir çevrilir. En kolay ve en çok test edilmesi gereken modül budur.

### 3.4 `src/database.py` — veri erişimi (3.400 satır)
Dosya büyük, ama soru cevaplarken kullanılan kısmı küçük:
- **`find_candidate_medicines()`**: Sorudaki ilacı **kademeli** olarak bulur. Bir kademe sonuç verirse sonrakilere geçilmez:
  1. **Tam takma ad:** sorunun içinde bir takma ad geçiyor mu? En uzun eşleşme kazanır.
  2. **Etken madde:** "parasetamol yan etkileri" gibi sorular için.
  3. **Önek:** "paro…"
  4. **İçerme:** "…arol…"
  5. **Bulanık eşleşme:** yazım hataları için.
- **`search_medicine_chunks_fts()`**: Yalnızca bulunan ilaçların parçalarında FTS5 araması yapar.
  3 harften kısa kelimeleri atar, kelimeleri `"kelime"*` biçiminde VEYA ile birleştirir, `bm25` ile sıralar.
- **`get_chunks()`**: Bir ilacın tüm parçalarını getirir.
- **`SQLiteConnectionManager`**: Veri hazırlamada tek yazıcı ve çok okuyucu düzeni (WAL modu).
- **Telefona:** Yalnızca okuma kısmı çevrilir (`mobile/src/engine/pack_db.ts`). Yazma ve senkronizasyon bilgisayarda kalır.

### 3.5 `src/dosage_parser.py` — doz cümlelerinden kural çıkarma
- **Görevi:** Kaynak metindeki yaş aralığı, sıklık ("günde 3 kez", "8 saatte bir"), uygulama yolu ve süreyi
  **yalnızca açıkça yazıyorsa** çıkarır. Tahmin yapmaz.
- `extract_query_age()`: Soruda geçen yaşı bulur ("12 yaşındaki çocuk").
- **Telefona:** Evet. Düzenli ifadeler (regex) JavaScript'e çevrilirken Türkçe karakterlere dikkat edilmeli.

### 3.6 `src/retrieval.py` — ilgili parçaları bulma (motorun kalbi)
`get_top_chunks(query)` adımları:
1. Niyeti bul (`detect_intent`) ve aday ilaçları bul (`find_candidate_medicines`).
2. Aday yoksa benzer ilaç önerileri hazırla (`_suggestion_queries`), örneğin "Şunu mu demek istediniz?".
3. Adayları daralt:
   - `_same_commercial_brand_candidates`: "PAROL" sorusuna "PAROL PLUS"ı karıştırmaz.
   - `_narrow_candidates_by_explicit_product`: Soruda "500 mg" yazıyorsa o ürünü seçer.
4. `_processed_candidates`: Yalnızca **embedding'i hazır** adayları tutar. ⚠️ Telefon notu aşağıda.
5. Doz, sıklık ve kullanım sorularında yapılandırılmış kurallar ve yaşa uygun kurallar öne alınır.
6. Parçalar niyete göre süzülür (`chunk_supports_intent`).
7. FTS5 araması ve (varsa) embedding benzerliği (`cosine_similarity`) yapılır, sonuçlar birleştirilir (`_merge_results`).
8. Sıralamada kaynak önceliği (`_source_rank`) ve bölüm uygunluğu (`_section_rank`) dikkate alınır.
- **Telefona:** Evet, en büyük çeviri işi bu modül.

### 3.7 `src/rag.py` — orkestra şefi ve güvenlik
`answer_query(question)` adımları:
1. `get_top_chunks()` ile parçaları al. Hiç parça yoksa sabit "bilgi yok" cevabı döner.
2. **Kişiye özel istek engeli** (`_is_personalized_treatment_request`): "70 kiloyum kaç tane alayım",
   "çocuğuma ne kadar vereyim", "dozu iki katına çıkarabilir miyim" gibi sorular **model çağrılmadan** engellenir.
3. **Doğrudan cevap** (`_grounded_field_fallback`): Soru net bir prospektüs alanını soruyorsa cevap
   **model kullanılmadan** doğrudan kaynak maddelerinden oluşturulur. Hızlı ve uydurmasızdır.
4. Değilse model çağrılır. Prompt'a soru, güvenlik işaretleri ve kaynak blokları konur (`build_retrieved_context`).
   Kaynak metin "güvenilmeyen veri" olarak işaretlenir, böylece içine gizlenmiş talimatlar uygulanmaz.
5. **Son kontroller:**
   - `_contains_unsupported_quantity`: Model kaynakta olmayan bir sayı ve birim (mg, tablet, gün…) yazdıysa **cevap reddedilir**.
   - `_looks_like_missing_information`: Model "bilgi yok" dedi ama kaynak varsa kaynak gösterilir.
   - `_model_answer_needs_grounded_fallback`: Anlamsız veya aşırı uzun cevap kaynak özetiyle değiştirilir.
   - `_has_critical_source`: Kaynakta ciddi yan etki varsa cevabın başına uyarı eklenir.
6. `_finalize`: Kaynak listesi ve "kişisel tıbbi değerlendirme yerine geçmez" uyarısı eklenir.
- **Telefona:** Evet. Güvenlik kuralları modelden bağımsızdır, telefonda da **aynen** çalışmalıdır.

### 3.8 `src/response_format.py` — cevabı parçalama
- `split_rag_response()`: Tek metni cevap, kaynaklar ve uyarı olarak üçe ayırır.
- `sanitize_answer_text()`: Modelin sızdırdığı SVG kodlarını ve aşırı uzun çıktıları temizler.
- **Telefona:** Evet. Ancak telefonda cevabı en baştan yapılandırılmış nesne olarak üretmek daha sağlam olur.

### 3.9 `src/foundry_runtime.py`, `src/foundry_client.py`, `src/embeddings.py` — yerel modeller
- `foundry_runtime.py`: Foundry Local'ı süreç başına **bir kez** başlatır.
- `foundry_client.complete_chat()`: Qwen2.5-0.5B ile tek seferlik cevap üretir.
- `embeddings.py`: Qwen3-Embedding ile metni vektöre çevirir; toplu işlemler için modeli bellekte tutar.
- **Telefona:** Hayır. Telefonda yerlerini ONNX Runtime GenAI köprüsü (`mobile/modules/onnx-genai`) alır.

### 3.10 `src/leaflet_parser.py` — PDF'i bölümlere ayırma
- `clean_extracted_text()`: Tekrarlanan sayfa başlıklarını ve numaralarını siler.
- `parse_leaflet_sections()`: KT ("1. X nedir ve ne için kullanılır?") ve KÜB ("4.1 Terapötik endikasyonlar")
  **resmi başlık yapısına** göre böler. `_KT_HEADINGS`, `_KUB_HEADINGS` ve `_NESTED_HEADINGS`
  (gebelik, emzirme gibi alt başlıklar) kullanılır.
- `create_document_chunks()`: Bölümleri karıştırmadan uygun boyutlu parçalar üretir.
- **Telefona:** Hayır (veri fabrikası). Ancak Faz 9'daki tahlil raporu ayrıştırıcısı için iyi bir örnek.

### 3.11 `src/titck_pipeline.py` ve `scripts/sync_titck.py` — TİTCK aktarımı
- Aşamalar sınırlı kuyruklarla birbirine bağlıdır. Bir aşama yavaşlarsa ötekiler bekler, bellek şişmez.
- Geçici hatalar (429, 5xx) en fazla 5 kez denenir; kalıcı hatalar `FAILED_PERMANENT` olarak işaretlenir.
- `Ctrl+C` ile güvenle durur, `--resume` ile kaldığı yerden devam eder.
- Disk dolmak üzereyse durur (`SYNC_MIN_FREE_GB`).
- **Telefona:** Hayır.

### 3.12 Diğerleri
| Dosya | Görevi | Telefona? |
|-------|--------|-----------|
| `src/medicine_resolution.py` | Bir PDF'in hangi ilaca ait olduğunu bulur; emin değilse **tahmin etmez** | Kısmen (`medicine_signature`) |
| `src/medicine_service.py` | İlaç arama için sade bir arayüz | Hayır |
| `src/ilacabak_client.py`, `src/prospektus_parser.py` | İkincil kaynak; `robots.txt` kurallarına uyar | Hayır |
| `src/ingestion.py`, `src/admin.py` | Elle JSON/CSV ilaç ekleme | Hayır |
| `api.py` | FastAPI: `/health`, `/answer`, `/api/chat` | Hayır (masaüstü prototip) |
| `app.py`, `pages/` | Streamlit arayüzü | Hayır |
| `frontend/` | Next.js web arayüzü | Hayır |

---

## 4. ⚠️ Telefona taşırken dikkat (Faz 2 ve Faz 4 için bulgular)

1. **Embedding şartı.** `retrieval._processed_candidates`, embedding'i olmayan ilaçları cevaplanabilir
   saymıyor. Telefonda embedding olmayacağı için birebir çevrilirse **hiçbir ilaç cevaplanamaz**.
   Çözüm: Paket yalnızca hazır ilaçları içerir (Faz 2) ve TS sürümü "pakette parçası var mı?" diye bakar.
2. **Etken madde araması ağır.** `find_candidate_medicines` 2. kademede her soruda **tüm ilaçları**
   okuyup tek tek normalize ediyor. Telefonda yavaş olur. Çözüm: Pakete önceden normalize edilmiş
   etken madde sütunu eklenir.
3. **Bulanık eşleşme kütüphanesi.** Python RapidFuzz kullanıyor. TypeScript'te aynı puanı veren bir
   karşılık yazılmalı ve ortak testlerle doğrulanmalı (`fuzz.ratio ≥ 86` eşiği hassas).
4. **Normalizasyon farkları.** `casefold`, Unicode NFKD ve "İ/ı" davranışı JavaScript'te farklı.
   `shared/` altındaki senaryolar iki tarafta birebir aynı çıktıyı doğrulamalı.
5. **FTS sorgusu niyet terimleriyle yapılıyor.** Kullanıcı kelimeleriyle değil. Çeviride bu davranış korunmalı.
6. **Modelsiz yol zaten var.** Net sorularda model hiç çağrılmıyor. Telefonda model yavaş olsa bile
   soruların büyük kısmı anında cevaplanır. Bu, 2209-A'daki B planını doğrudan destekliyor.

---

## 5. Kendin dene

```powershell
# Veri zincirini model çağırmadan kontrol et
.\scripts\run_python.ps1 -m scripts.diagnose_database --skip-retrieval

# Bir sorunun izini sür: niyet, bulunan ilaç, skorlar, modele giden metin (model çağrılmaz)
.\scripts\run_python.ps1 scripts\debug_query.py "Parol yan etkileri nelerdir?"

# Bir ilacın belge, parça ve embedding durumu
.\scripts\run_python.ps1 scripts\debug_medicine.py "PAROL"

# Tüm testler (gerçek veritabanına dokunmaz)
.\.venv\Scripts\python.exe -m pytest -q
```

`debug_query.py`, motorun bir soruyu nasıl düşündüğünü adım adım gösterir. Bu rehberi
okurken yanında çalıştırmak en iyi öğrenme yoludur.
