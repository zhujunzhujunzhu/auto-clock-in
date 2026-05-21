import { describe, expect, it } from "vitest";
import type { Env } from "../src/env";
import { createSessionToken } from "../src/auth";
import worker from "../src/index";
import {
  handleManualRecord,
  handleRecordDetail,
  isIsoDate,
  isValidManualRecordInput
} from "../src/records";

type QueryResult = {
  results?: unknown[];
  first?: unknown | null;
  success?: boolean;
};

function createJsonRequest(path: string, body: unknown, token?: string): Request {
  return new Request(`https://worker.test${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify(body)
  });
}

function createRawRequest(path: string, body: string, token?: string): Request {
  return new Request(`https://worker.test${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {})
    },
    body
  });
}

function createGetRequest(path: string, token?: string): Request {
  return new Request(`https://worker.test${path}`, {
    headers: token ? { authorization: `Bearer ${token}` } : {}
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
      }
    } as unknown as D1Database
  };
}

async function tokenFor(env: Env, userId = "user-1"): Promise<string> {
  return createSessionToken(userId, env.SESSION_SECRET);
}

async function responseJson(response: Response): Promise<unknown> {
  return response.json();
}

describe("record validation", () => {
  it("accepts only real YYYY-MM-DD dates", () => {
    expect(isIsoDate("2026-05-21")).toBe(true);
    expect(isIsoDate("2026-5-21")).toBe(false);
    expect(isIsoDate("2026-02-30")).toBe(false);
  });

  it("accepts valid manual correction input", () => {
    expect(
      isValidManualRecordInput({
        date: "2026-05-21",
        slot: "morning",
        status: "success",
        occurredAt: "2026-05-21T08:57:00+08:00",
        note: "Confirmed from WeLink"
      })
    ).toBe(true);
  });

  it("rejects invalid manual correction input", () => {
    const base = {
      date: "2026-05-21",
      slot: "morning",
      status: "success",
      occurredAt: "2026-05-21T08:57:00+08:00",
      note: "Confirmed from WeLink"
    };

    for (const input of [
      { ...base, date: "2026/05/21" },
      { ...base, slot: "noon" },
      { ...base, status: "pending" },
      { ...base, occurredAt: "" },
      { ...base, note: " " }
    ]) {
      expect(isValidManualRecordInput(input)).toBe(false);
    }
  });
});

describe("record handlers", () => {
  it("returns unauthorized for manual correction without a valid session", async () => {
    const response = await handleManualRecord(
      createJsonRequest("/records/manual", {
        date: "2026-05-21",
        slot: "morning",
        status: "success",
        occurredAt: "2026-05-21T08:57:00+08:00",
        note: "Confirmed from WeLink"
      }),
      createEnv(() => {
        throw new Error("DB should not be called");
      })
    );

    expect(response.status).toBe(401);
    expect(await responseJson(response)).toEqual({ error: "unauthorized" });
  });

  it("returns a controlled error for malformed manual JSON", async () => {
    const env = createEnv();
    const response = await handleManualRecord(createRawRequest("/records/manual", "{", await tokenFor(env)), env);

    expect(response.status).toBe(400);
    expect(await responseJson(response)).toEqual({ error: "invalid_json" });
  });

  it("returns a controlled error for invalid manual payloads", async () => {
    const env = createEnv();
    const response = await handleManualRecord(
      createJsonRequest(
        "/records/manual",
        {
          date: "2026-05-21",
          slot: "morning",
          status: "pending",
          occurredAt: "2026-05-21T08:57:00+08:00",
          note: "Confirmed from WeLink"
        },
        await tokenFor(env)
      ),
      env
    );

    expect(response.status).toBe(400);
    expect(await responseJson(response)).toEqual({ error: "invalid_manual_record" });
  });

  it("upserts a manual record and writes an adjustment", async () => {
    const statements: Array<{ sql: string; params: unknown[] }> = [];
    const env = createEnv((sql, params) => {
      statements.push({ sql, params });
      if (sql.includes("SELECT id, status FROM clock_records")) return { first: null };
      return { success: true };
    });

    const response = await handleManualRecord(
      createJsonRequest(
        "/records/manual",
        {
          date: "2026-05-21",
          slot: "evening",
          status: "success",
          occurredAt: "2026-05-21T19:35:00+08:00",
          note: "Manual correction"
        },
        await tokenFor(env)
      ),
      env
    );
    const body = (await responseJson(response)) as { id: string };

    expect(response.status).toBe(200);
    expect(body.id).toMatch(/[0-9a-f-]{36}/);
    expect(statements.some((statement) => statement.sql.includes("INSERT INTO clock_records"))).toBe(true);
    expect(statements.some((statement) => statement.sql.includes("INSERT INTO manual_adjustments"))).toBe(true);
  });

  it("returns not found when record detail does not belong to the current user", async () => {
    const env = createEnv((sql) => {
      if (sql.includes("FROM clock_records")) return { first: null };
      return {};
    });

    const response = await handleRecordDetail(createGetRequest("/records/record-1", await tokenFor(env)), env, "record-1");

    expect(response.status).toBe(404);
    expect(await responseJson(response)).toEqual({ error: "not_found" });
  });

  it("returns a record detail with logs ordered by creation time", async () => {
    const env = createEnv((sql) => {
      if (sql.includes("FROM clock_records")) {
        return {
          first: {
            id: "record-1",
            user_id: "user-1",
            date: "2026-05-21",
            slot: "morning",
            status: "success"
          }
        };
      }
      if (sql.includes("FROM execution_logs")) {
        return {
          results: [
            { id: "log-1", message: "opened", created_at: "2026-05-21T08:56:00+08:00" },
            { id: "log-2", message: "clocked", created_at: "2026-05-21T08:57:00+08:00" }
          ]
        };
      }
      return {};
    });

    const response = await handleRecordDetail(createGetRequest("/records/record-1", await tokenFor(env)), env, "record-1");

    expect(response.status).toBe(200);
    expect(await responseJson(response)).toEqual({
      record: {
        id: "record-1",
        user_id: "user-1",
        date: "2026-05-21",
        slot: "morning",
        status: "success"
      },
      logs: [
        { id: "log-1", message: "opened", created_at: "2026-05-21T08:56:00+08:00" },
        { id: "log-2", message: "clocked", created_at: "2026-05-21T08:57:00+08:00" }
      ]
    });
  });
});

describe("record routes", () => {
  it("wires GET /records/{id}", async () => {
    const env = createEnv((sql) => {
      if (sql.includes("FROM clock_records")) {
        return { first: { id: "record-1", user_id: "user-1" } };
      }
      if (sql.includes("FROM execution_logs")) return { results: [] };
      return {};
    });

    const response = await worker.fetch(createGetRequest("/records/record-1", await tokenFor(env)), env);

    expect(response.status).toBe(200);
    expect(await responseJson(response)).toEqual({ record: { id: "record-1", user_id: "user-1" }, logs: [] });
  });
});
