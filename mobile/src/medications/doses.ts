/**
 * Doz planı ve hatırlatıcılar (adım 1.7).
 *
 * Kapsam belgesindeki akış: ilaç eklenir → saatler belirlenir → hatırlatma gelir →
 * kullanıcı "Alındı", "Atla" veya "Ertele" der → stok güncellenir → durum
 * kaydedilir. Bu dosya bu akışın backend'idir.
 *
 * Neden dozlar tek tek kaydediliyor? Plan ("her gün 08:00") tek başına
 * "17 Aralık sabahki doz alındı mı?" sorusunu cevaplayamaz. Her doz için bir
 * satır (`dose_events`) olunca: ana sayfadaki "2/4 alındı", geç alınan dozlar,
 * doktora gösterilecek uyum özeti ve semptom–ilaç ilişkisi aynı kayda dayanır.
 *
 * Telefonun gerçek bildirimi (işletim sistemine "08:00'de çal" demek) adım
 * 1.22'nin işi. Buradaki `upcomingReminders` o katmana ne zaman neyin
 * hatırlatılacağını söyler.
 */

import type { SqlDatabase } from "../data/database.ts";
import {
  addDays,
  isValidDateKey,
  localDateKey,
  localInstant,
  localTimeOfDay,
} from "../shared/dates.ts";
import { MedicationService } from "./medications.ts";
import { dosesOn } from "./schedule.ts";
import { StockService, type StockAlert } from "./stock.ts";

/** Dozlar bugünden bu kadar gün ilerisi için hazırlanır. */
export const SYNC_AHEAD_DAYS = 7;
/**
 * Uygulama birkaç gün açılmadıysa geriye dönük bu kadar günün dozları da
 * yazılır; böylece kaçırılan dozlar geçmişte "alınmadı" olarak görünür.
 */
export const SYNC_BEHIND_DAYS = 7;
/** Planlanan saatten bu kadar dakika sonra alınan doz "geç alındı" sayılır. */
export const LATE_AFTER_MINUTES = 60;
/** Erteleme süresini kullanıcı seçer; ekranda önerilecek seçenekler. */
export const SUGGESTED_SNOOZE_MINUTES = [5, 10, 15, 30, 60] as const;
export const MIN_SNOOZE_MINUTES = 5;
export const MAX_SNOOZE_MINUTES = 240;
/**
 * Bildirim birkaç dakika erken gelebilir ya da kullanıcı sabah 07:55'te ilacı
 * içip hemen işaretleyebilir. Bu kadar erken işaretlemeye izin verilir.
 */
const EARLY_TOLERANCE_MINUTES = 60;

export type DoseStatus = "pending" | "taken" | "late" | "skipped" | "snoozed";

export interface DoseEvent {
  doseEventId: number;
  medicationId: number;
  name: string;
  doseUnit: string;
  amount: number;
  /** Planlanan an (UTC). */
  plannedAt: string;
  /** Planlanan saat, telefonun yerel saatiyle: "08:00". */
  time: string;
  status: DoseStatus;
  /** "Alındı" denen an; alınmadıysa `null`. */
  actualAt: string | null;
  /** Ertelendiyse yeniden hatırlatılacak an. */
  snoozedUntil: string | null;
  /** Vakti geçti ama hâlâ alınmadı/atlanmadı (ekranda kırmızı gösterilir). */
  overdue: boolean;
}

/** Ana sayfadaki "Bugünkü ilaçlarım" kartı. */
export interface DaySummary {
  dateKey: string;
  doses: DoseEvent[];
  total: number;
  /** Zamanında ve geç alınanlar birlikte. */
  taken: number;
  skipped: number;
  /** Henüz bir şey denmemiş (bekleyen + ertelenen). */
  remaining: number;
}

export interface DoseReminder {
  doseEventId: number;
  medicationId: number;
  name: string;
  amount: number;
  doseUnit: string;
  /** Bildirimin çalacağı an (UTC). */
  remindAt: string;
  /** "planned": ilk hatırlatma; "snoozed": ertelenen hatırlatma. */
  kind: "planned" | "snoozed";
}

export interface UpcomingReminders {
  doses: DoseReminder[];
  stockAlerts: StockAlert[];
}

export class DoseNotFoundError extends Error {
  constructor() {
    super("dose_not_found");
    this.name = "DoseNotFoundError";
  }
}

/**
 * - invalid_transition: o durumdaki doza bu işlem yapılamaz (ör. alınmış doz ertelenemez)
 * - dose_not_due: dozun vakti henüz gelmedi (yarının dozu bugün işaretlenemez)
 * - invalid_snooze: erteleme süresi 5–240 dakika arasında tam sayı olmalı
 */
export class DoseActionError extends Error {
  readonly code: "invalid_transition" | "dose_not_due" | "invalid_snooze";

  constructor(code: DoseActionError["code"]) {
    super(code);
    this.name = "DoseActionError";
    this.code = code;
  }
}

/** Hangi durumdan hangi işleme izin var? Tek tabloda durunca kural gözden kaçmaz. */
const ALLOWED_FROM: Record<"take" | "skip" | "snooze" | "undo", readonly DoseStatus[]> = {
  take: ["pending", "snoozed"],
  skip: ["pending", "snoozed"],
  snooze: ["pending", "snoozed"],
  undo: ["taken", "late", "skipped", "snoozed"],
};

interface DoseRow {
  dose_event_id: number;
  user_medication_id: number;
  planned_at: string;
  actual_at: string | null;
  snoozed_until: string | null;
  amount: number;
  status: DoseStatus;
  name: string;
  dose_unit: string;
}

/** Her sorgu ilacın sahibine göre süzülür: başkasının dozu "yok" sayılır. */
const DOSE_SELECT = `
  SELECT d.dose_event_id, d.user_medication_id, d.planned_at, d.actual_at,
         d.snoozed_until, d.amount, d.status, m.name, m.dose_unit
  FROM dose_events d
  JOIN user_medications m ON m.user_medication_id = d.user_medication_id
  WHERE m.user_id = ?`;

export class DoseService {
  readonly #db: SqlDatabase;
  readonly #now: () => Date;
  readonly #medications: MedicationService;
  readonly #stock: StockService;

  constructor(options: { db: SqlDatabase; now?: () => Date }) {
    this.#db = options.db;
    this.#now = options.now ?? (() => new Date());
    this.#medications = new MedicationService(options);
    this.#stock = new StockService(options);
  }

  /**
   * Doz kayıtlarını ilaç planlarıyla eşitler. Ekranlar okumadan önce bunu
   * kendileri çağırır; ayrıca çağırmak gerekmez ama zararı da yoktur.
   *
   * - Aktif ilaçların planındaki dozlar yazılır (zaten varsa dokunulmaz).
   * - Plan değiştiyse ya da ilaç bırakıldıysa, artık planda olmayan GELECEK
   *   dozlar silinir. Geçmiş dozlar hiç silinmez: o gün öyle planlanmıştı.
   * - Plan değişmeden önceki anlara doz yazılmaz (bkz. `schedule_changed_at`).
   */
  async syncDoses(userId: number): Promise<void> {
    const now = this.#now();
    const nowIso = now.toISOString();
    const today = localDateKey(now);
    const firstDay = addDays(today, -SYNC_BEHIND_DAYS);
    const lastDay = addDays(today, SYNC_AHEAD_DAYS);

    await this.#db.transaction(async () => {
      const changedAt = new Map(
        (
          await this.#db.all<{ id: number; changed_at: string }>(
            `SELECT user_medication_id AS id, COALESCE(schedule_changed_at, created_at) AS changed_at
             FROM user_medications WHERE user_id = ?`,
            [userId],
          )
        ).map((row) => [row.id, row.changed_at]),
      );
      const medications = [
        ...(await this.#medications.listMedications(userId, "active")),
        ...(await this.#medications.listMedications(userId, "past")),
      ];

      for (const medication of medications) {
        // Plandaki dozlar: an (UTC) → miktar. Bırakılan ilacın planı boştur.
        const plan = new Map<string, number>();
        if (medication.state === "active") {
          for (let day = firstDay; day <= lastDay; day = addDays(day, 1)) {
            for (const dose of dosesOn(medication, day)) {
              plan.set(localInstant(day, dose.time).toISOString(), dose.amount);
            }
          }
        }

        const since = changedAt.get(medication.medicationId) ?? nowIso;
        for (const [plannedAt, amount] of plan) {
          if (plannedAt < since) continue;
          // Miktar değiştiyse (1 tablet → 2 tablet) henüz cevaplanmamış dozlar
          // da güncellenir; alınmış dozun miktarı ise tarihtir, değişmez.
          await this.#db.run(
            `INSERT INTO dose_events (user_medication_id, planned_at, amount) VALUES (?, ?, ?)
             ON CONFLICT (user_medication_id, planned_at) DO UPDATE SET amount = excluded.amount
             WHERE dose_events.status IN ('pending', 'snoozed')`,
            [medication.medicationId, plannedAt, amount],
          );
        }

        // Gelecekteki (veya ertelemesi sürmekte olan) cevapsız dozlar plana uymuyorsa silinir.
        const open = await this.#db.all<{ dose_event_id: number; planned_at: string }>(
          `SELECT dose_event_id, planned_at FROM dose_events
           WHERE user_medication_id = ? AND status IN ('pending', 'snoozed')
             AND (planned_at >= ? OR snoozed_until >= ?)`,
          [medication.medicationId, nowIso, nowIso],
        );
        for (const row of open) {
          if (plan.has(row.planned_at)) continue;
          await this.#db.run("DELETE FROM dose_events WHERE dose_event_id = ?", [
            row.dose_event_id,
          ]);
        }
      }
    });
  }

  /** Bir günün dozları ve özeti (Ekran 03 ana sayfa, Ekran 07 takvim). */
  async listDay(userId: number, dateKey: string): Promise<DaySummary> {
    if (!isValidDateKey(dateKey)) throw new RangeError("invalid_date");
    await this.syncDoses(userId);
    const rows = await this.#db.all<DoseRow>(
      `${DOSE_SELECT} AND d.planned_at >= ? AND d.planned_at < ?
       ORDER BY d.planned_at, m.name COLLATE NOCASE`,
      [
        userId,
        localInstant(dateKey, "00:00").toISOString(),
        localInstant(addDays(dateKey, 1), "00:00").toISOString(),
      ],
    );
    const doses = rows.map((row) => this.#toDose(row));
    const count = (...statuses: DoseStatus[]) =>
      doses.filter((dose) => statuses.includes(dose.status)).length;
    return {
      dateKey,
      doses,
      total: doses.length,
      taken: count("taken", "late"),
      skipped: count("skipped"),
      remaining: count("pending", "snoozed"),
    };
  }

  /**
   * "Alındı". Planlanan saatten 60 dakikadan fazla sonraysa "geç alındı" olur.
   * Stok aynı işlemde düşer: biri olup öteki olmazsa sayılar tutmaz.
   * `shortfall` > 0 ise elde yeterli ilaç görünmüyordu; ekran stoğu sordurabilir.
   */
  async markTaken(
    userId: number,
    doseEventId: number,
  ): Promise<{ dose: DoseEvent; stockAmount: number | null; shortfall: number }> {
    const now = this.#now();
    return this.#db.transaction(async () => {
      const row = await this.#requireTransition(userId, doseEventId, "take", now);
      const lateAfter = Date.parse(row.planned_at) + LATE_AFTER_MINUTES * 60_000;
      const status: DoseStatus = now.getTime() > lateAfter ? "late" : "taken";
      await this.#db.run(
        "UPDATE dose_events SET status = ?, actual_at = ?, snoozed_until = NULL WHERE dose_event_id = ?",
        [status, now.toISOString(), doseEventId],
      );
      const stock = await this.#stock.consumeStock(userId, row.user_medication_id, row.amount);
      await this.#audit(userId, "dose_taken", now);
      return { dose: await this.#getDose(userId, doseEventId), ...stock };
    });
  }

  /** "Atla": bu doz bilerek alınmadı. Stok değişmez. */
  async skip(userId: number, doseEventId: number): Promise<DoseEvent> {
    const now = this.#now();
    return this.#db.transaction(async () => {
      await this.#requireTransition(userId, doseEventId, "skip", now);
      await this.#db.run(
        "UPDATE dose_events SET status = 'skipped', actual_at = NULL, snoozed_until = NULL WHERE dose_event_id = ?",
        [doseEventId],
      );
      await this.#audit(userId, "dose_skipped", now);
      return this.#getDose(userId, doseEventId);
    });
  }

  /** "Ertele": seçilen dakika kadar sonra yeniden hatırlatılır. */
  async snooze(userId: number, doseEventId: number, minutes: number): Promise<DoseEvent> {
    if (!Number.isInteger(minutes) || minutes < MIN_SNOOZE_MINUTES || minutes > MAX_SNOOZE_MINUTES) {
      throw new DoseActionError("invalid_snooze");
    }
    const now = this.#now();
    return this.#db.transaction(async () => {
      await this.#requireTransition(userId, doseEventId, "snooze", now);
      await this.#db.run(
        "UPDATE dose_events SET status = 'snoozed', snoozed_until = ? WHERE dose_event_id = ?",
        [new Date(now.getTime() + minutes * 60_000).toISOString(), doseEventId],
      );
      await this.#audit(userId, "dose_snoozed", now);
      return this.#getDose(userId, doseEventId);
    });
  }

  /**
   * Yanlış dokunuşu geri alır: doz yeniden "bekliyor" olur. Alınmış dozun
   * miktarı stoğa geri eklenir.
   *
   * Bilinen sınır: "Alındı" denirken stok yetmemişse (`shortfall`), geri alınca
   * eksik kısım da eklenir. Bu durumda kullanıcı zaten stoğu düzeltmelidir.
   */
  async undo(userId: number, doseEventId: number): Promise<DoseEvent> {
    const now = this.#now();
    return this.#db.transaction(async () => {
      const row = await this.#requireTransition(userId, doseEventId, "undo", now);
      await this.#db.run(
        "UPDATE dose_events SET status = 'pending', actual_at = NULL, snoozed_until = NULL WHERE dose_event_id = ?",
        [doseEventId],
      );
      if (row.status === "taken" || row.status === "late") {
        await this.#stock.restoreStock(userId, row.user_medication_id, row.amount);
      }
      await this.#audit(userId, "dose_undone", now);
      return this.#getDose(userId, doseEventId);
    });
  }

  /**
   * Önümüzdeki saatlerde çalması gereken doz hatırlatmaları ve stok uyarıları.
   * Bildirim katmanı (adım 1.22) bunu uygulama açılışında ve her işlemden sonra
   * çağırıp telefonun bildirim listesini yeniler.
   */
  async upcomingReminders(userId: number, hours = 24): Promise<UpcomingReminders> {
    if (!Number.isInteger(hours) || hours < 1 || hours > SYNC_AHEAD_DAYS * 24) {
      throw new RangeError("invalid_horizon");
    }
    await this.syncDoses(userId);
    const now = this.#now();
    const from = now.toISOString();
    const until = new Date(now.getTime() + hours * 3_600_000).toISOString();
    const rows = await this.#db.all<DoseRow>(
      `${DOSE_SELECT} AND (
         (d.status = 'pending' AND d.planned_at >= ? AND d.planned_at < ?)
         OR (d.status = 'snoozed' AND d.snoozed_until >= ? AND d.snoozed_until < ?))`,
      [userId, from, until, from, until],
    );
    const doses = rows
      .map(
        (row): DoseReminder => ({
          doseEventId: row.dose_event_id,
          medicationId: row.user_medication_id,
          name: row.name,
          amount: row.amount,
          doseUnit: row.dose_unit,
          remindAt: row.status === "snoozed" ? row.snoozed_until! : row.planned_at,
          kind: row.status === "snoozed" ? "snoozed" : "planned",
        }),
      )
      .sort((a, b) => a.remindAt.localeCompare(b.remindAt) || a.name.localeCompare(b.name, "tr"));
    return { doses, stockAlerts: await this.#stock.listStockAlerts(userId) };
  }

  /** Sahiplik, durum ve zaman denetimi; hepsi geçerse kaydı döndürür. */
  async #requireTransition(
    userId: number,
    doseEventId: number,
    action: keyof typeof ALLOWED_FROM,
    now: Date,
  ): Promise<DoseRow> {
    const row = await this.#db.get<DoseRow>(`${DOSE_SELECT} AND d.dose_event_id = ?`, [
      userId,
      doseEventId,
    ]);
    if (!row) throw new DoseNotFoundError();
    if (!ALLOWED_FROM[action].includes(row.status)) {
      throw new DoseActionError("invalid_transition");
    }
    // Geri almanın vakitle ilgisi yok; diğerleri dozun vakti gelince yapılabilir.
    const earliest = Date.parse(row.planned_at) - EARLY_TOLERANCE_MINUTES * 60_000;
    if (action !== "undo" && now.getTime() < earliest) {
      throw new DoseActionError("dose_not_due");
    }
    return row;
  }

  async #getDose(userId: number, doseEventId: number): Promise<DoseEvent> {
    const row = await this.#db.get<DoseRow>(`${DOSE_SELECT} AND d.dose_event_id = ?`, [
      userId,
      doseEventId,
    ]);
    if (!row) throw new DoseNotFoundError();
    return this.#toDose(row);
  }

  #toDose(row: DoseRow): DoseEvent {
    const nowIso = this.#now().toISOString();
    const remindAt = row.status === "snoozed" ? row.snoozed_until : row.planned_at;
    return {
      doseEventId: row.dose_event_id,
      medicationId: row.user_medication_id,
      name: row.name,
      doseUnit: row.dose_unit,
      amount: row.amount,
      plannedAt: row.planned_at,
      time: localTimeOfDay(new Date(row.planned_at)),
      status: row.status,
      actualAt: row.actual_at,
      snoozedUntil: row.snoozed_until,
      overdue: (row.status === "pending" || row.status === "snoozed") && remindAt! < nowIso,
    };
  }

  /** Denetim kaydına yalnızca olay yazılır; ilaç adı ya da saat yazılmaz. */
  async #audit(userId: number, action: string, now: Date): Promise<void> {
    await this.#db.run("INSERT INTO audit_log (user_id, action, occurred_at) VALUES (?, ?, ?)", [
      userId,
      action,
      now.toISOString(),
    ]);
  }
}
