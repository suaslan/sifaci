/**
 * Veritabanını açılışta hazırlar ve eksik göçleri sırayla uygular.
 *
 * Uygulama her açıldığında bir kez çağrılır. SQLite'ın `user_version` sayacı
 * hangi sürümde kalındığını tutar; böylece güncellemede eski veri kaybolmaz.
 */

import type { SqlDatabase } from "./database.ts";
import { MIGRATIONS, type Migration } from "./schema.ts";

/** Veritabanını son sürüme getirir ve o sürümün numarasını döndürür. */
export async function prepareDatabase(
  db: SqlDatabase,
  migrations: readonly Migration[] = MIGRATIONS,
): Promise<number> {
  const row = await db.get<{ user_version: number }>("PRAGMA user_version");
  let current = row?.user_version ?? 0;
  const latest = migrations.at(-1)?.version ?? 0;
  if (current > latest) {
    // Eski uygulama yeni veriyi anlayamaz; dokunup bozmaktansa duruyoruz.
    throw new Error(
      `Veritabanı sürümü (${current}) uygulamadan (${latest}) yeni. Uygulamayı güncelleyin.`,
    );
  }

  // WAL: okuma ve yazma birbirini bekletmez (2209-A'daki teknoloji kararı).
  await db.exec("PRAGMA journal_mode = WAL");
  // SQLite bu kuralı her bağlantıda ayrıca ister; kapalı kalsaydı hesap
  // silinince ona bağlı sağlık kayıtları geride kalırdı.
  await db.exec("PRAGMA foreign_keys = ON");
  // Silinen sağlık verisinin baytları dosyada kalmasın diye üzerine yazılır.
  await db.exec("PRAGMA secure_delete = ON");

  for (const migration of migrations) {
    if (migration.version <= current) continue;
    // Göç yarıda kalırsa tablolar da sürüm numarası da birlikte geri alınır.
    await db.transaction(async () => {
      await db.exec(migration.sql);
      await db.exec(`PRAGMA user_version = ${migration.version}`);
    });
    current = migration.version;
  }
  return current;
}
