import { describe, expect, it } from "vitest";
import type { Env } from "../src/env";
import type { DeviceReportInput } from "../src/types";
import { sha256Hex } from "../src/password";
import {
  MAX_REPORT_LOGS,
  MAX_RETRY_BATCH_SIZE,
  handleDeviceReport,
  handleRetryBatch,
  isValidDeviceReportInput,
  saveDeviceReport
} from "../src/reports";
import worker from "../src/index";

type QueryResult = {
  results?: unknown[];
  first?: unknown | null;
  success?: boolean;
};

type Statement = { sql: string; params: unknown[] };

function createJsonRequest(path: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`https://worker.test${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...headers
    },
    body: JSON.stringify(body)
  });
}

function createRawRequest(path: string, body: string, headers: Record<string, string> = {}): Request {
  return new Request(`https://worker.test${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...headers
    },
    body
  });
}

function createEnv(handler?: (sql: string, params: unknown[]) => QueryResult): Env {
  return {
    SESSION_SECRET: "session-secret",
    SCRIPT_KV: {} as KVNamespace,
    DB: {
      prepare(sql: string) {
        return {
          bind(...params: unknown[]) {
            const result = handler?.(sql, params) ?? {};
            return {
              sql,
              params,
              async first<T>() {
                return (result.first ?? null) as T | null;
              },
              async all<T>() {
                return { results: (result.results ?? []) as T[], success: result.success ?? true };
              },
              async run() {
                return { success: result.success ?? true };
              }
            };
          }
        };
      },
      async batch(statements: Statement[]) {
        for (const statement of statements) {
          handler?.(statement.sql, statement.params);
        }
        return statements.map(() => ({ success: true }));
      }
    } as unknown as D1Database
  };
}

async function deviceHeaders(deviceId = "phone-main", key = "report-key"): Promise<Record<string, string>> {
  return {
    "x-device-id": deviceId,
    "x-report-key": key
  };
}

async function responseJson(response: Response): Promise<unknown> {
  return response.json();
}

function validReport(): DeviceReportInput {
  return {
    deviceId: "phone-main",
    date: "2026-05-21",
    slot: "morning",
    status: "success",
    occurredAt: "2026-05-21T08:57:00+08:00",
    reason: "clocked",
    scriptVersion: "v1",
    logs: [
      {
        level: "info",
        step: "open_app",
        message: "opened WeLink",
        createdAt: "2026-05-21T08:56:30+08:00"
      }
    ]
  };
}

async function createAuthedEnv(
  handler?: (sql: string, params: unknown[]) => QueryResult,
  enabled = 1
): Promise<Env> {
  const reportKeyHash = await sha256Hex("report-key");
  return createEnv((sql, params) => {
    if (sql.includes("FROM devices")) {
      return {
        first: {
          id: "phone-main",
          user_id: "user-1",
          report_key_hash: reportKeyHash,
          enabled
        }
      };
    }
    if (sql.includes("SELECT id FROM clock_records")) {
      return { first: { id: "record-existing" } };
    }
    return handler?.(sql, params) ?? { success: true };
  });
}

describe("device report validation", () => {
  it("accepts a valid AutoJs6 report", () => {
    expect(isValidDeviceReportInput(validReport())).toBe(true);
  });

  it("rejects pending status and invalid occurredAt values", () => {
    const base = validReport();

    for (const input of [
      { ...base, status: "pending" },
      { ...base, occurredAt: "" },
      { ...base, occurredAt: "not a date" },
      { ...base, occurredAt: "2026-05-22T08:57:00+08:00" }
    ]) {
      expect(isValidDeviceReportInput(input)).toBe(false);
    }
  });

  it("rejects invalid logs", () => {
    const base = validReport();

    for (const input of [
      { ...base, logs: "opened" },
      { ...base, logs: [{ level: "debug", step: "open_app", message: "opened", createdAt: base.occurredAt }] },
      { ...base, logs: [{ level: "info", step: "", message: "opened", createdAt: base.occurredAt }] },
      { ...base, logs: [{ level: "info", step: "open_app", message: "", createdAt: "not a date" }] }
    ]) {
      expect(isValidDeviceReportInput(input)).toBe(false);
    }
  });

  it("rejects reports with too many logs", () => {
    const log = validReport().logs[0];
    expect(
      isValidDeviceReportInput({ ...validReport(), logs: Array.from({ length: MAX_REPORT_LOGS + 1 }, () => log) })
    ).toBe(false);
  });
});

describe("device report handlers", () => {
  it("returns unauthorized for report without valid device headers", async () => {
    const response = await handleDeviceReport(
      createJsonRequest("/devices/report", validReport()),
      createEnv(() => {
        throw new Error("DB should not be called without device headers");
      })
    );

    expect(response.status).toBe(401);
    expect(await responseJson(response)).toEqual({ error: "device_unauthorized" });
  });

  it("returns unauthorized for wrong report keys and disabled devices", async () => {
    const wrongKeyResponse = await handleDeviceReport(
      createJsonRequest("/devices/report", validReport(), await deviceHeaders("phone-main", "wrong-key")),
      await createAuthedEnv()
    );
    const disabledResponse = await handleDeviceReport(
      createJsonRequest("/devices/report", validReport(), await deviceHeaders()),
      await createAuthedEnv(undefined, 0)
    );

    expect(wrongKeyResponse.status).toBe(401);
    expect(await responseJson(wrongKeyResponse)).toEqual({ error: "device_unauthorized" });
    expect(disabledResponse.status).toBe(401);
    expect(await responseJson(disabledResponse)).toEqual({ error: "device_unauthorized" });
  });

  it("returns a controlled error for malformed report JSON", async () => {
    const env = await createAuthedEnv();
    const response = await handleDeviceReport(createRawRequest("/devices/report", "{", await deviceHeaders()), env);

    expect(response.status).toBe(400);
    expect(await responseJson(response)).toEqual({ error: "invalid_json" });
  });

  it("returns a controlled error for invalid report payloads", async () => {
    const env = await createAuthedEnv();
    const response = await handleDeviceReport(
      createJsonRequest("/devices/report", { ...validReport(), occurredAt: "2026-05-22T08:57:00+08:00" }, await deviceHeaders()),
      env
    );

    expect(response.status).toBe(400);
    expect(await responseJson(response)).toEqual({ error: "invalid_report" });
  });

  it("rejects pending status at handler level", async () => {
    const env = await createAuthedEnv();
    const response = await handleDeviceReport(
      createJsonRequest("/devices/report", { ...validReport(), status: "pending" }, await deviceHeaders()),
      env
    );

    expect(response.status).toBe(400);
    expect(await responseJson(response)).toEqual({ error: "invalid_report" });
  });

  it("returns a controlled error for invalid retry batch shape", async () => {
    const env = await createAuthedEnv();
    const response = await handleRetryBatch(
      createJsonRequest("/devices/retry-batch", { reports: validReport() }, await deviceHeaders()),
      env
    );

    expect(response.status).toBe(400);
    expect(await responseJson(response)).toEqual({ error: "invalid_batch" });
  });

  it("returns a controlled error for oversized retry batches", async () => {
    const env = await createAuthedEnv();
    const response = await handleRetryBatch(
      createJsonRequest(
        "/devices/retry-batch",
        { reports: Array.from({ length: MAX_RETRY_BATCH_SIZE + 1 }, () => validReport()) },
        await deviceHeaders()
      ),
      env
    );

    expect(response.status).toBe(400);
    expect(await responseJson(response)).toEqual({ error: "invalid_batch" });
  });

  it("validates all retry reports before writing any report", async () => {
    const batchedStatements: Statement[] = [];
    const env = await createAuthedEnv();
    (env.DB as unknown as { batch(statements: Statement[]): Promise<unknown[]> }).batch = async (statements) => {
      batchedStatements.push(...statements);
      return statements.map(() => ({ success: true }));
    };

    const response = await handleRetryBatch(
      createJsonRequest(
        "/devices/retry-batch",
        { reports: [validReport(), { ...validReport(), status: "pending" }] },
        await deviceHeaders()
      ),
      env
    );

    expect(response.status).toBe(400);
    expect(await responseJson(response)).toEqual({ error: "invalid_report" });
    expect(batchedStatements).toEqual([]);
  });

  it("batches a report upsert with execution log writes", async () => {
    const batchedStatements: Statement[] = [];
    const env = await createAuthedEnv();
    (env.DB as unknown as { batch(statements: Statement[]): Promise<unknown[]> }).batch = async (statements) => {
      batchedStatements.push(...statements);
      return statements.map(() => ({ success: true }));
    };

    const response = await handleDeviceReport(
      createJsonRequest("/devices/report", validReport(), await deviceHeaders()),
      env
    );

    expect(response.status).toBe(200);
    expect(await responseJson(response)).toEqual({ id: "record-existing" });
    expect(batchedStatements).toHaveLength(2);
    expect(batchedStatements[0].sql).toContain("INSERT INTO clock_records");
    expect(batchedStatements[1].sql).toContain("INSERT OR IGNORE INTO execution_logs");
    expect(batchedStatements[1].params[1]).toBe("record-existing");
  });

  it("uses stable log ids so saving the same report twice is idempotent", async () => {
    const logIds = new Set<unknown>();
    let insertedLogs = 0;
    const env = await createAuthedEnv();
    (env.DB as unknown as { batch(statements: Statement[]): Promise<unknown[]> }).batch = async (statements) => {
      for (const statement of statements) {
        if (statement.sql.includes("INSERT OR IGNORE INTO execution_logs") && !logIds.has(statement.params[0])) {
          logIds.add(statement.params[0]);
          insertedLogs += 1;
        }
      }
      return statements.map(() => ({ success: true }));
    };

    await saveDeviceReport(env, "user-1", validReport());
    await saveDeviceReport(env, "user-1", validReport());

    expect(insertedLogs).toBe(1);
  });

  it("returns conflict when the report batch cannot attach logs to a record", async () => {
    const env = await createAuthedEnv();
    (env.DB as unknown as { batch(statements: Statement[]): Promise<unknown[]> }).batch = async () => {
      throw new Error("FOREIGN KEY constraint failed");
    };

    const response = await handleDeviceReport(
      createJsonRequest("/devices/report", validReport(), await deviceHeaders()),
      env
    );

    expect(response.status).toBe(409);
    expect(await responseJson(response)).toEqual({ error: "report_conflict" });
  });

  it("wires POST /devices/report and /devices/retry-batch", async () => {
    const env = await createAuthedEnv();
    const reportResponse = await worker.fetch(
      createJsonRequest("/devices/report", validReport(), await deviceHeaders()),
      env
    );
    const batchResponse = await worker.fetch(
      createJsonRequest("/devices/retry-batch", { reports: [validReport()] }, await deviceHeaders()),
      env
    );

    expect(reportResponse.status).toBe(200);
    expect(batchResponse.status).toBe(200);
    expect(await responseJson(batchResponse)).toEqual({ ids: ["record-existing"] });
  });
});
