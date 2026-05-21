import { requireDevice } from "./device-auth";
import type { Env } from "./env";
import { errorJson, json } from "./http";

const SCRIPT_NAME = "welink_clock.js";
const SCRIPT_PREFIX = "script:welink_clock";
const WELINK_PACKAGE_MARKER = 'const WELINK_PACKAGE = "com.huawei.welink"';
const MAIN_FUNCTION_MARKER = "function main()";

export function validateWelinkClockScript(content: string): boolean {
  return content.includes(WELINK_PACKAGE_MARKER) && content.includes(MAIN_FUNCTION_MARKER);
}

async function requireDeviceOrResponse(request: Request, env: Env): Promise<Response | null> {
  try {
    await requireDevice(request, env);
    return null;
  } catch {
    return errorJson(401, "device_unauthorized");
  }
}

async function scriptResponse(env: Env, version: string): Promise<Response> {
  const normalizedVersion = version.trim();
  if (!normalizedVersion) return errorJson(404, "script_not_found");

  const content = await env.SCRIPT_KV.get(`${SCRIPT_PREFIX}:${normalizedVersion}`);
  if (content === null) return errorJson(404, "script_not_found");
  if (!validateWelinkClockScript(content)) return errorJson(404, "script_invalid");

  return json({
    name: SCRIPT_NAME,
    version: normalizedVersion,
    content
  });
}

export async function handleLatestScript(request: Request, env: Env): Promise<Response> {
  const unauthorized = await requireDeviceOrResponse(request, env);
  if (unauthorized) return unauthorized;

  const version = await env.SCRIPT_KV.get(`${SCRIPT_PREFIX}:latest`);
  if (version === null || !version.trim()) return errorJson(404, "script_not_found");

  return scriptResponse(env, version);
}

export async function handleScriptByVersion(request: Request, env: Env, version: string): Promise<Response> {
  const unauthorized = await requireDeviceOrResponse(request, env);
  if (unauthorized) return unauthorized;

  return scriptResponse(env, version);
}
