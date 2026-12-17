/** İlaçlarım'ı sentetik verilerle sınar. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";

import { AccountService } from "../src/auth/accounts.ts";
import { prepareDatabase } from "../src/data/migrate.ts";
import {
  MedicationNotFoundError,
  MedicationService,
  MedicationValidationError,
  validateMedication,
  type MedicationInput,
  type MedicationIssue,
} from "../src/medications/medications.ts";
import { addDays, daysBetween, isoWeekday } from "../src/shared/dates.ts";
import { openNodeDatabase } from "./node_database.ts";

// Yerel saatle öğlen: saat dilimi farkı günü değiştirmesin.
const NOW = new Date(2026, 11, 17, 12, 0, 0);

const PAROL: MedicationInput = {
  name: "  PAROL 500 MG TABLET ",
  activeIngredient: "parasetamol",
  doseUnit: "tablet",
  scheduleType: "daily",
  times: [
    { time: "20:00", amount: 1 },
    { time: "08:00", amount: 1 },
  ],
  stockAmount: 20,
  startDate: "2026-12-17",
};

async function setup() {
  const db = openNodeDatabase();
  await prepareDatabase(db);
  const accounts = new AccountService({
    db,
    randomBytes: (n) => new Uint8Array(randomBytes(n)),
    cost: { N: 16, r: 1, p: 1 },
  });
  const signUp = async (identifier: string) =>
    (await accounts.signUp({ identifier, password: "gizli-sifre", consentVersion: "1" })).account.userId;
  const userId = await signUp("ayse@ornek.com");
  const otherUserId = await signUp("veli@ornek.com");
  const clock = { time: NOW.getTime() };
  const medications = new MedicationService({ db, now: () => new Date(clock.time) });
  return { db, medications, userId, otherUserId, clock };
}

function issuesOf(input: MedicationInput): MedicationIssue[] {
  try {
    validateMedication(input);
    return [];
  } catch (error) {
    assert.ok(error instanceof MedicationValidationError);
    return error.issues;
  }
}

test("tarih yardımcıları ay, yıl ve hafta geçişlerinde doğru sayar", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29", "artık yıl");
  assert.equal(daysBetween("2026-03-28", "2026-03-30"), 2, "yaz saati geçişi");
  assert.equal(isoWeekday("2026-12-17"), 4, "Perşembe");
  assert.equal(isoWeekday("2026-12-20"), 7, "Pazar");
});

test("ilaç eklenir; saatler sıralanır, metinler temizlenir", async () => {
  const { medications, userId } = await setup();
  const parol = await medications.addMedication(userId, PAROL);
  assert.equal(parol.name, "PAROL 500 MG TABLET");
  assert.deepEqual(parol.times, [
    { time: "08:00", amount: 1 },
    { time: "20:00", amount: 1 },
  ]);
  assert.equal(parol.state, "active");
  assert.equal(parol.stockAmount, 20);
});

test("dört plan türü de kaydedilir", async () => {
  const { medications, userId } = await setup();
  const weekly = await medications.addMedication(userId, {
    ...PAROL,
    name: "Haftalık",
    scheduleType: "weekdays",
    weekdays: [4, 1],
  });
  assert.deepEqual(weekly.weekdays, [1, 4]);
  const interval = await medications.addMedication(userId, {
    ...PAROL,
    name: "Üç günde bir",
    scheduleType: "interval",
    intervalDays: 3,
  });
  assert.equal(interval.intervalDays, 3);
  const asNeeded = await medications.addMedication(userId, {
    ...PAROL,
    name: "Gerektiğinde",
    scheduleType: "as_needed",
    times: [],
  });
  assert.deepEqual(asNeeded.times, []);
  assert.equal((await medications.listMedications(userId, "active")).length, 3);
});

test("yarım tablet ve farklı saatlerde farklı miktar kabul edilir", () => {
  const clean = validateMedication({
    ...PAROL,
    times: [
      { time: "08:00", amount: 0.5 },
      { time: "22:00", amount: 2 },
    ],
  });
  assert.deepEqual(clean.times.map((entry) => entry.amount), [0.5, 2]);
});

test("hatalı form alanlarının hepsi birlikte bildirilir", () => {
  assert.deepEqual(
    issuesOf({
      name: " ",
      doseUnit: "",
      scheduleType: "daily",
      times: [
        { time: "25:00", amount: 1 },
        { time: "08:00", amount: 0 },
        { time: "08:00", amount: null },
      ],
      stockAmount: -1,
      startDate: "2026-02-31",
    }),
    [
      { field: "name", code: "required" },
      { field: "doseUnit", code: "required" },
      { field: "times.0.time", code: "invalid" },
      { field: "times.1.amount", code: "invalid" },
      { field: "times.2.amount", code: "required" },
      { field: "times", code: "duplicate" },
      { field: "stockAmount", code: "invalid" },
      { field: "startDate", code: "invalid" },
    ],
  );
});

test("plan türüne uymayan alanlar reddedilir", () => {
  assert.deepEqual(issuesOf({ ...PAROL, scheduleType: "weekdays", weekdays: [] }), [
    { field: "weekdays", code: "required" },
  ]);
  assert.deepEqual(issuesOf({ ...PAROL, scheduleType: "weekdays", weekdays: [1, 8] }), [
    { field: "weekdays", code: "invalid" },
  ]);
  assert.deepEqual(issuesOf({ ...PAROL, scheduleType: "interval", intervalDays: 0 }), [
    { field: "intervalDays", code: "invalid" },
  ]);
  assert.deepEqual(issuesOf({ ...PAROL, scheduleType: "as_needed" }), [
    { field: "times", code: "not_allowed" },
  ]);
  assert.deepEqual(issuesOf({ ...PAROL, times: [] }), [{ field: "times", code: "required" }]);
  assert.deepEqual(issuesOf({ ...PAROL, scheduleType: "haftalik" }), [
    { field: "scheduleType", code: "invalid" },
  ]);
  assert.deepEqual(issuesOf({ ...PAROL, endDate: "2026-12-01" }), [
    { field: "endDate", code: "invalid" },
  ]);
});

test("düzenleme saat listesini yeniler", async () => {
  const { medications, userId } = await setup();
  const { medicationId } = await medications.addMedication(userId, PAROL);
  const updated = await medications.updateMedication(userId, medicationId, {
    ...PAROL,
    times: [{ time: "12:00", amount: 2 }],
    stockAmount: 10,
  });
  assert.deepEqual(updated.times, [{ time: "12:00", amount: 2 }]);
  assert.equal(updated.stockAmount, 10);
});

test("hatalı düzenleme eski kaydı bozmaz", async () => {
  const { medications, userId } = await setup();
  const { medicationId } = await medications.addMedication(userId, PAROL);
  await assert.rejects(
    medications.updateMedication(userId, medicationId, { ...PAROL, times: [{ time: "x", amount: 1 }] }),
    MedicationValidationError,
  );
  assert.equal((await medications.getMedication(userId, medicationId)).times.length, 2);
});

test("bırakılan ilaç geçmişe taşınır, kaydı silinmez", async () => {
  const { db, medications, userId } = await setup();
  const { medicationId } = await medications.addMedication(userId, PAROL);
  await db.run(
    "INSERT INTO dose_events (user_medication_id, planned_at, amount, status) VALUES (?, '2026-12-17T05:00:00.000Z', 1, 'taken')",
    [medicationId],
  );
  const stopped = await medications.stopMedication(userId, medicationId);
  assert.equal(stopped.state, "past");
  assert.equal(stopped.endDate, "2026-12-17");
  assert.equal((await medications.listMedications(userId, "active")).length, 0);
  assert.equal((await medications.listMedications(userId, "past")).length, 1);
  assert.equal((await db.all("SELECT * FROM dose_events")).length, 1, "doz geçmişi korunur");
});

test("bitiş tarihi geçen ilaç kendiliğinden geçmişe düşer", async () => {
  const { medications, userId, clock } = await setup();
  await medications.addMedication(userId, { ...PAROL, endDate: "2026-12-20" });
  assert.equal((await medications.listMedications(userId, "active")).length, 1);
  clock.time += 3 * 86_400_000; // 20 Aralık: son gün hâlâ aktif
  assert.equal((await medications.listMedications(userId, "active")).length, 1);
  clock.time += 86_400_000; // 21 Aralık
  assert.equal((await medications.listMedications(userId, "past")).length, 1);
});

test("ileride başlayacak ilaç bırakılınca bitiş başlangıçtan önceye düşmez", async () => {
  const { medications, userId } = await setup();
  const { medicationId } = await medications.addMedication(userId, { ...PAROL, startDate: "2027-01-05" });
  assert.equal((await medications.stopMedication(userId, medicationId)).endDate, "2027-01-05");
});

test("yanlış eklenen ilaç doz geçmişiyle birlikte silinir", async () => {
  const { db, medications, userId } = await setup();
  const { medicationId } = await medications.addMedication(userId, PAROL);
  await medications.deleteMedication(userId, medicationId);
  await assert.rejects(medications.getMedication(userId, medicationId), MedicationNotFoundError);
  assert.equal((await db.all("SELECT * FROM medication_times")).length, 0);
});

test("başka hesabın ilacı görülemez, değiştirilemez, silinemez", async () => {
  const { medications, userId, otherUserId } = await setup();
  const { medicationId } = await medications.addMedication(userId, PAROL);
  assert.deepEqual(await medications.listMedications(otherUserId, "active"), []);
  await assert.rejects(medications.getMedication(otherUserId, medicationId), MedicationNotFoundError);
  await assert.rejects(medications.updateMedication(otherUserId, medicationId, PAROL), MedicationNotFoundError);
  await assert.rejects(medications.stopMedication(otherUserId, medicationId), MedicationNotFoundError);
  await assert.rejects(medications.deleteMedication(otherUserId, medicationId), MedicationNotFoundError);
  assert.equal((await medications.getMedication(userId, medicationId)).state, "active");
});

test("denetim kaydına ilacın adı yazılmaz", async () => {
  const { db, medications, userId } = await setup();
  await medications.addMedication(userId, { ...PAROL, name: "GIZLI-ILAC" });
  const log = JSON.stringify(await db.all("SELECT * FROM audit_log"));
  assert.match(log, /add_medication/);
  assert.doesNotMatch(log, /GIZLI-ILAC/);
});
