/** Kişisel veritabanının kuruluşunu, güncellenmesini ve kurallarını sınar. */

import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import type { SqlDatabase } from "../src/data/database.ts";
import { prepareDatabase } from "../src/data/migrate.ts";
import { MIGRATIONS } from "../src/data/schema.ts";
import { openNodeDatabase } from "./node_database.ts";

// Kapsam belgesi bölüm 7 ve 11. `medications` ilaç paketinde durur.
const SCOPE_TABLES = [
  "users", "profiles", "user_medications", "dose_events", "allergies", "checkups",
  "reports", "lab_results", "measurements", "notifications", "symptom_events",
  "symptom_medication_links", "audit_log",
];

async function tableNames(db: SqlDatabase): Promise<string[]> {
  const rows = await db.all<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table'",
  );
  return rows.map((row) => row.name);
}

/** Bütün tablolara birer sentetik kayıt yazar; `secret` metin alanlarına konur. */
async function addPerson(db: SqlDatabase, id: number, secret: string): Promise<void> {
  await db.exec(`
    INSERT INTO users (user_id, identifier_type, identifier, password_hash,
      recovery_code_hash, created_at, updated_at)
      VALUES (${id}, 'email', 'kisi${id}@ornek.com', 'x', 'y', '2026', '2026');
    INSERT OR REPLACE INTO session VALUES (1, ${id}, '2026');
    INSERT INTO consents VALUES (${id}, ${id}, '1', '2026');
    INSERT INTO profiles VALUES (${id}, '${secret}', '1990-01-01', 'known', 'has', 'none',
      'no', 'unknown', NULL, NULL, '2026');
    INSERT INTO user_medications (user_medication_id, user_id, name, dose_unit,
      schedule_type, start_date, created_at, updated_at)
      VALUES (${id}, ${id}, '${secret}', 'tablet', 'daily', '2026-12-16', '2026', '2026');
    INSERT INTO medication_times VALUES (${id}, ${id}, '08:00', 1);
    INSERT INTO dose_events (dose_event_id, user_medication_id, planned_at, amount)
      VALUES (${id}, ${id}, '2026-12-16T05:00:00.000Z', 1);
    INSERT INTO allergies (allergy_id, user_id, allergen, created_at)
      VALUES (${id}, ${id}, '${secret}', '2026');
    INSERT INTO checkups (checkup_id, user_id, checkup_type) VALUES (${id}, ${id}, 'göz');
    INSERT INTO reports (report_id, user_id, file_uri, report_type, created_at)
      VALUES (${id}, ${id}, 'rapor.pdf', 'kan', '2026');
    INSERT INTO lab_results (lab_result_id, report_id, test_code, test_name, value, unit,
      measured_on) VALUES (${id}, ${id}, 'GLU', 'Glukoz', 90, 'mg/dL', '2026-12-16');
    INSERT INTO measurements VALUES (${id}, ${id}, 'weight', 70, 'kg', '2026');
    INSERT INTO measurement_goals VALUES (${id}, 'weight', 65, 'kg');
    INSERT INTO notifications (notification_id, user_id, rule, related_id, planned_at)
      VALUES (${id}, ${id}, 'dose', ${id}, '2026');
    INSERT INTO symptom_events (symptom_event_id, user_id, symptom_type, started_at,
      severity, note) VALUES (${id}, ${id}, 'bulantı', '2026', 4, '${secret}');
    INSERT INTO symptom_medication_links VALUES (${id}, ${id});
    INSERT INTO audit_log VALUES (${id}, ${id}, 'sign_up', '2026');
  `);
}

test("kapsam belgesindeki bütün tablolar oluşur", async () => {
  const db = openNodeDatabase();
  await prepareDatabase(db);
  const names = await tableNames(db);
  assert.deepEqual(SCOPE_TABLES.filter((table) => !names.includes(table)), []);
});

test("uygulama güncellenince eski veri korunur", async () => {
  const db = openNodeDatabase();
  const first = await prepareDatabase(db);
  await addPerson(db, 1, "deneme");
  const next = first + 1;
  const version = await prepareDatabase(db, [
    ...MIGRATIONS,
    { version: next, description: "deneme", sql: "ALTER TABLE users ADD COLUMN extra TEXT" },
  ]);
  assert.equal(version, next);
  assert.equal((await db.all("SELECT * FROM allergies")).length, 1);
});

test("yarıda kalan göç tamamen geri alınır", async () => {
  const db = openNodeDatabase();
  const version = await prepareDatabase(db);
  const broken = {
    version: version + 1,
    description: "bozuk",
    sql: "CREATE TABLE yarim (a); HATALI;",
  };
  await assert.rejects(prepareDatabase(db, [...MIGRATIONS, broken]));
  assert.ok(!(await tableNames(db)).includes("yarim"));
  assert.equal(await prepareDatabase(db), version);
});

test("daha yeni sürümlü bir veritabanına dokunulmaz", async () => {
  const db = openNodeDatabase();
  await db.exec("PRAGMA user_version = 999");
  await assert.rejects(prepareDatabase(db), /güncelleyin/);
  assert.deepEqual(await tableNames(db), []);
});

test("geçersiz kayıtları veritabanı reddeder", async () => {
  const db = openNodeDatabase();
  await prepareDatabase(db);
  await addPerson(db, 1, "deneme");
  const invalid: Record<string, string> = {
    "semptom şiddeti 11": "UPDATE symptom_events SET severity = 11",
    "saat 25:00": "UPDATE medication_times SET time_of_day = '25:00'",
    "negatif stok": "UPDATE user_medications SET stock_amount = -1",
    "bitiş başlangıçtan önce": "UPDATE user_medications SET end_date = '2020-01-01'",
    "günleri seçilmemiş haftalık plan": "UPDATE user_medications SET schedule_type = 'weekdays'",
    "nedeni belirtilmeden boş doğum tarihi": "UPDATE profiles SET birth_date = NULL",
    "ikinci açık oturum": "INSERT INTO session VALUES (2, 1, '2026')",
    "sahibi olmayan alerji":
      "INSERT INTO allergies (user_id, allergen, created_at) VALUES (99, 'polen', '2026')",
    "aynı doz iki kez": `INSERT INTO dose_events (user_medication_id, planned_at, amount)
      VALUES (1, '2026-12-16T05:00:00.000Z', 1)`,
  };
  for (const [name, sql] of Object.entries(invalid)) {
    await assert.rejects(db.run(sql), /constraint/i, name);
  }
});

test("hesap silinince bütün kayıtları gider, diğer hesap kalır", async () => {
  const folder = mkdtempSync(join(tmpdir(), "sifaci-"));
  const db = openNodeDatabase(join(folder, "kisisel.db"));
  try {
    await prepareDatabase(db);
    await addPerson(db, 1, "KALAN-KISI");
    await addPerson(db, 2, "SILINEN-KISI");
    await db.run("DELETE FROM users WHERE user_id = 2");
    await db.exec("PRAGMA wal_checkpoint(TRUNCATE)");

    for (const table of await tableNames(db)) {
      const rows = await db.all(`SELECT * FROM ${table}`);
      // Açık oturum silinen kişiye aitti, o yüzden oturum tablosu boş kalır.
      assert.equal(rows.length, table === "session" ? 0 : 1, table);
    }
    const files = readdirSync(folder).map((name) => readFileSync(join(folder, name)));
    assert.ok(files.some((content) => content.includes("KALAN-KISI")));
    assert.ok(files.every((content) => !content.includes("SILINEN-KISI")));
  } finally {
    db.close();
    rmSync(folder, { recursive: true, force: true });
  }
});

test("iç içe işlemde içteki hata yalnızca kendi değişikliğini geri alır", async () => {
  const db = openNodeDatabase();
  await prepareDatabase(db);
  await addPerson(db, 1, "deneme");
  await db.transaction(async () => {
    await db.run("UPDATE user_medications SET stock_amount = 5");
    await assert.rejects(
      db.transaction(async () => {
        await db.run("UPDATE user_medications SET stock_amount = 1");
        throw new Error("iç hata");
      }),
    );
  });
  assert.equal((await db.get<{ stock_amount: number }>("SELECT stock_amount FROM user_medications"))?.stock_amount, 5);

  await assert.rejects(
    db.transaction(async () => {
      await db.transaction(async () => db.run("UPDATE user_medications SET stock_amount = 9"));
      throw new Error("dış hata");
    }),
  );
  assert.equal((await db.get<{ stock_amount: number }>("SELECT stock_amount FROM user_medications"))?.stock_amount, 5);
});
