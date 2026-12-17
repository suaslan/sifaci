/**
 * Kişisel veri tabloları ve sürümleri (migration = göç).
 *
 * Tablolar kapsam belgesinin 7. ve 11. bölümlerindeki veri modelidir. Belgedeki
 * `medications` burada yoktur: ilaç kataloğu herkeste aynı olduğu için ayrı,
 * salt okunur ilaç paketinde durur; `pack_medicine_id` ona işaret eder.
 *
 * KURAL: Yayınlanmış bir göç asla değiştirilmez. Değişiklik gerekiyorsa listenin
 * sonuna yenisi eklenir; yoksa eski kullanıcıların verisi bozulur.
 *
 * Zaman biçimi: an → UTC "2026-12-16T08:00:00.000Z"; gün → "2026-12-16".
 */

export interface Migration {
  version: number;
  description: string;
  sql: string;
}

const INITIAL_SCHEMA = `
-- Şifre ve kurtarma kodu asla açık yazılmaz; yalnızca geri çevrilemeyen özetleri.
CREATE TABLE users (
  user_id INTEGER PRIMARY KEY,
  identifier_type TEXT NOT NULL CHECK (identifier_type IN ('email', 'phone')),
  identifier TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  recovery_code_hash TEXT NOT NULL,
  failed_login_count INTEGER NOT NULL DEFAULT 0 CHECK (failed_login_count >= 0),
  locked_until TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Telefonda aynı anda en fazla bir açık oturum olur; CHECK bunu garanti eder.
CREATE TABLE session (
  session_id INTEGER PRIMARY KEY CHECK (session_id = 1),
  user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  started_at TEXT NOT NULL
);

-- KVKK: hangi onay metninin ne zaman kabul edildiği.
CREATE TABLE consents (
  consent_id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  text_version TEXT NOT NULL,
  accepted_at TEXT NOT NULL
);
CREATE INDEX idx_consents_user ON consents(user_id);

-- Satır, zorunlu alanların hepsi girilince yazılır. "declined" = belirtmek istemiyorum.
-- birth_date boşsa nedeni birth_date_status sütununda durur.
CREATE TABLE profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  display_name TEXT,
  birth_date TEXT,
  birth_date_status TEXT NOT NULL CHECK (birth_date_status IN
    ('known', 'unknown', 'declined')),
  allergy_status TEXT NOT NULL CHECK (allergy_status IN
    ('has', 'none', 'unknown', 'declined')),
  pregnancy_status TEXT NOT NULL CHECK (pregnancy_status IN
    ('pregnant', 'breastfeeding', 'both', 'none', 'not_applicable', 'unknown', 'declined')),
  kidney_disease TEXT NOT NULL CHECK (kidney_disease IN ('yes', 'no', 'unknown', 'declined')),
  liver_disease TEXT NOT NULL CHECK (liver_disease IN ('yes', 'no', 'unknown', 'declined')),
  chronic_conditions TEXT,
  blood_type TEXT,
  updated_at TEXT NOT NULL,
  CHECK ((birth_date_status = 'known') = (birth_date IS NOT NULL))
);

CREATE TABLE user_medications (
  user_medication_id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  pack_medicine_id TEXT,
  name TEXT NOT NULL,
  active_ingredient TEXT,
  form TEXT,
  dose_unit TEXT NOT NULL,
  schedule_type TEXT NOT NULL CHECK (schedule_type IN
    ('daily', 'weekdays', 'interval', 'as_needed')),
  weekdays TEXT,
  interval_days INTEGER CHECK (interval_days >= 1),
  stock_amount REAL CHECK (stock_amount >= 0),
  start_date TEXT NOT NULL,
  end_date TEXT CHECK (end_date >= start_date),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'past')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((schedule_type = 'weekdays') = (weekdays IS NOT NULL)),
  CHECK ((schedule_type = 'interval') = (interval_days IS NOT NULL))
);
CREATE INDEX idx_user_medications_user ON user_medications(user_id, status);

-- Aynı ilaç günün farklı saatlerinde farklı miktarda alınabilir.
CREATE TABLE medication_times (
  medication_time_id INTEGER PRIMARY KEY,
  user_medication_id INTEGER NOT NULL
    REFERENCES user_medications(user_medication_id) ON DELETE CASCADE,
  time_of_day TEXT NOT NULL CHECK (
    time_of_day GLOB '[0-2][0-9]:[0-5][0-9]' AND time_of_day < '24:00'),
  amount REAL NOT NULL CHECK (amount > 0),
  UNIQUE (user_medication_id, time_of_day)
);

-- UNIQUE: plan iki kez üretilse bile aynı doz iki kez yazılmaz.
CREATE TABLE dose_events (
  dose_event_id INTEGER PRIMARY KEY,
  user_medication_id INTEGER NOT NULL
    REFERENCES user_medications(user_medication_id) ON DELETE CASCADE,
  planned_at TEXT NOT NULL,
  actual_at TEXT,
  snoozed_until TEXT,
  amount REAL NOT NULL CHECK (amount > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN
    ('pending', 'taken', 'late', 'skipped', 'snoozed')),
  UNIQUE (user_medication_id, planned_at)
);
CREATE INDEX idx_dose_events_planned ON dose_events(planned_at);

CREATE TABLE allergies (
  allergy_id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  allergen TEXT NOT NULL,
  active_ingredient TEXT,
  reaction TEXT,
  severity TEXT NOT NULL DEFAULT 'unknown' CHECK (severity IN
    ('mild', 'moderate', 'severe', 'unknown')),
  noted_on TEXT,
  is_verified INTEGER NOT NULL DEFAULT 0 CHECK (is_verified IN (0, 1)),
  created_at TEXT NOT NULL
);
CREATE INDEX idx_allergies_user ON allergies(user_id);

CREATE TABLE checkups (
  checkup_id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  checkup_type TEXT NOT NULL,
  last_date TEXT,
  repeat_months INTEGER CHECK (repeat_months >= 1),
  next_date TEXT,
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN
    ('planned', 'done', 'cancelled')),
  note TEXT
);
CREATE INDEX idx_checkups_user ON checkups(user_id, next_date);

CREATE TABLE reports (
  report_id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  file_uri TEXT NOT NULL,
  report_type TEXT NOT NULL,
  report_date TEXT,
  ocr_status TEXT NOT NULL DEFAULT 'pending' CHECK (ocr_status IN
    ('pending', 'needs_review', 'verified', 'failed')),
  created_at TEXT NOT NULL
);
CREATE INDEX idx_reports_user ON reports(user_id, report_date);

-- Yalnızca kullanıcının doğruladığı değerler buraya yazılır.
CREATE TABLE lab_results (
  lab_result_id INTEGER PRIMARY KEY,
  report_id INTEGER NOT NULL REFERENCES reports(report_id) ON DELETE CASCADE,
  test_code TEXT NOT NULL,
  test_name TEXT NOT NULL,
  value REAL NOT NULL,
  unit TEXT NOT NULL,
  reference_low REAL,
  reference_high REAL CHECK (reference_high >= reference_low),
  measured_on TEXT NOT NULL
);
CREATE INDEX idx_lab_results_report ON lab_results(report_id);
CREATE INDEX idx_lab_results_test ON lab_results(test_code, measured_on);

CREATE TABLE measurements (
  measurement_id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  measurement_type TEXT NOT NULL,
  value REAL NOT NULL CHECK (value > 0),
  unit TEXT NOT NULL,
  measured_at TEXT NOT NULL
);
CREATE INDEX idx_measurements_user
  ON measurements(user_id, measurement_type, measured_at);

CREATE TABLE measurement_goals (
  user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  measurement_type TEXT NOT NULL,
  target_value REAL NOT NULL CHECK (target_value > 0),
  unit TEXT NOT NULL,
  PRIMARY KEY (user_id, measurement_type)
);

-- related_id, kurala göre doz, ilaç veya kontrol kaydının kimliğidir.
CREATE TABLE notifications (
  notification_id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  rule TEXT NOT NULL CHECK (rule IN ('dose', 'stock', 'checkup')),
  related_id INTEGER NOT NULL,
  planned_at TEXT NOT NULL,
  delivery_status TEXT NOT NULL DEFAULT 'planned' CHECK (delivery_status IN
    ('planned', 'delivered', 'cancelled', 'failed')),
  UNIQUE (rule, related_id, planned_at)
);
CREATE INDEX idx_notifications_user ON notifications(user_id, planned_at);

CREATE TABLE symptom_events (
  symptom_event_id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  symptom_type TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT CHECK (ended_at >= started_at),
  severity INTEGER NOT NULL CHECK (severity BETWEEN 1 AND 10),
  trigger_note TEXT,
  note TEXT
);
CREATE INDEX idx_symptom_events_user ON symptom_events(user_id, started_at);

-- Bağlantı "birlikte görüldü" demektir; "ilaç buna neden oldu" demek değildir.
CREATE TABLE symptom_medication_links (
  symptom_event_id INTEGER NOT NULL
    REFERENCES symptom_events(symptom_event_id) ON DELETE CASCADE,
  user_medication_id INTEGER NOT NULL
    REFERENCES user_medications(user_medication_id) ON DELETE CASCADE,
  PRIMARY KEY (symptom_event_id, user_medication_id)
);
CREATE INDEX idx_symptom_links_medication ON symptom_medication_links(user_medication_id);

-- Denetim kaydı yalnızca olayı yazar; sağlık verisinin içeriğini asla yazmaz.
CREATE TABLE audit_log (
  audit_id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  occurred_at TEXT NOT NULL
);
CREATE INDEX idx_audit_log_user ON audit_log(user_id, occurred_at);
`;

/**
 * Sürüm 2 (adım 1.7): ilacın planı (saatler, günler, tarihler) en son ne zaman
 * değişti? Doz kayıtları bu andan sonrası için üretilir. Böylece öğlen eklenen
 * ya da saati değiştirilen bir ilaç, sabahki dozu "kaçırıldı" diye göstermez.
 * Stok değişince `updated_at` da değiştiği için ayrı bir sütun gerekti.
 */
const SCHEDULE_CHANGED_AT = `
ALTER TABLE user_medications ADD COLUMN schedule_changed_at TEXT;
UPDATE user_medications SET schedule_changed_at = created_at;
CREATE INDEX idx_dose_events_status ON dose_events(status, planned_at);
`;

export const MIGRATIONS: readonly Migration[] = [
  { version: 1, description: "Kapsam belgesindeki başlangıç tabloları", sql: INITIAL_SCHEMA },
  { version: 2, description: "Planın değiştiği an (hatırlatıcılar)", sql: SCHEDULE_CHANGED_AT },
];
