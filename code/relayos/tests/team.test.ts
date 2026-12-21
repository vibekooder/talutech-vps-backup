import { describe, expect, it } from "vitest";
import { inviteSchema, memberRoleSchema } from "@/lib/validation";

describe("team invitations", () => {
  it("normalises the invited email", () => {
    const r = inviteSchema.safeParse({ email: "  Mari@Example.EE ", role: "member" });
    expect(r.success && r.data.email).toBe("mari@example.ee");
  });
  it("never lets anyone be invited as owner", () => {
    expect(inviteSchema.safeParse({ email: "a@b.ee", role: "owner" }).success).toBe(false);
    for (const role of ["admin", "member", "viewer"]) expect(inviteSchema.safeParse({ email: "a@b.ee", role }).success).toBe(true);
  });
  it("rejects bad emails and roles", () => {
    expect(inviteSchema.safeParse({ email: "not-an-email", role: "member" }).success).toBe(false);
    expect(memberRoleSchema.safeParse({ userId: "x", role: "member" }).success).toBe(false);
    expect(memberRoleSchema.safeParse({ userId: "00000000-0000-4000-8000-000000000000", role: "god" }).success).toBe(false);
  });
});
