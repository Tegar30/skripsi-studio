/** Shared constants/helpers for the reference-docs storage bucket. */

export const REFERENCE_BUCKET = "reference-docs";

/**
 * Vercel menolak body request fungsi serverless > 4,5 MB dengan 413 kosong.
 * File di atas ambang aman ini dikirim langsung ke Storage, lalu server
 * mengambilnya dari sana untuk ekstraksi.
 */
export const DIRECT_UPLOAD_LIMIT_BYTES = 4_000_000;

/** Path Storage milik user sendiri: folder pertama harus user.id. */
export function isOwnStoragePath(path: string, userId: string): boolean {
  if (!path || !userId) return false;
  if (path.includes("..")) return false;
  return path.startsWith(`${userId}/`);
}

export function storagePathFileName(path: string): string {
  return (path.split("/").pop() || "file").replace(/^[0-9a-f-]{36}-/i, "");
}
