/** Testlerde telefonun SQLite'ı yerine Node'un kendi SQLite'ını kullanır. */

import { DatabaseSync } from "node:sqlite";

import type { SqlDatabase, SqlValue } from "../src/data/database.ts";

export function openNodeDatabase(path = ":memory:"): SqlDatabase & { close(): void } {
  // Node yabancı anahtarları kendiliğinden açar, telefon açmaz. Testler telefonu
  // taklit etsin diye kapatıyoruz; açmak prepareDatabase'in görevi.
  const db = new DatabaseSync(path, { enableForeignKeyConstraints: false });
  // Kaç işlemin iç içe açık olduğu; 0 ise dışta işlem yok.
  let depth = 0;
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
      const savepoint = `sp${depth}`;
      db.exec(depth === 0 ? "BEGIN IMMEDIATE" : `SAVEPOINT ${savepoint}`);
      depth += 1;
      try {
        const result = await work();
        depth -= 1;
        db.exec(depth === 0 ? "COMMIT" : `RELEASE ${savepoint}`);
        return result;
      } catch (error) {
        depth -= 1;
        if (depth === 0) db.exec("ROLLBACK");
        else db.exec(`ROLLBACK TO ${savepoint}; RELEASE ${savepoint}`);
        throw error;
      }
    },
    close() {
      db.close();
    },
  };
}
