/**
 * Veritabanı sözleşmesi: kodun geri kalanı SQLite'a yalnızca bu arayüzle erişir.
 *
 * Neden var? Telefonda şifreli SQLite (expo-sqlite + SQLCipher), bilgisayardaki
 * testlerde Node'un kendi SQLite'ı kullanılacak. Araya bu sözleşmeyi koyunca
 * aynı kod ikisinde de değişmeden çalışır.
 */

export type SqlValue = string | number | null;

export interface RunResult {
  /** Eklenen satırın kimliği. */
  lastInsertRowId: number;
  /** Etkilenen satır sayısı. */
  changes: number;
}

export interface SqlDatabase {
  /** Parametresiz SQL çalıştırır; birden çok komut içerebilir. */
  exec(sql: string): Promise<void>;
  /** INSERT, UPDATE veya DELETE çalıştırır. Değerler her zaman `?` ile verilir. */
  run(sql: string, params?: SqlValue[]): Promise<RunResult>;
  /** İlk satırı döndürür; satır yoksa `null`. */
  get<T>(sql: string, params?: SqlValue[]): Promise<T | null>;
  /** Bütün satırları döndürür. */
  all<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
  /**
   * İşlemleri tek bütün olarak yapar: biri hata verirse hepsi geri alınır.
   *
   * İç içe çağrılabilir: içteki çağrı SAVEPOINT olur ve dıştaki işlemin parçası
   * sayılır. Örneğin "Alındı" düğmesi doz kaydını ve stoğu birlikte değiştirir;
   * biri başarısız olursa ikisi de geri alınır.
   */
  transaction<T>(work: () => Promise<T>): Promise<T>;
}
