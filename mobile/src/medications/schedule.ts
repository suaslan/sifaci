/**
 * İlaç planı: verilen bir günde hangi saatlerde ne kadar ilaç alınacak?
 *
 * Stok tahmini (adım 1.6) ve hatırlatıcılar (adım 1.7) aynı kuralı kullanır.
 * Kural tek yerde olunca "stok 5 gün yeter" ile "hatırlatma" birbirini tutar.
 */

import { daysBetween, isoWeekday } from "../shared/dates.ts";
import type { DoseTime, Medication } from "./medications.ts";

/** Planın ihtiyaç duyduğu alanlar; testlerde tam ilaç kaydı gerekmesin diye. */
export type SchedulePlan = Pick<
  Medication,
  "scheduleType" | "weekdays" | "intervalDays" | "times" | "startDate" | "endDate"
>;

/** O gün alınacak dozlar (saate göre sıralı). Doz yoksa boş liste. */
export function dosesOn(plan: SchedulePlan, dateKey: string): DoseTime[] {
  if (dateKey < plan.startDate) return [];
  if (plan.endDate !== null && dateKey > plan.endDate) return [];
  switch (plan.scheduleType) {
    case "daily":
      return plan.times;
    case "weekdays":
      return plan.weekdays?.includes(isoWeekday(dateKey)) ? plan.times : [];
    case "interval":
      // Başlangıç günü 1. doz günüdür; sonra her N günde bir.
      return daysBetween(plan.startDate, dateKey) % (plan.intervalDays ?? 1) === 0
        ? plan.times
        : [];
    case "as_needed":
      // Gerektiğinde alınan ilacın planlı dozu yoktur.
      return [];
  }
}
