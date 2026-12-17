const TOKEN_KEY = "oceansense_token";
const ADMIN_PORTAL_TOKEN_KEY = "oceansense_admin_portal_token";
const SESSION_EXPIRED_EVENT = "oceansense:session-expired";
const ADMIN_PORTAL_LOCKED_EVENT = "oceansense:admin-portal-locked";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(ADMIN_PORTAL_TOKEN_KEY);
  }
}

export function getAdminPortalToken(): string | null {
  return sessionStorage.getItem(ADMIN_PORTAL_TOKEN_KEY);
}

export function setAdminPortalToken(token: string | null): void {
  if (token) {
    sessionStorage.setItem(ADMIN_PORTAL_TOKEN_KEY, token);
  } else {
    sessionStorage.removeItem(ADMIN_PORTAL_TOKEN_KEY);
  }
}

export function onAdminPortalLocked(callback: () => void): () => void {
  const handler = () => callback();
  window.addEventListener(ADMIN_PORTAL_LOCKED_EVENT, handler);
  return () => window.removeEventListener(ADMIN_PORTAL_LOCKED_EVENT, handler);
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function onSessionExpired(callback: () => void): () => void {
  const handler = () => callback();
  window.addEventListener(SESSION_EXPIRED_EVENT, handler);
  return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handler);
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getToken();
  const adminPortalToken = getAdminPortalToken();
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (adminPortalToken && !headers.has("X-Admin-Portal-Token")) {
    headers.set("X-Admin-Portal-Token", adminPortalToken);
  }
  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(path, { ...options, headers });
  if (!res.ok) {
    if (res.status === 401 && token && !path.includes("/api/auth/login") && !path.includes("/portal-auth/verify")) {
      setToken(null);
      window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
    }
    let detail = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err.detail) {
        detail = typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail);
      }
    } catch {
      // ignore non-json error
    }
    if (
      res.status === 403 &&
      path.startsWith("/api/admin") &&
      !path.includes("/portal-auth/") &&
      detail.toLowerCase().includes("secondary authentication")
    ) {
      setAdminPortalToken(null);
      window.dispatchEvent(new CustomEvent(ADMIN_PORTAL_LOCKED_EVENT));
    }
    throw new ApiError(detail, res.status);
  }
  return res.json() as Promise<T>;
}

export async function downloadWithAuth(path: string, filename: string): Promise<void> {
  const token = getToken();
  const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
  const res = await fetch(path, { headers });
  if (!res.ok) {
    if (res.status === 401 && token) {
      setToken(null);
      window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
    }
    throw new ApiError(`Download failed (${res.status})`, res.status);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
