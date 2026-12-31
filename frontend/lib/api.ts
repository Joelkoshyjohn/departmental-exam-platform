export const apiBase = process.env.NEXT_PUBLIC_AUTH_API_URL ?? process.env.AUTH_API_URL ?? "http://localhost:4000";

export function csrfToken() {
  if (typeof document === "undefined") return "";
  const match = document.cookie.match(/(?:^|;\s*)(?:__Host-dep_csrf|dep_csrf)=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}

type ApiInit = RequestInit & { timeoutMs?: number };

export async function api<T>(path: string, init: ApiInit = {}): Promise<T> {
  const { timeoutMs = 60_000, ...requestInit } = init;
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    const csrf = csrfToken();
    if (csrf) headers.set("X-CSRF-Token", csrf);
  }
  const externalSignal = requestInit.signal;
  const controller = new AbortController();
  if (externalSignal?.aborted) controller.abort();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  const abortFromExternal = () => controller.abort();
  externalSignal?.addEventListener("abort", abortFromExternal, { once: true });
  let response: Response;
  try {
    response = await fetch(`${apiBase}${path}`, { ...requestInit, method, headers, credentials: "include", cache: "no-store", signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) throw new ApiError(408, "Request timed out. Refresh the latest statuses before retrying.");
    throw error;
  } finally {
    window.clearTimeout(timeout);
    externalSignal?.removeEventListener("abort", abortFromExternal);
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => ({})) as { message?: string | string[] };
    const message = Array.isArray(payload.message) ? payload.message[0] : payload.message;
    throw new ApiError(response.status, message || (response.status === 401 ? "Please sign in to continue." : "We could not complete that request. Please try again."));
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); this.name = "ApiError"; }
}

export function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

export function formatDuration(seconds?: number | null) {
  if (seconds == null) return "—";
  const minutes = Math.max(0, Math.floor(seconds / 60));
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
