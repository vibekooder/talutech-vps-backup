import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

// Mail servers are user-supplied, so block hosts that resolve to this server or private networks (SSRF protection).
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return isPrivateAddress(v.slice(7));
  return v === "::" || v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("ff");
}
export const hostnameSyntaxOk = (h: string) => /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(h);

/** Resolves the host and returns an error message if it is not a public mail server, otherwise null. */
export async function checkMailHost(host: string): Promise<string | null> {
  if (!hostnameSyntaxOk(host)) return `"${host}" is not a valid server name.`;
  try {
    const addrs = await lookup(host, { all: true });
    if (!addrs.length) return `Could not find the server ${host}.`;
    if (addrs.some((a) => isPrivateAddress(a.address))) return `${host} points to a private network address, which is not allowed.`;
    return null;
  } catch { return `Could not find the server ${host}. Check the spelling.`; }
}
