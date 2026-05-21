import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

export const DEV_SEED_VALUES = {
  userId: "user_main",
  username: "admin",
  password: "dev-admin-password-2026-05-21",
  deviceId: "phone-main",
  deviceName: "Main Android Phone",
  reportKey: "dev-report-key-2026-05-21"
};

const WORKER_DIR = fileURLToPath(new URL("..", import.meta.url));
const WORKER_CONFIG_BASE_URL = "http://127.0.0.1:8787";
const WRANGLER_BIN = process.platform === "win32" ? "npx.cmd" : "npx";

function sha256Hex(value) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function escapeSql(value) {
  return String(value).replace(/'/g, "''");
}

export function buildSeedPayload(seededAt = new Date().toISOString()) {
  const userPasswordHash = sha256Hex(DEV_SEED_VALUES.password);
  const deviceReportKeyHash = sha256Hex(DEV_SEED_VALUES.reportKey);

  return {
    seededAt,
    user: {
      id: DEV_SEED_VALUES.userId,
      username: DEV_SEED_VALUES.username,
      passwordHash: userPasswordHash
    },
    device: {
      id: DEV_SEED_VALUES.deviceId,
      userId: DEV_SEED_VALUES.userId,
      name: DEV_SEED_VALUES.deviceName,
      reportKeyHash: deviceReportKeyHash
    },
    printable: {
      workerBaseUrl: WORKER_CONFIG_BASE_URL,
      username: DEV_SEED_VALUES.username,
      password: DEV_SEED_VALUES.password,
      deviceId: DEV_SEED_VALUES.deviceId,
      reportKey: DEV_SEED_VALUES.reportKey
    },
    sql: [
      `INSERT OR REPLACE INTO users (id, username, password_hash, created_at, updated_at) VALUES (` +
        `'${escapeSql(DEV_SEED_VALUES.userId)}', ` +
        `'${escapeSql(DEV_SEED_VALUES.username)}', ` +
        `'${escapeSql(userPasswordHash)}', ` +
        `'${escapeSql(seededAt)}', ` +
        `'${escapeSql(seededAt)}');`,
      `INSERT OR REPLACE INTO devices (id, user_id, name, report_key_hash, last_seen_at, enabled, created_at, updated_at) VALUES (` +
        `'${escapeSql(DEV_SEED_VALUES.deviceId)}', ` +
        `'${escapeSql(DEV_SEED_VALUES.userId)}', ` +
        `'${escapeSql(DEV_SEED_VALUES.deviceName)}', ` +
        `'${escapeSql(deviceReportKeyHash)}', ` +
        `NULL, 1, ` +
        `'${escapeSql(seededAt)}', ` +
        `'${escapeSql(seededAt)}');`
    ].join("\n")
  };
}

function seedLocalDatabase(sql) {
  execFileSync(
    WRANGLER_BIN,
    ["wrangler", "d1", "execute", "auto_clock_in", "--local", "--command", sql],
    {
      cwd: WORKER_DIR,
      stdio: "inherit"
    }
  );
}

function isMainModule() {
  const entry = process.argv[1];
  return Boolean(entry) && import.meta.url === pathToFileURL(entry).href;
}

async function main() {
  const payload = buildSeedPayload();
  seedLocalDatabase(payload.sql);
  console.log(JSON.stringify(payload.printable, null, 2));
}

if (isMainModule()) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
