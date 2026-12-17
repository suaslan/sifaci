/**
 * İlaçlarım: kullanıcının kendi ilaç listesi (Ekran 06 İlaç Takibi, Ekran 07 İlaç Ekle).
 *
 * Bir ilacın kaydı: adı, doz birimi, ne sıklıkla alındığı, günün hangi saatlerinde
 * ne kadar alındığı, elindeki stok, başlangıç ve (varsa) bitiş tarihi.
 *
 * Bu dosya yalnızca kaydı tutar. Dozların gün gün planı ve hatırlatmalar adım
 * 1.7'de, stoğun alındıkça düşmesi ve bitiş tahmini adım 1.6'da yazılacak.
 */

import type { SqlDatabase } from "../data/database.ts";
import { isValidDateKey, isValidTimeOfDay, localDateKey } from "../shared/dates.ts";

/**
 * - daily: her gün
 * - weekdays: haftanın seçilen günleri (ör. Pazartesi ve Perşembe)
 * - interval: her N günde bir (ör. 3 günde bir)
 * - as_needed: gerektiğinde; saat yoktur, hatırlatma kurulmaz
 */
export const SCHEDULE_TYPES = ["daily", "weekdays", "interval", "as_needed"] as const;
export type ScheduleType = (typeof SCHEDULE_TYPES)[number];

/** Ekranda önerilecek birimler; kullanıcı başka bir birim de yazabilir. */
export const SUGGESTED_DOSE_UNITS = [
  "tablet", "kapsül", "ml", "damla", "ölçek", "puf", "ampul", "şase", "fitil", "uygulama",
] as const;

export interface DoseTime {
  /** "08:30" */
  time: string;
  /** O saatte alınan miktar, doz biriminde (ör. 1 tablet, 0.5 tablet, 5 ml). */
  amount: number;
}

export interface Medication {
  medicationId: number;
  name: string;
  /** İlaç paketindeki karşılığı; paket henüz yoksa veya ilaç pakette yoksa `null`. */
  packMedicineId: string | null;
  activeIngredient: string | null;
  form: string | null;
  doseUnit: string;
  scheduleType: ScheduleType;
  /** Yalnızca "weekdays" için: 1 = Pazartesi … 7 = Pazar. */
  weekdays: number[] | null;
  /** Yalnızca "interval" için. */
  intervalDays: number | null;
  /** Saate göre sıralı. "as_needed" ise boş. */
  times: DoseTime[];
  /** Elde kalan miktar; kullanıcı girmediyse `null` (stok uyarısı verilmez). */
  stockAmount: number | null;
  startDate: string;
  endDate: string | null;
  /** Hesaplanır: bırakıldıysa veya bitiş tarihi geçtiyse "past". */
  state: "active" | "past";
}

/** Formdan gelen, henüz denetlenmemiş değerler. */
export interface MedicationInput {
  name?: string | null;
  packMedicineId?: string | null;
  activeIngredient?: string | null;
  form?: string | null;
  doseUnit?: string | null;
  scheduleType?: string | null;
  weekdays?: number[] | null;
  intervalDays?: number | null;
  times?: { time?: string | null; amount?: number | null }[] | null;
  stockAmount?: number | null;
  startDate?: string | null;
  endDate?: string | null;
}

export interface MedicationIssue {
  /** Ör. "name", "times", "times.1.amount" */
  field: string;
  code: "required" | "invalid" | "too_long" | "duplicate" | "not_allowed" | "too_many";
}

export class MedicationValidationError extends Error {
  readonly issues: MedicationIssue[];

  constructor(issues: MedicationIssue[]) {
    super(issues.map((issue) => `${issue.field}: ${issue.code}`).join(", "));
    this.name = "MedicationValidationError";
    this.issues = issues;
  }
}

/** İlaç yok ya da başka bir hesaba ait. İkisi bilerek ayırt edilmez. */
export class MedicationNotFoundError extends Error {
  constructor() {
    super("medication_not_found");
    this.name = "MedicationNotFoundError";
  }
}

const MAX_TEXT = 120;
const MAX_UNIT = 20;
const MAX_TIMES_PER_DAY = 24;
const MAX_AMOUNT = 1000;
const MAX_STOCK = 100_000;
const MAX_INTERVAL_DAYS = 365;

type Clean = Omit<Medication, "medicationId" | "state">;

/** Formu denetler; hataların hepsini birlikte bildirir. */
export function validateMedication(input: MedicationInput): Clean {
  const issues: MedicationIssue[] = [];
  const add = (field: string, code: MedicationIssue["code"]) => issues.push({ field, code });

  const name = text(input.name);
  if (!name) add("name", "required");
  else if (name.length > MAX_TEXT) add("name", "too_long");

  const doseUnit = text(input.doseUnit);
  if (!doseUnit) add("doseUnit", "required");
  else if (doseUnit.length > MAX_UNIT) add("doseUnit", "too_long");

  for (const field of ["packMedicineId", "activeIngredient", "form"] as const) {
    if ((text(input[field])?.length ?? 0) > MAX_TEXT) add(field, "too_long");
  }

  const scheduleType = input.scheduleType as ScheduleType;
  if (!scheduleType) add("scheduleType", "required");
  else if (!SCHEDULE_TYPES.includes(scheduleType)) add("scheduleType", "invalid");

  // Haftanın günleri yalnızca "weekdays", aralık yalnızca "interval" planında anlamlı.
  let weekdays: number[] | null = null;
  if (scheduleType === "weekdays") {
    const days = input.weekdays ?? [];
    if (days.length === 0) add("weekdays", "required");
    else if (!days.every((day) => Number.isInteger(day) && day >= 1 && day <= 7)) {
      add("weekdays", "invalid");
    } else if (new Set(days).size !== days.length) add("weekdays", "duplicate");
    else weekdays = [...days].sort((a, b) => a - b);
  }

  let intervalDays: number | null = null;
  if (scheduleType === "interval") {
    const value = input.intervalDays;
    if (value === null || value === undefined) add("intervalDays", "required");
    else if (!Number.isInteger(value) || value < 1 || value > MAX_INTERVAL_DAYS) {
      add("intervalDays", "invalid");
    } else intervalDays = value;
  }

  const times: DoseTime[] = [];
  const rawTimes = input.times ?? [];
  if (scheduleType === "as_needed") {
    // Gerektiğinde alınan ilacın sabit saati olmaz; saat girilirse yanlış hatırlatma kurulurdu.
    if (rawTimes.length > 0) add("times", "not_allowed");
  } else if (scheduleType && SCHEDULE_TYPES.includes(scheduleType)) {
    if (rawTimes.length === 0) add("times", "required");
    if (rawTimes.length > MAX_TIMES_PER_DAY) add("times", "too_many");
    rawTimes.forEach((entry, index) => {
      const time = text(entry.time) ?? "";
      const amount = entry.amount;
      if (!isValidTimeOfDay(time)) add(`times.${index}.time`, time ? "invalid" : "required");
      if (amount === null || amount === undefined) add(`times.${index}.amount`, "required");
      else if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_AMOUNT) {
        add(`times.${index}.amount`, "invalid");
      }
      times.push({ time, amount: amount ?? 0 });
    });
    if (new Set(times.map((entry) => entry.time)).size !== times.length) add("times", "duplicate");
    times.sort((a, b) => a.time.localeCompare(b.time));
  }

  const stockAmount = input.stockAmount ?? null;
  if (stockAmount !== null && (!Number.isFinite(stockAmount) || stockAmount < 0 || stockAmount > MAX_STOCK)) {
    add("stockAmount", "invalid");
  }

  const startDate = text(input.startDate);
  if (!startDate) add("startDate", "required");
  else if (!isValidDateKey(startDate)) add("startDate", "invalid");

  const endDate = text(input.endDate);
  if (endDate && (!isValidDateKey(endDate) || (startDate && endDate < startDate))) {
    add("endDate", "invalid");
  }

  if (issues.length > 0) throw new MedicationValidationError(issues);
  return {
    name: name!,
    packMedicineId: text(input.packMedicineId),
    activeIngredient: text(input.activeIngredient),
    form: text(input.form),
    doseUnit: doseUnit!,
    scheduleType,
    weekdays,
    intervalDays,
    times,
    stockAmount,
    startDate: startDate!,
    endDate,
  };
}

export class MedicationService {
  readonly #db: SqlDatabase;
  readonly #now: () => Date;

  constructor(options: { db: SqlDatabase; now?: () => Date }) {
    this.#db = options.db;
    this.#now = options.now ?? (() => new Date());
  }

  /** Yeni ilaç ekler ve kaydedilmiş hâlini döndürür. */
  async addMedication(userId: number, input: MedicationInput): Promise<Medication> {
    const clean = validateMedication(input);
    const now = this.#now().toISOString();
    const medicationId = await this.#db.transaction(async () => {
      const { lastInsertRowId } = await this.#db.run(
        `INSERT INTO user_medications (user_id, pack_medicine_id, name, active_ingredient,
           form, dose_unit, schedule_type, weekdays, interval_days, stock_amount,
           start_date, end_date, status, created_at, updated_at, schedule_changed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
        [userId, ...columnValues(clean), now, now, now],
      );
      await this.#insertTimes(lastInsertRowId, clean.times);
      await this.#audit(userId, "add_medication", now);
      return lastInsertRowId;
    });
    return this.getMedication(userId, medicationId);
  }

  /**
   * İlacı düzenler. Saat listesi bütünüyle yenilenir.
   * Geçmiş doz kayıtları korunur; gelecekteki dozları `DoseService.syncDoses`
   * yeni plana göre yeniden üretir (`schedule_changed_at` bu yüzden güncellenir).
   */
  async updateMedication(
    userId: number,
    medicationId: number,
    input: MedicationInput,
  ): Promise<Medication> {
    const clean = validateMedication(input);
    const now = this.#now().toISOString();
    await this.#db.transaction(async () => {
      await this.#requireOwned(userId, medicationId);
      await this.#db.run(
        `UPDATE user_medications SET pack_medicine_id = ?, name = ?, active_ingredient = ?,
           form = ?, dose_unit = ?, schedule_type = ?, weekdays = ?, interval_days = ?,
           stock_amount = ?, start_date = ?, end_date = ?, updated_at = ?,
           schedule_changed_at = ?
         WHERE user_medication_id = ?`,
        [...columnValues(clean), now, now, medicationId],
      );
      await this.#db.run("DELETE FROM medication_times WHERE user_medication_id = ?", [
        medicationId,
      ]);
      await this.#insertTimes(medicationId, clean.times);
      await this.#audit(userId, "update_medication", now);
    });
    return this.getMedication(userId, medicationId);
  }

  /**
   * "Kullanmayı bıraktım": ilaç geçmiş ilaçlara taşınır. Kayıt ve doz geçmişi
   * silinmez; doktora gösterilecek özet ve semptom analizi bu geçmişe dayanır.
   */
  async stopMedication(userId: number, medicationId: number): Promise<Medication> {
    const now = this.#now();
    const today = localDateKey(now);
    await this.#db.transaction(async () => {
      const current = await this.#requireOwned(userId, medicationId);
      // Bitiş, bugünden sonra ya da boşsa bugüne çekilir. Bugün başlayan ilaç
      // bırakılırsa bitiş, başlangıçtan önceye düşmesin.
      const endDate =
        current.end_date && current.end_date <= today
          ? current.end_date
          : current.start_date > today
            ? current.start_date
            : today;
      await this.#db.run(
        `UPDATE user_medications SET status = 'past', end_date = ?, updated_at = ?
         WHERE user_medication_id = ?`,
        [endDate, now.toISOString(), medicationId],
      );
      await this.#audit(userId, "stop_medication", now.toISOString());
    });
    return this.getMedication(userId, medicationId);
  }

  /**
   * Yanlışlıkla eklenen ilacı tamamen siler (doz geçmişiyle birlikte).
   * Bırakılan ilaçlar için `stopMedication` kullanılır.
   */
  async deleteMedication(userId: number, medicationId: number): Promise<void> {
    await this.#db.transaction(async () => {
      await this.#requireOwned(userId, medicationId);
      await this.#db.run("DELETE FROM user_medications WHERE user_medication_id = ?", [
        medicationId,
      ]);
      await this.#audit(userId, "delete_medication", this.#now().toISOString());
    });
  }

  async getMedication(userId: number, medicationId: number): Promise<Medication> {
    const row = await this.#db.get<MedicationRow>(
      "SELECT * FROM user_medications WHERE user_medication_id = ? AND user_id = ?",
      [medicationId, userId],
    );
    if (!row) throw new MedicationNotFoundError();
    const [medication] = await this.#withTimes([row]);
    return medication!;
  }

  /** Ekran 06'nın iki sekmesi: "active" (Aktif) veya "past" (Geçmiş). */
  async listMedications(userId: number, state: "active" | "past"): Promise<Medication[]> {
    const rows = await this.#db.all<MedicationRow>(
      "SELECT * FROM user_medications WHERE user_id = ? ORDER BY name COLLATE NOCASE, user_medication_id",
      [userId],
    );
    const medications = await this.#withTimes(rows);
    return medications.filter((medication) => medication.state === state);
  }

  async #withTimes(rows: MedicationRow[]): Promise<Medication[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.user_medication_id);
    const timeRows = await this.#db.all<{ user_medication_id: number; time_of_day: string; amount: number }>(
      `SELECT user_medication_id, time_of_day, amount FROM medication_times
       WHERE user_medication_id IN (${ids.map(() => "?").join(", ")})
       ORDER BY time_of_day`,
      ids,
    );
    const today = localDateKey(this.#now());
    return rows.map((row) => ({
      medicationId: row.user_medication_id,
      name: row.name,
      packMedicineId: row.pack_medicine_id,
      activeIngredient: row.active_ingredient,
      form: row.form,
      doseUnit: row.dose_unit,
      scheduleType: row.schedule_type,
      weekdays: row.weekdays ? row.weekdays.split(",").map(Number) : null,
      intervalDays: row.interval_days,
      times: timeRows
        .filter((time) => time.user_medication_id === row.user_medication_id)
        .map((time) => ({ time: time.time_of_day, amount: time.amount })),
      stockAmount: row.stock_amount,
      startDate: row.start_date,
      endDate: row.end_date,
      // Bitiş tarihi geçen ilaç, kullanıcı bir şey yapmasa da geçmişe düşer.
      state: row.status === "past" || (row.end_date !== null && row.end_date < today) ? "past" : "active",
    }));
  }

  async #requireOwned(userId: number, medicationId: number): Promise<MedicationRow> {
    const row = await this.#db.get<MedicationRow>(
      "SELECT * FROM user_medications WHERE user_medication_id = ? AND user_id = ?",
      [medicationId, userId],
    );
    if (!row) throw new MedicationNotFoundError();
    return row;
  }

  async #insertTimes(medicationId: number, times: DoseTime[]): Promise<void> {
    for (const entry of times) {
      await this.#db.run(
        "INSERT INTO medication_times (user_medication_id, time_of_day, amount) VALUES (?, ?, ?)",
        [medicationId, entry.time, entry.amount],
      );
    }
  }

  /** Denetim kaydına ilacın adı bile yazılmaz; yalnızca olay. */
  async #audit(userId: number, action: string, now: string): Promise<void> {
    await this.#db.run(
      "INSERT INTO audit_log (user_id, action, occurred_at) VALUES (?, ?, ?)",
      [userId, action, now],
    );
  }
}

interface MedicationRow {
  user_medication_id: number;
  pack_medicine_id: string | null;
  name: string;
  active_ingredient: string | null;
  form: string | null;
  dose_unit: string;
  schedule_type: ScheduleType;
  weekdays: string | null;
  interval_days: number | null;
  stock_amount: number | null;
  start_date: string;
  end_date: string | null;
  status: "active" | "past";
}

/** INSERT ve UPDATE'in ortak sütun sırası. */
function columnValues(clean: Clean): (string | number | null)[] {
  return [
    clean.packMedicineId,
    clean.name,
    clean.activeIngredient,
    clean.form,
    clean.doseUnit,
    clean.scheduleType,
    clean.weekdays ? clean.weekdays.join(",") : null,
    clean.intervalDays,
    clean.stockAmount,
    clean.startDate,
    clean.endDate,
  ];
}

function text(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}
