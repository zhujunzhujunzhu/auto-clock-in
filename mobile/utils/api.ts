import { getToken, setToken } from "./session";

type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

type ApiRequestOptions = {
  method?: HttpMethod;
  data?: unknown;
  header?: Record<string, string>;
};

type LoginResponse = {
  token: string;
};

const API_BASE_URL =
  ((import.meta as unknown as { env?: { VITE_API_BASE_URL?: string } }).env?.VITE_API_BASE_URL ||
    "http://127.0.0.1:8787").replace(/\/$/, "");

function buildUrl(path: string): string {
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

function parseErrorMessage(data: unknown, fallback: string): string {
  if (data && typeof data === "object" && "error" in data) {
    return String((data as { error?: unknown }).error || fallback);
  }
  return fallback;
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const token = getToken();
  const header: Record<string, string> = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.header
  };

  const response = await uni.request({
    url: buildUrl(path),
    method: options.method || "GET",
    data: options.data,
    header
  });

  if (response.statusCode < 200 || response.statusCode >= 300) {
    throw new Error(parseErrorMessage(response.data, `Request failed with status ${response.statusCode}`));
  }

  return response.data as T;
}

export async function login(username: string, password: string): Promise<LoginResponse> {
  const result = await apiRequest<LoginResponse>("/auth/login", {
    method: "POST",
    data: {
      username,
      password
    }
  });

  setToken(result.token);
  return result;
}
