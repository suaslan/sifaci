/**
 * Stok: ilaç alındıkça düşer, kutu alınınca artar; ne zaman biteceği tahmin edilir.
 *
 * Kapsam belgesindeki akış: kullanım onayı → stok güncellemesi → tahmini
 * bitişten üç gün önce uyarı. Kullanım onayı ("Alındı" düğmesi) adım 1.7'de
 * bu dosyadaki `consumeStock` işlevini çağıracak.
 *
 * Kullanıcı stok girmediyse hiçbir hesap yapılmaz ve uyarı verilmez:
 * bilinmeyen bir şeyi "bitiyor" diye göstermek yanıltıcı olurdu.
 */

import type { SqlDatabase } from "../data/database.ts";
import { addDays, daysBetween, localDateKey, pad } from "../shared/dates.ts";
import { MedicationNotFoundError, MedicationService, type Medication } from "./medications.ts";
import { dosesOn } from "./schedule.ts";

/** Bitişe bu kadar gün (veya daha az) kalınca uyarı verilir. */
export const STOCK_WARNING_DAYS = 3;

/** Plan bitmiyorsa en fazla bu kadar ileriye bakılır (5 yıl). */
const MAX_FORECAST_DAYS = 5 * 366;
const MAX_STOCK = 100_000;

export interface StockForecast {
  /**
   * - not_tracked: stok girilmemiş, ilaç "gerektiğinde" alınıyor ya da bırakılmış
   * - sufficient: stok, plan bitene kadar (veya 5 yıl boyunca) yetiyor
   * - runs_out: stok tahmini bir günde bitiyor
   */
  status: "not_tracked" | "sufficient" | "runs_out";
  /** Stoğun yetmeyeceği ilk doz günü. */
  runOutDate: string | null;
  /** Bugünden o güne kaç gün var (0 = bugün). */
  daysLeft: number | null;
}

export interface StockAlert {
  medicationId: number;
  name: string;
  stockAmount: number;
  doseUnit: string;
  runOutDate: string;
  daysLeft: number;
  /** "critical": bugün bitiyor veya bitti; "low": birkaç gün kaldı. */
  level: "critical" | "low";
}

export class InvalidStockAmountError extends Error {
  constructor() {
    super("invalid_stock_amount");
    this.name = "InvalidStockAmountError";
  }
}

/**
 * Stoğun ne zaman biteceğini, planı gün gün ileri sararak hesaplar.
 *
 * Neden "stok ÷ günlük ortalama" değil? Haftada iki gün alınan ya da 3 günde bir
 * alınan ilaçta ortalama yanlış günü gösterir. Gün gün saymak her planda doğrudur.
 *
 * Bugünün saati geçmiş dozları sayılmaz: alındıysa stoktan zaten düşmüştür.
 */
export function forecastStock(medication: Medication, now: Date): StockForecast {
  const notTracked: StockForecast = { status: "not_tracked", runOutDate: null, daysLeft: null };
  if (
    medication.stockAmount === null ||
    medication.scheduleType === "as_needed" ||
    medication.state === "past"
  ) {
    return notTracked;
  }

  const today = localDateKey(now);
  const currentTime = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  // Plan ileride başlıyorsa saymaya oradan başlanır.
  const firstDay = medication.startDate > today ? medication.startDate : today;
  const lastDay = medication.endDate ?? addDays(firstDay, MAX_FORECAST_DAYS);

  let remaining = medication.stockAmount;
  for (let day = firstDay; day <= lastDay; day = addDays(day, 1)) {
    for (const dose of dosesOn(medication, day)) {
      if (day === today && dose.time < currentTime) continue;
      if (round(remaining - dose.amount) < 0) {
        return { status: "runs_out", runOutDate: day, daysLeft: daysBetween(today, day) };
      }
      remaining = round(remaining - dose.amount);
    }
  }
  return { status: "sufficient", runOutDate: null, daysLeft: null };
}

export class StockService {
  readonly #db: SqlDatabase;
  readonly #now: () => Date;
  readonly #medications: MedicationService;

  constructor(options: { db: SqlDatabase; now?: () => Date }) {
    this.#db = options.db;
    this.#now = options.now ?? (() => new Date());
    this.#medications = new MedicationService(options);
  }

  /**
   * İlaç alındı: stok düşer. Stok takip edilmiyorsa hiçbir şey yapmaz.
   * Stok yetmiyorsa sıfırda durur (eksiye düşmez) ve `shortfall` döner:
   * bu, kullanıcının stok sayısının gerçekle uyuşmadığını gösterir.
   */
  async consumeStock(
    userId: number,
    medicationId: number,
    amount: number,
  ): Promise<{ stockAmount: number | null; shortfall: number }> {
    assertAmount(amount);
    return this.#db.transaction(async () => {
      const current = await this.#currentStock(userId, medicationId);
      if (current === null) return { stockAmount: null, shortfall: 0 };
      const next = Math.max(0, round(current - amount));
      await this.#write(userId, medicationId, next);
      return { stockAmount: next, shortfall: round(Math.max(0, amount - current)) };
    });
  }

  /** "Alındı" yanlışlıkla işaretlendiyse geri alınır: stok geri eklenir. */
  async restoreStock(userId: number, medicationId: number, amount: number): Promise<number | null> {
    assertAmount(amount);
    return this.#db.transaction(async () => {
      const current = await this.#currentStock(userId, medicationId);
      if (current === null) return null;
      const next = Math.min(MAX_STOCK, round(current + amount));
      await this.#write(userId, medicationId, next);
      return next;
    });
  }

  /** Yeni kutu alındı. Stok takip edilmiyorsa bu miktarla takip başlar. */
  async addStock(userId: number, medicationId: number, amount: number): Promise<number> {
    assertAmount(amount);
    return this.#db.transaction(async () => {
      const current = (await this.#currentStock(userId, medicationId)) ?? 0;
      const next = round(current + amount);
      if (next > MAX_STOCK) throw new InvalidStockAmountError();
      await this.#write(userId, medicationId, next);
      return next;
    });
  }

  /** Elde kalanı sayıp düzeltme. `null` verilirse stok takibi kapanır. */
  async setStock(userId: number, medicationId: number, amount: number | null): Promise<void> {
    if (amount !== null && (!Number.isFinite(amount) || amount < 0 || amount > MAX_STOCK)) {
      throw new InvalidStockAmountError();
    }
    await this.#db.transaction(async () => {
      await this.#currentStock(userId, medicationId);
      await this.#write(userId, medicationId, amount === null ? null : round(amount));
    });
  }

  /** Tek ilacın tahmini (Ekran 06'daki "kaç gün yeter" satırı). */
  async forecast(userId: number, medicationId: number): Promise<StockForecast> {
    return forecastStock(await this.#medications.getMedication(userId, medicationId), this.#now());
  }

  /** Ana sayfadaki stok uyarıları: bitişine 3 gün veya daha az kalan aktif ilaçlar. */
  async listStockAlerts(userId: number): Promise<StockAlert[]> {
    const now = this.#now();
    const alerts: StockAlert[] = [];
    for (const medication of await this.#medications.listMedications(userId, "active")) {
      const forecast = forecastStock(medication, now);
      if (forecast.status !== "runs_out" || forecast.daysLeft! > STOCK_WARNING_DAYS) continue;
      alerts.push({
        medicationId: medication.medicationId,
        name: medication.name,
        stockAmount: medication.stockAmount!,
        doseUnit: medication.doseUnit,
        runOutDate: forecast.runOutDate!,
        daysLeft: forecast.daysLeft!,
        level: forecast.daysLeft === 0 ? "critical" : "low",
      });
    }
    // En acil olan en üstte.
    return alerts.sort((a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name, "tr"));
  }

  /** Sahiplik denetimiyle mevcut stoğu okur. */
  async #currentStock(userId: number, medicationId: number): Promise<number | null> {
    const row = await this.#db.get<{ stock_amount: number | null }>(
      "SELECT stock_amount FROM user_medications WHERE user_medication_id = ? AND user_id = ?",
      [medicationId, userId],
    );
    if (!row) throw new MedicationNotFoundError();
    return row.stock_amount;
  }

  async #write(userId: number, medicationId: number, stock: number | null): Promise<void> {
    const now = this.#now().toISOString();
    await this.#db.run(
      "UPDATE user_medications SET stock_amount = ?, updated_at = ? WHERE user_medication_id = ? AND user_id = ?",
      [stock, now, medicationId, userId],
    );
    // Denetim kaydına miktar da ilaç adı da yazılmaz; yalnızca olay.
    await this.#db.run(
      "INSERT INTO audit_log (user_id, action, occurred_at) VALUES (?, 'stock_change', ?)",
      [userId, now],
    );
  }
}

function assertAmount(amount: number): void {
  if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_STOCK) {
    throw new InvalidStockAmountError();
  }
}

/** 0,1 + 0,2 = 0,30000000000000004 gibi kayan nokta artıklarını temizler. */
function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}
