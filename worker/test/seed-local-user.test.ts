import { describe, expect, it } from "vitest";
import { sha256Hex } from "../src/password";
// @ts-expect-error runtime-only Node script
import { buildSeedPayload, DEV_SEED_VALUES } from "../scripts/seed-local-user.mjs";

describe("local seed payload", () => {
  it("uses deterministic dev credentials and worker-compatible hashes", async () => {
    const payload = await buildSeedPayload("2026-05-21T00:00:00.000Z");

    expect(DEV_SEED_VALUES).toEqual({
      userId: "user_main",
      username: "admin",
      password: "dev-admin-password-2026-05-21",
      deviceId: "phone-main",
      deviceName: "Main Android Phone",
      reportKey: "dev-report-key-2026-05-21"
    });
    expect(payload.user.passwordHash).toBe(await sha256Hex(DEV_SEED_VALUES.password));
    expect(payload.device.reportKeyHash).toBe(await sha256Hex(DEV_SEED_VALUES.reportKey));
    expect(payload.sql).toContain("INSERT OR REPLACE INTO users");
    expect(payload.sql).toContain("INSERT OR REPLACE INTO devices");
    expect(payload.printable.workerBaseUrl).toBe("http://127.0.0.1:8787");
    expect(payload.printable.username).toBe(DEV_SEED_VALUES.username);
    expect(payload.printable.deviceId).toBe(DEV_SEED_VALUES.deviceId);
  });
});
