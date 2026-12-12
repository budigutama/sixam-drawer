import { useSyncExternalStore } from "react";

// Base URL sama seperti sebelumnya: VITE_API_URL, atau "/api" (relatif) bila tidak diset.
export const API_URL = import.meta.env.VITE_API_URL || "/api";

const TOKEN_KEY = "authToken";
const USER_KEY = "authUser";
export const LOGOUT_EVENT = "auth:logout";

// --- Sesi (sessionStorage) ---

const listeners = new Set();
let cachedUser = readUser();

function readUser() {
  try {
    const raw = sessionStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function emitChange() {
  cachedUser = readUser();
  listeners.forEach((listener) => listener());
}

export function getToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function getUser() {
  return cachedUser;
}

export function setSession(token, user) {
  if (token) sessionStorage.setItem(TOKEN_KEY, token);
  if (user) sessionStorage.setItem(USER_KEY, JSON.stringify(user));
  emitChange();
}

export function clearSession() {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(USER_KEY);
  // bersihkan flag lama dari versi sebelum token
  sessionStorage.removeItem("authenticated");
  emitChange();
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Hook: user yang sedang login ({id, username, role}) atau null. */
export function useCurrentUser() {
  return useSyncExternalStore(subscribe, getUser);
}

/** Hook: true bila user yang login berperan admin. */
export function useIsAdmin() {
  return useCurrentUser()?.role === "admin";
}

// --- Klien HTTP ---

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

// API_URL tanpa "/" di akhir, untuk perbandingan prefix yang aman.
const API_BASE = API_URL.replace(/\/+$/, "");

/**
 * Hanya menerima request ke API sendiri, agar token tidak bocor ke host lain:
 * - URL yang sama persis dengan API_URL atau diawali API_URL + "/" / "?"
 *   ("http://api.x" TIDAK cocok dengan "http://api.x.evil.com");
 * - path relatif ("/events" atau "events") yang di-resolve ke API_URL.
 * URL absolut lain (skema apa pun atau "//host") ditolak dengan Error.
 */
function resolveUrl(input) {
  const url = String(input);
  if (
    API_BASE &&
    (url === API_BASE ||
    url.startsWith(`${API_BASE}/`) ||
      url.startsWith(`${API_BASE}?`))
  ) {
    return url;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(url) || /^[/\\]{2}/.test(url)) {
    throw new Error(`apiFetch hanya untuk API_URL; URL ditolak: ${url}`);
  }
  return `${API_BASE}${url.startsWith("/") ? "" : "/"}${url}`;
}

/**
 * Pengganti fetch() untuk API. Mengembalikan Response seperti fetch biasa.
 * - Memasang header Authorization bila ada token.
 * - 401 (token hilang/invalid/user nonaktif): sesi dihapus, event LOGOUT_EVENT
 *   dikirim (App mengarahkan ke /login), lalu melempar ApiError.
 * - 403: Response dikembalikan apa adanya; body berisi {error} yang bisa ditampilkan.
 */
export async function apiFetch(input, options = {}) {
  // Resolve dulu: URL di luar API_URL melempar error sebelum token dipasang.
  const url = resolveUrl(input);
  const headers = new Headers(options.headers || {});
  const token = getToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(url, { ...options, headers });

  if (res.status === 401 && token) {
    clearSession();
    window.dispatchEvent(new Event(LOGOUT_EVENT));
    throw new ApiError("Sesi berakhir, silakan login kembali.", 401);
  }
  return res;
}

/**
 * Helper JSON: body objek otomatis di-stringify, respons di-parse.
 * Melempar ApiError berisi pesan dari server bila status bukan 2xx
 * (403 -> "Anda tidak punya izin..." bila server tidak memberi pesan).
 */
export async function apiJson(input, { body, headers, ...options } = {}) {
  const init = { ...options, headers: { ...(headers || {}) } };
  if (body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = typeof body === "string" ? body : JSON.stringify(body);
  }

  const res = await apiFetch(input, init);
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const fallback =
      res.status === 403
        ? "Anda tidak punya izin untuk melakukan aksi ini."
        : `Permintaan gagal (status ${res.status}).`;
    throw new ApiError(data?.error || fallback, res.status, data);
  }
  return data;
}
