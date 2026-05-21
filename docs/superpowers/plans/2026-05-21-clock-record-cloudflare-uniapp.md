# Clock Record Cloudflare Uni-App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Cloudflare Worker backed clock-record system, connect AutoJs6 reporting and script distribution, and add a uni-app Android client for viewing and manually correcting records.

**Architecture:** Cloudflare Worker exposes auth, record, device report, and script APIs. D1 stores users, devices, clock records, execution logs, and manual adjustments; KV stores script versions and lightweight config. AutoJs6 pulls scripts and reports execution facts; uni-app Android logs in, displays status, and allows manual correction.

**Tech Stack:** TypeScript Cloudflare Worker, Wrangler, D1, KV, Node test runner for repo tests, existing AutoJs6 JavaScript scripts, uni-app Vue 3 Android build.

---

## Scope Split

This plan covers one releasable version, but it is split by subsystem:

1. Worker backend foundation and schema.
2. Worker auth, records, reports, and script APIs.
3. AutoJs6 script update, result reporting, and retry queue.
4. uni-app Android app pages and API client.
5. Integration verification and documentation.

Do not start the uni-app UI before the Worker API contract exists. Do not modify AutoJs6 reporting before the report endpoint shape is fixed.

## File Structure

Create or modify these files:

- Create: `package.json` - root test orchestration for existing Node tests and Worker tests.
- Modify: `.gitignore` - ignore local brainstorm files and dependency output.
- Create: `worker/package.json` - Worker dependencies and scripts.
- Create: `worker/wrangler.toml` - Worker, D1, and KV binding configuration.
- Create: `worker/migrations/0001_init.sql` - D1 schema.
- Create: `worker/src/index.ts` - Worker request entry point and routing.
- Create: `worker/src/env.ts` - typed Cloudflare environment bindings.
- Create: `worker/src/http.ts` - JSON response helpers and request parsing.
- Create: `worker/src/password.ts` - password hashing and verification helpers.
- Create: `worker/src/auth.ts` - App login and session helpers.
- Create: `worker/src/device-auth.ts` - AutoJs6 report-key verification.
- Create: `worker/src/records.ts` - record query and manual correction handlers.
- Create: `worker/src/reports.ts` - AutoJs6 report and retry-batch handlers.
- Create: `worker/src/scripts.ts` - script distribution handlers.
- Create: `worker/src/types.ts` - shared API and domain types.
- Create: `worker/test/*.test.ts` - Worker unit tests.
- Modify: `scripts/sync_and_run_welink_clock.js` - fetch latest script from Worker instead of static HTTP directory.
- Modify: `scripts/welink_clock.js` - collect execution status and logs, report to Worker, queue failed reports.
- Modify: `tests/welink_clock_helpers.test.js` - assert Worker reporting, retry queue, and script endpoint integration markers.
- Create: `mobile/package.json` - uni-app client dependencies and scripts.
- Create: `mobile/pages.json` - uni-app page routing.
- Create: `mobile/manifest.json` - Android app metadata.
- Create: `mobile/App.vue` - app shell.
- Create: `mobile/main.ts` - Vue app bootstrap.
- Create: `mobile/utils/api.ts` - authenticated API client.
- Create: `mobile/utils/session.ts` - token persistence.
- Create: `mobile/pages/login/login.vue` - login page.
- Create: `mobile/pages/index/index.vue` - today status page.
- Create: `mobile/pages/records/index.vue` - history list page.
- Create: `mobile/pages/records/detail.vue` - execution detail page.
- Create: `mobile/pages/manual/edit.vue` - manual correction page.
- Modify: `docs/user-guide.md` - add first-version backend and app usage notes.
- Modify: `docs/development-tasks.md` - add implementation tracking items.

## API Contract

Use these request and response shapes consistently across Worker, AutoJs6, and uni-app:

```ts
type ClockSlot = "morning" | "evening";
type ClockStatus = "success" | "already_done" | "skipped_non_workday" | "failed" | "pending";
type ClockSource = "autojs" | "manual";

type ExecutionLogInput = {
  level: "info" | "warn" | "error";
  step: string;
  message: string;
  createdAt: string;
};

type DeviceReportInput = {
  deviceId: string;
  date: string;
  slot: ClockSlot;
  status: Exclude<ClockStatus, "pending">;
  occurredAt: string;
  reason?: string;
  scriptVersion?: string;
  logs: ExecutionLogInput[];
};

type ManualRecordInput = {
  date: string;
  slot: ClockSlot;
  status: Exclude<ClockStatus, "pending">;
  occurredAt: string;
  note: string;
};
```

---

### Task 1: Root Tooling And Ignore Rules

**Files:**
- Create: `package.json`
- Create: `tests/welink_clock_helpers.test.js`
- Modify: `.gitignore`

- [ ] **Step 1: Write the root package file**

Create `package.json` with:

```json
{
  "name": "auto-clock-in",
  "private": true,
  "scripts": {
    "test": "node --test tests/*.test.js",
    "test:worker": "npm --prefix worker test",
    "test:all": "npm test && npm run test:worker"
  }
}
```

- [ ] **Step 2: Create baseline AutoJs6 source tests**

Create `tests/welink_clock_helpers.test.js`:

```js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const scriptPath = path.join(__dirname, "..", "scripts", "welink_clock.js");

test("main clock script filters hidden text nodes before clicking", () => {
  const source = fs.readFileSync(scriptPath, "utf8");

  assert.match(source, /function getBoundValue\(/);
  assert.match(source, /function isUsableNode\(/);
  assert.match(source, /getBoundValue\(bounds, "right"\) <= getBoundValue\(bounds, "left"\)/);
  assert.match(source, /getBoundValue\(bounds, "bottom"\) <= getBoundValue\(bounds, "top"\)/);
});

test("attendance navigation scrolls when 我的考勤 is not visible", () => {
  const source = fs.readFileSync(scriptPath, "utf8");

  assert.match(source, /function clickTextWithScroll\(/);
  assert.match(source, /scrollDown\(\)/);
  assert.match(source, /clickTextWithScroll\("我的考勤"/);
});

test("main flow retries after transient accessibility service disconnects", () => {
  const source = fs.readFileSync(scriptPath, "utf8");

  assert.match(source, /function isAccessibilityError\(/);
  assert.match(source, /function recoverAccessibility\(/);
  assert.match(source, /CLOCK_RETRY_COUNT/);
  assert.match(source, /isAccessibilityError\(error\)/);
});

test("location permission dialog is handled explicitly", () => {
  const source = fs.readFileSync(scriptPath, "utf8");

  assert.match(source, /function handleLocationPermissionDialog\(/);
  assert.match(source, /仅在使用中允许/);
  assert.match(source, /本次运行允许/);
  assert.match(source, /handleLocationPermissionDialog\(\)/);
});

test("clock button click targets the visible center attendance button", () => {
  const source = fs.readFileSync(scriptPath, "utf8");

  assert.match(source, /function findClockButton\(/);
  assert.match(source, /function isCenterClockButton\(/);
  assert.match(source, /device\.width \* 0\.25/);
  assert.match(source, /device\.height \* 0\.35/);
  assert.match(source, /waitClockResult\(\)/);
});

test("main flow reuses the attendance page when WeLink restores it", () => {
  const source = fs.readFileSync(scriptPath, "utf8");

  assert.match(source, /function isAttendancePage\(/);
  assert.match(source, /更新打卡时间/);
  assert.match(source, /Attendance page already open/);
  assert.match(source, /if \(isAttendancePage\(\)\) \{/);
});

test("main script skips non-workdays before opening WeLink", () => {
  const source = fs.readFileSync(scriptPath, "utf8");

  assert.match(source, /api\.apisbo\.com\/holidays\/date\//);
  assert.match(source, /function shouldSkipToday\(/);
  assert.match(source, /isWorkday/);
  assert.match(source, /isHoliday/);
});

test("main script closes WeLink after the run", () => {
  const source = fs.readFileSync(scriptPath, "utf8");

  assert.match(source, /function closeWelink\(/);
  assert.match(source, /function forceStopWelinkIfPossible\(/);
  assert.match(source, /am force-stop/);
  assert.match(source, /closeWelink\(\)/);
  assert.match(source, /home\(\)/);
});

test("scheduled runner uses randomized morning and evening windows", () => {
  const scheduledPath = path.join(__dirname, "..", "scripts", "scheduled_sync_and_run_welink_clock.js");
  const source = fs.readFileSync(scheduledPath, "utf8");

  assert.match(source, /function randomIntInclusive\(/);
  assert.match(source, /function buildRandomRunDate\(/);
  assert.match(source, /8:55/);
  assert.match(source, /19:30/);
  assert.match(source, /4/);
  assert.match(source, /10/);
});
```

- [ ] **Step 3: Update ignored local output**

Append these lines to `.gitignore`:

```gitignore
.superpowers/
node_modules/
worker/node_modules/
mobile/node_modules/
worker/.wrangler/
mobile/unpackage/
```

- [ ] **Step 4: Run existing tests**

Run:

```powershell
npm test
```

Expected: existing `tests/welink_clock_helpers.test.js` tests pass.

- [ ] **Step 5: Commit**

```powershell
git add package.json .gitignore tests/welink_clock_helpers.test.js
git commit -m "chore: add project test scripts"
```

---

### Task 2: Worker Schema And Types

**Files:**
- Create: `worker/package.json`
- Create: `worker/wrangler.toml`
- Create: `worker/migrations/0001_init.sql`
- Create: `worker/src/env.ts`
- Create: `worker/src/types.ts`
- Create: `worker/test/types.test.ts`

- [ ] **Step 1: Create Worker package**

Create `worker/package.json`:

```json
{
  "name": "auto-clock-in-worker",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "vitest run",
    "dev": "wrangler dev",
    "deploy": "wrangler deploy",
    "d1:migrate:local": "wrangler d1 migrations apply auto_clock_in --local",
    "d1:migrate:remote": "wrangler d1 migrations apply auto_clock_in --remote"
  },
  "dependencies": {},
  "devDependencies": {
    "@cloudflare/workers-types": "^4.20260501.0",
    "typescript": "^5.8.0",
    "vitest": "^3.1.0",
    "wrangler": "^4.0.0"
  }
}
```

- [ ] **Step 2: Configure Worker bindings**

Create `worker/wrangler.toml`:

```toml
name = "auto-clock-in-api"
main = "src/index.ts"
compatibility_date = "2026-05-21"

[[d1_databases]]
binding = "DB"
database_name = "auto_clock_in"
database_id = "00000000-0000-0000-0000-000000000001"

[[kv_namespaces]]
binding = "SCRIPT_KV"
id = "00000000000000000000000000000001"
```

- [ ] **Step 3: Create D1 migration**

Create `worker/migrations/0001_init.sql`:

```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE devices (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  report_key_hash TEXT NOT NULL,
  last_seen_at TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE clock_records (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  device_id TEXT,
  date TEXT NOT NULL,
  slot TEXT NOT NULL CHECK (slot IN ('morning', 'evening')),
  source TEXT NOT NULL CHECK (source IN ('autojs', 'manual')),
  status TEXT NOT NULL CHECK (status IN ('success', 'already_done', 'skipped_non_workday', 'failed')),
  occurred_at TEXT NOT NULL,
  reason TEXT,
  note TEXT,
  script_version TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, date, slot),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (device_id) REFERENCES devices(id)
);

CREATE TABLE execution_logs (
  id TEXT PRIMARY KEY,
  record_id TEXT NOT NULL,
  device_id TEXT,
  level TEXT NOT NULL CHECK (level IN ('info', 'warn', 'error')),
  step TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (record_id) REFERENCES clock_records(id),
  FOREIGN KEY (device_id) REFERENCES devices(id)
);

CREATE TABLE manual_adjustments (
  id TEXT PRIMARY KEY,
  record_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  old_status TEXT,
  new_status TEXT NOT NULL,
  note TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (record_id) REFERENCES clock_records(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE INDEX idx_clock_records_user_date ON clock_records(user_id, date);
CREATE INDEX idx_execution_logs_record ON execution_logs(record_id, created_at);
CREATE INDEX idx_devices_user_enabled ON devices(user_id, enabled);
```

- [ ] **Step 4: Create shared types**

Create `worker/src/types.ts`:

```ts
export type ClockSlot = "morning" | "evening";
export type ClockStatus = "success" | "already_done" | "skipped_non_workday" | "failed" | "pending";
export type PersistedClockStatus = Exclude<ClockStatus, "pending">;
export type ClockSource = "autojs" | "manual";
export type LogLevel = "info" | "warn" | "error";

export type ExecutionLogInput = {
  level: LogLevel;
  step: string;
  message: string;
  createdAt: string;
};

export type DeviceReportInput = {
  deviceId: string;
  date: string;
  slot: ClockSlot;
  status: PersistedClockStatus;
  occurredAt: string;
  reason?: string;
  scriptVersion?: string;
  logs: ExecutionLogInput[];
};

export type ManualRecordInput = {
  date: string;
  slot: ClockSlot;
  status: PersistedClockStatus;
  occurredAt: string;
  note: string;
};
```

- [ ] **Step 5: Create typed environment**

Create `worker/src/env.ts`:

```ts
export type Env = {
  DB: D1Database;
  SCRIPT_KV: KVNamespace;
  SESSION_SECRET: string;
};
```

- [ ] **Step 6: Add type tests**

Create `worker/test/types.test.ts`:

```ts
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
```

- [ ] **Step 7: Run Worker tests**

Run:

```powershell
npm --prefix worker install
npm --prefix worker test
```

Expected: both type contract tests pass.

- [ ] **Step 8: Commit**

```powershell
git add worker/package.json worker/wrangler.toml worker/migrations/0001_init.sql worker/src/env.ts worker/src/types.ts worker/test/types.test.ts
git commit -m "feat: add worker schema and api types"
```

---

### Task 3: Worker HTTP And Auth Foundation

**Files:**
- Create: `worker/src/http.ts`
- Create: `worker/src/password.ts`
- Create: `worker/src/auth.ts`
- Create: `worker/src/index.ts`
- Create: `worker/test/auth.test.ts`

- [ ] **Step 1: Add JSON helpers**

Create `worker/src/http.ts`:

```ts
export function json(data: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(data), {
    ...init,
    headers: { "content-type": "application/json; charset=utf-8", ...(init.headers || {}) }
  });
}

export function errorJson(status: number, message: string): Response {
  return json({ error: message }, { status });
}

export async function readJson<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new Error("invalid_json");
  }
}
```

- [ ] **Step 2: Add password helper**

Create `worker/src/password.ts`:

```ts
const encoder = new TextEncoder();

function toHex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return toHex(digest);
}

export async function verifySecret(rawSecret: string, expectedHash: string): Promise<boolean> {
  return (await sha256Hex(rawSecret)) === expectedHash;
}
```

- [ ] **Step 3: Add auth handler skeleton**

Create `worker/src/auth.ts`:

```ts
import type { Env } from "./env";
import { errorJson, json, readJson } from "./http";
import { sha256Hex, verifySecret } from "./password";

type LoginInput = { username: string; password: string };

export async function createSessionToken(userId: string, secret: string): Promise<string> {
  const issuedAt = Date.now();
  const signature = await sha256Hex(`${userId}.${issuedAt}.${secret}`);
  return `${userId}.${issuedAt}.${signature}`;
}

export async function requireUserId(request: Request, env: Env): Promise<string> {
  const auth = request.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const [userId, issuedAt, signature] = token.split(".");
  if (!userId || !issuedAt || !signature) throw new Error("unauthorized");
  const expected = await sha256Hex(`${userId}.${issuedAt}.${env.SESSION_SECRET}`);
  if (signature !== expected) throw new Error("unauthorized");
  return userId;
}

export async function handleLogin(request: Request, env: Env): Promise<Response> {
  const input = await readJson<LoginInput>(request);
  if (!input.username || !input.password) return errorJson(400, "username_and_password_required");

  const user = await env.DB.prepare("SELECT id, password_hash FROM users WHERE username = ?")
    .bind(input.username)
    .first<{ id: string; password_hash: string }>();

  if (!user || !(await verifySecret(input.password, user.password_hash))) {
    return errorJson(401, "invalid_credentials");
  }

  return json({ token: await createSessionToken(user.id, env.SESSION_SECRET) });
}

export async function handleMe(request: Request, env: Env): Promise<Response> {
  try {
    const userId = await requireUserId(request, env);
    return json({ id: userId });
  } catch {
    return errorJson(401, "unauthorized");
  }
}
```

- [ ] **Step 4: Add router entry point**

Create `worker/src/index.ts`:

```ts
import type { Env } from "./env";
import { handleLogin, handleMe } from "./auth";
import { errorJson, json } from "./http";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/health") {
      return json({ ok: true });
    }
    if (request.method === "POST" && url.pathname === "/auth/login") {
      return handleLogin(request, env);
    }
    if (request.method === "GET" && url.pathname === "/auth/me") {
      return handleMe(request, env);
    }

    return errorJson(404, "not_found");
  }
};
```

- [ ] **Step 5: Add auth tests**

Create `worker/test/auth.test.ts`:

```ts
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
```

- [ ] **Step 6: Run tests**

Run:

```powershell
npm --prefix worker test
```

Expected: auth helper tests pass.

- [ ] **Step 7: Commit**

```powershell
git add worker/src/http.ts worker/src/password.ts worker/src/auth.ts worker/src/index.ts worker/test/auth.test.ts
git commit -m "feat: add worker auth foundation"
```

---

### Task 4: Worker Records And Manual Correction API

**Files:**
- Create: `worker/src/records.ts`
- Modify: `worker/src/index.ts`
- Create: `worker/test/records.test.ts`

- [ ] **Step 1: Add record validation helpers**

Create `worker/src/records.ts`:

```ts
import type { Env } from "./env";
import { requireUserId } from "./auth";
import { errorJson, json, readJson } from "./http";
import type { ManualRecordInput, PersistedClockStatus } from "./types";

const VALID_STATUS = new Set<PersistedClockStatus>(["success", "already_done", "skipped_non_workday", "failed"]);

export function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function isValidManualRecordInput(input: ManualRecordInput): boolean {
  return (
    isIsoDate(input.date) &&
    (input.slot === "morning" || input.slot === "evening") &&
    VALID_STATUS.has(input.status) &&
    Boolean(input.occurredAt) &&
    Boolean(input.note && input.note.trim())
  );
}

function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

export async function handleToday(request: Request, env: Env): Promise<Response> {
  const userId = await requireUserId(request, env);
  const today = new URL(request.url).searchParams.get("date") || new Date().toISOString().slice(0, 10);
  const rows = await env.DB.prepare("SELECT * FROM clock_records WHERE user_id = ? AND date = ? ORDER BY slot")
    .bind(userId, today)
    .all();
  return json({ date: today, records: rows.results });
}

export async function handleRecords(request: Request, env: Env): Promise<Response> {
  const userId = await requireUserId(request, env);
  const url = new URL(request.url);
  const from = url.searchParams.get("from") || new Date().toISOString().slice(0, 10);
  const to = url.searchParams.get("to") || from;
  const rows = await env.DB.prepare("SELECT * FROM clock_records WHERE user_id = ? AND date >= ? AND date <= ? ORDER BY date DESC, slot")
    .bind(userId, from, to)
    .all();
  return json({ records: rows.results });
}

export async function handleManualRecord(request: Request, env: Env): Promise<Response> {
  const userId = await requireUserId(request, env);
  const input = await readJson<ManualRecordInput>(request);
  if (!isValidManualRecordInput(input)) return errorJson(400, "invalid_manual_record");

  const now = new Date().toISOString();
  const existing = await env.DB.prepare("SELECT id, status FROM clock_records WHERE user_id = ? AND date = ? AND slot = ?")
    .bind(userId, input.date, input.slot)
    .first<{ id: string; status: string }>();

  const recordId = existing?.id || newId("rec");
  await env.DB.prepare(`
    INSERT INTO clock_records (id, user_id, device_id, date, slot, source, status, occurred_at, reason, note, script_version, created_at, updated_at)
    VALUES (?, ?, NULL, ?, ?, 'manual', ?, ?, NULL, ?, NULL, ?, ?)
    ON CONFLICT(user_id, date, slot) DO UPDATE SET source = 'manual', status = excluded.status, occurred_at = excluded.occurred_at, note = excluded.note, updated_at = excluded.updated_at
  `).bind(recordId, userId, input.date, input.slot, input.status, input.occurredAt, input.note, now, now).run();

  await env.DB.prepare("INSERT INTO manual_adjustments (id, record_id, user_id, old_status, new_status, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(newId("adj"), recordId, userId, existing?.status || null, input.status, input.note, now)
    .run();

  return json({ id: recordId });
}
```

- [ ] **Step 2: Wire record routes**

Modify `worker/src/index.ts` to import and route:

```ts
import { handleManualRecord, handleRecords, handleToday } from "./records";
```

Add before the `404` branch:

```ts
if (request.method === "GET" && url.pathname === "/records/today") {
  return handleToday(request, env);
}
if (request.method === "GET" && url.pathname === "/records") {
  return handleRecords(request, env);
}
if (request.method === "POST" && url.pathname === "/records/manual") {
  return handleManualRecord(request, env);
}
```

- [ ] **Step 3: Add validation tests**

Create `worker/test/records.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { isIsoDate, isValidManualRecordInput } from "../src/records";

describe("record validation", () => {
  it("validates ISO dates", () => {
    expect(isIsoDate("2026-05-21")).toBe(true);
    expect(isIsoDate("2026/05/21")).toBe(false);
  });

  it("accepts a complete manual record", () => {
    expect(isValidManualRecordInput({
      date: "2026-05-21",
      slot: "morning",
      status: "success",
      occurredAt: "2026-05-21T08:57:00+08:00",
      note: "已手动确认"
    })).toBe(true);
  });

  it("rejects empty manual notes", () => {
    expect(isValidManualRecordInput({
      date: "2026-05-21",
      slot: "morning",
      status: "success",
      occurredAt: "2026-05-21T08:57:00+08:00",
      note: ""
    })).toBe(false);
  });
});
```

- [ ] **Step 4: Run tests**

Run:

```powershell
npm --prefix worker test
```

Expected: record validation tests pass.

- [ ] **Step 5: Commit**

```powershell
git add worker/src/records.ts worker/src/index.ts worker/test/records.test.ts
git commit -m "feat: add record query and manual correction api"
```

---

### Task 5: Worker Device Report And Retry Batch API

**Files:**
- Create: `worker/src/device-auth.ts`
- Create: `worker/src/reports.ts`
- Modify: `worker/src/index.ts`
- Create: `worker/test/reports.test.ts`

- [ ] **Step 1: Add device auth helper**

Create `worker/src/device-auth.ts`:

```ts
import type { Env } from "./env";
import { verifySecret } from "./password";

export async function requireDevice(request: Request, env: Env): Promise<{ id: string; userId: string }> {
  const deviceId = request.headers.get("x-device-id") || "";
  const reportKey = request.headers.get("x-report-key") || "";
  if (!deviceId || !reportKey) throw new Error("device_unauthorized");

  const device = await env.DB.prepare("SELECT id, user_id, report_key_hash, enabled FROM devices WHERE id = ?")
    .bind(deviceId)
    .first<{ id: string; user_id: string; report_key_hash: string; enabled: number }>();

  if (!device || device.enabled !== 1 || !(await verifySecret(reportKey, device.report_key_hash))) {
    throw new Error("device_unauthorized");
  }

  await env.DB.prepare("UPDATE devices SET last_seen_at = ?, updated_at = ? WHERE id = ?")
    .bind(new Date().toISOString(), new Date().toISOString(), device.id)
    .run();

  return { id: device.id, userId: device.user_id };
}
```

- [ ] **Step 2: Add report handlers**

Create `worker/src/reports.ts`:

```ts
import type { Env } from "./env";
import { requireDevice } from "./device-auth";
import { errorJson, json, readJson } from "./http";
import type { DeviceReportInput, PersistedClockStatus } from "./types";

const VALID_STATUS = new Set<PersistedClockStatus>(["success", "already_done", "skipped_non_workday", "failed"]);

function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

export function isValidDeviceReportInput(input: DeviceReportInput): boolean {
  return (
    Boolean(input.deviceId) &&
    /^\d{4}-\d{2}-\d{2}$/.test(input.date) &&
    (input.slot === "morning" || input.slot === "evening") &&
    VALID_STATUS.has(input.status) &&
    Boolean(input.occurredAt) &&
    Array.isArray(input.logs)
  );
}

export async function saveDeviceReport(env: Env, userId: string, input: DeviceReportInput): Promise<string> {
  const now = new Date().toISOString();
  const recordId = newId("rec");
  await env.DB.prepare(`
    INSERT INTO clock_records (id, user_id, device_id, date, slot, source, status, occurred_at, reason, note, script_version, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'autojs', ?, ?, ?, NULL, ?, ?, ?)
    ON CONFLICT(user_id, date, slot) DO UPDATE SET device_id = excluded.device_id, source = 'autojs', status = excluded.status, occurred_at = excluded.occurred_at, reason = excluded.reason, script_version = excluded.script_version, updated_at = excluded.updated_at
  `).bind(recordId, userId, input.deviceId, input.date, input.slot, input.status, input.occurredAt, input.reason || null, input.scriptVersion || null, now, now).run();

  const row = await env.DB.prepare("SELECT id FROM clock_records WHERE user_id = ? AND date = ? AND slot = ?")
    .bind(userId, input.date, input.slot)
    .first<{ id: string }>();
  const persistedRecordId = row?.id || recordId;

  for (const log of input.logs) {
    await env.DB.prepare("INSERT INTO execution_logs (id, record_id, device_id, level, step, message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(newId("log"), persistedRecordId, input.deviceId, log.level, log.step, log.message, log.createdAt)
      .run();
  }

  return persistedRecordId;
}

export async function handleDeviceReport(request: Request, env: Env): Promise<Response> {
  let device;
  try {
    device = await requireDevice(request, env);
  } catch {
    return errorJson(401, "device_unauthorized");
  }

  const input = await readJson<DeviceReportInput>(request);
  if (!isValidDeviceReportInput(input) || input.deviceId !== device.id) return errorJson(400, "invalid_report");

  const id = await saveDeviceReport(env, device.userId, input);
  return json({ id });
}

export async function handleRetryBatch(request: Request, env: Env): Promise<Response> {
  let device;
  try {
    device = await requireDevice(request, env);
  } catch {
    return errorJson(401, "device_unauthorized");
  }

  const input = await readJson<{ reports: DeviceReportInput[] }>(request);
  if (!Array.isArray(input.reports)) return errorJson(400, "invalid_batch");

  const ids: string[] = [];
  for (const report of input.reports) {
    if (!isValidDeviceReportInput(report) || report.deviceId !== device.id) return errorJson(400, "invalid_report");
    ids.push(await saveDeviceReport(env, device.userId, report));
  }

  return json({ ids });
}
```

- [ ] **Step 3: Wire report routes**

Modify `worker/src/index.ts` to import and route:

```ts
import { handleDeviceReport, handleRetryBatch } from "./reports";
```

Add before the `404` branch:

```ts
if (request.method === "POST" && url.pathname === "/devices/report") {
  return handleDeviceReport(request, env);
}
if (request.method === "POST" && url.pathname === "/devices/retry-batch") {
  return handleRetryBatch(request, env);
}
```

- [ ] **Step 4: Add report validation tests**

Create `worker/test/reports.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { isValidDeviceReportInput } from "../src/reports";

describe("device report validation", () => {
  it("accepts a valid AutoJs6 report", () => {
    expect(isValidDeviceReportInput({
      deviceId: "phone-main",
      date: "2026-05-21",
      slot: "morning",
      status: "already_done",
      occurredAt: "2026-05-21T08:57:00+08:00",
      reason: "页面显示更新打卡时间",
      scriptVersion: "v1",
      logs: [{ level: "info", step: "attendance_page", message: "already done", createdAt: "2026-05-21T08:57:00+08:00" }]
    })).toBe(true);
  });

  it("rejects pending as a persisted report status", () => {
    expect(isValidDeviceReportInput({
      deviceId: "phone-main",
      date: "2026-05-21",
      slot: "morning",
      status: "pending" as never,
      occurredAt: "2026-05-21T08:57:00+08:00",
      logs: []
    })).toBe(false);
  });
});
```

- [ ] **Step 5: Run tests**

Run:

```powershell
npm --prefix worker test
```

Expected: report validation tests pass.

- [ ] **Step 6: Commit**

```powershell
git add worker/src/device-auth.ts worker/src/reports.ts worker/src/index.ts worker/test/reports.test.ts
git commit -m "feat: add device report api"
```

---

### Task 6: Worker Script Distribution API

**Files:**
- Create: `worker/src/scripts.ts`
- Modify: `worker/src/index.ts`
- Create: `worker/test/scripts.test.ts`

- [ ] **Step 1: Add script helpers and handlers**

Create `worker/src/scripts.ts`:

```ts
import type { Env } from "./env";
import { requireDevice } from "./device-auth";
import { errorJson, json } from "./http";

export function validateWelinkClockScript(content: string): boolean {
  return (
    content.includes('const WELINK_PACKAGE = "com.huawei.welink"') &&
    content.includes("function main()")
  );
}

export async function handleLatestScript(request: Request, env: Env): Promise<Response> {
  try {
    await requireDevice(request, env);
  } catch {
    return errorJson(401, "device_unauthorized");
  }

  const version = await env.SCRIPT_KV.get("script:welink_clock:latest");
  if (!version) return errorJson(404, "script_version_not_found");

  const content = await env.SCRIPT_KV.get(`script:welink_clock:${version}`);
  if (!content || !validateWelinkClockScript(content)) return errorJson(404, "script_content_not_found");

  return json({ name: "welink_clock.js", version, content });
}

export async function handleScriptByVersion(request: Request, env: Env, version: string): Promise<Response> {
  try {
    await requireDevice(request, env);
  } catch {
    return errorJson(401, "device_unauthorized");
  }

  const content = await env.SCRIPT_KV.get(`script:welink_clock:${version}`);
  if (!content || !validateWelinkClockScript(content)) return errorJson(404, "script_content_not_found");

  return json({ name: "welink_clock.js", version, content });
}
```

- [ ] **Step 2: Wire script routes**

Modify `worker/src/index.ts` to import and route:

```ts
import { handleLatestScript, handleScriptByVersion } from "./scripts";
```

Add before the `404` branch:

```ts
if (request.method === "GET" && url.pathname === "/scripts/welink/latest") {
  return handleLatestScript(request, env);
}
const scriptVersionMatch = url.pathname.match(/^\/scripts\/welink\/([^/]+)$/);
if (request.method === "GET" && scriptVersionMatch) {
  return handleScriptByVersion(request, env, scriptVersionMatch[1]);
}
```

- [ ] **Step 3: Add validation tests**

Create `worker/test/scripts.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { validateWelinkClockScript } from "../src/scripts";

describe("script validation", () => {
  it("accepts the main WeLink script marker", () => {
    expect(validateWelinkClockScript('const WELINK_PACKAGE = "com.huawei.welink"; function main() {}')).toBe(true);
  });

  it("rejects html error pages", () => {
    expect(validateWelinkClockScript("<html>not found</html>")).toBe(false);
  });
});
```

- [ ] **Step 4: Run tests**

Run:

```powershell
npm --prefix worker test
```

Expected: script validation tests pass.

- [ ] **Step 5: Commit**

```powershell
git add worker/src/scripts.ts worker/src/index.ts worker/test/scripts.test.ts
git commit -m "feat: add worker script distribution"
```

---

### Task 7: AutoJs6 Worker Sync, Reporting, And Retry Queue

**Files:**
- Modify: `scripts/sync_and_run_welink_clock.js`
- Modify: `scripts/welink_clock.js`
- Modify: `tests/welink_clock_helpers.test.js`

- [ ] **Step 1: Add failing source tests for Worker integration**

Append tests to `tests/welink_clock_helpers.test.js`:

```js
test("sync runner downloads latest script from worker api", () => {
  const syncPath = path.join(__dirname, "..", "scripts", "sync_and_run_welink_clock.js");
  const source = fs.readFileSync(syncPath, "utf8");

  assert.match(source, /WORKER_BASE_URL/);
  assert.match(source, /DEVICE_ID/);
  assert.match(source, /REPORT_KEY/);
  assert.match(source, /\/scripts\/welink\/latest/);
  assert.match(source, /response\.body\.json\(\)/);
});

test("main script records execution logs and reports to worker", () => {
  const source = fs.readFileSync(scriptPath, "utf8");

  assert.match(source, /function addExecutionLog\(/);
  assert.match(source, /function buildReportPayload\(/);
  assert.match(source, /function reportClockResult\(/);
  assert.match(source, /\/devices\/report/);
});

test("main script queues failed reports for retry", () => {
  const source = fs.readFileSync(scriptPath, "utf8");

  assert.match(source, /REPORT_QUEUE_FILE/);
  assert.match(source, /function enqueueFailedReport\(/);
  assert.match(source, /function flushReportQueue\(/);
  assert.match(source, /\/devices\/retry-batch/);
});
```

- [ ] **Step 2: Run tests to verify failure**

Run:

```powershell
npm test
```

Expected: the three new tests fail because the scripts do not yet contain Worker reporting markers.

- [ ] **Step 3: Update sync runner constants and latest-script download**

In `scripts/sync_and_run_welink_clock.js`, replace the static server constants and `downloadMainScript` body with this Worker API shape:

```js
const WORKER_BASE_URL = "http://127.0.0.1:8787";
const DEVICE_ID = "phone-main";
const REPORT_KEY = "dev-report-key-2026-05-21";
const LOCAL_DIR = "/sdcard/auto-clock-in/scripts";
const MAIN_SCRIPT = "welink_clock.js";

function workerUrl(path) {
  return WORKER_BASE_URL.replace(/\/+$/, "") + path;
}

function getDeviceHeaders() {
  return {
    "x-device-id": DEVICE_ID,
    "x-report-key": REPORT_KEY
  };
}

function downloadMainScript() {
  let url = workerUrl("/scripts/welink/latest");
  let localPath = joinPath(LOCAL_DIR, MAIN_SCRIPT);

  logStep("Download latest script from Worker");
  let response = http.get(url, { headers: getDeviceHeaders() });
  if (!response || response.statusCode < 200 || response.statusCode >= 300) {
    throw new Error("Download failed: " + url);
  }

  let payload = response.body.json();
  if (!payload || payload.name !== MAIN_SCRIPT || !payload.content || !validateMainScriptContent(payload.content)) {
    throw new Error("Worker returned invalid clock script");
  }

  files.write(localPath, payload.content);
  logStep("Updated " + payload.name + " " + payload.version);
  return localPath;
}
```

- [ ] **Step 4: Add report queue helpers to main script**

In `scripts/welink_clock.js`, add constants near the top:

```js
const WORKER_BASE_URL = "http://127.0.0.1:8787";
const DEVICE_ID = "phone-main";
const REPORT_KEY = "dev-report-key-2026-05-21";
const REPORT_QUEUE_FILE = "/sdcard/auto-clock-in/report-queue.json";
const SCRIPT_VERSION = "local-dev";

let executionLogs = [];
let runStatus = "failed";
let runReason = "";
```

Add helper functions after `logStep`:

```js
function addExecutionLog(level, step, message) {
  executionLogs.push({
    level: level,
    step: step,
    message: message,
    createdAt: new Date().toISOString()
  });
}

function workerUrl(path) {
  return WORKER_BASE_URL.replace(/\/+$/, "") + path;
}

function getDeviceHeaders() {
  return {
    "x-device-id": DEVICE_ID,
    "x-report-key": REPORT_KEY,
    "content-type": "application/json"
  };
}

function inferClockSlot(date) {
  return date.getHours() < 12 ? "morning" : "evening";
}

function buildReportPayload(status, reason) {
  let now = new Date();
  return {
    deviceId: DEVICE_ID,
    date: formatDate(now),
    slot: inferClockSlot(now),
    status: status,
    occurredAt: now.toISOString(),
    reason: reason || "",
    scriptVersion: SCRIPT_VERSION,
    logs: executionLogs
  };
}

function readReportQueue() {
  if (!files.exists(REPORT_QUEUE_FILE)) {
    return [];
  }
  try {
    return JSON.parse(files.read(REPORT_QUEUE_FILE)) || [];
  } catch (error) {
    console.error(error);
    return [];
  }
}

function writeReportQueue(queue) {
  files.ensureDir(REPORT_QUEUE_FILE);
  files.write(REPORT_QUEUE_FILE, JSON.stringify(queue));
}

function enqueueFailedReport(payload) {
  let queue = readReportQueue();
  queue.push(payload);
  writeReportQueue(queue);
}

function flushReportQueue() {
  let queue = readReportQueue();
  if (queue.length === 0) {
    return;
  }

  let response = http.postJson(workerUrl("/devices/retry-batch"), { reports: queue }, { headers: getDeviceHeaders() });
  if (response && response.statusCode >= 200 && response.statusCode < 300) {
    writeReportQueue([]);
    logStep("Retry queue flushed");
  }
}

function reportClockResult(status, reason) {
  let payload = buildReportPayload(status, reason);
  try {
    let response = http.postJson(workerUrl("/devices/report"), payload, { headers: getDeviceHeaders() });
    if (!response || response.statusCode < 200 || response.statusCode >= 300) {
      throw new Error("Report failed");
    }
  } catch (error) {
    console.error(error);
    enqueueFailedReport(payload);
  }
}
```

- [ ] **Step 5: Set run statuses in the existing flow**

Update key outcomes in `scripts/welink_clock.js`:

```js
function shouldSkipToday() {
  try {
    let status = fetchHolidayStatus(new Date());
    if (status.isWorkday !== true || status.isHoliday === true) {
      runStatus = "skipped_non_workday";
      runReason = "Non-workday";
      logStep("Non-workday, skip clock in");
      return true;
    }

    logStep("Workday confirmed");
    return false;
  } catch (error) {
    console.error(error);
    runStatus = "skipped_non_workday";
    runReason = "Workday check failed";
    logStep("Workday check failed, skip today");
    return true;
  }
}
```

In `clockInIfNeeded`, set:

```js
if (text("更新打卡时间").exists()) {
  runStatus = "already_done";
  runReason = "Already clocked in";
  logStep("Already clocked in, skip");
  return;
}
```

After clicking and detecting result, set:

```js
runStatus = "success";
runReason = "Clock button clicked";
```

When the clock button is not found, set:

```js
runStatus = "failed";
runReason = "Clock button not found";
```

- [ ] **Step 6: Flush and report around main execution**

At the start of the outer `try`, before retrying `main()`, call:

```js
flushReportQueue();
```

After the retry loop completes successfully, call:

```js
reportClockResult(runStatus, runReason);
```

In the final `catch`, call:

```js
runStatus = "failed";
runReason = String((error && error.message) || error || "Clock in failed");
reportClockResult(runStatus, runReason);
```

- [ ] **Step 7: Record logs from `logStep`**

Update `logStep`:

```js
function logStep(message) {
  console.log(new Date().toLocaleString() + " | " + message);
  addExecutionLog("info", "autojs", message);
  toast(message);
}
```

- [ ] **Step 8: Run tests**

Run:

```powershell
npm test
```

Expected: all static AutoJs6 tests pass.

- [ ] **Step 9: Commit**

```powershell
git add scripts/sync_and_run_welink_clock.js scripts/welink_clock.js tests/welink_clock_helpers.test.js
git commit -m "feat: report autojs clock results to worker"
```

---

### Task 8: uni-app Android Scaffold And API Client

**Files:**
- Create: `mobile/package.json`
- Create: `mobile/pages.json`
- Create: `mobile/manifest.json`
- Create: `mobile/App.vue`
- Create: `mobile/main.ts`
- Create: `mobile/utils/session.ts`
- Create: `mobile/utils/api.ts`

- [ ] **Step 1: Create mobile package**

Create `mobile/package.json`:

```json
{
  "name": "auto-clock-in-mobile",
  "private": true,
  "scripts": {
    "dev:h5": "uni -p h5",
    "build:h5": "uni build -p h5"
  },
  "dependencies": {
    "@dcloudio/uni-app": "^3.0.0",
    "@dcloudio/uni-components": "^3.0.0",
    "@dcloudio/uni-h5": "^3.0.0",
    "vue": "^3.4.0"
  },
  "devDependencies": {
    "@dcloudio/vite-plugin-uni": "^3.0.0",
    "typescript": "^5.8.0",
    "vite": "^6.0.0"
  }
}
```

- [ ] **Step 2: Create page routes**

Create `mobile/pages.json`:

```json
{
  "pages": [
    { "path": "pages/login/login", "style": { "navigationBarTitleText": "登录" } },
    { "path": "pages/index/index", "style": { "navigationBarTitleText": "今日打卡" } },
    { "path": "pages/records/index", "style": { "navigationBarTitleText": "打卡记录" } },
    { "path": "pages/records/detail", "style": { "navigationBarTitleText": "执行详情" } },
    { "path": "pages/manual/edit", "style": { "navigationBarTitleText": "手动补录" } }
  ],
  "globalStyle": {
    "navigationBarTextStyle": "black",
    "navigationBarTitleText": "打卡记录",
    "navigationBarBackgroundColor": "#ffffff",
    "backgroundColor": "#f6f7f9"
  }
}
```

- [ ] **Step 3: Create manifest**

Create `mobile/manifest.json`:

```json
{
  "name": "打卡记录",
  "appid": "__UNI__AUTO_CLOCK_IN",
  "description": "WeLink 自动打卡记录查看工具",
  "versionName": "1.0.0",
  "versionCode": "100",
  "app-plus": {
    "distribute": {
      "android": {
        "permissions": [
          "<uses-permission android:name=\"android.permission.INTERNET\"/>"
        ]
      }
    }
  }
}
```

- [ ] **Step 4: Create app shell**

Create `mobile/App.vue`:

```vue
<script setup lang="ts">
</script>

<style>
page {
  background: #f6f7f9;
  color: #1f2933;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}
</style>
```

Create `mobile/main.ts`:

```ts
import { createSSRApp } from "vue";
import App from "./App.vue";

export function createApp() {
  const app = createSSRApp(App);
  return { app };
}
```

- [ ] **Step 5: Add session helpers**

Create `mobile/utils/session.ts`:

```ts
const TOKEN_KEY = "auto_clock_in_token";

export function getToken(): string {
  return uni.getStorageSync(TOKEN_KEY) || "";
}

export function setToken(token: string): void {
  uni.setStorageSync(TOKEN_KEY, token);
}

export function clearToken(): void {
  uni.removeStorageSync(TOKEN_KEY);
}
```

- [ ] **Step 6: Add API client**

Create `mobile/utils/api.ts`:

```ts
import { getToken, setToken } from "./session";

const API_BASE_URL = "http://127.0.0.1:8787";

type ApiOptions = {
  method?: "GET" | "POST";
  data?: unknown;
};

export async function apiRequest<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const token = getToken();
  const [error, response] = await uni.request({
    url: API_BASE_URL.replace(/\/+$/, "") + path,
    method: options.method || "GET",
    data: options.data,
    header: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {})
    }
  });

  if (error) throw error;
  const result = response as UniApp.RequestSuccessCallbackResult;
  if (result.statusCode < 200 || result.statusCode >= 300) {
    throw new Error(`HTTP ${result.statusCode}`);
  }
  return result.data as T;
}

export async function login(username: string, password: string): Promise<void> {
  const result = await apiRequest<{ token: string }>("/auth/login", {
    method: "POST",
    data: { username, password }
  });
  setToken(result.token);
}
```

- [ ] **Step 7: Install and build H5 as compile check**

Run:

```powershell
npm --prefix mobile install
npm --prefix mobile run build:h5
```

Expected: uni-app H5 build succeeds. Android packaging is done through HBuilderX or the chosen uni-app Android build pipeline after source compile passes.

- [ ] **Step 8: Commit**

```powershell
git add mobile/package.json mobile/pages.json mobile/manifest.json mobile/App.vue mobile/main.ts mobile/utils/session.ts mobile/utils/api.ts
git commit -m "feat: scaffold uni-app mobile client"
```

---

### Task 9: uni-app Pages

**Files:**
- Create: `mobile/pages/login/login.vue`
- Create: `mobile/pages/index/index.vue`
- Create: `mobile/pages/records/index.vue`
- Create: `mobile/pages/records/detail.vue`
- Create: `mobile/pages/manual/edit.vue`

- [ ] **Step 1: Create login page**

Create `mobile/pages/login/login.vue`:

```vue
<script setup lang="ts">
import { ref } from "vue";
import { login } from "../../utils/api";

const username = ref("");
const password = ref("");
const loading = ref(false);

async function submit() {
  if (!username.value || !password.value) {
    uni.showToast({ title: "请输入账号和密码", icon: "none" });
    return;
  }
  loading.value = true;
  try {
    await login(username.value, password.value);
    uni.redirectTo({ url: "/pages/index/index" });
  } catch {
    uni.showToast({ title: "登录失败", icon: "none" });
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <view class="page">
    <text class="title">打卡记录</text>
    <input v-model="username" class="input" placeholder="账号" />
    <input v-model="password" class="input" password placeholder="密码" />
    <button :loading="loading" class="primary" @click="submit">登录</button>
  </view>
</template>

<style scoped>
.page { padding: 48rpx 32rpx; }
.title { display: block; font-size: 44rpx; font-weight: 700; margin-bottom: 48rpx; }
.input { height: 88rpx; background: #fff; border: 1px solid #d8dee6; border-radius: 8rpx; padding: 0 24rpx; margin-bottom: 24rpx; }
.primary { background: #1f6feb; color: #fff; border-radius: 8rpx; }
</style>
```

- [ ] **Step 2: Create today page**

Create `mobile/pages/index/index.vue`:

```vue
<script setup lang="ts">
import { onShow } from "@dcloudio/uni-app";
import { ref } from "vue";
import { apiRequest } from "../../utils/api";

type TodayRecord = { slot: "morning" | "evening"; status: string; occurred_at?: string; reason?: string };

const records = ref<TodayRecord[]>([]);
const loading = ref(false);

function statusFor(slot: "morning" | "evening") {
  return records.value.find((record) => record.slot === slot)?.status || "pending";
}

async function loadToday() {
  loading.value = true;
  try {
    const result = await apiRequest<{ records: TodayRecord[] }>("/records/today");
    records.value = result.records;
  } catch {
    uni.showToast({ title: "加载失败", icon: "none" });
  } finally {
    loading.value = false;
  }
}

onShow(loadToday);
</script>

<template>
  <view class="page">
    <view class="status-card">
      <text class="label">早卡</text>
      <text class="status">{{ statusFor("morning") }}</text>
    </view>
    <view class="status-card">
      <text class="label">晚卡</text>
      <text class="status">{{ statusFor("evening") }}</text>
    </view>
    <button class="secondary" @click="uni.navigateTo({ url: '/pages/records/index' })">历史记录</button>
    <button class="secondary" @click="uni.navigateTo({ url: '/pages/manual/edit' })">手动补录</button>
  </view>
</template>

<style scoped>
.page { padding: 24rpx; }
.status-card { background: #fff; border: 1px solid #d8dee6; border-radius: 8rpx; padding: 28rpx; margin-bottom: 24rpx; }
.label { display: block; color: #697586; font-size: 26rpx; margin-bottom: 12rpx; }
.status { font-size: 40rpx; font-weight: 700; }
.secondary { margin-top: 16rpx; border-radius: 8rpx; }
</style>
```

- [ ] **Step 3: Create records list page**

Create `mobile/pages/records/index.vue`:

```vue
<script setup lang="ts">
import { onShow } from "@dcloudio/uni-app";
import { ref } from "vue";
import { apiRequest } from "../../utils/api";

type RecordRow = { id: string; date: string; slot: string; status: string; occurred_at: string };
const records = ref<RecordRow[]>([]);

async function loadRecords() {
  const today = new Date().toISOString().slice(0, 10);
  const result = await apiRequest<{ records: RecordRow[] }>(`/records?from=${today}&to=${today}`);
  records.value = result.records;
}

onShow(loadRecords);
</script>

<template>
  <view class="page">
    <view v-for="record in records" :key="record.id" class="row" @click="uni.navigateTo({ url: '/pages/records/detail?id=' + record.id })">
      <text>{{ record.date }} {{ record.slot }}</text>
      <text class="status">{{ record.status }}</text>
    </view>
  </view>
</template>

<style scoped>
.page { padding: 24rpx; }
.row { display: flex; justify-content: space-between; background: #fff; border: 1px solid #d8dee6; border-radius: 8rpx; padding: 24rpx; margin-bottom: 16rpx; }
.status { font-weight: 700; }
</style>
```

- [ ] **Step 4: Create detail page**

Create `mobile/pages/records/detail.vue`:

```vue
<script setup lang="ts">
import { onLoad } from "@dcloudio/uni-app";
import { ref } from "vue";
import { apiRequest } from "../../utils/api";

type Detail = { record: { status: string; reason?: string; script_version?: string }; logs: { id: string; level: string; step: string; message: string; created_at: string }[] };
const detail = ref<Detail | null>(null);

onLoad(async (query) => {
  const id = String(query.id || "");
  detail.value = await apiRequest<Detail>(`/records/${id}`);
});
</script>

<template>
  <view class="page" v-if="detail">
    <view class="summary">
      <text>状态：{{ detail.record.status }}</text>
      <text>原因：{{ detail.record.reason || "-" }}</text>
      <text>脚本：{{ detail.record.script_version || "-" }}</text>
    </view>
    <view v-for="log in detail.logs" :key="log.id" class="log">
      <text>{{ log.created_at }} {{ log.level }}</text>
      <text>{{ log.step }} - {{ log.message }}</text>
    </view>
  </view>
</template>

<style scoped>
.page { padding: 24rpx; }
.summary, .log { background: #fff; border: 1px solid #d8dee6; border-radius: 8rpx; padding: 24rpx; margin-bottom: 16rpx; }
.summary text, .log text { display: block; margin-bottom: 8rpx; }
</style>
```

- [ ] **Step 5: Add missing detail API route before testing UI**

Add this handler to `worker/src/records.ts`:

```ts
export async function handleRecordDetail(request: Request, env: Env, recordId: string): Promise<Response> {
  const userId = await requireUserId(request, env);
  const record = await env.DB.prepare("SELECT * FROM clock_records WHERE id = ? AND user_id = ?")
    .bind(recordId, userId)
    .first();

  if (!record) return errorJson(404, "record_not_found");

  const logs = await env.DB.prepare("SELECT * FROM execution_logs WHERE record_id = ? ORDER BY created_at ASC")
    .bind(recordId)
    .all();

  return json({ record, logs: logs.results });
}
```

Modify the import in `worker/src/index.ts`:

```ts
import { handleManualRecord, handleRecordDetail, handleRecords, handleToday } from "./records";
```

Add this route before the `404` branch:

```ts
const recordDetailMatch = url.pathname.match(/^\/records\/([^/]+)$/);
if (request.method === "GET" && recordDetailMatch) {
  return handleRecordDetail(request, env, recordDetailMatch[1]);
}
```

- [ ] **Step 6: Create manual correction page**

Create `mobile/pages/manual/edit.vue`:

```vue
<script setup lang="ts">
import { ref } from "vue";
import { apiRequest } from "../../utils/api";

const date = ref(new Date().toISOString().slice(0, 10));
const slot = ref<"morning" | "evening">("morning");
const status = ref("success");
const note = ref("");

async function save() {
  if (!note.value.trim()) {
    uni.showToast({ title: "请输入备注", icon: "none" });
    return;
  }
  await apiRequest("/records/manual", {
    method: "POST",
    data: {
      date: date.value,
      slot: slot.value,
      status: status.value,
      occurredAt: new Date().toISOString(),
      note: note.value
    }
  });
  uni.showToast({ title: "已保存" });
  uni.navigateBack();
}
</script>

<template>
  <view class="page">
    <input v-model="date" class="input" />
    <picker :range="['morning', 'evening']" @change="slot = Number($event.detail.value) === 0 ? 'morning' : 'evening'">
      <view class="input">{{ slot }}</view>
    </picker>
    <picker :range="['success', 'already_done', 'skipped_non_workday', 'failed']" @change="status = ['success', 'already_done', 'skipped_non_workday', 'failed'][Number($event.detail.value)]">
      <view class="input">{{ status }}</view>
    </picker>
    <textarea v-model="note" class="textarea" placeholder="备注" />
    <button class="primary" @click="save">保存</button>
  </view>
</template>

<style scoped>
.page { padding: 24rpx; }
.input, .textarea { background: #fff; border: 1px solid #d8dee6; border-radius: 8rpx; padding: 20rpx; margin-bottom: 20rpx; }
.textarea { min-height: 160rpx; }
.primary { background: #1f6feb; color: #fff; border-radius: 8rpx; }
</style>
```

- [ ] **Step 7: Build client**

Run:

```powershell
npm --prefix mobile run build:h5
```

Expected: H5 compile succeeds before Android packaging.

- [ ] **Step 8: Commit**

```powershell
git add mobile/pages/login/login.vue mobile/pages/index/index.vue mobile/pages/records/index.vue mobile/pages/records/detail.vue mobile/pages/manual/edit.vue worker/src/records.ts worker/src/index.ts
git commit -m "feat: add mobile clock record pages"
```

---

### Task 10: Integration Data Seeding And Deployment Notes

**Files:**
- Create: `worker/scripts/seed-local-user.mjs`
- Modify: `docs/user-guide.md`
- Modify: `docs/development-tasks.md`

- [ ] **Step 1: Add seed script**

Create `worker/scripts/seed-local-user.mjs`:

```js
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

const userId = "user_main";
const deviceId = "phone-main";
const username = "admin";
const password = "dev-admin-password-2026-05-21";
const reportKey = "dev-report-key-2026-05-21";
const now = new Date().toISOString();

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

const sql = `
INSERT OR REPLACE INTO users (id, username, password_hash, created_at, updated_at)
VALUES ('${userId}', '${username}', '${sha256(password)}', '${now}', '${now}');

INSERT OR REPLACE INTO devices (id, user_id, name, report_key_hash, last_seen_at, enabled, created_at, updated_at)
VALUES ('${deviceId}', '${userId}', 'Main Android Phone', '${sha256(reportKey)}', NULL, 1, '${now}', '${now}');
`;

execFileSync("npx", ["wrangler", "d1", "execute", "auto_clock_in", "--local", "--command", sql], {
  cwd: new URL("..", import.meta.url),
  stdio: "inherit",
  shell: true
});

console.log(JSON.stringify({ username, password, deviceId, reportKey }, null, 2));
```

- [ ] **Step 2: Add guide section**

Append to `docs/user-guide.md`:

```markdown
## Cloudflare Worker 记录后台

第一版后台位于 `worker/`。本地初始化顺序：

```powershell
npm --prefix worker install
npm --prefix worker run d1:migrate:local
node worker/scripts/seed-local-user.mjs
npm --prefix worker run dev
```

AutoJs6 中的 `WORKER_BASE_URL`、`DEVICE_ID`、`REPORT_KEY` 需要与 Worker 地址和种子脚本输出保持一致。

uni-app Android 源码位于 `mobile/`。先运行：

```powershell
npm --prefix mobile install
npm --prefix mobile run build:h5
```

H5 编译通过后，再使用 HBuilderX 或既定 uni-app Android 打包流程生成安装包。
```

- [ ] **Step 3: Add development task tracking**

Append a new section to `docs/development-tasks.md`:

```markdown
## 阶段 8：打卡记录后台与 uni-app App（待开发）

- [ ] 创建 Cloudflare Worker 项目结构。
- [ ] 创建 D1 数据库迁移。
- [ ] 创建 KV 脚本分发接口。
- [ ] 实现 App 账号密码登录。
- [ ] 实现 AutoJs6 设备密钥鉴权。
- [ ] 实现 AutoJs6 上报执行结果。
- [ ] 实现 AutoJs6 本地失败队列和补传。
- [ ] 实现 uni-app Android 登录页。
- [ ] 实现今日状态页。
- [ ] 实现历史记录页。
- [ ] 实现执行日志详情页。
- [ ] 实现手动补录页。
- [ ] 完成手机端联调。
```

- [ ] **Step 4: Run verification**

Run:

```powershell
npm test
npm --prefix worker test
npm --prefix mobile run build:h5
```

Expected: repo tests, Worker tests, and mobile compile all pass.

- [ ] **Step 5: Commit**

```powershell
git add worker/scripts/seed-local-user.mjs docs/user-guide.md docs/development-tasks.md
git commit -m "docs: add record backend setup guide"
```

---

### Task 11: End-To-End Manual Acceptance

**Files:**
- Modify: `docs/diagnostic-results.md`

- [ ] **Step 1: Deploy or run Worker locally**

Run local Worker:

```powershell
npm --prefix worker run dev
```

Expected: `/health` returns:

```json
{ "ok": true }
```

- [ ] **Step 2: Seed local credentials**

Run:

```powershell
node worker/scripts/seed-local-user.mjs
```

Expected: command prints `username`, `password`, `deviceId`, and `reportKey`.

- [ ] **Step 3: Upload script content to KV**

For local testing, run these commands from `worker/`:

```powershell
npx wrangler kv key put --binding=SCRIPT_KV --local script:welink_clock:latest v1
npx wrangler kv key put --binding=SCRIPT_KV --local script:welink_clock:v1 --path ..\scripts\welink_clock.js
```

- [ ] **Step 4: Verify script download from AutoJs6 sync runner**

Run `scripts/sync_and_run_welink_clock.js` in AutoJs6 with the local or deployed Worker URL.

Expected:

```text
Download latest script from Worker
Updated welink_clock.js v1
Run: /sdcard/auto-clock-in/scripts/welink_clock.js
```

- [ ] **Step 5: Verify report appears in App**

Run the uni-app Android build on the phone, log in, and open the首页.

Expected:

```text
早卡 or 晚卡 shows success, already_done, skipped_non_workday, or failed
```

- [ ] **Step 6: Verify manual correction**

Use the App 手动补录 page to create a record for today's opposite slot.

Expected:

```text
首页 immediately reflects the manual record
记录详情 shows a manual adjustment note
```

- [ ] **Step 7: Record diagnostic outcome**

Append to `docs/diagnostic-results.md`:

```markdown
## 打卡记录后台联调

- Worker health check:
- AutoJs6 script download:
- AutoJs6 report upload:
- Retry queue behavior:
- uni-app login:
- 今日状态展示:
- 手动补录:
```

Fill each bullet with the observed result before marking the task complete.

- [ ] **Step 8: Commit**

```powershell
git add docs/diagnostic-results.md
git commit -m "docs: record clock backend acceptance results"
```

---

## Self-Review

Spec coverage:

- Worker API, D1, KV, auth, records, reports, and scripts are covered by Tasks 2 through 6.
- AutoJs6 script synchronization, result reporting, and retry queue are covered by Task 7.
- uni-app Android login, today status, history, detail, and manual correction are covered by Tasks 8 and 9.
- Documentation and manual acceptance are covered by Tasks 10 and 11.
- Email reminders, screenshots, configuration UI, and script rollback remain outside V1 and are not included.

Verification commands:

```powershell
npm test
npm --prefix worker test
npm --prefix mobile run build:h5
```

Completion condition:

The implementation is complete when all verification commands pass, AutoJs6 can download a Worker-hosted script, AutoJs6 can report a run, and the uni-app Android client can display and manually correct the record.
