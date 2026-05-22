import { requireDevice } from "./device-auth";
import type { Env } from "./env";
import { errorJson, json, readJson } from "./http";
import { sha256Hex } from "./password";
import { isIsoDate } from "./records";
import type { ClockSlot, DeviceReportInput, ExecutionLogInput, LogLevel, PersistedClockStatus } from "./types";

const VALID_SLOTS = new Set<ClockSlot>(["morning", "evening"]);
const VALID_LOG_LEVELS = new Set<LogLevel>(["info", "warn", "error"]);
const VALID_PERSISTED_STATUSES = new Set<PersistedClockStatus>([
  "success",
  "already_done",
  "skipped_non_workday",
  "failed"
]);
export const MAX_REPORT_LOGS = 100;
export const MAX_RETRY_BATCH_SIZE = 50;

type ExistingRecord = {
  id: string;
};

function isIsoDateTime(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
}

function isValidOccurredAtForDate(occurredAt: string, date: string): boolean {
  return occurredAt.slice(0, 10) === date && isIsoDateTime(occurredAt);
}

function isValidLogInput(input: unknown): input is ExecutionLogInput {
  if (typeof input !== "object" || input === null) return false;
  const value = input as Partial<Record<keyof ExecutionLogInput, unknown>>;

  return (
    typeof value.level === "string" &&
    VALID_LOG_LEVELS.has(value.level as LogLevel) &&
    typeof value.step === "string" &&
    value.step.trim().length > 0 &&
    typeof value.message === "string" &&
    value.message.trim().length > 0 &&
    typeof value.createdAt === "string" &&
    isIsoDateTime(value.createdAt)
  );
}

export function isValidDeviceReportInput(input: unknown): input is DeviceReportInput {
  if (typeof input !== "object" || input === null) return false;
  const value = input as Partial<Record<keyof DeviceReportInput, unknown>>;

  return (
    (value.reportId === undefined || (typeof value.reportId === "string" && value.reportId.trim().length > 0)) &&
    typeof value.deviceId === "string" &&
    value.deviceId.trim().length > 0 &&
    typeof value.date === "string" &&
    isIsoDate(value.date) &&
    typeof value.slot === "string" &&
    VALID_SLOTS.has(value.slot as ClockSlot) &&
    typeof value.status === "string" &&
    VALID_PERSISTED_STATUSES.has(value.status as PersistedClockStatus) &&
    typeof value.occurredAt === "string" &&
    isValidOccurredAtForDate(value.occurredAt, value.date) &&
    (value.reason === undefined || typeof value.reason === "string") &&
    (value.scriptVersion === undefined || typeof value.scriptVersion === "string") &&
    Array.isArray(value.logs) &&
    value.logs.length <= MAX_REPORT_LOGS &&
    value.logs.every(isValidLogInput)
  );
}

async function autoRecordId(userId: string, date: string, slot: ClockSlot): Promise<string> {
  return `autojs-${(await sha256Hex(`${userId}.${date}.${slot}`)).slice(0, 32)}`;
}

async function reportKey(input: DeviceReportInput): Promise<string> {
  if (input.reportId?.trim()) {
    return `provided:${input.deviceId}:${input.reportId.trim()}`;
  }

  const fingerprintPayload = {
    deviceId: input.deviceId,
    date: input.date,
    slot: input.slot,
    status: input.status,
    occurredAt: input.occurredAt,
    reason: input.reason ?? null,
    scriptVersion: input.scriptVersion ?? null,
    logs: input.logs.map((log) => ({
      level: log.level,
      step: log.step,
      message: log.message,
      createdAt: log.createdAt
    }))
  };
  return `payload:${await sha256Hex(JSON.stringify(fingerprintPayload))}`;
}

async function logIdForReport(reportKeyValue: string, index: number): Promise<string> {
  return `log-${(await sha256Hex(`${reportKeyValue}.${index}`)).slice(0, 32)}`;
}

export async function saveDeviceReport(env: Env, userId: string, input: DeviceReportInput): Promise<string> {
  const existing = await env.DB.prepare("SELECT id FROM clock_records WHERE user_id = ? AND date = ? AND slot = ?")
    .bind(userId, input.date, input.slot)
    .first<ExistingRecord>();

  const now = new Date().toISOString();
  // V1 assumes there is not a simultaneous manual insert for the same user/date/slot between this read
  // and the batch. Existing rows keep their actual id; new AutoJs rows use deterministic ids.
  const recordId = existing?.id ?? (await autoRecordId(userId, input.date, input.slot));
  const reportKeyValue = await reportKey(input);
  const upsert = env.DB.prepare(
    `INSERT INTO clock_records (
      id, user_id, device_id, date, slot, source, status, occurred_at, reason, note, script_version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'autojs', ?, ?, ?, NULL, ?, ?, ?)
    ON CONFLICT(user_id, date, slot) DO UPDATE SET
      device_id = excluded.device_id,
      source = 'autojs',
      status = excluded.status,
      occurred_at = excluded.occurred_at,
      reason = excluded.reason,
      note = NULL,
      script_version = excluded.script_version,
      updated_at = excluded.updated_at`
  ).bind(
    recordId,
    userId,
    input.deviceId,
    input.date,
    input.slot,
    input.status,
    input.occurredAt,
    input.reason ?? null,
    input.scriptVersion ?? null,
    now,
    now
  );

  const logs = await Promise.all(
    input.logs.map(async (log, index) =>
      env.DB.prepare(
        "INSERT OR IGNORE INTO execution_logs (id, record_id, device_id, level, step, message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
      ).bind(
        await logIdForReport(reportKeyValue, index),
        recordId,
        input.deviceId,
        log.level,
        log.step,
        log.message,
        log.createdAt
      )
    )
  );

  await env.DB.batch([upsert, ...logs]);
  return recordId;
}

async function saveDeviceReportOrConflict(env: Env, userId: string, input: DeviceReportInput): Promise<string | Response> {
  try {
    return await saveDeviceReport(env, userId, input);
  } catch {
    return errorJson(409, "report_conflict");
  }
}

async function requireDeviceOrResponse(request: Request, env: Env): Promise<{ id: string; userId: string } | Response> {
  try {
    return await requireDevice(request, env);
  } catch {
    return errorJson(401, "device_unauthorized");
  }
}

async function readJsonOrResponse<T>(request: Request): Promise<T | Response> {
  try {
    return await readJson<T>(request);
  } catch (error) {
    if (error instanceof Error && error.message === "invalid_json") {
      return errorJson(400, "invalid_json");
    }
    throw error;
  }
}

export async function handleDeviceReport(request: Request, env: Env): Promise<Response> {
  const device = await requireDeviceOrResponse(request, env);
  if (device instanceof Response) return device;

  const input = await readJsonOrResponse<unknown>(request);
  if (input instanceof Response) return input;
  if (!isValidDeviceReportInput(input) || input.deviceId !== device.id) return errorJson(400, "invalid_report");

  const id = await saveDeviceReportOrConflict(env, device.userId, input);
  if (id instanceof Response) return id;
  return json({ id });
}

export async function handleRetryBatch(request: Request, env: Env): Promise<Response> {
  const device = await requireDeviceOrResponse(request, env);
  if (device instanceof Response) return device;

  const input = await readJsonOrResponse<unknown>(request);
  if (input instanceof Response) return input;
  if (typeof input !== "object" || input === null || !Array.isArray((input as { reports?: unknown }).reports)) {
    return errorJson(400, "invalid_batch");
  }

  const reports = (input as { reports: unknown[] }).reports;
  if (reports.length > MAX_RETRY_BATCH_SIZE) return errorJson(400, "invalid_batch");

  const validReports: DeviceReportInput[] = [];
  for (const report of reports) {
    if (!isValidDeviceReportInput(report) || report.deviceId !== device.id) {
      return errorJson(400, "invalid_report");
    }
    validReports.push(report);
  }

  const ids: string[] = [];
  for (const report of validReports) {
    const id = await saveDeviceReportOrConflict(env, device.userId, report);
    if (id instanceof Response) return id;
    ids.push(id);
  }

  return json({ ids });
}
