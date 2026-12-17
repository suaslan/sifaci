/**
 * Hesap işlemleri: kayıt, giriş, çıkış, şifre değiştirme, kurtarma kodu,
 * tüm verilerimi sil.
 *
 * Ekran 02 (Giriş / Kayıt) ve Ayarlar kullanır. Hesap yalnızca bu telefondaki
 * veritabanında durur; bu dosyada ağa çıkan hiçbir çağrı yoktur.
 */

import type { SqlDatabase } from "../data/database.ts";
import { normalizeIdentifier } from "./identifier.ts";
import { generateRecoveryCode, normalizeRecoveryCode } from "./recovery_code.ts";
import {
  DEFAULT_COST,
  hashSecret,
  verifySecret,
  type RandomBytes,
  type ScryptCost,
} from "./secret_hash.ts";

export type AuthErrorCode =
  | "invalid_identifier"
  | "weak_password"
  | "consent_required"
  | "identifier_taken"
  | "wrong_credentials"
  | "temporarily_locked";

/** Ekran, `code` değerine bakıp kullanıcıya uygun Türkçe mesajı gösterir. */
export class AuthError extends Error {
  readonly code: AuthErrorCode;
  /** Yalnızca `temporarily_locked` için: yeniden denenebilecek an. */
  readonly retryAt: string | null;

  constructor(code: AuthErrorCode, retryAt: string | null = null) {
    super(code);
    this.name = "AuthError";
    this.code = code;
    this.retryAt = retryAt;
  }
}

export interface Account {
  userId: number;
  identifierType: "email" | "phone";
  identifier: string;
}

/** Kurtarma kodu yalnızca bu yanıtta, bir kez görünür; sonra geri alınamaz. */
export interface AccountWithRecoveryCode {
  account: Account;
  recoveryCode: string;
}

export interface SignUpInput {
  identifier: string;
  password: string;
  /** Kullanıcının kabul ettiği KVKK metninin sürümü; kabul etmediyse `null`. */
  consentVersion: string | null;
}

export interface AccountServiceOptions {
  db: SqlDatabase;
  randomBytes: RandomBytes;
  now?: () => Date;
  cost?: ScryptCost;
}

interface UserRow {
  user_id: number;
  identifier_type: "email" | "phone";
  identifier: string;
  password_hash: string;
  recovery_code_hash: string;
  failed_login_count: number;
  locked_until: string | null;
}

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
const FREE_ATTEMPTS = 5;
const FIRST_LOCK_SECONDS = 30;
const MAX_LOCK_SECONDS = 15 * 60;

export class AccountService {
  readonly #db: SqlDatabase;
  readonly #randomBytes: RandomBytes;
  readonly #now: () => Date;
  readonly #cost: ScryptCost;

  constructor(options: AccountServiceOptions) {
    this.#db = options.db;
    this.#randomBytes = options.randomBytes;
    this.#now = options.now ?? (() => new Date());
    this.#cost = options.cost ?? DEFAULT_COST;
  }

  /** Hesap açar, oturumu başlatır, kurtarma kodunu bir kez verir. */
  async signUp(input: SignUpInput): Promise<AccountWithRecoveryCode> {
    // KVKK: açık onay yoksa hiçbir kişisel veri kaydedilmez.
    if (!input.consentVersion) throw new AuthError("consent_required");
    const consentVersion = input.consentVersion;
    const identifier = normalizeIdentifier(input.identifier);
    if (!identifier) throw new AuthError("invalid_identifier");
    assertPasswordLength(input.password);
    if (await this.#findUser(identifier.value)) throw new AuthError("identifier_taken");

    const recoveryCode = generateRecoveryCode(this.#randomBytes);
    // Özet hesabı yavaştır; veritabanını kilitli tutmamak için önce yapılır.
    const passwordHash = await this.#hash(input.password);
    const recoveryHash = await this.#hash(normalizeRecoveryCode(recoveryCode)!);
    const now = this.#timestamp();

    const account = await this.#db.transaction(async () => {
      // Aynı anda iki kayıt denemesine karşı veritabanının UNIQUE kuralı da var;
      // bu kontrol ona kullanıcı dostu bir hata adı verir.
      if (await this.#findUser(identifier.value)) throw new AuthError("identifier_taken");
      const { lastInsertRowId: userId } = await this.#db.run(
        `INSERT INTO users (identifier_type, identifier, password_hash,
           recovery_code_hash, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [identifier.type, identifier.value, passwordHash, recoveryHash, now, now],
      );
      await this.#db.run(
        "INSERT INTO consents (user_id, text_version, accepted_at) VALUES (?, ?, ?)",
        [userId, consentVersion, now],
      );
      await this.#startSession(userId, now);
      await this.#audit(userId, "sign_up", now);
      return { userId, identifierType: identifier.type, identifier: identifier.value };
    });
    return { account, recoveryCode: formatForDisplay(recoveryCode) };
  }

  /** Şifreyi doğrular ve oturumu başlatır. */
  async signIn(identifierInput: string, password: string): Promise<Account> {
    const user = await this.#userByIdentifier(identifierInput);
    await this.#checkSecret(user, password, user.password_hash);
    const now = this.#timestamp();
    await this.#db.transaction(async () => {
      await this.#startSession(user.user_id, now);
      await this.#audit(user.user_id, "sign_in", now);
    });
    return toAccount(user);
  }

  /** Uygulama açılırken çağrılır: oturum açıksa hesabı, değilse `null` verir. */
  async currentAccount(): Promise<Account | null> {
    const user = await this.#db.get<UserRow>(
      "SELECT u.* FROM session AS s JOIN users AS u ON u.user_id = s.user_id",
    );
    return user ? toAccount(user) : null;
  }

  /** Oturumu kapatır; kayıtlar telefonda kalır. */
  async signOut(): Promise<void> {
    const account = await this.currentAccount();
    if (!account) return;
    await this.#db.transaction(async () => {
      await this.#db.run("DELETE FROM session");
      await this.#audit(account.userId, "sign_out", this.#timestamp());
    });
  }

  async changePassword(userId: number, oldPassword: string, newPassword: string): Promise<void> {
    assertPasswordLength(newPassword);
    const user = await this.#requireUser(userId);
    await this.#checkSecret(user, oldPassword, user.password_hash);
    await this.#replaceSecrets(userId, { password: newPassword }, "change_password");
  }

  /**
   * Şifremi unuttum: kurtarma koduyla yeni şifre belirler ve oturum açar.
   * Kullanılan kod geçersiz olur; yerine yenisi verilir.
   */
  async resetPasswordWithRecoveryCode(
    identifierInput: string,
    recoveryCodeInput: string,
    newPassword: string,
  ): Promise<AccountWithRecoveryCode> {
    assertPasswordLength(newPassword);
    const user = await this.#userByIdentifier(identifierInput);
    // Biçimi bozuk kod da yanlış deneme sayılır; tahmin sınırı aynı kalsın.
    const code = normalizeRecoveryCode(recoveryCodeInput) ?? "";
    await this.#checkSecret(user, code, user.recovery_code_hash);
    const recoveryCode = await this.#replaceSecrets(
      user.user_id,
      { password: newPassword, newRecoveryCode: true },
      "reset_password",
    );
    return { account: toAccount(user), recoveryCode: formatForDisplay(recoveryCode!) };
  }

  /** Ayarlar'dan: eski kod kaybolduysa şifreyle yeni bir kod alınır. */
  async regenerateRecoveryCode(userId: number, password: string): Promise<string> {
    const user = await this.#requireUser(userId);
    await this.#checkSecret(user, password, user.password_hash);
    const code = await this.#replaceSecrets(userId, { newRecoveryCode: true }, "new_recovery_code");
    return formatForDisplay(code!);
  }

  /**
   * "Tüm verilerimi sil": hesabı ve ona bağlı bütün sağlık kayıtlarını siler.
   * Geri alınamaz, bu yüzden şifre yeniden istenir. Rapor dosyalarının kendisi
   * veritabanı dışındadır; ekran onları silebilsin diye yolları döndürülür.
   */
  async deleteAccount(userId: number, password: string): Promise<string[]> {
    const user = await this.#requireUser(userId);
    await this.#checkSecret(user, password, user.password_hash);
    const files = await this.#db.transaction(async () => {
      const reports = await this.#db.all<{ file_uri: string }>(
        "SELECT file_uri FROM reports WHERE user_id = ?",
        [userId],
      );
      // Yabancı anahtarlar sayesinde bu tek satır bütün tablolardaki kayıtları siler.
      await this.#db.run("DELETE FROM users WHERE user_id = ?", [userId]);
      return reports.map((report) => report.file_uri);
    });
    // Silinen veri WAL yan dosyasında da kalmasın.
    await this.#db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    return files;
  }

  /** Şifreyi ve/veya kurtarma kodunu yeniler; yeni kod istendiyse onu döndürür. */
  async #replaceSecrets(
    userId: number,
    change: { password?: string; newRecoveryCode?: boolean },
    action: string,
  ): Promise<string | null> {
    const code = change.newRecoveryCode ? generateRecoveryCode(this.#randomBytes) : null;
    const passwordHash = change.password ? await this.#hash(change.password) : null;
    const recoveryHash = code ? await this.#hash(normalizeRecoveryCode(code)!) : null;
    const now = this.#timestamp();
    await this.#db.transaction(async () => {
      await this.#db.run(
        `UPDATE users SET
           password_hash = COALESCE(?, password_hash),
           recovery_code_hash = COALESCE(?, recovery_code_hash),
           updated_at = ?
         WHERE user_id = ?`,
        [passwordHash, recoveryHash, now, userId],
      );
      if (action === "reset_password") await this.#startSession(userId, now);
      await this.#audit(userId, action, now);
    });
    return code;
  }

  /**
   * Şifre veya kurtarma kodu yanlışsa sayacı artırır; art arda hatalarda
   * bekleme süresi koyar. İkisi aynı sayacı paylaşır: kod yoluyla şifre
   * sınırı atlatılamasın.
   */
  async #checkSecret(user: UserRow, secret: string, storedHash: string): Promise<void> {
    const now = this.#now();
    if (user.locked_until && new Date(user.locked_until) > now) {
      throw new AuthError("temporarily_locked", user.locked_until);
    }
    const correct =
      secret.length > 0 &&
      secret.length <= MAX_PASSWORD_LENGTH &&
      (await verifySecret(secret, storedHash));
    if (correct) {
      await this.#db.run(
        "UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE user_id = ?",
        [user.user_id],
      );
      return;
    }

    // Sayaç SQL içinde artırılır: aynı anda gelen iki deneme birbirini ezmesin.
    await this.#db.run(
      "UPDATE users SET failed_login_count = failed_login_count + 1 WHERE user_id = ?",
      [user.user_id],
    );
    const { failed_login_count: failures } = await this.#requireUser(user.user_id);
    if (failures < FREE_ATTEMPTS) throw new AuthError("wrong_credentials");

    // 5. hatada 30 sn; sonraki her hatada iki katı, en çok 15 dk.
    const seconds = Math.min(
      FIRST_LOCK_SECONDS * 2 ** (failures - FREE_ATTEMPTS),
      MAX_LOCK_SECONDS,
    );
    const lockedUntil = new Date(now.getTime() + seconds * 1000).toISOString();
    await this.#db.run("UPDATE users SET locked_until = ? WHERE user_id = ?", [
      lockedUntil,
      user.user_id,
    ]);
    throw new AuthError("temporarily_locked", lockedUntil);
  }

  async #userByIdentifier(input: string): Promise<UserRow> {
    const identifier = normalizeIdentifier(input);
    const user = identifier ? await this.#findUser(identifier.value) : null;
    // "Hesap yok" ile "şifre yanlış" aynı hatayı verir; telefonu eline alan
    // biri hangi e-postayla hesap açıldığını deneyerek öğrenemesin.
    if (!user) throw new AuthError("wrong_credentials");
    return user;
  }

  #findUser(identifier: string): Promise<UserRow | null> {
    return this.#db.get<UserRow>("SELECT * FROM users WHERE identifier = ?", [identifier]);
  }

  async #requireUser(userId: number): Promise<UserRow> {
    const user = await this.#db.get<UserRow>("SELECT * FROM users WHERE user_id = ?", [userId]);
    if (!user) throw new AuthError("wrong_credentials");
    return user;
  }

  async #startSession(userId: number, now: string): Promise<void> {
    await this.#db.run(
      "INSERT OR REPLACE INTO session (session_id, user_id, started_at) VALUES (1, ?, ?)",
      [userId, now],
    );
  }

  /** Denetim kaydı yalnızca olayın adını yazar; şifre veya e-posta asla yazılmaz. */
  async #audit(userId: number, action: string, now: string): Promise<void> {
    await this.#db.run(
      "INSERT INTO audit_log (user_id, action, occurred_at) VALUES (?, ?, ?)",
      [userId, action, now],
    );
  }

  #hash(secret: string): Promise<string> {
    return hashSecret(secret, this.#randomBytes, this.#cost);
  }

  #timestamp(): string {
    return this.#now().toISOString();
  }
}

function assertPasswordLength(password: string): void {
  // Üst sınır, çok uzun bir metinle uygulamayı kilitlemeyi önler.
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    throw new AuthError("weak_password");
  }
}

function formatForDisplay(compactOrFormatted: string): string {
  const compact = normalizeRecoveryCode(compactOrFormatted)!;
  return compact.match(/.{4}/g)!.join("-");
}

function toAccount(user: UserRow): Account {
  return {
    userId: user.user_id,
    identifierType: user.identifier_type,
    identifier: user.identifier,
  };
}
