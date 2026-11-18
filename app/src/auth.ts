export function digits(value: string) {
  return value.replace(/\D/g, "");
}

const NATIONAL_LIMIT = 10;

export function nationalDigits(value: string) {
  let raw = digits(value);
  if (raw.startsWith("7") || raw.startsWith("8")) raw = raw.slice(1);
  return raw.slice(0, NATIONAL_LIMIT);
}

export function formatPhone(value: string) {
  const raw = nationalDigits(value);
  let out = "+7";
  if (!raw) return out;
  out += " (" + raw.slice(0, 3);
  if (raw.length >= 3) out += ")";
  if (raw.length > 3) out += " " + raw.slice(3, 6);
  if (raw.length > 6) out += "-" + raw.slice(6, 8);
  if (raw.length > 8) out += "-" + raw.slice(8, 10);
  return out;
}

export function phoneDigits(value: string) {
  const raw = nationalDigits(value);
  return raw ? `7${raw}` : "";
}

export function normalizeLogin(value: string) {
  return value.trim().toLowerCase();
}

export async function hashPassword(salt: string, password: string) {
  const data = new TextEncoder().encode(salt + password);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(buf)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
