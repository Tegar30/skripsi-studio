import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { assertSafeExternalUrl, isPrivateOrBlockedHost } from "./server-validation";

/**
 * Validasi URL eksternal sekaligus resolusi DNS-nya agar domain yang mengarah
 * ke IP privat/loopback/metadata tidak bisa menembus proteksi SSRF.
 */
export async function assertSafeExternalUrlWithDns(raw: string): Promise<string> {
  const safeUrl = assertSafeExternalUrl(raw);
  const hostname = new URL(safeUrl).hostname.replace(/^\[|\]$/g, "");

  if (isIP(hostname) === 0) {
    let addresses: { address: string }[];
    try {
      addresses = await lookup(hostname, { all: true });
    } catch {
      throw new Error("Host URL tidak dapat di-resolve.");
    }
    if (!addresses || addresses.length === 0) {
      throw new Error("Host URL tidak memiliki alamat IP yang valid.");
    }
    for (const entry of addresses) {
      if (isPrivateOrBlockedHost(entry.address)) {
        throw new Error("URL mengarah ke host internal atau tidak diizinkan.");
      }
    }
  }

  return safeUrl;
}
