import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import {
  assertSafeExternalUrl,
  isPrivateOrBlockedHost,
} from "./server-validation";

export type HostResolver = (hostname: string) => Promise<{ address: string }[]>;

const defaultResolver: HostResolver = (hostname) =>
  lookup(hostname, { all: true });

/**
 * Validasi URL eksternal sekaligus resolusi DNS-nya agar domain yang mengarah
 * ke IP privat/loopback/metadata tidak bisa menembus proteksi SSRF.
 */
export async function assertSafeExternalUrlWithDns(
  raw: string,
  resolveHost: HostResolver = defaultResolver
): Promise<string> {
  const safeUrl = assertSafeExternalUrl(raw);
  const hostname = new URL(safeUrl).hostname.replace(/^\[|\]$/g, "");

  if (isIP(hostname) === 0) {
    let addresses: { address: string }[];
    try {
      addresses = await resolveHost(hostname);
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
