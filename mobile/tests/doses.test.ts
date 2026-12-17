/** Doz planı ve hatırlatıcıları sentetik verilerle sınar. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";

import { AccountService } from "../src/auth/accounts.ts";
import { prepareDatabase } from "../src/data/migrate.ts";
import {
  DoseActionError,
  DoseNotFoundError,
  DoseService,
  type DoseEvent,
} from "../src/medications/doses.ts";
import { MedicationService, type MedicationInput } from "../src/medications/medications.ts";
import { localInstant } from "../src/shared/dates.ts";
import { openNodeDatabase } from "./node_database.ts";

const TODAY = "2026-12-17";

const PAROL: MedicationInput = {
  name: "PAROL 500 MG TABLET",
  doseUnit: "tablet",
  scheduleType: "daily",
  times: [
    { time: "08:00", amount: 1 },
    { time: "20:00", amount: 1 },
  ],
  stockAmount: 10,
  startDate: "2026-12-01",
};

/** Saat elle ilerletilebilir: "şimdi 12:00, şimdi 20:30" gibi. */
async function setup() {
  const db = openNodeDatabase();
  await prepareDatabase(db);
  const clock = { now: localInstant(TODAY, "12:00") };
  const now = () => clock.now;
  const accounts = new AccountService({
    db,
    randomBytes: (n) => new Uint8Array(randomBytes(n)),
    cost: { N: 16, r: 1, p: 1 },
    now,
  });
  const signUp = async (identifier: string) =>
    (await accounts.signUp({ identifier, password: "gizli-sifre", consentVersion: "1" })).account.userId;
  const userId = await signUp("ayse@ornek.com");
  const otherUserId = await signUp("veli@ornek.com");
  const medications = new MedicationService({ db, now });
  const doses = new DoseService({ db, now });
  /** Planı geçmiş bir anda girilmiş gibi gösterir (geriye dönük doz üretimi için). */
  const backdate = async (medicationId: number, dateKey: string) =>
    db.run("UPDATE user_medications SET schedule_changed_at = ? WHERE user_medication_id = ?", [
      localInstant(dateKey, "00:00").toISOString(),
      medicationId,
    ]);
  const at = (time: string, dateKey = TODAY) => {
    clock.now = localInstant(dateKey, time);
  };
  const stockOf = async (medicationId: number) =>
    (await medications.getMedication(userId, medicationId)).stockAmount;
  return { db, userId, otherUserId, medications, doses, backdate, at, stockOf };
}

function doseAt(list: DoseEvent[], time: string): DoseEvent {
  const dose = list.find((item) => item.time === time);
  assert.ok(dose, `${time} dozu yok`);
  return dose;
}

async function countEvents(db: ReturnType<typeof openNodeDatabase>): Promise<number> {
  return (await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM dose_events"))!.n;
}

test("öğlen eklenen ilaç sabahki dozu kaçırılmış göstermez; 7 gün ileri hazırlanır", async () => {
  const { db, userId, medications, doses } = await setup();
  await medications.addMedication(userId, PAROL);
  const today = await doses.listDay(userId, TODAY);
  assert.deepEqual(today.doses.map((dose) => dose.time), ["20:00"]);
  // Bugün 1 + 7 gün × 2 doz.
  assert.equal(await countEvents(db), 15);
  await doses.syncDoses(userId);
  assert.equal(await countEvents(db), 15, "tekrar eşitlemek çoğaltmaz");
});

test("uygulama günlerce açılmadıysa geçmiş dozlar 'alınmadı' olarak yazılır", async () => {
  const { userId, medications, doses, backdate } = await setup();
  const { medicationId } = await medications.addMedication(userId, PAROL);
  await backdate(medicationId, "2026-12-10");
  const past = await doses.listDay(userId, "2026-12-12");
  assert.equal(past.total, 2);
  assert.ok(past.doses.every((dose) => dose.status === "pending" && dose.overdue));
});

test("günün özeti: vakti geçen doz işaretlenir, alınanlar sayılır", async () => {
  const { userId, medications, doses, backdate, stockOf } = await setup();
  const { medicationId } = await medications.addMedication(userId, PAROL);
  await backdate(medicationId, TODAY);

  let day = await doses.listDay(userId, TODAY);
  assert.equal(doseAt(day.doses, "08:00").overdue, true);
  assert.equal(doseAt(day.doses, "20:00").overdue, false);

  // 08:00 dozu 12:00'de alınıyor: 60 dakikadan geç → "late".
  const result = await doses.markTaken(userId, doseAt(day.doses, "08:00").doseEventId);
  assert.equal(result.dose.status, "late");
  assert.equal(result.dose.overdue, false);
  assert.deepEqual([result.stockAmount, result.shortfall], [9, 0]);
  assert.equal(await stockOf(medicationId), 9);

  day = await doses.listDay(userId, TODAY);
  assert.deepEqual([day.total, day.taken, day.skipped, day.remaining], [2, 1, 0, 1]);
});

test("zamanında alınan doz 'taken'; biraz erken işaretlemek serbest, yarının dozu değil", async () => {
  const { userId, medications, doses, at } = await setup();
  await medications.addMedication(userId, PAROL);
  const evening = doseAt((await doses.listDay(userId, TODAY)).doses, "20:00");
  const tomorrow = doseAt((await doses.listDay(userId, "2026-12-18")).doses, "08:00");

  await assert.rejects(doses.markTaken(userId, evening.doseEventId), { code: "dose_not_due" });
  at("19:30");
  assert.equal((await doses.markTaken(userId, evening.doseEventId)).dose.status, "taken");
  await assert.rejects(doses.skip(userId, tomorrow.doseEventId), { code: "dose_not_due" });
});

test("geçersiz geçişler reddedilir; geri alma stoğu geri ekler", async () => {
  const { userId, medications, doses, at, stockOf } = await setup();
  const { medicationId } = await medications.addMedication(userId, PAROL);
  at("20:05");
  const evening = doseAt((await doses.listDay(userId, TODAY)).doses, "20:00");

  await doses.markTaken(userId, evening.doseEventId);
  assert.equal(await stockOf(medicationId), 9);
  for (const action of [
    () => doses.markTaken(userId, evening.doseEventId),
    () => doses.skip(userId, evening.doseEventId),
    () => doses.snooze(userId, evening.doseEventId, 10),
  ]) {
    await assert.rejects(action(), (error) => error instanceof DoseActionError && error.code === "invalid_transition");
  }

  const undone = await doses.undo(userId, evening.doseEventId);
  assert.deepEqual([undone.status, undone.actualAt], ["pending", null]);
  assert.equal(await stockOf(medicationId), 10);
  await assert.rejects(doses.undo(userId, evening.doseEventId), { code: "invalid_transition" });

  // Atlamak stoğu değiştirmez; geri almak da.
  await doses.skip(userId, evening.doseEventId);
  await doses.undo(userId, evening.doseEventId);
  assert.equal(await stockOf(medicationId), 10);
});

test("erteleme: süreyi kullanıcı seçer, hatırlatma o ana kayar", async () => {
  const { userId, medications, doses, at } = await setup();
  await medications.addMedication(userId, PAROL);
  at("20:00");
  const evening = doseAt((await doses.listDay(userId, TODAY)).doses, "20:00");

  for (const minutes of [0, 4, 241, 7.5]) {
    await assert.rejects(doses.snooze(userId, evening.doseEventId, minutes), { code: "invalid_snooze" });
  }
  const snoozed = await doses.snooze(userId, evening.doseEventId, 30);
  assert.equal(snoozed.status, "snoozed");
  assert.equal(snoozed.snoozedUntil, localInstant(TODAY, "20:30").toISOString());
  assert.equal(snoozed.overdue, false);

  const reminders = await doses.upcomingReminders(userId, 24);
  assert.deepEqual(
    reminders.doses.slice(0, 2).map((item) => [item.kind, item.remindAt]),
    [
      ["snoozed", localInstant(TODAY, "20:30").toISOString()],
      ["planned", localInstant("2026-12-18", "08:00").toISOString()],
    ],
  );

  // Erteleme süresi geçince doz yine "vakti geçti" olur; sonra alınabilir.
  at("20:31");
  assert.equal(doseAt((await doses.listDay(userId, TODAY)).doses, "20:00").overdue, true);
  assert.equal((await doses.markTaken(userId, evening.doseEventId)).dose.status, "taken");
});

test("plan değişince gelecekteki dozlar yenilenir, geçmiş kayıtlar kalır", async () => {
  const { userId, medications, doses, backdate } = await setup();
  const { medicationId } = await medications.addMedication(userId, PAROL);
  await backdate(medicationId, TODAY);
  const morning = doseAt((await doses.listDay(userId, TODAY)).doses, "08:00");
  await doses.markTaken(userId, morning.doseEventId);

  // Akşam dozu 21:00'e, miktar 2 tablete çıkıyor.
  await medications.updateMedication(userId, medicationId, {
    ...PAROL,
    times: [
      { time: "08:00", amount: 2 },
      { time: "21:00", amount: 2 },
    ],
  });
  const today = await doses.listDay(userId, TODAY);
  assert.deepEqual(
    today.doses.map((dose) => [dose.time, dose.amount, dose.status]),
    [
      ["08:00", 1, "late"],
      ["21:00", 2, "pending"],
    ],
  );
  const tomorrow = await doses.listDay(userId, "2026-12-18");
  assert.deepEqual(tomorrow.doses.map((dose) => [dose.time, dose.amount]), [
    ["08:00", 2],
    ["21:00", 2],
  ]);
});

test("ilaç bırakılınca gelecekteki hatırlatmalar silinir, geçmiş korunur", async () => {
  const { db, userId, medications, doses, backdate } = await setup();
  const { medicationId } = await medications.addMedication(userId, PAROL);
  await backdate(medicationId, TODAY);
  await doses.syncDoses(userId);
  await medications.stopMedication(userId, medicationId);

  const reminders = await doses.upcomingReminders(userId);
  assert.equal(reminders.doses.length, 0);
  assert.equal(await countEvents(db), 1, "yalnızca bu sabahki doz kalır");
  assert.equal((await doses.listDay(userId, TODAY)).doses[0]?.time, "08:00");
});

test("hatırlatmalar: ufuk içindekiler sıralı, stok uyarıları yanında", async () => {
  const { userId, medications, doses } = await setup();
  await medications.addMedication(userId, { ...PAROL, stockAmount: 3 });
  await medications.addMedication(userId, {
    name: "D VİTAMİNİ",
    doseUnit: "damla",
    scheduleType: "weekdays",
    weekdays: [5],
    times: [{ time: "09:00", amount: 4 }],
    startDate: "2026-12-01",
  });

  const soon = await doses.upcomingReminders(userId, 24);
  assert.deepEqual(
    soon.doses.map((item) => `${item.name} ${item.remindAt}`),
    [
      `PAROL 500 MG TABLET ${localInstant(TODAY, "20:00").toISOString()}`,
      `PAROL 500 MG TABLET ${localInstant("2026-12-18", "08:00").toISOString()}`,
      `D VİTAMİNİ ${localInstant("2026-12-18", "09:00").toISOString()}`,
    ],
  );
  assert.deepEqual(soon.stockAlerts.map((alert) => alert.name), ["PAROL 500 MG TABLET"]);
  for (const hours of [0, 1.5, 7 * 24 + 1]) {
    await assert.rejects(doses.upcomingReminders(userId, hours), RangeError);
  }
});

test("gerektiğinde alınan ilacın planlı dozu ve hatırlatması olmaz", async () => {
  const { db, userId, medications, doses } = await setup();
  await medications.addMedication(userId, {
    name: "ACİL SPREY",
    doseUnit: "puf",
    scheduleType: "as_needed",
    times: [],
    startDate: "2026-12-01",
  });
  assert.equal((await doses.upcomingReminders(userId, 168)).doses.length, 0);
  assert.equal(await countEvents(db), 0);
});

test("başka kullanıcının dozu görünmez ve değiştirilemez", async () => {
  const { userId, otherUserId, medications, doses, at } = await setup();
  await medications.addMedication(userId, PAROL);
  at("20:00");
  const evening = doseAt((await doses.listDay(userId, TODAY)).doses, "20:00");

  assert.equal((await doses.listDay(otherUserId, TODAY)).total, 0);
  for (const action of [
    () => doses.markTaken(otherUserId, evening.doseEventId),
    () => doses.skip(otherUserId, evening.doseEventId),
    () => doses.snooze(otherUserId, evening.doseEventId, 10),
    () => doses.undo(otherUserId, evening.doseEventId),
    () => doses.markTaken(userId, 999_999),
  ]) {
    await assert.rejects(action(), DoseNotFoundError);
  }
});

test("denetim kaydına yalnızca olay adı yazılır", async () => {
  const { db, userId, medications, doses, at } = await setup();
  await medications.addMedication(userId, PAROL);
  at("20:00");
  const evening = doseAt((await doses.listDay(userId, TODAY)).doses, "20:00");
  await doses.snooze(userId, evening.doseEventId, 15);
  await doses.markTaken(userId, evening.doseEventId);
  const actions = (
    await db.all<{ action: string }>("SELECT action FROM audit_log WHERE action LIKE 'dose_%' ORDER BY audit_id")
  ).map((row) => row.action);
  assert.deepEqual(actions, ["dose_snoozed", "dose_taken"]);
  const columns = (await db.all<{ name: string }>("PRAGMA table_info(audit_log)")).map((c) => c.name);
  assert.deepEqual(columns, ["audit_id", "user_id", "action", "occurred_at"]);
});

test("geçersiz gün reddedilir", async () => {
  const { userId, doses } = await setup();
  await assert.rejects(doses.listDay(userId, "2026-02-30"), RangeError);
});
