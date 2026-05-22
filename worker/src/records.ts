import { requireUserId } from "./auth";
import type { Env } from "./env";
import { errorJson, json, readJson } from "./http";
import { sha256Hex } from "./password";
import type { ClockSlot, ManualRecordInput, PersistedClockStatus } from "./types";

const VALID_SLOTS = new Set<ClockSlot>(["morning", "evening"]);
const VALID_PERSISTED_STATUSES = new Set<PersistedClockStatus>([
  "success",
  "already_done",
  "skipped_non_workday",
  "failed"
]);
const SLOT_ORDER_SQL = "CASE slot WHEN 'morning' THEN 0 WHEN 'evening' THEN 1 ELSE 2 END";

type ExistingRecord = {
  id: string;
  status: PersistedClockStatus;
};

export function isIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));

  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

export function formatDateInTimeZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const partValue = (type: string) => parts.find((part) => part.type === type)?.value ?? "";

  return `${partValue("year")}-${partValue("month")}-${partValue("day")}`;
}

function getBusinessDate(date = new Date()): string {
  return formatDateInTimeZone(date, "Asia/Shanghai");
}

function isValidOccurredAtForDate(occurredAt: string, date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}T/.test(occurredAt)) return false;
  if (occurredAt.slice(0, 10) !== date) return false;
  return Number.isFinite(Date.parse(occurredAt));
}

export function isValidManualRecordInput(input: unknown): input is ManualRecordInput {
  if (typeof input !== "object" || input === null) return false;
  const value = input as Partial<Record<keyof ManualRecordInput, unknown>>;

  return (
    typeof value.date === "string" &&
    isIsoDate(value.date) &&
    typeof value.slot === "string" &&
    VALID_SLOTS.has(value.slot as ClockSlot) &&
    typeof value.status === "string" &&
    VALID_PERSISTED_STATUSES.has(value.status as PersistedClockStatus) &&
    typeof value.occurredAt === "string" &&
    isValidOccurredAtForDate(value.occurredAt, value.date) &&
    typeof value.note === "string" &&
    value.note.trim().length > 0
  );
}

async function getUserIdOrUnauthorized(request: Request, env: Env): Promise<string | Response> {
  try {
    return await requireUserId(request, env);
  } catch {
    return errorJson(401, "unauthorized");
  }
}

function dateQueryValue(url: URL, name: string): string | Response | null {
  const value = url.searchParams.get(name);
  if (value === null) return null;
  if (!isIsoDate(value)) return errorJson(400, "invalid_date");
  return value;
}

export async function handleToday(request: Request, env: Env): Promise<Response> {
  const userId = await getUserIdOrUnauthorized(request, env);
  if (userId instanceof Response) return userId;

  const url = new URL(request.url);
  const date = dateQueryValue(url, "date") ?? getBusinessDate();
  if (date instanceof Response) return date;

  const records = await env.DB.prepare(
    `SELECT * FROM clock_records WHERE user_id = ? AND date = ? ORDER BY ${SLOT_ORDER_SQL}`
  )
    .bind(userId, date)
    .all();

  return json({ records: records.results ?? [] });
}

export async function handleRecords(request: Request, env: Env): Promise<Response> {
  const userId = await getUserIdOrUnauthorized(request, env);
  if (userId instanceof Response) return userId;

  const url = new URL(request.url);
  const from = dateQueryValue(url, "from");
  if (from instanceof Response) return from;
  const to = dateQueryValue(url, "to");
  if (to instanceof Response) return to;

  const filters = ["user_id = ?"];
  const params: string[] = [userId];
  if (from !== null) {
    filters.push("date >= ?");
    params.push(from);
  }
  if (to !== null) {
    filters.push("date <= ?");
    params.push(to);
  }

  const records = await env.DB.prepare(
    `SELECT * FROM clock_records WHERE ${filters.join(" AND ")} ORDER BY date DESC, ${SLOT_ORDER_SQL}`
  )
    .bind(...params)
    .all();

  return json({ records: records.results ?? [] });
}

export async function handleRecordDetail(request: Request, env: Env, recordId: string): Promise<Response> {
  const userId = await getUserIdOrUnauthorized(request, env);
  if (userId instanceof Response) return userId;

  const record = await env.DB.prepare("SELECT * FROM clock_records WHERE id = ? AND user_id = ?")
    .bind(recordId, userId)
    .first();

  if (!record) return errorJson(404, "not_found");

  const logs = await env.DB.prepare("SELECT * FROM execution_logs WHERE record_id = ? ORDER BY created_at ASC")
    .bind(recordId)
    .all();

  return json({ record, logs: logs.results ?? [] });
}

export async function handleManualRecord(request: Request, env: Env): Promise<Response> {
  const userId = await getUserIdOrUnauthorized(request, env);
  if (userId instanceof Response) return userId;

  let input: unknown;
  try {
    input = await readJson<unknown>(request);
  } catch (error) {
    if (error instanceof Error && error.message === "invalid_json") {
      return errorJson(400, "invalid_json");
    }
    throw error;
  }

  if (!isValidManualRecordInput(input)) return errorJson(400, "invalid_manual_record");

  const existing = await env.DB.prepare(
    "SELECT id, status FROM clock_records WHERE user_id = ? AND date = ? AND slot = ?"
  )
    .bind(userId, input.date, input.slot)
    .first<ExistingRecord>();

  const now = new Date().toISOString();
  const recordId =
    existing?.id ?? `manual-${(await sha256Hex(`${userId}.${input.date}.${input.slot}`)).slice(0, 32)}`;
  const upsert = env.DB.prepare(
    `INSERT INTO clock_records (
      id, user_id, device_id, date, slot, source, status, occurred_at, reason, note, script_version, created_at, updated_at
    ) VALUES (?, ?, NULL, ?, ?, 'manual', ?, ?, NULL, ?, NULL, ?, ?)
    ON CONFLICT(user_id, date, slot) DO UPDATE SET
      device_id = NULL,
      source = 'manual',
      status = excluded.status,
      occurred_at = excluded.occurred_at,
      reason = NULL,
      note = excluded.note,
      script_version = NULL,
      updated_at = excluded.updated_at`
  ).bind(recordId, userId, input.date, input.slot, input.status, input.occurredAt, input.note, now, now);

  const adjustment = env.DB.prepare(
    "INSERT INTO manual_adjustments (id, record_id, user_id, old_status, new_status, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).bind(crypto.randomUUID(), recordId, userId, existing?.status ?? null, input.status, input.note, now);

  try {
    await env.DB.batch([upsert, adjustment]);
  } catch {
    return errorJson(409, "manual_record_conflict");
  }

  return json({ id: recordId });
}
