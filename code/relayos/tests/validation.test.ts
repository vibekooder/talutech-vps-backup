import { describe, expect, it } from "vitest";
import { signInSchema, signUpSchema, workspaceSchema } from "../lib/validation";
describe("validation", () => {
  it("rejects short passwords", () => { expect(signUpSchema.safeParse({ fullName: "Ann Lee", email: "a@b.co", password: "short" }).success).toBe(false); });
  it("normalises email", () => { const r = signInSchema.parse({ email: "  A@B.CO ", password: "x" }); expect(r.email).toBe("a@b.co"); });
  it("validates workspace names", () => { expect(workspaceSchema.safeParse({ name: "A" }).success).toBe(false); expect(workspaceSchema.safeParse({ name: "Acme" }).success).toBe(true); });
});

import { intakeSchema, newLeadSchema, taskSchema, updateLeadSchema } from "../lib/validation";
describe("phase 2 validation", () => {
  it("parses tags and blanks in new leads", () => {
    const r = newLeadSchema.parse({ title: " Quote ", name: "", email: "", tags: "VIP, renovation ,,", priority: "high" });
    expect(r.title).toBe("Quote"); expect(r.name).toBeUndefined(); expect(r.tags).toEqual(["vip", "renovation"]); expect(r.source).toBe("manual");
  });
  it("rejects unknown statuses and bad ids", () => {
    expect(updateLeadSchema.safeParse({ id: "nope", title: "x", status: "new", priority: "low", assignedTo: "", tags: "" }).success).toBe(false);
    expect(updateLeadSchema.safeParse({ id: crypto.randomUUID(), title: "x", status: "hacked", priority: "low", assignedTo: "", tags: "" }).success).toBe(false);
  });
  it("maps empty assignee to null and dollars to number", () => {
    const r = updateLeadSchema.parse({ id: crypto.randomUUID(), title: "x", status: "won", priority: "low", assignedTo: "", value: "12.5", tags: "" });
    expect(r.assignedTo).toBeNull(); expect(r.value).toBe(12.5);
  });
  it("validates intake submissions", () => {
    expect(intakeSchema.safeParse({ name: "Jane", email: "JANE@x.co", message: "Hi" }).data?.email).toBe("jane@x.co");
    expect(intakeSchema.safeParse({ name: "Jane", email: "bad", message: "Hi" }).success).toBe(false);
    expect(intakeSchema.safeParse({ name: "J", email: "a@b.co", message: "x".repeat(5001) }).success).toBe(false);
  });
  it("validates task dates", () => { expect(taskSchema.safeParse({ title: "t", due: "2026-12-31" }).success).toBe(true); expect(taskSchema.safeParse({ title: "t", due: "31/12/2026" }).success).toBe(false); });
});
