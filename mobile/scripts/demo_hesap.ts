/**
 * Tanıtım: telefondaki hesap sisteminin baştan sona çalışması.
 *
 * Ekranlar henüz yazılmadığı için backend'i bu betikle gösteriyoruz. Telefonda
 * çalışacak kodun aynısı, bilgisayarda geçici bir veritabanı üzerinde çalışır.
 * Bütün veriler uydurmadır. Çalıştırmak için: npm run demo
 */

import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { AccountService, AuthError } from "../src/auth/accounts.ts";
import { prepareDatabase } from "../src/data/migrate.ts";
import { DoseService } from "../src/medications/doses.ts";
import { MedicationService, MedicationValidationError } from "../src/medications/medications.ts";
import { localDateKey } from "../src/shared/dates.ts";
import { StockService } from "../src/medications/stock.ts";
import { ProfileService, ProfileValidationError, ageOn } from "../src/profile/profile.ts";
import { openNodeDatabase } from "../tests/node_database.ts";

const folder = mkdtempSync(join(tmpdir(), "sifaci-demo-"));
const db = openNodeDatabase(join(folder, "kisisel.db"));
// Kilit süresini beklemeden göstermek için saati elle ilerletebiliyoruz.
// Tanıtım her çalıştırıldığında aynı sonucu versin diye saat bugünün öğlesine sabitlenir.
const noon = new Date();
noon.setHours(12, 0, 0, 0);
const clock = { time: noon.getTime() };
const accounts = new AccountService({
  db,
  randomBytes: (n) => new Uint8Array(randomBytes(n)),
  now: () => new Date(clock.time),
});

let step = 0;
const title = (text: string) => console.log(`\n${++step}. ${text}`);
const show = (label: string, value: unknown) => console.log(`   ${label}: ${String(value)}`);

async function tryIt(work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
    show("Sonuç", "başarılı");
  } catch (error) {
    if (!(error instanceof AuthError)) throw error;
    show("Reddedildi", error.code + (error.retryAt ? ` (bekleme: ${error.retryAt})` : ""));
  }
}

try {
  title("Veritabanı hazırlanıyor");
  show("Sürüm", await prepareDatabase(db));
  const tables = await db.all<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
  );
  show("Tablolar", tables.map((table) => table.name).join(", "));

  title("KVKK onayı verilmeden kayıt denemesi");
  await tryIt(() =>
    accounts.signUp({ identifier: "ayse@ornek.com", password: "Guvenli-Sifre-1", consentVersion: null }),
  );

  title("Onaylı kayıt");
  const { account, recoveryCode } = await accounts.signUp({
    identifier: "Ayse@Ornek.com",
    password: "Guvenli-Sifre-1",
    consentVersion: "kvkk-v1",
  });
  show("Hesap", `${account.identifier} (#${account.userId})`);
  show("Kurtarma kodu (yalnızca bir kez gösterilir)", recoveryCode);

  title("Sağlık profili");
  const profiles = new ProfileService({ db, now: () => new Date(clock.time) });
  show("Profil ekranı açılmalı mı", await profiles.needsProfile(account.userId));
  try {
    await profiles.saveProfile(account.userId, {
      birthDateStatus: "known",
      birthDate: "2031-01-01",
      allergyStatus: "",
    });
  } catch (error) {
    if (!(error instanceof ProfileValidationError)) throw error;
    show("Eksik/hatalı alanlar", error.issues.map((i) => `${i.field}=${i.code}`).join(", "));
  }
  const profile = await profiles.saveProfile(account.userId, {
    birthDateStatus: "known",
    birthDate: "1990-05-17",
    allergyStatus: "has",
    pregnancyStatus: "declined",
    kidneyDisease: "no",
    liverDisease: "unknown",
    bloodType: "o+",
  });
  show("Kaydedildi; yaş", ageOn(profile.birthDate, new Date(clock.time)));
  show("Gebelik", `${profile.pregnancyStatus} (belirtmek istemiyorum)`);
  show("Karaciğer", `${profile.liverDisease} (bilmiyorum)`);
  show("Kan grubu (o+ yazıldı)", profile.bloodType);

  title("İlaçlarım");
  const medications = new MedicationService({ db, now: () => new Date(clock.time) });
  const today = localDateKey(new Date(clock.time));
  const dayNames = ["", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
  try {
    await medications.addMedication(account.userId, {
      name: "PAROL 500 MG TABLET",
      doseUnit: "tablet",
      scheduleType: "daily",
      times: [{ time: "25:00", amount: 1 }],
      startDate: today,
    });
  } catch (error) {
    if (!(error instanceof MedicationValidationError)) throw error;
    show("Hatalı saat reddedildi", error.issues.map((i) => `${i.field}=${i.code}`).join(", "));
  }
  const parol = await medications.addMedication(account.userId, {
    name: "PAROL 500 MG TABLET",
    activeIngredient: "parasetamol",
    doseUnit: "tablet",
    scheduleType: "daily",
    times: [
      { time: "20:00", amount: 1 },
      { time: "08:00", amount: 1 },
    ],
    stockAmount: 8,
    startDate: today,
  });
  await medications.addMedication(account.userId, {
    name: "Haftalık vitamin",
    doseUnit: "kapsül",
    scheduleType: "weekdays",
    weekdays: [1, 4],
    times: [{ time: "09:00", amount: 1 }],
    startDate: today,
  });
  for (const medication of await medications.listMedications(account.userId, "active")) {
    const plan =
      medication.scheduleType === "weekdays"
        ? medication.weekdays!.map((day) => dayNames[day]).join(" ve ")
        : "her gün";
    const times = medication.times.map((t) => `${t.time} (${t.amount} ${medication.doseUnit})`);
    show(`Aktif: ${medication.name}`, `${plan}, ${times.join(" ve ")}`);
  }

  title("Stok ve bitiş uyarısı");
  const stock = new StockService({ db, now: () => new Date(clock.time) });
  const describe = async () => {
    const forecast = await stock.forecast(account.userId, parol.medicationId);
    const current = (await medications.getMedication(account.userId, parol.medicationId)).stockAmount;
    return forecast.status === "runs_out"
      ? `${current} tablet, ${forecast.daysLeft} gün sonra (${forecast.runOutDate}) yetmeyecek`
      : `${current} tablet, yeterli`;
  };
  show("PAROL stoğu", await describe());
  const alert = async () =>
    (await stock.listStockAlerts(account.userId)).map((a) => `${a.name} (${a.level})`).join(", ") ||
    "yok";
  show("Ana sayfa stok uyarısı", await alert());
  await stock.consumeStock(account.userId, parol.medicationId, 1);
  await stock.consumeStock(account.userId, parol.medicationId, 1);
  show("2 doz alındı", await describe());
  show("Ana sayfa stok uyarısı", await alert());
  await stock.addStock(account.userId, parol.medicationId, 20);
  show("Yeni kutu (+20)", await describe());
  show("Ana sayfa stok uyarısı", await alert());

  title("Doz planı ve hatırlatıcılar");
  const doses = new DoseService({ db, now: () => new Date(clock.time) });
  const clockText = () => new Date(clock.time).toTimeString().slice(0, 5);
  const summary = async () => {
    const day = await doses.listDay(account.userId, today);
    const list = day.doses.map((d) => `${d.time} ${d.name} [${d.status}${d.overdue ? ", gecikti" : ""}]`);
    return `${day.taken}/${day.total} alındı — ${list.join("; ")}`;
  };
  show(`Saat ${clockText()}, bugünkü dozlar`, await summary());
  show("Not", "İlaç öğlen eklendi; sabah 08:00 dozu 'kaçırıldı' diye gösterilmez");
  const upcoming = await doses.upcomingReminders(account.userId, 24);
  show(
    "Önümüzdeki 24 saatin hatırlatmaları",
    upcoming.doses.map((r) => `${new Date(r.remindAt).toTimeString().slice(0, 5)} ${r.name}`).join(", "),
  );
  clock.time = new Date(clock.time).setHours(20, 0, 0, 0);
  const evening = (await doses.listDay(account.userId, today)).doses.find((d) => d.time === "20:00")!;
  const snoozed = await doses.snooze(account.userId, evening.doseEventId, 15);
  show(`Saat ${clockText()}, "15 dk ertele"`, `yeni hatırlatma ${new Date(snoozed.snoozedUntil!).toTimeString().slice(0, 5)}`);
  clock.time += 16 * 60_000;
  show(`Saat ${clockText()}`, await summary());
  const taken = await doses.markTaken(account.userId, evening.doseEventId);
  show('"Alındı"', `durum ${taken.dose.status}, kalan stok ${taken.stockAmount} tablet`);
  show(`Saat ${clockText()}`, await summary());
  await doses.undo(account.userId, evening.doseEventId);
  show("Yanlış dokunuş geri alındı", `stok ${(await medications.getMedication(account.userId, parol.medicationId)).stockAmount} tablet`);
  await doses.markTaken(account.userId, evening.doseEventId);

  title("İlacı bırakma");
  await medications.stopMedication(account.userId, parol.medicationId);
  show("PAROL bırakıldı; Aktif / Geçmiş sekmesi", [
    (await medications.listMedications(account.userId, "active")).length,
    (await medications.listMedications(account.userId, "past")).length,
  ].join(" / "));

  title("Veritabanında ne saklanıyor?");
  const row = await db.get<{ password_hash: string }>("SELECT password_hash FROM users");
  show("Şifre yerine özeti", `${row!.password_hash.slice(0, 60)}...`);

  title("Çıkış ve yanlış şifreyle giriş");
  await accounts.signOut();
  await tryIt(() => accounts.signIn("ayse@ornek.com", "yanlis-sifre"));
  await tryIt(() => accounts.signIn("baska@ornek.com", "yanlis-sifre"));
  show("Not", "İki hata aynı: kimin hesap açtığı deneyerek öğrenilemez");

  title("Art arda yanlış denemelerde kilit");
  for (let i = 0; i < 4; i += 1) {
    await tryIt(() => accounts.signIn("ayse@ornek.com", "yanlis-sifre"));
  }

  title("Şifremi unuttum: kurtarma koduyla yeni şifre (kilit dolmadan)");
  await tryIt(() =>
    accounts.resetPasswordWithRecoveryCode("ayse@ornek.com", recoveryCode, "Yeni-Sifre-2"),
  );
  show("Not", "Kod da aynı deneme sınırına bağlı; kilitliyken o da beklemeli");
  clock.time += 31_000;
  console.log("   (31 saniye sonra)");
  const reset = await accounts.resetPasswordWithRecoveryCode(
    "ayse@ornek.com",
    recoveryCode.toLowerCase(),
    "Yeni-Sifre-2",
  );
  show("Yeni şifreyle oturum açıldı", reset.account.identifier);
  show("Eski kod geçersiz; yeni kurtarma kodu", reset.recoveryCode);
  await tryIt(() =>
    accounts.resetPasswordWithRecoveryCode("ayse@ornek.com", recoveryCode, "Baska-Sifre-3"),
  );
  show("Not", "Kullanılmış kod ikinci kez kabul edilmedi");

  title("Hesabın ve bütün sağlık kayıtlarının silinmesi");
  await db.run(
    "INSERT INTO allergies (user_id, allergen, created_at) VALUES (?, 'penisilin', ?)",
    [account.userId, new Date().toISOString()],
  );
  show("Silmeden önce alerji / ilaç kaydı", `${(await db.all("SELECT * FROM allergies")).length} / ${(await db.all("SELECT * FROM user_medications")).length}`);
  await accounts.deleteAccount(account.userId, "Yeni-Sifre-2");
  show("Silindikten sonra alerji / ilaç kaydı", `${(await db.all("SELECT * FROM allergies")).length} / ${(await db.all("SELECT * FROM user_medications")).length}`);
  show("Kalan hesap", (await db.all("SELECT * FROM users")).length);

  console.log("\nHesap kodunda ağa bağlanan hiçbir çağrı yok; her şey bu bilgisayardaki dosyada oldu.");
} finally {
  db.close();
  rmSync(folder, { recursive: true, force: true });
}
