import { describe, expect, it } from "vitest";
import { createSessionToken } from "../src/auth";
import { sha256Hex, verifySecret } from "../src/password";

describe("auth helpers", () => {
  it("hashes and verifies a secret", async () => {
    const hash = await sha256Hex("pass-123");
    expect(await verifySecret("pass-123", hash)).toBe(true);
    expect(await verifySecret("wrong", hash)).toBe(false);
  });

  it("creates a signed session token", async () => {
    const token = await createSessionToken("user-1", "secret");
    expect(token.startsWith("user-1.")).toBe(true);
    expect(token.split(".")).toHaveLength(3);
  });
});
