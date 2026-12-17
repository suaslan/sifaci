/** Plan hesabını, stok işlemlerini ve bitiş tahminini sentetik verilerle sınar. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";

import { AccountService } from "../src/auth/accounts.ts";
import { prepareDatabase } from "../src/data/migrate.ts";
import {
  MedicationNotFoundError,
  MedicationService,
  type Medication,
  type MedicationInput,
} from "../src/medications/medications.ts";
import { dosesOn } from "../src/medications/schedule.ts";
import { forecastStock, InvalidStockAmountError, StockService } from "../src/medications/stock.ts";
import { openNodeDatabase } from "./node_database.ts";

// 17 Aralık 2026 Perşembe, yerel saatle 12:00.
const NOW = new Date(2026, 11, 17, 12, 0, 0);

/** Testler için kayıtlı ilaç; yalnızca değişen alanlar verilir. */
function medication(overrides: Partial<Medication>): Medication {
  return {
    medicationId: 1,
    name: "TEST",
    packMedicineId: null,
    activeIngredient: null,
    form: null,
    doseUnit: "tablet",
    scheduleType: "daily",
    weekdays: null,
    intervalDays: null,
    times: [
      { time: "08:00", amount: 1 },
      { time: "20:00", amount: 1 },
    ],
    stockAmount: 10,
    startDate: "2026-12-01",
    endDate: null,
    state: "active",
    ...overrides,
  };
}

test("plan: her gün, haftanın günleri, N günde bir ve gerektiğinde", () => {
  const daily = medication({});
  assert.equal(dosesOn(daily, "2026-11-30").length, 0, "başlangıçtan önce");
  assert.equal(dosesOn(daily, "2026-12-17").length, 2);
  assert.equal(dosesOn({ ...daily, endDate: "2026-12-16" }, "2026-12-17").length, 0, "bitişten sonra");

  const weekly = medication({ scheduleType: "weekdays", weekdays: [1, 4] });
  assert.equal(dosesOn(weekly, "2026-12-17").length, 2, "Perşembe");
  assert.equal(dosesOn(weekly, "2026-12-18").length, 0, "Cuma");

  const interval = medication({ scheduleType: "interval", intervalDays: 3 });
  assert.deepEqual(
    ["2026-12-01", "2026-12-02", "2026-12-04"].map((day) => dosesOn(interval, day).length),
    [2, 0, 2],
  );

  assert.equal(dosesOn(medication({ scheduleType: "as_needed", times: [] }), "2026-12-17").length, 0);
});

test("tahmin: bugünün geçmiş saatleri sayılmaz", () => {
  // 10 tablet, günde 2. Bugün yalnızca 20:00 kaldı → 1 + 4 gün × 2 = 9, 22 Aralık akşamı yetmez.
  const forecast = forecastStock(medication({}), NOW);
  assert.deepEqual(forecast, { status: "runs_out", runOutDate: "2026-12-22", daysLeft: 5 });
});

test("tahmin: haftalık planda ortalama değil gerçek doz günleri kullanılır", () => {
  // Pazartesi ve Perşembe 1'er tablet, 3 tablet: 17 (Per), 21 (Pzt), 24 (Per) → 28 (Pzt) yetmez.
  const weekly = medication({
    scheduleType: "weekdays",
    weekdays: [1, 4],
    times: [{ time: "20:00", amount: 1 }],
    stockAmount: 3,
  });
  assert.equal(forecastStock(weekly, NOW).runOutDate, "2026-12-28");
});

test("tahmin: yarım tabletler ve kayan nokta hatası", () => {
  const half = medication({ times: [{ time: "20:00", amount: 0.1 }], stockAmount: 0.3 });
  // 0,1 × 3 tam olarak 0,3 eder; 4. doz (20 Aralık) yetmez.
  assert.equal(forecastStock(half, NOW).runOutDate, "2026-12-20");
});

test("tahmin: plan stok bitmeden sona eriyorsa yeterli", () => {
  assert.equal(forecastStock(medication({ endDate: "2026-12-19" }), NOW).status, "sufficient");
  assert.equal(forecastStock(medication({ endDate: "2026-12-30" }), NOW).status, "runs_out");
});

test("tahmin: ileride başlayan ilaç başlangıçtan itibaren sayılır", () => {
  const later = medication({ startDate: "2027-01-10", stockAmount: 2 });
  assert.equal(forecastStock(later, NOW).runOutDate, "2027-01-11");
  assert.equal(forecastStock(later, NOW).daysLeft, 25);
});

test("tahmin: stok girilmemiş, gerektiğinde alınan veya bırakılan ilaç izlenmez", () => {
  for (const overrides of [
    { stockAmount: null },
    { scheduleType: "as_needed" as const, times: [] },
    { state: "past" as const },
  ]) {
    assert.equal(forecastStock(medication(overrides), NOW).status, "not_tracked");
  }
});

test("tahmin: stok bitmişse bugün kritik", () => {
  const empty = medication({ stockAmount: 0 });
  assert.deepEqual(forecastStock(empty, NOW), { status: "runs_out", runOutDate: "2026-12-17", daysLeft: 0 });
});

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
  const now = () => NOW;
  return {
    db,
    userId,
    otherUserId,
    medications: new MedicationService({ db, now }),
    stock: new StockService({ db, now }),
  };
}

test("alındıkça stok düşer, geri alınınca artar, kutu eklenince yükselir", async () => {
  const { medications, stock, userId } = await setup();
  const { medicationId } = await medications.addMedication(userId, PAROL);
  assert.deepEqual(await stock.consumeStock(userId, medicationId, 1), { stockAmount: 9, shortfall: 0 });
  assert.equal(await stock.restoreStock(userId, medicationId, 1), 10);
  assert.equal(await stock.addStock(userId, medicationId, 20), 30);
  await stock.setStock(userId, medicationId, 4);
  assert.equal((await medications.getMedication(userId, medicationId)).stockAmount, 4);
});

test("stok eksiye düşmez; eksik miktar bildirilir", async () => {
  const { medications, stock, userId } = await setup();
  const { medicationId } = await medications.addMedication(userId, { ...PAROL, stockAmount: 0.5 });
  assert.deepEqual(await stock.consumeStock(userId, medicationId, 1), { stockAmount: 0, shortfall: 0.5 });
});

test("stok takip edilmiyorsa alınması bir şey değiştirmez; kutu eklenince takip başlar", async () => {
  const { medications, stock, userId } = await setup();
  const { medicationId } = await medications.addMedication(userId, { ...PAROL, stockAmount: null });
  assert.deepEqual(await stock.consumeStock(userId, medicationId, 1), { stockAmount: null, shortfall: 0 });
  assert.equal(await stock.addStock(userId, medicationId, 30), 30);
});

test("geçersiz miktarlar reddedilir", async () => {
  const { medications, stock, userId } = await setup();
  const { medicationId } = await medications.addMedication(userId, PAROL);
  for (const amount of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    await assert.rejects(stock.consumeStock(userId, medicationId, amount), InvalidStockAmountError);
  }
  await assert.rejects(stock.setStock(userId, medicationId, -5), InvalidStockAmountError);
  await assert.rejects(stock.addStock(userId, medicationId, 100_000), InvalidStockAmountError);
  assert.equal((await medications.getMedication(userId, medicationId)).stockAmount, 10);
});

test("başka hesabın stoğu değiştirilemez", async () => {
  const { medications, stock, userId, otherUserId } = await setup();
  const { medicationId } = await medications.addMedication(userId, PAROL);
  await assert.rejects(stock.consumeStock(otherUserId, medicationId, 1), MedicationNotFoundError);
  await assert.rejects(stock.setStock(otherUserId, medicationId, 0), MedicationNotFoundError);
  await assert.rejects(stock.forecast(otherUserId, medicationId), MedicationNotFoundError);
  assert.equal((await medications.getMedication(userId, medicationId)).stockAmount, 10);
});

test("uyarı listesi: yalnızca 3 gün veya daha az kalanlar, en acil üstte", async () => {
  const { medications, stock, userId } = await setup();
  await medications.addMedication(userId, { ...PAROL, name: "Bol stok", stockAmount: 100 });
  await medications.addMedication(userId, { ...PAROL, name: "Üç gün", stockAmount: 6 }); // 20 Aralık
  await medications.addMedication(userId, { ...PAROL, name: "Dört gün", stockAmount: 8 }); // 21 Aralık
  await medications.addMedication(userId, { ...PAROL, name: "Bitti", stockAmount: 0 });
  await medications.addMedication(userId, { ...PAROL, name: "Stoksuz", stockAmount: null });

  const alerts = await stock.listStockAlerts(userId);
  assert.deepEqual(
    alerts.map((alert) => [alert.name, alert.daysLeft, alert.level]),
    [
      ["Bitti", 0, "critical"],
      ["Üç gün", 3, "low"],
    ],
  );
});

test("bırakılan ilaç için uyarı verilmez", async () => {
  const { medications, stock, userId } = await setup();
  const { medicationId } = await medications.addMedication(userId, { ...PAROL, stockAmount: 0 });
  await medications.stopMedication(userId, medicationId);
  assert.deepEqual(await stock.listStockAlerts(userId), []);
});
