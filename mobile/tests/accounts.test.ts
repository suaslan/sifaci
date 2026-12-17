/** Hesap işlemlerini sentetik verilerle sınar. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";

import { AccountService, AuthError, type AuthErrorCode } from "../src/auth/accounts.ts";
import { normalizeIdentifier } from "../src/auth/identifier.ts";
import { generateRecoveryCode, normalizeRecoveryCode } from "../src/auth/recovery_code.ts";
import { hashSecret, verifySecret } from "../src/auth/secret_hash.ts";
import { prepareDatabase } from "../src/data/migrate.ts";
import { openNodeDatabase } from "./node_database.ts";

const random = (length: number) => new Uint8Array(randomBytes(length));
// Testler hızlı bitsin diye düşük maliyet; gerçek maliyet ayrı bir testte sınanıyor.
const FAST = { N: 16, r: 1, p: 1 };
const INPUT = { identifier: "ayse@ornek.com", password: "gizli-şifre", consentVersion: "1" };

async function setup() {
  const db = openNodeDatabase();
  await prepareDatabase(db);
  const clock = { time: Date.parse("2026-12-16T08:00:00Z") };
  const accounts = new AccountService({
    db,
    randomBytes: random,
    cost: FAST,
    now: () => new Date(clock.time),
  });
  return { db, accounts, clock };
}

const fails = (code: AuthErrorCode) => (error: unknown) =>
  error instanceof AuthError && error.code === code;

test("aynı numaranın farklı yazımları tek biçime gelir", () => {
  for (const text of ["0532 111 22 33", "5321112233", "+90 (532) 111-22-33", "00905321112233"]) {
    assert.deepEqual(normalizeIdentifier(text), { type: "phone", value: "+905321112233" });
  }
  assert.equal(normalizeIdentifier(" Ayse@Ornek.COM ")?.value, "ayse@ornek.com");
  for (const bad of ["", "ayse", "ayse@", "a@b", "123", "0532 abc"]) {
    assert.equal(normalizeIdentifier(bad), null, bad);
  }
});

test("şifre gerçek maliyetle özetlenir, açık hâli saklanmaz", async () => {
  const stored = await hashSecret("şifre-123", random);
  assert.ok(!stored.includes("şifre-123"));
  assert.notEqual(stored, await hashSecret("şifre-123", random), "tuz her seferinde farklı");
  assert.ok(await verifySecret("şifre-123".normalize("NFD"), stored), "farklı klavye kodlaması");
  assert.ok(!(await verifySecret("şifre-124", stored)));
});

test("kurtarma kodu okunaklı ve yazım hatalarına dayanıklı", () => {
  const code = generateRecoveryCode(random);
  assert.match(code, /^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/);
  assert.doesNotMatch(code, /[ILOU]/);
  assert.equal(normalizeRecoveryCode(code.toLowerCase().replaceAll("-", " ")), code.replaceAll("-", ""));
  assert.equal(normalizeRecoveryCode("0000-1111-2222-3333"), normalizeRecoveryCode("OOOO-IIII-2222-3333"));
  assert.equal(normalizeRecoveryCode("ABC"), null);
});

test("kayıt olunca oturum açılır; çıkış ve giriş çalışır", async () => {
  const { db, accounts } = await setup();
  const { account, recoveryCode } = await accounts.signUp(INPUT);
  assert.match(recoveryCode, /^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/);
  assert.deepEqual(await accounts.currentAccount(), account);

  await accounts.signOut();
  assert.equal(await accounts.currentAccount(), null);
  assert.deepEqual(await accounts.signIn("AYSE@ornek.com", INPUT.password), account);

  const user = await db.get<Record<string, string>>("SELECT * FROM users");
  const stored = JSON.stringify(user);
  assert.ok(!stored.includes(INPUT.password) && !stored.includes(recoveryCode.slice(0, 4) + "-"));
  const actions = await db.all<{ action: string }>("SELECT action FROM audit_log ORDER BY audit_id");
  assert.deepEqual(actions.map((row) => row.action), ["sign_up", "sign_out", "sign_in"]);
});

test("onaysız, hatalı veya yinelenen kayıt hiçbir şey bırakmaz", async () => {
  const { db, accounts } = await setup();
  await assert.rejects(accounts.signUp({ ...INPUT, consentVersion: null }), fails("consent_required"));
  await assert.rejects(accounts.signUp({ ...INPUT, password: "kisa" }), fails("weak_password"));
  await assert.rejects(accounts.signUp({ ...INPUT, identifier: "x" }), fails("invalid_identifier"));
  assert.equal((await db.all("SELECT * FROM users")).length, 0);
  await accounts.signUp(INPUT);
  await assert.rejects(accounts.signUp(INPUT), fails("identifier_taken"));
  assert.equal((await db.all("SELECT * FROM consents")).length, 1);
});

test("hesap yok ile şifre yanlış aynı hatayı verir", async () => {
  const { accounts } = await setup();
  await accounts.signUp(INPUT);
  await assert.rejects(accounts.signIn("baska@ornek.com", "xxxxxxxx"), fails("wrong_credentials"));
  await assert.rejects(accounts.signIn(INPUT.identifier, "xxxxxxxx"), fails("wrong_credentials"));
});

test("5 yanlış denemeden sonra doğru şifre bile beklemek zorunda", async () => {
  const { accounts, clock } = await setup();
  await accounts.signUp(INPUT);
  for (let i = 0; i < 4; i += 1) {
    await assert.rejects(accounts.signIn(INPUT.identifier, "xxxxxxxx"), fails("wrong_credentials"));
  }
  await assert.rejects(accounts.signIn(INPUT.identifier, "xxxxxxxx"), fails("temporarily_locked"));
  await assert.rejects(accounts.signIn(INPUT.identifier, INPUT.password), fails("temporarily_locked"));
  clock.time += 31_000;
  await accounts.signIn(INPUT.identifier, INPUT.password);
});

test("şifre değişince yalnızca yenisi geçerli olur", async () => {
  const { accounts } = await setup();
  const { account } = await accounts.signUp(INPUT);
  await assert.rejects(
    accounts.changePassword(account.userId, "yanlis-sifre", "yeni-sifre"),
    fails("wrong_credentials"),
  );
  await accounts.changePassword(account.userId, INPUT.password, "yeni-sifre");
  await assert.rejects(accounts.signIn(INPUT.identifier, INPUT.password), fails("wrong_credentials"));
  await accounts.signIn(INPUT.identifier, "yeni-sifre");
});

test("şifre unutulunca kurtarma koduyla yeni şifre alınır; kod bir kez geçer", async () => {
  const { accounts } = await setup();
  const { recoveryCode } = await accounts.signUp(INPUT);
  await accounts.signOut();

  await assert.rejects(
    accounts.resetPasswordWithRecoveryCode(INPUT.identifier, "AAAA-BBBB-CCCC-DDDD", "yeni-sifre"),
    fails("wrong_credentials"),
  );
  const reset = await accounts.resetPasswordWithRecoveryCode(
    INPUT.identifier,
    recoveryCode.toLowerCase(),
    "yeni-sifre",
  );
  assert.notEqual(reset.recoveryCode, recoveryCode);
  assert.ok(await accounts.currentAccount(), "sıfırlayınca oturum açılır");
  await accounts.signIn(INPUT.identifier, "yeni-sifre");

  await assert.rejects(
    accounts.resetPasswordWithRecoveryCode(INPUT.identifier, recoveryCode, "baska-sifre"),
    fails("wrong_credentials"),
    "kullanılan kod ikinci kez geçmemeli",
  );
  await accounts.resetPasswordWithRecoveryCode(INPUT.identifier, reset.recoveryCode, "baska-sifre");
});

test("kaybolan kurtarma kodunun yerine şifreyle yenisi alınır", async () => {
  const { accounts } = await setup();
  const { account, recoveryCode } = await accounts.signUp(INPUT);
  const fresh = await accounts.regenerateRecoveryCode(account.userId, INPUT.password);
  await assert.rejects(
    accounts.resetPasswordWithRecoveryCode(INPUT.identifier, recoveryCode, "yeni-sifre"),
    fails("wrong_credentials"),
  );
  await accounts.resetPasswordWithRecoveryCode(INPUT.identifier, fresh, "yeni-sifre");
});

test("tüm verilerimi sil: şifre ister, yalnızca o hesabın kayıtlarını siler", async () => {
  const { db, accounts } = await setup();
  const other = await accounts.signUp({ ...INPUT, identifier: "0532 111 22 33" });
  const { account } = await accounts.signUp(INPUT);
  for (const id of [other.account.userId, account.userId]) {
    await db.run(
      "INSERT INTO allergies (user_id, allergen, created_at) VALUES (?, 'penisilin', '2026')",
      [id],
    );
    await db.run(
      "INSERT INTO reports (user_id, file_uri, report_type, created_at) VALUES (?, ?, 'kan', '2026')",
      [id, `rapor-${id}.pdf`],
    );
  }

  await assert.rejects(accounts.deleteAccount(account.userId, "yanlis-sifre"), fails("wrong_credentials"));
  assert.deepEqual(await accounts.deleteAccount(account.userId, INPUT.password), [
    `rapor-${account.userId}.pdf`,
  ]);

  assert.equal(await accounts.currentAccount(), null);
  for (const table of ["users", "consents", "audit_log", "allergies", "reports"]) {
    const owners = await db.all<{ user_id: number }>(`SELECT DISTINCT user_id FROM ${table}`);
    assert.deepEqual(owners.map((row) => row.user_id), [other.account.userId], table);
  }
});
