/** Sağlık profilini sentetik verilerle sınar. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";

import { AccountService } from "../src/auth/accounts.ts";
import { prepareDatabase } from "../src/data/migrate.ts";
import {
  ProfileService,
  ProfileValidationError,
  ageOn,
  validateProfile,
  type HealthProfile,
  type ProfileInput,
  type ProfileIssue,
} from "../src/profile/profile.ts";
import { openNodeDatabase } from "./node_database.ts";

// Yerel saatle öğlen: saat dilimi farkı günü değiştirmesin.
const TODAY = new Date(2026, 11, 17, 12, 0, 0);

const COMPLETE: HealthProfile = {
  birthDateStatus: "known",
  birthDate: "1990-05-17",
  allergyStatus: "none",
  pregnancyStatus: "not_applicable",
  kidneyDisease: "no",
  liverDisease: "unknown",
  displayName: "  Ayşe  ",
  chronicConditions: null,
  bloodType: "0+",
};

async function setup() {
  const db = openNodeDatabase();
  await prepareDatabase(db);
  const accounts = new AccountService({
    db,
    randomBytes: (n) => new Uint8Array(randomBytes(n)),
    cost: { N: 16, r: 1, p: 1 },
  });
  const { account } = await accounts.signUp({
    identifier: "ayse@ornek.com",
    password: "gizli-sifre",
    consentVersion: "1",
  });
  return { db, profiles: new ProfileService({ db, now: () => TODAY }), userId: account.userId };
}

function issuesOf(input: ProfileInput): ProfileIssue[] {
  try {
    validateProfile(input, TODAY);
    return [];
  } catch (error) {
    assert.ok(error instanceof ProfileValidationError);
    return error.issues;
  }
}

test("yaş, doğum gününe göre doğru hesaplanır", () => {
  assert.equal(ageOn("1990-05-17", TODAY), 36);
  assert.equal(ageOn("1990-12-17", TODAY), 36, "doğum günü bugün");
  assert.equal(ageOn("1990-12-18", TODAY), 35, "doğum günü yarın");
  assert.equal(ageOn(null, TODAY), null);
});

test("geçerli profil temizlenerek kabul edilir", () => {
  const profile = validateProfile({ ...COMPLETE, bloodType: "o+" }, TODAY);
  assert.equal(profile.displayName, "Ayşe");
  assert.equal(profile.bloodType, "0+");
});

test("her zorunlu alanda 'bilmiyorum' ve 'belirtmek istemiyorum' kabul edilir", () => {
  for (const answer of ["unknown", "declined"] as const) {
    const profile = validateProfile(
      {
        ...COMPLETE,
        birthDateStatus: answer,
        birthDate: "1990-05-17",
        allergyStatus: answer,
        pregnancyStatus: answer,
        kidneyDisease: answer,
        liverDisease: answer,
      },
      TODAY,
    );
    assert.equal(profile.birthDate, null, "tarih bilinmiyorsa saklanmaz");
  }
});

test("boş zorunlu alanların hepsi tek seferde bildirilir", () => {
  const empty: ProfileInput = {
    ...COMPLETE,
    allergyStatus: "",
    kidneyDisease: null,
    liverDisease: "belki",
  };
  assert.deepEqual(issuesOf(empty), [
    { field: "allergyStatus", code: "required" },
    { field: "kidneyDisease", code: "required" },
    { field: "liverDisease", code: "invalid" },
  ]);
});

test("hatalı doğum tarihleri reddedilir", () => {
  const cases: Record<string, ProfileIssue["code"]> = {
    "": "required",
    "17.05.1990": "invalid",
    "1990-02-31": "invalid",
    "2026-12-18": "future_date",
    "1880-01-01": "too_old",
  };
  for (const [birthDate, code] of Object.entries(cases)) {
    assert.deepEqual(issuesOf({ ...COMPLETE, birthDate }), [{ field: "birthDate", code }], birthDate);
  }
  assert.deepEqual(issuesOf({ ...COMPLETE, birthDate: "2026-12-17" }), [], "bugün doğan bebek");
});

test("isteğe bağlı alanların sınırları denetlenir", () => {
  assert.deepEqual(issuesOf({ ...COMPLETE, displayName: "a".repeat(61) }), [
    { field: "displayName", code: "too_long" },
  ]);
  assert.deepEqual(issuesOf({ ...COMPLETE, bloodType: "C+" }), [
    { field: "bloodType", code: "invalid" },
  ]);
});

test("profil doldurulmadan uygulama profil ekranını ister", async () => {
  const { profiles, userId } = await setup();
  assert.equal(await profiles.needsProfile(userId), true);
  await profiles.saveProfile(userId, COMPLETE);
  assert.equal(await profiles.needsProfile(userId), false);
});

test("profil kaydedilir, güncellenir ve geri okunur", async () => {
  const { db, profiles, userId } = await setup();
  await profiles.saveProfile(userId, COMPLETE);
  await profiles.saveProfile(userId, { ...COMPLETE, allergyStatus: "has", bloodType: null });

  const saved = await profiles.getProfile(userId);
  assert.equal(saved?.allergyStatus, "has");
  assert.equal(saved?.bloodType, null);
  assert.equal(saved?.displayName, "Ayşe");
  assert.equal((await db.all("SELECT * FROM profiles")).length, 1);
});

test("geçersiz profil kaydedilmez, eskisi bozulmaz", async () => {
  const { profiles, userId } = await setup();
  await profiles.saveProfile(userId, COMPLETE);
  await assert.rejects(
    profiles.saveProfile(userId, { ...COMPLETE, birthDate: "2030-01-01", allergyStatus: "has" }),
    ProfileValidationError,
  );
  assert.equal((await profiles.getProfile(userId))?.allergyStatus, "none");
});

test("denetim kaydı profilin içeriğini değil yalnızca olayı tutar", async () => {
  const { db, profiles, userId } = await setup();
  await profiles.saveProfile(userId, { ...COMPLETE, chronicConditions: "GIZLI-DIYABET" });
  const log = JSON.stringify(await db.all("SELECT * FROM audit_log"));
  assert.match(log, /update_profile/);
  assert.doesNotMatch(log, /GIZLI-DIYABET|1990-05-17/);
});
