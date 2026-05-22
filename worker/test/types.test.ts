import { describe, expect, it } from "vitest";
import type { DeviceReportInput, ManualRecordInput } from "../src/types";

describe("api contract types", () => {
  it("accepts the approved AutoJs6 report shape", () => {
    const input: DeviceReportInput = {
      deviceId: "phone-main",
      date: "2026-05-21",
      slot: "morning",
      status: "success",
      occurredAt: "2026-05-21T08:57:00+08:00",
      scriptVersion: "v1",
      logs: [{ level: "info", step: "open_welink", message: "opened", createdAt: "2026-05-21T08:56:00+08:00" }]
    };

    expect(input.status).toBe("success");
  });

  it("rejects pending for persisted AutoJs6 reports", () => {
    const input: DeviceReportInput = {
      deviceId: "phone-main",
      date: "2026-05-21",
      slot: "morning",
      // @ts-expect-error pending is not persisted by device reports
      status: "pending",
      occurredAt: "2026-05-21T08:57:00+08:00",
      logs: []
    };

    expect(input.status).toBe("pending");
  });

  it("accepts the approved manual correction shape", () => {
    const input: ManualRecordInput = {
      date: "2026-05-21",
      slot: "evening",
      status: "success",
      occurredAt: "2026-05-21T19:35:00+08:00",
      note: "手动确认已打卡"
    };

    expect(input.slot).toBe("evening");
  });
});
