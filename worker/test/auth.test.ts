import { describe, expect, it } from "vitest";
import type { Env } from "../src/env";
import { createSessionToken, handleLogin, handleMe } from "../src/auth";
import { sha256Hex, verifySecret } from "../src/password";

function createJsonRequest(path: string, body: unknown): Request {
  return createRawRequest(path, JSON.stringify(body));
}

function createRawRequest(path: string, body: string): Request {
  return new Request(`https://worker.test${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body
  });
}

function createEnv(user?: { id: string; username: string; passwordHash: string }): Env {
  return {
    SESSION_SECRET: "session-secret",
    SCRIPT_KV: {} as KVNamespace,
    DB: {
      prepare() {
        return {
          bind(username: string) {
            return {
              async first<T>() {
                if (!user || user.username !== username) return null;
                return { id: user.id, password_hash: user.passwordHash } as T;
              }
            };
          }
        };
      }
    } as unknown as D1Database
  };
}

async function responseJson(response: Response): Promise<unknown> {
  return response.json();
}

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

describe("auth handlers", () => {
  it("logs in with valid credentials", async () => {
    const passwordHash = await sha256Hex("pass-123");
    const env = createEnv({ id: "user-1", username: "alice", passwordHash });

    const response = await handleLogin(createJsonRequest("/auth/login", { username: "alice", password: "pass-123" }), env);
    const body = (await responseJson(response)) as { token: string };

    expect(response.status).toBe(200);
    expect(body.token.startsWith("user-1.")).toBe(true);
  });

  it("rejects invalid credentials", async () => {
    const passwordHash = await sha256Hex("pass-123");
    const env = createEnv({ id: "user-1", username: "alice", passwordHash });

    const response = await handleLogin(createJsonRequest("/auth/login", { username: "alice", password: "wrong" }), env);

    expect(response.status).toBe(401);
    expect(await responseJson(response)).toEqual({ error: "invalid_credentials" });
  });

  it("rejects missing login fields", async () => {
    const response = await handleLogin(createJsonRequest("/auth/login", { username: "alice" }), createEnv());

    expect(response.status).toBe(400);
    expect(await responseJson(response)).toEqual({ error: "username_and_password_required" });
  });

  it("rejects malformed login JSON", async () => {
    const response = await handleLogin(createRawRequest("/auth/login", "{"), createEnv());

    expect(response.status).toBe(400);
    expect(await responseJson(response)).toEqual({ error: "invalid_json" });
  });

  it("rejects non-object login JSON", async () => {
    for (const body of [null, "alice"]) {
      const response = await handleLogin(createJsonRequest("/auth/login", body), createEnv());

      expect(response.status).toBe(400);
      expect(await responseJson(response)).toEqual({ error: "username_and_password_required" });
    }
  });

  it("returns the current user for a valid bearer token", async () => {
    const env = createEnv();
    const token = await createSessionToken("user-1", env.SESSION_SECRET);
    const request = new Request("https://worker.test/auth/me", {
      headers: { authorization: `Bearer ${token}` }
    });

    const response = await handleMe(request, env);

    expect(response.status).toBe(200);
    expect(await responseJson(response)).toEqual({ id: "user-1" });
  });

  it("rejects an invalid bearer token", async () => {
    const response = await handleMe(
      new Request("https://worker.test/auth/me", {
        headers: { authorization: "Bearer user-1.123.invalid" }
      }),
      createEnv()
    );

    expect(response.status).toBe(401);
    expect(await responseJson(response)).toEqual({ error: "unauthorized" });
  });

  it("rejects a bearer token with extra segments", async () => {
    const env = createEnv();
    const token = await createSessionToken("user-1", env.SESSION_SECRET);
    const request = new Request("https://worker.test/auth/me", {
      headers: { authorization: `Bearer ${token}.junk` }
    });

    const response = await handleMe(request, env);

    expect(response.status).toBe(401);
    expect(await responseJson(response)).toEqual({ error: "unauthorized" });
  });

  it("rejects an expired bearer token", async () => {
    const env = createEnv();
    const issuedAt = Date.now() - 91 * 24 * 60 * 60 * 1000;
    const signature = await sha256Hex(`user-1.${issuedAt}.${env.SESSION_SECRET}`);
    const request = new Request("https://worker.test/auth/me", {
      headers: { authorization: `Bearer user-1.${issuedAt}.${signature}` }
    });

    const response = await handleMe(request, env);

    expect(response.status).toBe(401);
    expect(await responseJson(response)).toEqual({ error: "unauthorized" });
  });

  it("rejects a bearer token with a non-numeric issuedAt", async () => {
    const env = createEnv();
    const issuedAt = "not-a-time";
    const signature = await sha256Hex(`user-1.${issuedAt}.${env.SESSION_SECRET}`);
    const request = new Request("https://worker.test/auth/me", {
      headers: { authorization: `Bearer user-1.${issuedAt}.${signature}` }
    });

    const response = await handleMe(request, env);

    expect(response.status).toBe(401);
    expect(await responseJson(response)).toEqual({ error: "unauthorized" });
  });
});
