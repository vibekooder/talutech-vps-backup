import { describe, expect, it } from "vitest";
import { cleanSubject, clampBody, isAutomated, replySubject, stripQuoted, threadIds } from "@/lib/mail/format";
import { decryptSecret, encryptSecret } from "@/lib/mail/crypto";
import { hostnameSyntaxOk, isPrivateAddress } from "@/lib/mail/host-check";
import { mailAccountSchema } from "@/lib/validation";

const KEY = "a".repeat(64);

describe("mail crypto", () => {
  it("round-trips and uses a fresh IV", () => {
    const a = encryptSecret("p@ss wörd", KEY), b = encryptSecret("p@ss wörd", KEY);
    expect(a).not.toBe(b); expect(a).not.toContain("p@ss");
    expect(decryptSecret(a, KEY)).toBe("p@ss wörd");
  });
  it("rejects tampering and wrong keys", () => {
    const s = encryptSecret("secret", KEY); const parts = s.split(".");
    parts[3] = Buffer.from("xxxxxx").toString("base64url");
    expect(() => decryptSecret(parts.join("."), KEY)).toThrow();
    expect(() => decryptSecret(s, "b".repeat(64))).toThrow();
  });
});

describe("mail format", () => {
  it("builds reply subjects", () => {
    expect(replySubject("Rehvivahetus")).toBe("Re: Rehvivahetus");
    expect(replySubject("RE: hind")).toBe("RE: hind");
    expect(cleanSubject("Re: Fwd: Hello  there")).toBe("Hello there");
    expect(cleanSubject("")).toBe("(no subject)");
  });
  it("strips quoted history", () => {
    expect(stripQuoted("Sobib homme.\n\nOn Mon, 1 Dec 2026 at 10:00, Firma <info@firma.ee> wrote:\n> Kas homme sobib?")).toBe("Sobib homme.");
    expect(stripQuoted("Aitäh!\n\nE, 1. dets 2026 kell 10:00 Firma kirjutas:\n> tere")).toBe("Aitäh!");
    expect(stripQuoted("Jah\n-----Original Message-----\nFrom: x")).toBe("Jah");
    expect(stripQuoted("> only quote")).toBe("> only quote");
  });
  it("detects automated mail", () => {
    expect(isAutomated({ from: "mailer-daemon@x.com" })).toBe(true);
    expect(isAutomated({ from: "a@b.ee", autoSubmitted: "auto-replied" })).toBe(true);
    expect(isAutomated({ from: "a@b.ee", listUnsubscribe: "<mailto:x>" })).toBe(true);
    expect(isAutomated({ from: "a@b.ee", autoSubmitted: "no" })).toBe(false);
    expect(isAutomated({ from: "mari@gmail.com" })).toBe(false);
  });
  it("collects thread ids newest first", () => {
    expect(threadIds("<c@x>", "<a@x> <b@x> <c@x>")).toEqual(["c@x", "b@x", "a@x"]);
    expect(threadIds(null, ["<a@x>"])).toEqual(["a@x"]);
  });
  it("clamps bodies", () => {
    expect(clampBody("   ")).toBe("(empty message)");
    expect(clampBody("x".repeat(20000)).length).toBeLessThanOrEqual(10000);
  });
});

describe("mail host safety", () => {
  it("flags private addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.1.1", "172.20.0.1", "169.254.169.254", "::1", "fd00::1", "::ffff:127.0.0.1", "100.64.0.1"]) expect(isPrivateAddress(ip)).toBe(true);
    for (const ip of ["185.230.214.206", "8.8.8.8", "2a00:1450::1"]) expect(isPrivateAddress(ip)).toBe(false);
  });
  it("validates host names", () => {
    expect(hostnameSyntaxOk("imap.zoho.eu")).toBe(true);
    expect(hostnameSyntaxOk("localhost")).toBe(false);
    expect(hostnameSyntaxOk("127.0.0.1")).toBe(false);
  });
  it("only allows standard mail ports", () => {
    const base = { emailAddress: "info@firma.ee", imapHost: "imap.zoho.eu", smtpHost: "smtp.zoho.eu", username: "info@firma.ee" };
    expect(mailAccountSchema.safeParse({ ...base, imapPort: "993", smtpPort: "465" }).success).toBe(true);
    expect(mailAccountSchema.safeParse({ ...base, imapPort: "3000", smtpPort: "465" }).success).toBe(false);
    expect(mailAccountSchema.safeParse({ ...base, imapPort: "993", smtpPort: "25" }).success).toBe(false);
  });
});
