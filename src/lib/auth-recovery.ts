/** Helpers for auth recovery, guest linking, and account deletion (pure). */

export const PASSWORD_MIN_LENGTH = 6;

export function normalizedRecoveryRedirect(
  origin: string,
  path = "/auth/reset-password"
): string {
  const base = origin.replace(/\/+$/, "");
  const safePath = path.startsWith("/") ? path : `/${path}`;
  return `${base}${safePath}`;
}

export function validatePasswordReset(
  password: string,
  confirm: string
): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Kata sandi minimal ${PASSWORD_MIN_LENGTH} karakter.`;
  }
  if (password !== confirm) return "Konfirmasi kata sandi tidak cocok.";
  return null;
}

export function isAnonymousUser(
  user: { is_anonymous?: boolean } | null | undefined
): boolean {
  return Boolean(user?.is_anonymous);
}

/** Guests can attach an email + password to keep their projects forever. */
export function validateGuestLink(
  email: string,
  password: string
): string | null {
  if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return "Masukkan alamat email yang valid.";
  }
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Kata sandi minimal ${PASSWORD_MIN_LENGTH} karakter.`;
  }
  return null;
}
