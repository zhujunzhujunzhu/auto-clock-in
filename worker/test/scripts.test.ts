import { describe, expect, it } from "vitest";
import type { Env } from "../src/env";
import { sha256Hex } from "../src/password";
import { handleLatestScript, handleScriptByVersion, validateWelinkClockScript } from "../src/scripts";
import worker from "../src/index";

type QueryResult = {
  first?: unknown | null;
};

function createGetRequest(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`https://worker.test${path}`, { headers });
}

function createEnv(options: {
  kv?: Record<string, string>;
  device?: { enabled?: number; key?: string };
} = {}): Env {
  const kv = options.kv ?? {};
  const device = options.device;

  return {
    SESSION_SECRET: "session-secret",
    SCRIPT_KV: {
      async get(key: string) {
        return kv[key] ?? null;
      }
    } as unknown as KVNamespace,
    DB: {
      prepare(sql: string) {
        return {
          bind(...params: unknown[]) {
            return {
              sql,
              params,
              async first<T>() {
                if (!sql.includes("FROM devices") || !device) return null;
                return {
                  id: "phone-main",
                  user_id: "user-1",
                  report_key_hash: await sha256Hex(device.key ?? "report-key"),
                  enabled: device.enabled ?? 1
                } as T;
              },
              async run() {
                return { success: true };
              }
            };
          }
        };
      }
    } as unknown as D1Database
  };
}

function validScript(version = "v1"): string {
  return [
    `const SCRIPT_VERSION = "${version}";`,
    'const WELINK_PACKAGE = "com.huawei.welink";',
    "function main() {",
    "  return true;",
    "}"
  ].join("\n");
}

function deviceHeaders(deviceId = "phone-main", key = "report-key"): Record<string, string> {
  return {
    "x-device-id": deviceId,
    "x-report-key": key
  };
}

async function responseJson(response: Response): Promise<unknown> {
  return response.json();
}

describe("WeLink script validation", () => {
  it("accepts scripts with the WeLink package marker and main function", () => {
    expect(validateWelinkClockScript(validScript())).toBe(true);
  });

  it("rejects HTML and error content", () => {
    expect(validateWelinkClockScript("<html><body>not found</body></html>")).toBe(false);
    expect(validateWelinkClockScript('{"error":"not_found"}')).toBe(false);
  });
});

describe("script handlers", () => {
  it("returns unauthorized for latest script without valid device headers", async () => {
    const response = await handleLatestScript(createGetRequest("/scripts/welink/latest"), createEnv());

    expect(response.status).toBe(401);
    expect(await responseJson(response)).toEqual({ error: "device_unauthorized" });
  });

  it("returns not found when the latest version pointer is missing", async () => {
    const response = await handleLatestScript(createGetRequest("/scripts/welink/latest", deviceHeaders()), createEnv({ device: {} }));

    expect(response.status).toBe(404);
    expect(await responseJson(response)).toEqual({ error: "script_not_found" });
  });

  it("returns not found when the latest script content is missing", async () => {
    const response = await handleLatestScript(
      createGetRequest("/scripts/welink/latest", deviceHeaders()),
      createEnv({
        device: {},
        kv: { "script:welink_clock:latest": "v1" }
      })
    );

    expect(response.status).toBe(404);
    expect(await responseJson(response)).toEqual({ error: "script_not_found" });
  });

  it("returns a controlled error when script content is invalid", async () => {
    const response = await handleScriptByVersion(
      createGetRequest("/scripts/welink/v1", deviceHeaders()),
      createEnv({
        device: {},
        kv: { "script:welink_clock:v1": "<html>not a script</html>" }
      }),
      "v1"
    );

    expect(response.status).toBe(404);
    expect(await responseJson(response)).toEqual({ error: "script_invalid" });
  });

  it("returns the latest script content", async () => {
    const response = await handleLatestScript(
      createGetRequest("/scripts/welink/latest", deviceHeaders()),
      createEnv({
        device: {},
        kv: {
          "script:welink_clock:latest": "v2",
          "script:welink_clock:v2": validScript("v2")
        }
      })
    );

    expect(response.status).toBe(200);
    expect(await responseJson(response)).toEqual({
      name: "welink_clock.js",
      version: "v2",
      content: validScript("v2")
    });
  });

  it("returns an explicit script version", async () => {
    const response = await handleScriptByVersion(
      createGetRequest("/scripts/welink/v1", deviceHeaders()),
      createEnv({
        device: {},
        kv: { "script:welink_clock:v1": validScript("v1") }
      }),
      "v1"
    );

    expect(response.status).toBe(200);
    expect(await responseJson(response)).toEqual({
      name: "welink_clock.js",
      version: "v1",
      content: validScript("v1")
    });
  });
});

describe("script routes", () => {
  it("wires GET /scripts/welink/latest and /scripts/welink/{version}", async () => {
    const env = createEnv({
      device: {},
      kv: {
        "script:welink_clock:latest": "v2",
        "script:welink_clock:v2": validScript("v2"),
        "script:welink_clock:v1": validScript("v1")
      }
    });

    const latestResponse = await worker.fetch(createGetRequest("/scripts/welink/latest", deviceHeaders()), env);
    const versionResponse = await worker.fetch(createGetRequest("/scripts/welink/v1", deviceHeaders()), env);

    expect(latestResponse.status).toBe(200);
    expect(await responseJson(latestResponse)).toEqual({
      name: "welink_clock.js",
      version: "v2",
      content: validScript("v2")
    });
    expect(versionResponse.status).toBe(200);
    expect(await responseJson(versionResponse)).toEqual({
      name: "welink_clock.js",
      version: "v1",
      content: validScript("v1")
    });
  });
});
