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
