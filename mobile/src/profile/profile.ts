/**
 * Sağlık profili: kayıttan hemen sonra doldurulan bilgiler.
 *
 * Zorunlu alanlar (16 Aralık 2026 kararı): yaş, alerji durumu, gebelik/emzirme,
 * böbrek ve karaciğer hastalığı. Hepsinde "Bilmiyorum" ve "Belirtmek istemiyorum"
 * seçeneği vardır; böylece kullanıcı yanlış bilgi girmeye zorlanmaz.
 *
 * Bu bilgiler YALNIZCA kaynaktaki ilgili uyarıları öne çıkarmak için kullanılır,
 * asla kişiye özel doz hesabı için kullanılmaz.
 *
 * Boy ve kilo burada değil, tarihçesi tutulabilsin diye ölçümlerde saklanır (adım 2.6).
 */

import type { SqlDatabase } from "../data/database.ts";

export const BIRTH_DATE_STATUSES = ["known", "unknown", "declined"] as const;
export const ALLERGY_STATUSES = ["has", "none", "unknown", "declined"] as const;
export const PREGNANCY_STATUSES = [
  "pregnant",
  "breastfeeding",
  "both",
  "none",
  "not_applicable",
  "unknown",
  "declined",
] as const;
export const CONDITION_ANSWERS = ["yes", "no", "unknown", "declined"] as const;
export const BLOOD_TYPES = ["A+", "A-", "B+", "B-", "AB+", "AB-", "0+", "0-"] as const;

export type BirthDateStatus = (typeof BIRTH_DATE_STATUSES)[number];
export type AllergyStatus = (typeof ALLERGY_STATUSES)[number];
export type PregnancyStatus = (typeof PREGNANCY_STATUSES)[number];
export type ConditionAnswer = (typeof CONDITION_ANSWERS)[number];
export type BloodType = (typeof BLOOD_TYPES)[number];

export interface HealthProfile {
  // Zorunlu
  birthDateStatus: BirthDateStatus;
  /** "1990-05-17" biçiminde; yalnızca birthDateStatus "known" ise dolu. */
  birthDate: string | null;
  allergyStatus: AllergyStatus;
  pregnancyStatus: PregnancyStatus;
  kidneyDisease: ConditionAnswer;
  liverDisease: ConditionAnswer;
  // İsteğe bağlı
  displayName: string | null;
  chronicConditions: string | null;
  bloodType: BloodType | null;
}

/** Formdan gelen ham değerler: henüz denetlenmemiş, her alan boş olabilir. */
export type ProfileInput = { [Field in keyof HealthProfile]?: string | null };

/** Ekranın ilgili kutunun altında göstereceği hata. */
export interface ProfileIssue {
  field: keyof HealthProfile;
  code: "required" | "invalid" | "future_date" | "too_old" | "too_long";
}

export class ProfileValidationError extends Error {
  readonly issues: ProfileIssue[];

  constructor(issues: ProfileIssue[]) {
    super(issues.map((issue) => `${issue.field}: ${issue.code}`).join(", "));
    this.name = "ProfileValidationError";
    this.issues = issues;
  }
}

const MAX_NAME_LENGTH = 60;
const MAX_CONDITIONS_LENGTH = 500;
const MAX_AGE_YEARS = 130;

/**
 * Formdan gelen bilgiyi denetler ve temizlenmiş hâlini döndürür.
 * Bütün hataları birlikte toplar; kullanıcı formu tek seferde düzeltebilsin.
 */
export function validateProfile(input: ProfileInput, today: Date): HealthProfile {
  const issues: ProfileIssue[] = [];
  const choose = <T extends string>(
    field: keyof HealthProfile,
    value: string | null | undefined,
    allowed: readonly T[],
  ): T => {
    if (value === null || value === undefined || value === "") {
      issues.push({ field, code: "required" });
    } else if (!allowed.includes(value as T)) {
      issues.push({ field, code: "invalid" });
    }
    return value as T;
  };

  const birthDateStatus = choose("birthDateStatus", input.birthDateStatus, BIRTH_DATE_STATUSES);
  let birthDate: string | null = null;
  if (birthDateStatus === "known") {
    birthDate = input.birthDate?.trim() ?? null;
    const issue = checkBirthDate(birthDate, today);
    if (issue) issues.push({ field: "birthDate", code: issue });
  }

  const profile: HealthProfile = {
    birthDateStatus,
    birthDate,
    allergyStatus: choose("allergyStatus", input.allergyStatus, ALLERGY_STATUSES),
    pregnancyStatus: choose("pregnancyStatus", input.pregnancyStatus, PREGNANCY_STATUSES),
    kidneyDisease: choose("kidneyDisease", input.kidneyDisease, CONDITION_ANSWERS),
    liverDisease: choose("liverDisease", input.liverDisease, CONDITION_ANSWERS),
    displayName: optionalText(input.displayName),
    chronicConditions: optionalText(input.chronicConditions),
    bloodType: null,
  };

  if (profile.displayName && profile.displayName.length > MAX_NAME_LENGTH) {
    issues.push({ field: "displayName", code: "too_long" });
  }
  if (profile.chronicConditions && profile.chronicConditions.length > MAX_CONDITIONS_LENGTH) {
    issues.push({ field: "chronicConditions", code: "too_long" });
  }
  const bloodType = optionalText(input.bloodType)?.toUpperCase().replace("O", "0") ?? null;
  if (bloodType !== null) {
    if (BLOOD_TYPES.includes(bloodType as BloodType)) profile.bloodType = bloodType as BloodType;
    else issues.push({ field: "bloodType", code: "invalid" });
  }

  if (issues.length > 0) throw new ProfileValidationError(issues);
  return profile;
}

/**
 * Doğum tarihinden bugünkü yaşı hesaplar. Tarih bilinmiyorsa `null`.
 * Uyarılar "65 yaş üstü", "18 yaş altı" gibi sınırlara bakacağı için gerekli.
 */
export function ageOn(birthDate: string | null, today: Date): number | null {
  if (!birthDate) return null;
  const [year, month, day] = birthDate.split("-").map(Number) as [number, number, number];
  const todayKey = localDateKey(today);
  const [todayYear] = todayKey.split("-").map(Number) as [number];
  // Doğum günü bu yıl henüz gelmediyse bir yaş eksik.
  const birthdayPassed = todayKey.slice(5) >= `${pad(month)}-${pad(day)}`;
  return todayYear - year - (birthdayPassed ? 0 : 1);
}

export class ProfileService {
  readonly #db: SqlDatabase;
  readonly #now: () => Date;

  constructor(options: { db: SqlDatabase; now?: () => Date }) {
    this.#db = options.db;
    this.#now = options.now ?? (() => new Date());
  }

  /** Kayıtlı profili döndürür; henüz doldurulmadıysa `null`. */
  async getProfile(userId: number): Promise<HealthProfile | null> {
    const row = await this.#db.get<ProfileRow>("SELECT * FROM profiles WHERE user_id = ?", [
      userId,
    ]);
    return row ? fromRow(row) : null;
  }

  /** Giriş sonrası: profil eksikse uygulama önce profil ekranını açar. */
  async needsProfile(userId: number): Promise<boolean> {
    return (await this.getProfile(userId)) === null;
  }

  /** Profili denetler ve kaydeder (ilk kez veya güncelleme). */
  async saveProfile(userId: number, input: ProfileInput): Promise<HealthProfile> {
    const now = this.#now();
    const profile = validateProfile(input, now);
    const timestamp = now.toISOString();
    await this.#db.transaction(async () => {
      await this.#db.run(
        `INSERT INTO profiles (user_id, display_name, birth_date, birth_date_status,
           allergy_status, pregnancy_status, kidney_disease, liver_disease,
           chronic_conditions, blood_type, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (user_id) DO UPDATE SET
           display_name = excluded.display_name,
           birth_date = excluded.birth_date,
           birth_date_status = excluded.birth_date_status,
           allergy_status = excluded.allergy_status,
           pregnancy_status = excluded.pregnancy_status,
           kidney_disease = excluded.kidney_disease,
           liver_disease = excluded.liver_disease,
           chronic_conditions = excluded.chronic_conditions,
           blood_type = excluded.blood_type,
           updated_at = excluded.updated_at`,
        [
          userId,
          profile.displayName,
          profile.birthDate,
          profile.birthDateStatus,
          profile.allergyStatus,
          profile.pregnancyStatus,
          profile.kidneyDisease,
          profile.liverDisease,
          profile.chronicConditions,
          profile.bloodType,
          timestamp,
        ],
      );
      // Denetim kaydına yalnızca olay yazılır; profilin içeriği yazılmaz.
      await this.#db.run(
        "INSERT INTO audit_log (user_id, action, occurred_at) VALUES (?, 'update_profile', ?)",
        [userId, timestamp],
      );
    });
    return profile;
  }
}

interface ProfileRow {
  display_name: string | null;
  birth_date: string | null;
  birth_date_status: BirthDateStatus;
  allergy_status: AllergyStatus;
  pregnancy_status: PregnancyStatus;
  kidney_disease: ConditionAnswer;
  liver_disease: ConditionAnswer;
  chronic_conditions: string | null;
  blood_type: BloodType | null;
}

function fromRow(row: ProfileRow): HealthProfile {
  return {
    birthDateStatus: row.birth_date_status,
    birthDate: row.birth_date,
    allergyStatus: row.allergy_status,
    pregnancyStatus: row.pregnancy_status,
    kidneyDisease: row.kidney_disease,
    liverDisease: row.liver_disease,
    displayName: row.display_name,
    chronicConditions: row.chronic_conditions,
    bloodType: row.blood_type,
  };
}

function checkBirthDate(value: string | null, today: Date): ProfileIssue["code"] | null {
  if (!value) return "required";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return "invalid";
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  // 31 Şubat gibi var olmayan günleri yakalar: Date onu 3 Mart'a çevirir.
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return "invalid";
  if (value > localDateKey(today)) return "future_date";
  if ((ageOn(value, today) ?? 0) > MAX_AGE_YEARS) return "too_old";
  return null;
}

function optionalText(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

/** Telefonun yerel saatine göre bugünün tarihi: "2026-12-17". */
function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}
