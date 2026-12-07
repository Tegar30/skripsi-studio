import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const PREFIX = "enc:v1:";

function resolveSecretKey(secretHex?: string): Buffer {
  const raw = (secretHex ?? process.env.API_KEY_ENCRYPTION_SECRET ?? "").trim();
  if (!/^[0-9a-f]{64}$/i.test(raw)) {
    throw new Error(
      "API_KEY_ENCRYPTION_SECRET belum disetel dengan benar (harus 64 karakter hex)."
    );
  }
  return Buffer.from(raw, "hex");
}

export function encryptApiKey(plain: string, secretHex?: string): string {
  if (!plain) return "";
  const key = resolveSecretKey(secretHex);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function hasEncryptionSecret(secretHex?: string): boolean {
  const raw = (secretHex ?? process.env.API_KEY_ENCRYPTION_SECRET ?? "").trim();
  return /^[0-9a-f]{64}$/i.test(raw);
}

export function encryptApiKeyIfConfigured(plain: string, secretHex?: string): string {
  if (!plain) return "";
  if (!hasEncryptionSecret(secretHex)) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "API_KEY_ENCRYPTION_SECRET wajib disetel di lingkungan produksi (64 karakter hex)."
      );
    }
    console.warn(
      "[crypto-key] API_KEY_ENCRYPTION_SECRET belum disetel; menyimpan API key tanpa enkripsi."
    );
    return plain;
  }
  return encryptApiKey(plain, secretHex);
}

export function decryptApiKey(stored: string, secretHex?: string): string {
  if (!stored) return "";
  if (!stored.startsWith(PREFIX)) return stored;
  const parts = stored.slice(PREFIX.length).split(":");
  if (parts.length !== 3) {
    throw new Error("Format API key terenkripsi tidak valid.");
  }
  const [ivHex, tagHex, dataHex] = parts;
  if (!ivHex || !tagHex || !dataHex) {
    throw new Error("Format API key terenkripsi tidak lengkap.");
  }
  const key = resolveSecretKey(secretHex);
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]).toString("utf8");
}
