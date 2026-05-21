import type { Env } from "./env";
import { errorJson, json, readJson } from "./http";
import { sha256Hex, verifySecret } from "./password";

type LoginInput = { username: string; password: string };

const SESSION_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;

function isLoginInput(value: unknown): value is LoginInput {
  return (
    typeof value === "object" &&
    value !== null &&
    "username" in value &&
    "password" in value &&
    typeof value.username === "string" &&
    typeof value.password === "string" &&
    value.username.length > 0 &&
    value.password.length > 0
  );
}

export async function createSessionToken(userId: string, secret: string): Promise<string> {
  const issuedAt = Date.now();
  const signature = await sha256Hex(`${userId}.${issuedAt}.${secret}`);
  return `${userId}.${issuedAt}.${signature}`;
}

export async function requireUserId(request: Request, env: Env): Promise<string> {
  const auth = request.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("unauthorized");
  const [userId, issuedAt, signature] = parts;
  if (!userId || !issuedAt || !signature) throw new Error("unauthorized");
  const issuedAtMs = Number(issuedAt);
  if (!Number.isFinite(issuedAtMs) || Date.now() - issuedAtMs > SESSION_MAX_AGE_MS) {
    throw new Error("unauthorized");
  }
  const expected = await sha256Hex(`${userId}.${issuedAt}.${env.SESSION_SECRET}`);
  if (signature !== expected) throw new Error("unauthorized");
  return userId;
}

export async function handleLogin(request: Request, env: Env): Promise<Response> {
  let input: unknown;
  try {
    input = await readJson<unknown>(request);
  } catch (error) {
    if (error instanceof Error && error.message === "invalid_json") {
      return errorJson(400, "invalid_json");
    }
    throw error;
  }
  if (!isLoginInput(input)) return errorJson(400, "username_and_password_required");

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
