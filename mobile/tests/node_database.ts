/** Testlerde telefonun SQLite'ı yerine Node'un kendi SQLite'ını kullanır. */

import { DatabaseSync } from "node:sqlite";

import type { SqlDatabase, SqlValue } from "../src/data/database.ts";

export function openNodeDatabase(path = ":memory:"): SqlDatabase & { close(): void } {
  // Node yabancı anahtarları kendiliğinden açar, telefon açmaz. Testler telefonu
  // taklit etsin diye kapatıyoruz; açmak prepareDatabase'in görevi.
  const db = new DatabaseSync(path, { enableForeignKeyConstraints: false });
  return {
    async exec(sql) {
      db.exec(sql);
    },
    async run(sql, params: SqlValue[] = []) {
      const result = db.prepare(sql).run(...params);
      return {
        lastInsertRowId: Number(result.lastInsertRowid),
        changes: Number(result.changes),
      };
    },
    async get<T>(sql: string, params: SqlValue[] = []) {
      return (db.prepare(sql).get(...params) as T | undefined) ?? null;
    },
    async all<T>(sql: string, params: SqlValue[] = []) {
      return db.prepare(sql).all(...params) as T[];
    },
    async transaction(work) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const result = await work();
        db.exec("COMMIT");
        return result;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    close() {
      db.close();
    },
  };
}
