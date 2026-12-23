export const ADMIN_PHONE = "79614887976";

export function isAdmin(user: { phone: string } | null | undefined) {
  if (!user) return false;
  const digits = user.phone.replace(/\D/g, "");
  const phone = digits.length === 11 && digits.startsWith("8") ? `7${digits.slice(1)}` : digits;
  return phone === ADMIN_PHONE;
}
