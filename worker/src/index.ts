import type { Env } from "./env";
import { handleLogin, handleMe } from "./auth";
import { errorJson, json } from "./http";
import { handleManualRecord, handleRecordDetail, handleRecords, handleToday } from "./records";
import { handleDeviceReport, handleRetryBatch } from "./reports";
import { handleLatestScript, handleScriptByVersion } from "./scripts";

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
    if (request.method === "GET" && url.pathname === "/records/today") {
      return handleToday(request, env);
    }
    if (request.method === "GET" && url.pathname === "/records") {
      return handleRecords(request, env);
    }
    const recordDetailMatch = /^\/records\/([^/]+)$/.exec(url.pathname);
    if (request.method === "GET" && recordDetailMatch) {
      return handleRecordDetail(request, env, decodeURIComponent(recordDetailMatch[1]));
    }
    if (request.method === "POST" && url.pathname === "/records/manual") {
      return handleManualRecord(request, env);
    }
    if (request.method === "POST" && url.pathname === "/devices/report") {
      return handleDeviceReport(request, env);
    }
    if (request.method === "POST" && url.pathname === "/devices/retry-batch") {
      return handleRetryBatch(request, env);
    }
    if (request.method === "GET" && url.pathname === "/scripts/welink/latest") {
      return handleLatestScript(request, env);
    }
    const scriptVersionMatch = /^\/scripts\/welink\/([^/]+)$/.exec(url.pathname);
    if (request.method === "GET" && scriptVersionMatch) {
      return handleScriptByVersion(request, env, decodeURIComponent(scriptVersionMatch[1]));
    }

    return errorJson(404, "not_found");
  }
};
