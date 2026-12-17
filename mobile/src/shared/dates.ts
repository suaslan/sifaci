/**
 * Tarih ve saat yardımcıları: profil, ilaçlar ve hatırlatıcılar ortak kullanır.
 *
 * Neden ayrı dosya? Gün hesabında yapılan küçük bir hata (ör. saat dilimi)
 * hatırlatmayı yanlış güne kaydırır. Kuralların tek yerde olması bunu önler.
 *
 * Biçimler: gün → "2026-12-17", saat → "08:30". Gün ve saat, telefonun yerel
 * saatine göredir; çünkü kullanıcı ilacını kendi saatiyle alır.
 */

/** "2026-12-17" biçiminde ve takvimde gerçekten var olan bir gün mü? */
export function isValidDateKey(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  // 31 Şubat gibi günleri yakalar: Date onu sessizce 3 Mart'a çevirir.
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** "08:30" biçiminde, 00:00–23:59 arasında bir saat mi? */
export function isValidTimeOfDay(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** Telefonun yerel saatine göre günün tarihi: "2026-12-17". */
export function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** İki gün arasındaki tam gün farkı (b - a). Yaz saati değişimi sonucu bozmaz. */
export function daysBetween(a: string, b: string): number {
  return Math.round((utcMidnight(b) - utcMidnight(a)) / 86_400_000);
}

/** Güne gün ekler: addDays("2026-12-31", 1) → "2027-01-01". */
export function addDays(dateKey: string, days: number): string {
  const date = new Date(utcMidnight(dateKey) + days * 86_400_000);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** Haftanın günü, ISO sırasıyla: 1 = Pazartesi … 7 = Pazar. */
export function isoWeekday(dateKey: string): number {
  const day = new Date(utcMidnight(dateKey)).getUTCDay();
  return day === 0 ? 7 : day;
}

/** Yerel saatle "08:30". */
export function localTimeOfDay(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Yerel gün + saatten gerçek an: ("2026-12-17", "08:00") → o anın Date'i.
 * Veritabanına `.toISOString()` ile UTC olarak yazılır; telefonun saat dilimi
 * değişse bile hatırlatma aynı ana kurulmuş olur.
 */
export function localInstant(dateKey: string, time: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number) as [number, number, number];
  const [hour, minute] = time.split(":").map(Number) as [number, number];
  return new Date(year, month - 1, day, hour, minute, 0, 0);
}

export function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function utcMidnight(dateKey: string): number {
  const [year, month, day] = dateKey.split("-").map(Number) as [number, number, number];
  return Date.UTC(year, month - 1, day);
}
