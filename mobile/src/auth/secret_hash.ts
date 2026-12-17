/**
 * Şifreyi ve kurtarma kodunu geri çevrilemeyen bir özete (hash) dönüştürür.
 *
 * Neden scrypt? Bilerek yavaştır ve bellek ister; veritabanı dosyasını ele
 * geçiren birinin milyonlarca tahmin denemesini zorlaştırır. Saf JavaScript
 * olduğu için Android, iPhone ve testlerde aynı sonucu verir.
 */

import { scryptAsync } from "@noble/hashes/scrypt.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";

/** Güvenli rastgele bayt üretir: telefonda expo-crypto, testte node:crypto. */
export type RandomBytes = (length: number) => Uint8Array;

export interface ScryptCost {
  N: number;
  r: number;
  p: number;
}

// Başlangıç değeri (~16 MB bellek). A35'te süre ölçülünce artırılabilir; maliyet
// özetin içinde yazılı olduğundan eski şifreler çalışmaya devam eder.
export const DEFAULT_COST: ScryptCost = { N: 2 ** 14, r: 8, p: 1 };

const SALT_BYTES = 16;
const HASH_BYTES = 32;

/** "scrypt$N$r$p$tuz$özet" biçiminde, saklanmaya hazır metin döndürür. */
export async function hashSecret(
  secret: string,
  randomBytes: RandomBytes,
  cost: ScryptCost = DEFAULT_COST,
): Promise<string> {
  // Tuz (salt): aynı şifreyi kullanan iki kişinin özeti farklı olsun diye.
  const salt = randomBytes(SALT_BYTES);
  const hash = await derive(secret, salt, cost);
  return ["scrypt", cost.N, cost.r, cost.p, bytesToHex(salt), bytesToHex(hash)].join("$");
}

/** Yazılan değer kayıtlı özetle eşleşiyor mu? */
export async function verifySecret(secret: string, stored: string): Promise<boolean> {
  const [algorithm, N, r, p, salt, expected] = stored.split("$");
  if (algorithm !== "scrypt" || !N || !r || !p || !salt || !expected) {
    throw new Error("Kayıtlı özet okunamadı.");
  }
  const cost = { N: Number(N), r: Number(r), p: Number(p) };
  const actual = await derive(secret, hexToBytes(salt), cost);
  return constantTimeEqual(actual, hexToBytes(expected));
}

function derive(secret: string, salt: Uint8Array, cost: ScryptCost): Promise<Uint8Array> {
  // "ş" harfi iki farklı biçimde kodlanabilir. NFKC ikisini aynı yapar; yoksa
  // farklı bir klavyeyle yazılan doğru şifre reddedilebilirdi.
  return scryptAsync(secret.normalize("NFKC"), salt, { ...cost, dkLen: HASH_BYTES });
}

/** İlk farkta durmaz; geçen süreden ipucu çıkarılmasını engeller. */
function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) difference |= a[i]! ^ b[i]!;
  return difference === 0;
}
