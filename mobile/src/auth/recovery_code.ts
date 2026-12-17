/**
 * Kurtarma kodu: şifre unutulursa hesaba yeniden girmenin tek yolu.
 *
 * Sunucu olmadığı için e-postayla sıfırlama yok. Kod kayıtta bir kez gösterilir,
 * kullanıcı onu yazıp saklar. Telefonda yalnızca özeti tutulur.
 *
 * Biçim: ABCD-EFGH-JKMN-PQRS (16 karakter, 80 bit rastgelelik). Karışan
 * harfler (I, L, O, U) alfabede yoktur; yazılırken yapılan bu hatalar düzeltilir.
 */

import type { RandomBytes } from "./secret_hash.ts";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // 32 karakter
const CODE_LENGTH = 16;
const GROUP = 4;

/** Yeni, okunması kolay bir kurtarma kodu üretir. */
export function generateRecoveryCode(randomBytes: RandomBytes): string {
  // 32 = 2^5: her baytın son 5 biti tam bir harf seçer, hiçbir harf kayırılmaz.
  const characters = Array.from(randomBytes(CODE_LENGTH), (byte) => ALPHABET[byte & 31]);
  const groups: string[] = [];
  for (let i = 0; i < CODE_LENGTH; i += GROUP) {
    groups.push(characters.slice(i, i + GROUP).join(""));
  }
  return groups.join("-");
}

/**
 * Kullanıcının yazdığı kodu tek biçime getirir; geçersizse `null`.
 * Küçük harf, boşluk, tire ve O/0, I/1 karışıklığı sorun olmaz.
 */
export function normalizeRecoveryCode(input: string): string | null {
  const compact = input
    .toLocaleUpperCase("en-US")
    .replace(/[\s-]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  if (compact.length !== CODE_LENGTH) return null;
  return [...compact].every((character) => ALPHABET.includes(character)) ? compact : null;
}
