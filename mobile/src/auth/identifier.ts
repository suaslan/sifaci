/**
 * E-posta veya telefon numarasını denetler ve tek biçime getirir.
 *
 * Neden var? "0532 111 22 33" ile "+905321112233" aynı numaradır. Tek biçime
 * getirmezsek kullanıcı kayıt olduğu numarayla giriş yapamayabilir.
 */

export interface Identifier {
  type: "email" | "phone";
  value: string;
}

/** Geçerliyse tek biçimli değeri, geçersizse `null` döndürür. */
export function normalizeIdentifier(input: string): Identifier | null {
  const text = input.trim();
  if (text.includes("@")) {
    // Türkçe "İ" küçültülünce "i̇" olur; e-postalar ASCII olduğu için İngilizce kural.
    const email = text.toLocaleLowerCase("en-US");
    const valid = email.length <= 254 && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email);
    return valid ? { type: "email", value: email } : null;
  }

  if (!/^\+?[\d\s().-]+$/.test(text)) return null;
  const digits = text.replace(/\D/g, "");
  let phone: string;
  if (text.startsWith("+")) phone = digits;
  else if (digits.startsWith("00")) phone = digits.slice(2);
  else if (/^05\d{9}$/.test(digits)) phone = `90${digits.slice(1)}`;
  else if (/^5\d{9}$/.test(digits)) phone = `90${digits}`;
  else if (/^905\d{9}$/.test(digits)) phone = digits;
  else return null;

  // Uluslararası (E.164) kural: ülke kodu 0 ile başlamaz, en fazla 15 rakam.
  return /^[1-9]\d{7,14}$/.test(phone) ? { type: "phone", value: `+${phone}` } : null;
}
