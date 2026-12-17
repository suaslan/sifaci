# SıfacıAI — Gelişim Günlüğü

> Her adımın raporu buraya eklenir. En yeni kayıt en altta.
> Format: Ne yaptım / Neden / Dosyalar / Nasıl denersin / Öğrenme notu / Sonraki adım

---

## 2026-12-08 — Adım 0: Ortam keşfi ve yol haritası

**Ne yaptım:** Proje klasörünü inceledim ve yol haritasını oluşturdum.

**Neden:** Kod yazmaya başlamadan önce elimizde ne olduğunu bilmeliyiz. Mevcut
veritabanı ve modeller hazırsa onları yeniden yapmak yerine kullanırız.

**Bulgular:**
- Kaynak kod yok, veri ve ortam hazır.
- `data/medicines.db`: 37.824 ilaç, 84.077 takma ad, 30.454 doküman kaydı,
  1.760 metin parçası (chunk) ve FTS5 tam metin arama indeksi.
- `data/documents/`: 590 ilacın prospektüs PDF'i.
- `data/source/titck_products.xlsx`: TİTCK ürün listesi.
- `models/`: Qwen2.5-0.5B (sohbet), Qwen3-Embedding-0.6B (embedding), Foundry Local ile.
- `.venv`: FastAPI, uvicorn, PyMuPDF, pytesseract, openai kurulu.
- `tools/Tesseract-OCR`: taranmış PDF'ler için OCR aracı.

**Dosyalar:**
- `YOL_HARITASI.md`: projenin planı ve çalışma kuralları
- `GELISIM_GUNLUGU.md`: bu dosya, adım raporları

**Nasıl denersin:** İki dosyayı VS Code'da açıp oku (Markdown önizleme: `Ctrl+Shift+V`).

**Öğrenme notu:**
- **RAG (Retrieval-Augmented Generation):** Yapay zekâ cevabı ezberden vermez.
  Önce ilgili belgeleri bulur (retrieval), sonra o belgelere dayanarak cevap üretir
  (generation). İlaç bilgisinde uydurma riskini azaltmanın temel yolu budur.
- **Chunk:** Uzun bir PDF'in küçük, anlamlı parçaları. Arama bu parçalar üzerinde yapılır.

**Sonraki adım:** Proje dosyalarını almak → Faz 0'ı tamamlamak.

---

## 2026-12-08 — Adım 0.1: Proje kapsam belgesi incelendi, yol haritası yeniden yazıldı

**Ne yaptım:** "Şifacı AI Mobil Uygulama Proje Dosyası" belgesini ve tasarım panosunu
inceledim. Yol haritasını belgedeki kapsama göre baştan yazdım.

**Neden:** Belge, projenin web tabanlı bir soru-cevap asistanı değil, 13 ekranlı bir
**mobil sağlık uygulaması** olduğunu gösterdi. Bu yüzden ön yüz Next.js yerine
**React Native + Expo** oldu. Backend'e kimlik doğrulama, kişisel veri tabloları,
hatırlatıcılar ve OCR'lı rapor analizi eklendi.

**Önemli kararlar:**
- İki veritabanı: `medicines.db` (ilaç bilgisi, salt okunur) ve `app.db` (kullanıcı verisi).
- Backend fazları belgedeki üç aşamaya bağlandı: MVP → Veri Analizi → Gelişmiş Modüller.
- Her mobil ders, ihtiyaç duyduğu backend fazı bittikten sonra başlıyor.

**Dosyalar:**
- `docs/Sifaci_AI_Mobil_Uygulama_Proje_Dosyasi.docx`: kapsam belgesinin proje içindeki kopyası
- `docs/tasarim_panosu.png`: belgeden çıkarılan 13 ekranlık tasarım görseli
- `YOL_HARITASI.md`: yeniden yazıldı

**Nasıl denersin:** `YOL_HARITASI.md` dosyasını aç, `Ctrl+Shift+V` ile önizle.
Bölüm 5'teki tablo hangi ekranı hangi derste yapacağımızı gösteriyor.

**Öğrenme notu:**
- **React Native:** React ile yazılan kodu gerçek Android ve iOS uygulamasına çeviren çatı.
- **Expo:** React Native'i kolaylaştıran araç seti. Uygulamayı telefona kurmadan
  "Expo Go" uygulamasıyla anında denemeyi sağlar.
- **JWT:** Giriş yapınca sunucunun verdiği imzalı "kimlik kartı". Telefon sonraki her
  istekte bunu gösterir, sunucu da kimin istediğini anlar.

**Sonraki adım:** Açık soruların cevaplanması → Faz 1 (backend iskeleti).

---

## 2026-12-08 — Adım 0.2: Eski kod bulundu ve incelendi

**Ne yaptım:** GitHub'daki `suaslan/sifaci` deposunu inceledim, `D:\SifaciAI\eski_kod\sifaci`
klasörüne klonladım. Ayrıca bilgisayardaki yerel kopyasını buldum.

**Neden:** Var olan, test edilmiş bir ilaç bilgi motorunu yeniden yazmak hem zaman kaybı
hem de yeni hata riski demek. Önce elimizde ne olduğunu bilmeliyiz.

**Bulgular:**
- `main` dalında sadece Ağustos'taki basit Streamlit sürümü var.
- **En güncel kod `agent/proje-son-kontrol` dalında** (14 Eylül). PR #1 birleştirildikten
  sonra bu dala iki büyük commit daha (yaklaşık 21.000 satır) gönderilmiş ama `main`'e
  hiç birleştirilmemiş.
- Hazır olanlar: TİTCK senkronizasyonu, PDF ayrıştırma ve OCR, ilaç adı çözümleme,
  hibrit arama, güvenlik kurallı RAG, FastAPI, yaklaşık 20 test dosyası.
- Veri: Katalogda 37.824 ilaç var ama yalnızca 220'si soru-cevaba hazır.
  29.852 belge indirilmeyi bekliyor.
- Veritabanındaki Türkçe karakterler sağlam. Bozuk görünmesinin sebebi terminalin
  kodlamasıydı, verinin kendisi değil.
- Eski `config.py` Windows'ta veri klasörünü `D:\SifaciAI`'ye sabitliyor. Testler gerçek
  veritabanına yazabileceği için şimdilik çalıştırılmadı. Taşıma sırasında yalıtılmış
  veritabanıyla çalıştırılacak.

**Dosyalar:**
- `eski_kod/sifaci/`: deponun klonu, inceleme amaçlı (depoya eklenmeyecek)
- `YOL_HARITASI.md`: yeni "2.1 Mevcut kod ve depo" bölümü eklendi, Faz 0, 3 ve 7 güncellendi

**Nasıl denersin:** GitHub'da depoyu aç, dal seçicisinden `agent/proje-son-kontrol`
dalına geç. `main`'den çok daha fazla dosya göreceksin.

**Öğrenme notu:**
- **Dal (branch):** Aynı projenin paralel bir kopyası. Ana kodu bozmadan deneme yapılır.
- **Pull Request (PR):** "Bu daldaki değişiklikleri ana dala almak istiyorum" isteği.
  Birleştirmeden önce değişiklikler gözden geçirilir.
- **Birleştirme (merge):** PR onaylanınca değişikliklerin ana dala alınması.
  Bizim sorunumuz buydu: son iki commit hiç birleştirilmemişti.

**Sonraki adım:** Senin onayınla PR açmak (en güncel sürüm `main`'e gelsin) ve
`D:\SifaciAI` klasörünü deponun çalışma kopyası yapmak.

---

## 2026-12-08 — Adım 0.3: Mimari kararlar verildi, yol haritası yeniden yazıldı

**Ne yaptım:** Kararlarına göre mimariyi yeniden kurdum ve yol haritasını baştan yazdım.

**Verilen kararlar:**
- Eski ilaç motoru kullanılacak, eski kodun genel yapısı korunacak.
- İlaç motoru **telefonun içinde, internetsiz** çalışacak.
- Kullanıcı verileri **sunucuda** tutulacak, hesapla giriş yapılacak.
- Test Android'de yapılacak, uygulama Android ve iPhone'u birlikte destekleyecek.
- Teslim tarihi belirsiz, öncelik sağlam kod.

**Bu kararların teknik sonuçları:**
- Python telefonda çalışmadığı için eski motorun soru cevaplayan kısmı TypeScript'e
  çevrilecek. Modül adları korunacak (`intents.py` → `intents.ts` gibi).
- Ağır işler (TİTCK, PDF, OCR, embedding) Python'da, bilgisayarda kalacak. Eski koda
  tek ekleme yapılacak: telefona gidecek küçük "ilaç paketi"ni üreten betik.
- Foundry Local telefonda çalışmadığı için model telefonda llama.rn ile çalışacak.
  Aynı model ailesi (Qwen2.5-0.5B) kullanılacak.
- Bu yaklaşımın telefonda çalıştığı kanıtlanmalı. Bu yüzden Faz 3 bir ölçüm çalışması.
- Model çalışmazsa motor bulduğu prospektüs bölümlerini doğrudan gösterecek.
- Python ve TypeScript motorlarının aynı davrandığı ortak test senaryolarıyla doğrulanacak.

**Dosyalar:**
- `YOL_HARITASI.md`: baştan yazıldı (mimari, 13 backend fazı, 19 mobil ders)

**Nasıl denersin:** `YOL_HARITASI.md` dosyasındaki bölüm 2'yi oku. Şema, verinin hangi
yoldan nereye gittiğini gösteriyor.

**Öğrenme notu:**
- **Çevrimdışı (offline) çalışma:** Uygulamanın internet olmadan iş görmesi. Bizde ilaç
  bilgisi telefonda olduğu için Şifacı AI internetsiz cevap verir.
- **Expo Go ve development build farkı:** Expo Go hazır bir "kutu" uygulamadır, içinde
  olmayan yerel (native) kütüphaneleri çalıştıramaz. Yerel model bu yüzden kendi test
  sürümümüzü (development build) gerektirir.
- **GGUF:** Yapay zekâ modellerinin telefonda ve bilgisayarda verimli çalışması için
  sıkıştırılmış dosya biçimi.

**Sonraki adım:** Faz 0'ı bitirmek: PR açmak, `D:\SifaciAI` klasörünü deponun çalışma
kopyası yapmak, GitHub Actions'ı kurmak.

---

## 2026-12-08 — Adım 0.4: Proje adı ve telefon çıkarım motoru

**Ne yaptım:** Proje adını "Microsoft ONNX Runtime GenAI ve RAG Tabanlı Mobil Sağlık ve
İlaç Yönetim Asistanı" olarak yol haritasına işledim. Telefondaki model motorunu
llama.rn yerine **ONNX Runtime GenAI** olarak değiştirdim.

**Neden:**
- Foundry Local, bilgisayarda modelleri zaten ONNX Runtime GenAI ile çalıştırıyor. Telefonda
  da aynı motoru kullanınca proje uçtan uca tek bir Microsoft altyapısına oturuyor ve adı
  mimariyi doğru anlatıyor.
- ONNX Runtime GenAI'nin resmi Android ve iOS kütüphaneleri var.

**Değişen işler:**
- ONNX Runtime GenAI için hazır bir React Native paketi yok. Bu yüzden ince bir Expo yerel
  modülü yazılacak: Android tarafı Kotlin, iOS tarafı Swift. Faz 3 ve 4'e eklendi.
- Telefon modeli, GGUF yerine ONNX int4/CPU biçiminde, ONNX Runtime GenAI'nin model
  oluşturucusuyla üretilecek. Bu kayıt, Adım 0.3'teki "GGUF" öğrenme notunun yerini alıyor.

**Dosyalar:** `YOL_HARITASI.md` (başlık, mimari, Faz 3, Faz 4, M13, kararlar)

**Öğrenme notu:**
- **ONNX:** Yapay zekâ modelleri için ortak dosya biçimi. Bir kez dönüştürülen model
  Windows, Android ve iOS'ta aynı motorla çalışır.
- **ONNX Runtime GenAI:** ONNX modelleriyle metin üretmeyi (soru sor, cevap al) kolaylaştıran
  Microsoft kütüphanesi.
- **int4:** Modelin sayılarını 4 bite sıkıştırmak. Model yaklaşık dörtte birine küçülür ve
  telefonda hızlanır. Küçük bir doğruluk kaybı olur.
- **Yerel (native) modül:** JavaScript'in tek başına erişemediği telefon yeteneklerine
  Kotlin (Android) veya Swift (iOS) ile yazılmış bir köprü üzerinden ulaşmak.

**Sonraki adım:** Faz 0'ı bitirmek: PR, depo çalışma kopyası, GitHub Actions.

---

## 2026-12-08 — Adım 0.5: Faz 0, depo kurulumu ve otomatik testler

**Ne yaptım:**
1. Squash yüzünden oluşan sorunu çözdüm. Eylül sürümünü `main`'e alan
   [PR #2](https://github.com/suaslan/sifaci/pull/2)'yi açtım.
2. `D:\SifaciAI` klasörünü deponun çalışma kopyası yaptım.
3. `.gitignore`'u genişlettim: veri, model ve önbellek klasörleri ile tüm veritabanı
   dosyaları depoya girmiyor.
4. GitHub Actions kurdum. Her PR'da testler otomatik çalışıyor.
5. Belgeleri, yol haritasını ve bu günlüğü [PR #3](https://github.com/suaslan/sifaci/pull/3) ile gönderdim.

**Neden:**
- `main` dalı aylardır eski sürümü gösteriyordu. Önce sağlam ve güncel bir temel gerekiyordu.
- Otomatik testler, sonradan yapacağımız her değişikliğin eski motoru bozmadığını kanıtlar.

**Sorun ve çözümü:**
- PR #1 squash ile birleştirilmiş, ama dala sonradan commit eklenmeye devam edilmiş.
  Git aynı değişikliği iki farklı commit olarak gördüğü için 15 dosyada sahte çakışma çıktı.
- `main`'deki squash commit'inin daldaki `03bd92b` ile birebir aynı içerikte olduğunu
  doğruladım. Bu yüzden dalın son halini alan bir birleştirme commit'i oluşturdum.
  Dalla arasındaki fark sıfır, hiçbir dosya kaybolmadı.

**Test sonucu:** Ubuntu'da, gerçek veritabanından yalıtılmış ortamda **151 test geçti,
0 başarısız** (5,75 saniye).

**Dosyalar:**
- `.gitignore`: çalışma kopyası ve gizlilik kuralları eklendi
- `.github/workflows/tests.yml`: otomatik test iş akışı (Türkçe açıklamalı)
- `docs/`, `YOL_HARITASI.md`, `GELISIM_GUNLUGU.md`: depoya eklendi

**Nasıl denersin:**
1. GitHub'da PR #2'yi aç ve **"Create a merge commit"** ile birleştir (squash değil).
2. PR #3'ün "Checks" sekmesinde yeşil tik ✅ göreceksin.
3. Yerelde: `git log --oneline --graph -6` komutu dal yapısını gösterir.

**Öğrenme notu:**
- **Squash merge:** Bir PR'daki tüm commit'leri tek bir yeni commit'e sıkıştırarak birleştirir.
  Geçmiş temiz görünür, ama birleştirilen dal **artık kullanılmamalıdır**. Ona commit
  eklemeye devam edersek bugünkü sorunu yaşarız. Kural: her iş için `main`'den yeni dal aç.
- **CI (Sürekli Entegrasyon):** Kod her gönderildiğinde testlerin otomatik olarak temiz bir
  bilgisayarda çalıştırılması. "Benim bilgisayarımda çalışıyordu" sorununu önler.
- **Satır sonları (LF/CRLF):** Windows satır sonuna iki karakter (CRLF), Linux bir karakter
  (LF) koyar. Git bu farkı otomatik yönetir. Gördüğün "LF will be replaced by CRLF"
  uyarıları bundan kaynaklanır ve zararsızdır.

**Sonraki adım:** PR #2 ve #3 birleşince Faz 1: eski motoru sağlamlaştırma ve
Türkçe motor rehberi.

---

## 2026-12-13 — Adım 0.6: Faz 0 dosyalarını main'e taşıma

**Ne oldu:** PR #2 squash ile birleştirildi. Sonuç doğru, `main` Eylül sürümüyle birebir aynı.
PR #3 ise hedef dalı `guncel-surum` olduğu için `main`'e değil o dala birleşti. Bu yüzden
Faz 0 dosyaları `main`'e ulaşmadı.

**Ne yaptım:** `main`'den yeni bir dal (`faz-0-main`) açtım. Faz 0'ın 6 dosyasını oraya
kopyalayıp yeni bir PR açtım.

**Öğrenme notu:** Her PR'ın sayfasının üstünde "suaslan wants to merge into **X** from **Y**"
yazar. Birleştirmeden önce **X**'in `main` olduğuna bak. Bundan sonra bütün PR'ları doğrudan
`main`'e açacağım, bu karışıklık tekrar yaşanmayacak.

---

## 2026-12-13 — Adım 0.7: 2209-A araştırma önerisi yol haritasına işlendi

**Ne yaptım:** 2209-A araştırma önerisini (V4) inceledim. Yol haritasını bu belgeyle uyumlu
olacak şekilde yeniden yazdım.

**Neden:** 2209-A, projenin bağlayıcı belgesidir. Hipotez, iş paketleri, takvim ve ölçüm
planı bu belgede tanımlı. Kodun bu belgede söz verilenleri kanıtlayabilmesi gerekiyor.

**Belgeden çıkan en önemli karar:**
- Kişisel sağlık verileri **telefonda** (şifreli SQLite) tutulacak. Mobil sürümde sunucu yok.
  Verinin dışarı çıkmadığı ağ trafiği testiyle kanıtlanacak. Bu, önceki "veri sunucuda"
  kararıyla çelişiyordu; 2209-A'ya uyulmasına karar verildi.

**Yol haritasına eklenenler:**
- 4 iş paketinin (İP1–İP4) ve 7 aylık takvimin fazlarla eşlemesi
- Değerlendirme planı: RAG doğruluğu, OCR alan doğruluğu, gecikme, bellek, ağ trafiği,
  hatırlatıcı doğruluğu, kullanıcı anlama testi ve kullanılabilirlik
- Gizlilik kuralları: ağa kişisel veri gönderen kod yok, analitik SDK yok, veri silme
- Yeni özellikler: doktor randevuları, semptom günlüğü; uzatma olarak reçete okuma
- Riskler ve B planları
- Açık sorular: etik kurul onayı ve İP2'deki FastAPI cümlesi

**Kaldırılanlar:** `server/` klasörü, hesapla giriş, JWT. Ekran 02 "profil oluşturma ve
uygulama kilidi" ekranına dönüştü.

**Dosyalar:** `YOL_HARITASI.md` (yeniden yazıldı). 2209-A belgesi depoya eklenmedi, çünkü
kişisel bilgi içeriyor ve depo herkese açık.

**Öğrenme notu:**
- **Bağımsız ve bağımlı değişken:** Bağımsız değişken, bizim değiştirdiğimiz koşuldur
  (ör. rapor biçimi). Bağımlı değişken, bunun sonucunda ölçtüğümüz şeydir (ör. OCR doğruluğu).
- **Sentetik veri:** Gerçek kişilere ait olmayan, test için üretilmiş veri. Gerçek tahlil
  raporlarını kullanmadan OCR'ı test etmemizi sağlar.
- **SQLCipher:** SQLite veritabanını şifreleyen eklenti. Telefon çalınsa bile dosya okunamaz.

**Sonraki adım:** Faz 1: eski motoru sağlamlaştırma ve Türkçe motor rehberi.

---

## 2026-12-13 — Faz 1: Eski motoru sağlamlaştırma ✅

**Ne yaptım:**
1. **Test yalıtımı:** `config.py`, `SIFACI_STORAGE_ROOT` değişkenini artık Windows'ta da dikkate
   alıyor (varsayılan yine `D:\SifaciAI`). Yeni `tests/conftest.py`, testler başlamadan veri
   klasörünü her zaman geçici bir klasöre yönlendiriyor.
2. **Güvenlik testi:** `tests/test_storage_isolation.py` yalıtım bozulursa kırmızıya dönüyor.
   conftest kapatılarak denendi; test gerçekten başarısız oldu.
3. **pytest düzeltmesi:** `testpaths = tests` eklendi. pytest, `eski_kod/` kopyasındaki aynı adlı
   dosyaları ve test olmayan `scripts/test_rag.py`'yi topluyordu ("import file mismatch").
4. **API testi:** Aşırı uzun sorunun motora ulaşmadığını doğrulayan test eklendi.
5. **Motor rehberi:** `docs/ilac_motoru.md` yazıldı. İki akış, tablolar, modül modül açıklama ve
   telefona taşıma için 6 bulgu içeriyor.
6. **Adım adım plan:** `YOL_HARITASI.md` dosyasına bölüm 11 eklendi.

**Neden:** Eski motor telefona çevrilecek. Önce onu güvenle test edebilmeli ve tam olarak
anlamalıyız.

**Test sonucu:** Windows'ta **154/154 geçti**. `medicines.db` dosyasının SHA-256 özeti testlerden
önce ve sonra aynı (`fb2de188…`), yani gerçek veriye dokunulmadı.

**Önemli bulgu (rehber bölüm 4):** `retrieval._processed_candidates`, embedding'i olmayan ilaçları
cevaplanabilir saymıyor. Telefonda embedding olmayacağı için birebir çeviri hiçbir ilacı
cevaplayamaz. Faz 2 ve 4'te bu şart "pakette parçası var mı?" kontrolüyle değiştirilecek.

**Dosyalar:**
- `config.py`: veri klasörü mantığı (7 satır)
- `tests/conftest.py`, `tests/test_storage_isolation.py`: yeni
- `tests/test_api.py`: uzun soru testi
- `pytest.ini`: `testpaths`
- `.github/workflows/tests.yml`: `SIFACI_TEST_STORAGE_ROOT`
- `docs/ilac_motoru.md`: yeni rehber

**Nasıl denersin:**
```powershell
.\.venv\Scripts\python.exe -m pytest -q        # 154 passed
```
Ardından `docs/ilac_motoru.md` dosyasını aç ve bölüm 1'deki şemayı kodla yan yana oku.

**Öğrenme notu:**
- **conftest.py:** pytest'in testlerden önce otomatik çalıştırdığı hazırlık dosyası. Ortak ayarlar buraya yazılır.
- **Test yalıtımı:** Testlerin gerçek veriye dokunmadan, her seferinde boş ve temiz bir ortamda çalışması.
- **SHA-256 özeti:** Bir dosyanın parmak izi. Tek bir bayt bile değişse özet tamamen değişir. "Dosya
  değişmedi" iddiasını kanıtlamak için kullandık.

**Sonraki adım:** Bölüm A1: mobil paket tasarımı. Paralelinde M1 dersi.

---

## 2026-12-13 — Adım 1.1: Uygulama akışı belgesi ve tam kapsam gereksinimi

**Ne yaptım:**
- Uygulamanın açılıştan itibaren ne yaptığını `docs/uygulama_akisi.md` olarak kaydettim.
- Kararlarını belgeye ve yol haritasına işledim.
- Yeni "tam kapsam" gereksinimini yol haritasına **A0** adımı olarak, en başa ekledim.

**Kararlar:**
1. İlk açılışta bilgilendirme ve KVKK onay ekranı kalıyor.
2. Sağlık açısından önemli profil alanları zorunlu. Önerilen liste: yaş, alerji durumu, gebelik/emzirme,
   böbrek/karaciğer hastalığı. Her birinde "Bilmiyorum" seçeneği var. **Liste onay bekliyor.**
3. Model, Şifacı AI ilk açıldığında indirilecek.
4. Uygulama kilidi isteğe bağlı.
5. Erteleme süresini kullanıcı seçecek.
6. **Şifacı AI tüm TİTCK ve KÜB/KT verisi üzerinde sorunsuz çalışmalı.** Aktarım yer
   yetersizliğinden yarım kalmıştı (220 hazır ilaç).

**Bulgular (bir sonraki çalışma için):**
- **D: 710 GB boş, C: %99 dolu (3,2 GB).** Yer sorunu büyük olasılıkla C:'den kaynaklanıyor;
  bazı önbellekler veya geçici dosyalar oraya yazıyor olabilir. İlk iş bunu incelemek (A0.1).
- Tüm veri: 30.454 belge, 15.263 ilaç, yaklaşık 660 MB ham metin. Telefon paketi için boyut
  stratejisi gerekli (A0.6).
- İndirilmiş 601 belgenin 600'ünün içeriği birbirinden farklı. Tekilleştirme kazancı tüm veride ölçülecek.
- Gizlilik kuralı: "Sorulan ilacı o an indir" yaklaşımı kullanılmayacak, çünkü hangi ilaca
  bakıldığını dışarıya söyler.

**Dosyalar:**
- `docs/uygulama_akisi.md`: yeni
- `YOL_HARITASI.md`: A0 adımı, kararlar, açık soru

**Sonraki çalışmada:**
1. Zorunlu profil alanlarının onayı
2. **A0.1:** C: sürücüsünün neden dolduğunu bul ve verileri D:'ye yönlendir
3. A0.2'den itibaren tam kapsam çalışması (paralelinde M1 dersi)

---

## 2026-12-16 — Adım A0.1: Embedding bellek sorununun çözümü

**Ne yaptım:**
- Hatanın nedenini ölçtüm, düzelttim ve işlemeyi ekran kartına aldım.
- 20 gerçek belgede denedim: 20/20 tamamlandı, 308 parça, 0 hata, 5 dk 55 sn.
- Kalan tüm belgelerin işlenmesini başlattım.

**Neden:**
- Daha önce "C: dolu olduğu için durdu" demiştim; kayıtlar bunu doğrulamadı. Biten şey RAM'di.
- Model tek metni işlerken anlık ~2 GB ek bellek istiyor. Hata çıkınca hat belgeleri başarısız sayıp
  aynı dar bellekle sürüyordu. Grubu küçültmek işe yaramıyor, çünkü model metinleri zaten tek tek işliyor.

| Ölçüm | İşlemci (CPU) | Ekran kartı (GPU) |
|---|---|---|
| Parça başına süre | 3,76 sn | 1,28–1,31 sn |
| En yüksek bellek | 3,6 GB (24 parça) | 5,1 GB (300 parça) |
| Kayıtlı vektörlere ortalama benzerlik | 0,990 | 0,992 |

**Nasıl çalışıyor:** Bellek 2,5 GB'ın altındaysa hat bekler. Bellek hatasında modeli boşaltıp yeniden dener.
Her belge biter bitmez kaydedilir. Bellek açılmazsa hat durur, belge "başarısız" sayılmaz ve `--resume` oradan sürer.
Model, arama ve cevap mantığı değişmedi.

**Dosyalar:**
- `src/memory_guard.py`: yeni; bellek ölçme, bekleme, hatayı tanıma
- `src/titck_pipeline.py`: belge belge kayıt, yeniden deneme, güvenli duraklatma
- `config.py`: `EMBEDDING_MIN_FREE_MEMORY_GB`, `EMBEDDING_MEMORY_WAIT_SECONDS`, `EMBEDDING_MEMORY_RETRIES`
- `tests/test_embedding_memory.py`: 7 yeni test (toplam 161 test geçti)
- `YOL_HARITASI.md`: kapsam belgesi ana belge oldu; embedding zorunlu kalıyor

**Nasıl denersin (PowerShell):**
```powershell
$env:EMBEDDING_DEVICE_TYPE = "GPU"
.\.venv\Scripts\python.exe -m scripts.sync_titck --resume
```
Aynı anda iki kopya çalıştırma. Ctrl+C ile durdurabilirsin; aynı komut kaldığı yerden devam eder.

**Bilinen eksikler:**
- "Admiraz 1 mg kullanmadan önce nelere dikkat edilmeli?" sorusu, kaynak olduğu hâlde cevapsız kalıyor.
- Bazı "uyarıları nelerdir?" sorularında küçük model anlamsız cevap veriyor (ör. Abstral, Actiq, Aclasta).

**Öğrenme notu:**
- **Embedding:** Metnin anlamını temsil eden sayı dizisi. Benzer anlamlı metinlerin dizileri de benzer olur.
- **Bellek sıçraması:** Programın kısa süreliğine normalden çok fazla RAM istemesi. Ortalama kullanım düşük
  görünse de o an yer yoksa program hata verir.

**Sonraki adım:** Tam işlemeyi izlemek (A0.2) ve cevap kalitesi hatalarını düzeltmek (A0.5).

---

## 2026-12-16 — Karar: Giriş/Kayıt ekranı geri geldi

**Ne yaptım:** Giriş/Kayıt ekranını (Ekran 02) plana ve uygulama akışına geri ekledim. Henüz ekran kodu yok.

**Neden:** Ana belge olan kapsam belgesinde hesap var. Hesap yalnızca telefonda duracağı için sağlık verileri
yine dışarı çıkmıyor.

**Sonucu:** Sunucu olmadığından e-postayla şifre sıfırlama ve başka telefondan giriş yok.

**Dosyalar:** `YOL_HARITASI.md`, `docs/uygulama_akisi.md`

**Öğrenme notu:** **Şifre özeti (hash):** Şifreden üretilen ve geri çevrilemeyen bir parmak izi. Girişte yazılan
şifrenin özeti kayıtlı özetle karşılaştırılır; böylece şifrenin kendisi hiç saklanmaz.

**Sonraki adım:** Şifre unutulunca kullanılacak yöntemi onaylamak (öneri: kurtarma kodu).

---

## 2026-12-16 — Takip dosyası ve belge karşılaştırması

**Ne yaptım:** `YAPILACAKLAR.md` dosyasını hazırladım: yapılanlar, sıralı yapılacaklar, senden beklenenler,
kapsam belgesi karşılaştırması ve 2209-A teknoloji listesi.

**Neden:** Projeyi tek bir sıralı listeden adım adım ilerletmek için. Sıra, kapsam belgesinin 3 aşamasına uyar.

**Dosyalar:** `YAPILACAKLAR.md` (yeni), `YOL_HARITASI.md` (eksik tablolar, etkileşim uyarısı, semptom analizi)

**Sonraki adım:** 1.1 Kişisel veri tabanı.

---

## 2026-12-16 — Adım 1.1: Kişisel veri tabanı

**Ne yaptım:** Telefondaki kişisel veri tabanının tablolarını ve güncelleme sistemini yazdım.

**Neden:** Hesap, ilaçlar, hatırlatıcılar ve raporlar bu tabloların üstüne kurulacak.

**Dosyalar:**
- `mobile/src/data/schema.ts`: bütün tablolar ve kuralları. Okumaya buradan başla
- `mobile/src/data/migrate.ts`: veritabanını açılışta hazırlar, sürümünü yükseltir
- `mobile/src/data/database.ts`: kodun veritabanıyla konuşma sözleşmesi
- `mobile/tests/`: 6 test
- `.github/workflows/tests.yml`: mobil testler her PR'da çalışır

**Nasıl denersin:**
```powershell
cd mobile
npm install
npm test
```

**Kararlar:** Şifre unutulursa kurtarma kodu kullanılacak. Zorunlu profil alanları onaylandı.

**Henüz yok:** Veritabanı telefonda denenmedi ve şifreleme eklenmedi (adım 1.25).

**Öğrenme notu:**
- **Göç (migration):** Uygulama güncellenince tabloları, içindeki veriyi koruyarak yeni hâline getiren adım.
- **Yabancı anahtar:** Bir kaydın sahibini gösteren bağ. Hesap silinince ona bağlı kayıtlar da silinir.

**Sonraki adım:** 1.2 Hesap.

---

## 2026-12-17 — Aktarımın sağlamlaştırılması

**Ne oldu:** Aktarım dün gece 35 dakika sonra bilgisayar uykuya geçince durdu. Sabah uyanınca bir PDF
indirmesi yarıda koptu ve bu tek hata bütün hattı durdurdu.

**Ne yaptım:**
- Yarıda kopan indirme artık yeniden deneniyor. Beklenmedik bir indirme hatası yalnızca o belgeyi etkiliyor.
- Aktarım sürerken Windows'un uykuya geçmesi engelleniyor. Güç ayarların değişmiyor; işlem bitince engel kalkıyor.

**Dosyalar:** `src/titck_pipeline.py`, `src/keep_awake.py` (yeni), `scripts/sync_titck.py`, `tests/test_titck_pipeline.py`

**Doğrulama:** 163 Python testi geçti.

---

## 2026-12-17 — Adım 1.2 ve 1.3: Hesap ve kurtarma kodu

**Ne yaptım:** Kayıt, giriş, çıkış, şifre değiştirme, kurtarma koduyla şifre yenileme ve "tüm verilerimi sil"
işlemlerini yazdım. Hocaya gösterim için bir tanıtım betiği ve ilerleme özeti hazırladım.

**Neden böyle:**
- Şifre ve kurtarma kodu scrypt ile özetleniyor. Veritabanını ele geçiren biri şifreyi okuyamaz.
- "Hesap yok" ile "şifre yanlış" aynı hatayı veriyor; böylece kimin hesap açtığı deneyerek öğrenilemez.
- Şifre ve kurtarma kodu denemeleri aynı sayaca bağlı. Kodla şifre sınırı atlatılamaz.

**Dosyalar:**
- `mobile/src/auth/accounts.ts`: hesap işlemleri. Okumaya buradan başla
- `mobile/src/auth/secret_hash.ts`, `recovery_code.ts`, `identifier.ts`: yardımcılar
- `mobile/tests/accounts.test.ts`: 11 test (mobilde toplam 17)
- `mobile/scripts/demo_hesap.ts`: tanıtım
- `docs/ilerleme_backend.md`: hocaya gösterilecek özet

**Nasıl denersin:**
```powershell
cd D:\SifaciAI\mobile
npm install
npm test
npm run demo
```

**Öğrenme notu:**
- **Hash (özet):** Şifreden üretilen, geri çevrilemeyen parmak izi.
- **Tuz (salt):** Her özete eklenen rastgele değer. Aynı şifreyi kullanan iki kişinin özetleri farklı olur.

**Sonraki adım:** 1.4 Sağlık profili.

---

## 2026-12-17 — Adım 1.4: Sağlık profili

**Ne yaptım:** Profilin denetimini, kaydını ve güncellenmesini yazdım. Yaş hesabını ekledim ve profili tanıtıma koydum.

**Neden böyle:**
- Zorunlu alanların hepsinde "Bilmiyorum" ve "Belirtmek istemiyorum" var; kullanıcı yanlış bilgi girmeye zorlanmaz.
- Eksik alanların hepsi tek seferde bildirilir; ekran her kutunun altında kendi hatasını gösterebilir.
- Boy ve kilo, tarihçesi tutulabilsin diye profilde değil ölçümlerde saklanacak (adım 2.6).

**Dosyalar:**
- `mobile/src/profile/profile.ts`: profil. Okumaya buradan başla
- `mobile/tests/profile.test.ts`: 10 test (mobilde toplam 27)
- `mobile/scripts/demo_hesap.ts`: tanıtıma profil adımı eklendi

**Nasıl denersin:** `mobile` klasöründe `npm test` ve `npm run demo`.

**Öğrenme notu:** **Doğrulama (validation):** Kullanıcının girdiğini kaydetmeden önce denetlemek. Hatalı veri veritabanına
hiç girmez; bizde hem kod hem veritabanı ayrı ayrı denetliyor.

**Sonraki adım:** 1.5 İlaçlarım.

---

## 2026-12-17 — Adım 1.5: İlaçlarım

**Ne yaptım:** İlaç ekleme, düzenleme, bırakma, silme ve "Aktif / Geçmiş" listelerini yazdım. Tarih
yardımcılarını ortak bir dosyaya taşıdım ve tanıtıma ilaç adımını ekledim.

**Neden böyle:**
- Bırakılan ilaç silinmiyor, geçmişe taşınıyor. Doktora verilecek özet ve semptom analizi bu geçmişe dayanacak.
  Yanlışlıkla eklenen ilaç için ayrıca tam silme var.
- "Gerektiğinde" alınan ilaca saat girilemiyor; girilseydi yanlış hatırlatma kurulurdu.
- Başka bir hesabın ilacı istendiğinde "bulunamadı" deniyor; ilacın var olup olmadığı bile belli olmuyor.
- Gün hesabı yaz saati değişiminden etkilenmeyecek şekilde yapılıyor; hatırlatmalar yanlış güne kaymasın.

**Dosyalar:**
- `mobile/src/medications/medications.ts`: İlaçlarım. Okumaya buradan başla
- `mobile/src/shared/dates.ts`: ortak tarih yardımcıları (profil de bunu kullanıyor)
- `mobile/tests/medications.test.ts`: 14 test (mobilde toplam 41)

**Nasıl denersin:** `mobile` klasöründe `npm test` ve `npm run demo`.

**Öğrenme notu:** **Sahiplik denetimi:** Her sorguya "bu kayıt bu kullanıcıya mı ait?" koşulu eklemek.
Böylece bir hesap, başka bir hesabın verisine kimlik numarasını tahmin ederek ulaşamaz.

**Sonraki adım:** 1.6 Stok: alınınca düşme, bitiş tahmini, bitişe 3 gün kala uyarı.

---

## 2026-12-17 — Adım 1.6: Stok

**Ne yaptım:** Stoğun düşmesini, geri alınmasını, kutu eklenmesini, bitiş tahminini ve 3 gün kala uyarıyı yazdım.
Hangi gün hangi dozun alınacağını bulan plan hesabını ayrı bir dosyaya koydum; 1.7 Hatırlatıcılar da onu kullanacak.

**Neden böyle:**
- Bitiş tahmini "stok ÷ günlük ortalama" ile değil, planı gün gün ileri sararak yapılıyor. Haftada iki gün
  alınan ilaçta ortalama yanlış günü gösterirdi.
- Stok eksiye düşmüyor. Yetmediği hâlde "alındı" denirse eksik miktar bildiriliyor; bu, sayının gerçekle
  uyuşmadığını gösteriyor.
- Yarım tablet gibi küsuratlarda bilgisayarın yuvarlama hatası (0,1 + 0,2 ≠ 0,3) temizleniyor.

**Dosyalar:**
- `mobile/src/medications/stock.ts`: stok ve tahmin. Okumaya buradan başla
- `mobile/src/medications/schedule.ts`: plan hesabı
- `mobile/tests/stock.test.ts`: 15 test (mobilde toplam 56)

**Nasıl denersin:** `mobile` klasöründe `npm test` ve `npm run demo`. Tanıtım saati öğlene sabitlendi;
böylece her çalıştırmada aynı sonuç çıkar.

**Henüz yok:** "Alındı" düğmesinin stoğu düşürmesi ve stok bildirimi 1.7'de bağlanacak.

**Öğrenme notu:** **Kayan nokta (floating point):** Bilgisayar ondalıklı sayıları ikilik tabanda yaklaşık tutar.
Bu yüzden 0,1 + 0,2 sonucu 0,30000000000000004 çıkar. Para ve ilaç miktarı gibi yerlerde sonucu yuvarlamak gerekir.

**Sonraki adım:** 1.7 Doz planı ve hatırlatıcılar.

---

## 2026-12-17 — Adım 1.7: Doz planı ve hatırlatıcılar

**Ne yaptım:** İlaç planını tek tek doz kayıtlarına dönüştüren, "Alındı / Atla / Ertele / Geri al"
işlemlerini yapan ve önümüzdeki hatırlatmaları listeleyen servisi yazdım. "Alındı" artık stoğu düşürüyor.

**Neden böyle:**
- Plan ("her gün 08:00") tek başına "dün sabahki doz alındı mı?" sorusunu cevaplayamaz. Her doz için bir
  kayıt olunca ana sayfadaki "2/4 alındı", geç alınan dozlar ve doktor özeti aynı kayda dayanıyor.
- Dozlar 7 gün ileriye hazırlanıyor. Uygulama birkaç gün açılmadıysa geçmiş 7 günün dozları da yazılıyor;
  böylece kaçırılan dozlar "alınmadı" olarak görünüyor.
- Planın değiştiği an ayrı bir sütunda tutuluyor (veritabanı sürüm 2). Öğlen eklenen ya da saati
  değiştirilen ilaç, sabahki dozu "kaçırıldı" diye göstermiyor.
- Plan değişince ya da ilaç bırakılınca yalnızca gelecekteki cevapsız dozlar siliniyor; geçmiş kayıtlara
  dokunulmuyor.
- "Alındı" ile stok düşmesi aynı işlemde (transaction). Biri olup öteki olmazsa sayılar tutmazdı. Bunun için
  veritabanında iç içe işlem desteği (SAVEPOINT) eklendi.
- Yarının dozu bugün işaretlenemiyor; 1 saate kadar erken işaretlemeye izin var.
- Denetim kaydına yalnızca olay adı yazılıyor (`dose_taken` gibi); ilaç adı ve saat yazılmıyor.

**Dosyalar:**
- `mobile/src/medications/doses.ts`: doz planı ve hatırlatıcılar. Okumaya buradan başla
- `mobile/src/data/schema.ts`: sürüm 2 göçü (`schedule_changed_at`)
- `mobile/src/data/database.ts`, `mobile/tests/node_database.ts`: iç içe işlem
- `mobile/scripts/demo_hesap.ts`: tanıtıma 7. adım eklendi
- `mobile/tests/doses.test.ts`: 13 test (mobilde toplam 70)

**Nasıl denersin:** `mobile` klasöründe `npm test` ve `npm run demo`.

**Henüz yok:** Telefonun gerçek bildirimini kurmak (adım 1.22). Bu servis o katmana ne zaman neyin
hatırlatılacağını veriyor.

**Öğrenme notu:** **Göç (migration):** Yayınlanmış bir veritabanı tablosu değiştirilmez; listenin sonuna yeni
bir sürüm eklenir. Telefon açılışta kaçırdığı sürümleri sırayla uygular, böylece eski kullanıcının verisi bozulmaz.

**Sonraki adım:** 1.8 Alerji kayıtları.
