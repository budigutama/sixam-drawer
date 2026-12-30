import { useSyncExternalStore } from "react";
import { hapusHasilDrawing } from "./penyimpananDrawing";
import { labelStatusPesanan } from "./format";
import {
  KODE_BELUM_TERVERIFIKASI,
  KODE_KLAIM_MENUNGGU_PERSETUJUAN,
  PESAN_KLAIM_MENUNGGU_PERSETUJUAN,
} from "./statusAkun";
import { bisa, isStaf } from "./peran";

// Helper kapabilitas murni (rencana 2026-12-27) ikut diekspor dari sini agar halaman cukup
// mengimpor dari api.js. Logikanya ada di peran.js (tanpa React, mudah dites).
export { KAP, bisa, isStaf, labelRole } from "./peran";

// Base URL sama seperti sebelumnya: VITE_API_URL, atau "/api" (relatif) bila tidak diset.
export const API_URL = import.meta.env.VITE_API_URL || "/api";

const TOKEN_KEY = "authToken";
const USER_KEY = "authUser";
export const LOGOUT_EVENT = "auth:logout";
export const MUST_CHANGE_PASSWORD_EVENT = "auth:must-change-password";
export const MUST_CHANGE_PASSWORD_CODE = "MUST_CHANGE_PASSWORD";
export const MIN_PASSWORD = 8;

/** Halaman awal setelah login: Beranda (/) untuk semua peran; isinya berbeda per peran. */
// Argumen user tetap diterima pemanggil (homeFor(user)) agar mudah dibedakan lagi bila perlu.
export const homeFor = () => "/";

// --- Sesi (sessionStorage / localStorage) ---
// "Ingat saya di perangkat ini" (Desain 8): sesi persisten di localStorage (bertahan
// setelah aplikasi ditutup, sampai token kedaluwarsa 7 hari / dicabut server), sesi biasa
// di sessionStorage. Pembacaan: sessionStorage dulu, lalu localStorage. Token dan user
// selalu dibaca dari penyimpanan yang sama.

const PERSIST_KEY = "authPersist";
const SESSION_KEYS = [TOKEN_KEY, USER_KEY, PERSIST_KEY];

/** Akses penyimpanan yang aman (mode privat / penyimpanan dimatikan bisa melempar error). */
function storageArea(name) {
  try {
    return window[name] || null;
  } catch {
    return null;
  }
}

function safeGet(store, key) {
  try {
    return store ? store.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeRemove(store, key) {
  try {
    store?.removeItem(key);
  } catch {
    // abaikan
  }
}

/** Penyimpanan yang memegang token saat ini: sessionStorage, lalu localStorage, atau null. */
function activeStore() {
  const session = storageArea("sessionStorage");
  if (safeGet(session, TOKEN_KEY)) return session;
  const local = storageArea("localStorage");
  if (safeGet(local, TOKEN_KEY)) return local;
  return null;
}

/** Penyimpanan tujuan bila belum ada token: ikut penanda authPersist. */
function fallbackStore() {
  const local = storageArea("localStorage");
  return safeGet(local, PERSIST_KEY) === "1" ? local : storageArea("sessionStorage");
}

const listeners = new Set();
let cachedUser = readUser();

function readUser() {
  const store = activeStore() || fallbackStore();
  try {
    const raw = safeGet(store, USER_KEY);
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
  return safeGet(activeStore(), TOKEN_KEY);
}

export function getUser() {
  return cachedUser;
}

function writeSession(store, token, user) {
  if (token) store.setItem(TOKEN_KEY, token);
  if (user) store.setItem(USER_KEY, JSON.stringify(user));
}

/**
 * Simpan token dan/atau user.
 * - options.persist (boolean, hanya saat login): true -> localStorage + penanda authPersist,
 *   false -> sessionStorage. Sisa sesi lama di kedua penyimpanan dihapus dulu.
 * - Tanpa options.persist (ganti password, validasi /me, tandai wajib ganti password):
 *   ditulis ke penyimpanan yang sama dengan sesi saat ini.
 */
export function setSession(token, user, options = {}) {
  const session = storageArea("sessionStorage");
  const local = storageArea("localStorage");

  if (typeof options.persist === "boolean") {
    for (const key of SESSION_KEYS) {
      safeRemove(session, key);
      safeRemove(local, key);
    }
    let saved = false;
    if (options.persist && local) {
      try {
        writeSession(local, token, user);
        local.setItem(PERSIST_KEY, "1");
        saved = true;
      } catch {
        // localStorage penuh/ditolak: hapus sisa tulisan parsial, jatuh ke sessionStorage.
        for (const key of SESSION_KEYS) safeRemove(local, key);
      }
    }
    if (!saved && session) {
      try {
        writeSession(session, token, user);
      } catch (err) {
        console.error("Gagal menyimpan sesi:", err);
      }
    }
  } else {
    const store = activeStore() || fallbackStore();
    try {
      if (store) writeSession(store, token, user);
    } catch (err) {
      console.error("Gagal menyimpan sesi:", err);
    }
  }
  emitChange();
}

/** Hapus sesi di KEDUA penyimpanan (logout, 401, dsb.), termasuk penanda authPersist. */
export function clearSession() {
  const session = storageArea("sessionStorage");
  const local = storageArea("localStorage");
  for (const key of SESSION_KEYS) {
    safeRemove(session, key);
    safeRemove(local, key);
  }
  // bersihkan flag lama dari versi sebelum token
  safeRemove(session, "authenticated");
  // Hasil Drawing Tim (tanpa event) terakhir milik sesi ini.
  hapusHasilDrawing();
  // Foto merchandise yang dimuat dengan token sesi ini.
  kosongkanCacheFoto();
  emitChange();
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Sinkronisasi antar tab/jendela: event `storage` hanya datang dari tab lain dan hanya
// untuk localStorage (sesi persisten). Logout/401 di tab lain menghapus token di sini juga;
// bila tab ini tadinya login dan kini tidak, kirim LOGOUT_EVENT (App mengarahkan ke /login),
// sama seperti penanganan 401.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.storageArea && e.storageArea !== storageArea("localStorage")) return;
    if (e.key !== null && !SESSION_KEYS.includes(e.key)) return;
    const wasLoggedIn = Boolean(cachedUser);
    emitChange();
    if (wasLoggedIn && !getToken()) {
      window.dispatchEvent(new Event(LOGOUT_EVENT));
    }
  });
}

/**
 * Tandai sesi lokal "wajib ganti password" (mis. setelah 403 MUST_CHANGE_PASSWORD).
 * ProtectedRoute lalu mengarahkan ke /change-password.
 */
function markMustChangePassword() {
  const user = getUser();
  if (user && !user.mustChangePassword) {
    setSession(null, { ...user, mustChangePassword: true });
  }
  window.dispatchEvent(new Event(MUST_CHANGE_PASSWORD_EVENT));
}

/**
 * Tandai sesi lokal "belum terverifikasi" setelah 403 BELUM_TERVERIFIKASI, supaya tombol
 * daftar event / pesan merchandise ikut nonaktif tanpa login ulang. Sesi TIDAK dihapus.
 */
function markBelumTerverifikasi() {
  const user = getUser();
  if (user && user.terverifikasi !== false) {
    setSession(null, { ...user, terverifikasi: false });
  }
}

/**
 * Hook: user yang sedang login ({id, username, role, playerId, mustChangePassword,
 * terverifikasi}) atau null.
 */
export function useCurrentUser() {
  return useSyncExternalStore(subscribe, getUser);
}

/** Hook: true bila user yang login berperan admin. Untuk akses staf pakai useBisa(kap). */
export function useIsAdmin() {
  return useCurrentUser()?.role === "admin";
}

/**
 * Hook: true bila user yang login punya kapabilitas `kap` (nama dari KAP / peran.js).
 * Sesi lama tanpa `kapabilitas`: admin dianggap punya semua, role lain tidak punya.
 * Hanya untuk tampilan; server tetap memeriksa setiap request.
 */
export function useBisa(kap) {
  return bisa(useCurrentUser(), kap);
}

/** Hook: true bila user yang login staf (punya minimal satu kapabilitas). */
export function useIsStaf() {
  return isStaf(useCurrentUser());
}

// --- Klien HTTP ---

export class ApiError extends Error {
  constructor(message, status, data, retryAfter = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
    // Kode galat dari server (mis. "EVENT_BERUBAH"), atau null.
    this.code = typeof data?.code === "string" ? data.code : null;
    // Detik tunggu dari 429 (body retryAfter / header Retry-After), atau null.
    this.retryAfter = retryAfter;
  }
}

export const TOO_MANY_REQUESTS_MESSAGE = "Terlalu banyak percobaan login. Silakan coba lagi nanti.";

// Galat jaringan (offline / server tak terjangkau): ApiError status 0, code NETWORK.
export const NETWORK_ERROR_CODE = "NETWORK";
export const NETWORK_ERROR_MESSAGE = "Tidak ada koneksi internet. Periksa koneksi lalu coba lagi.";

/** true bila err adalah galat jaringan dari apiFetch. */
export function isNetworkError(err) {
  return err instanceof ApiError && err.code === NETWORK_ERROR_CODE;
}

/**
 * Detik tunggu dari respons 429: body `retryAfter` dulu, lalu header `Retry-After`
 * (hanya bentuk detik/integer). Mengembalikan bilangan bulat > 0, atau null.
 */
export function getRetryAfterSeconds(data, headers) {
  const candidates = [data?.retryAfter, headers?.get?.("Retry-After")];
  for (const value of candidates) {
    if (value === undefined || value === null) continue;
    const text = String(value).trim();
    if (!/^\d+$/.test(text)) continue;
    const seconds = Number(text);
    if (Number.isSafeInteger(seconds) && seconds > 0) return seconds;
  }
  return null;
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
 *   dikirim (App mengarahkan ke /login), lalu melempar ApiError. Bila code
 *   KLAIM_MENUNGGU_PERSETUJUAN (akun klaim pemain belum disetujui admin), event membawa
 *   `detail.pesan` agar halaman login menjelaskan alasannya.
 * - 403 dengan code MUST_CHANGE_PASSWORD: sesi ditandai wajib ganti password dan
 *   event MUST_CHANGE_PASSWORD_EVENT dikirim (App mengarahkan ke /change-password).
 *   Response tetap dikembalikan.
 * - 403 dengan code BELUM_TERVERIFIKASI (akun daftar mandiri belum diverifikasi admin):
 *   sesi ditandai terverifikasi false, TIDAK logout. Response tetap dikembalikan.
 * - 403 lain: Response dikembalikan apa adanya; body berisi {error} yang bisa ditampilkan.
 * - fetch gagal karena jaringan (TypeError): melempar ApiError status 0, code "NETWORK",
 *   pesan NETWORK_ERROR_MESSAGE. Sesi TIDAK dihapus. AbortError dilempar apa adanya.
 */
export async function apiFetch(input, opsi = {}) {
  // `tanpaToken` (endpoint publik, mis. /lupa-password): Authorization tidak dipasang, jadi
  // 401/403 tidak pernah menghapus sesi atau memicu logout. Tidak diteruskan ke fetch.
  const { tanpaToken = false, ...options } = opsi;
  // Resolve dulu: URL di luar API_URL melempar error sebelum token dipasang.
  const url = resolveUrl(input);
  const headers = new Headers(options.headers || {});
  const token = tanpaToken ? null : getToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let res;
  try {
    res = await fetch(url, { ...options, headers });
  } catch (err) {
    // Pembatalan (AbortController) tetap dilempar apa adanya agar halaman bisa mengabaikannya.
    if (err?.name === "AbortError" || options.signal?.aborted) throw err;
    if (err instanceof TypeError) {
      const networkError = new ApiError(NETWORK_ERROR_MESSAGE, 0, null);
      networkError.code = NETWORK_ERROR_CODE;
      networkError.cause = err;
      throw networkError;
    }
    throw err;
  }

  if (res.status === 401 && token) {
    clearSession();
    let data = null;
    try {
      data = await res.clone().json();
    } catch {
      data = null;
    }
    if (data?.code === KODE_KLAIM_MENUNGGU_PERSETUJUAN) {
      window.dispatchEvent(new CustomEvent(LOGOUT_EVENT, { detail: { pesan: PESAN_KLAIM_MENUNGGU_PERSETUJUAN } }));
      throw new ApiError(PESAN_KLAIM_MENUNGGU_PERSETUJUAN, 401, data);
    }
    window.dispatchEvent(new Event(LOGOUT_EVENT));
    throw new ApiError("Sesi berakhir, silakan login kembali.", 401);
  }
  if (res.status === 403 && token) {
    let data = null;
    try {
      data = await res.clone().json();
    } catch {
      data = null;
    }
    if (data?.code === MUST_CHANGE_PASSWORD_CODE) {
      markMustChangePassword();
    } else if (data?.code === KODE_BELUM_TERVERIFIKASI) {
      markBelumTerverifikasi();
    }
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
  return bacaJsonRespons(res);
}

/**
 * Varian apiJson untuk body biner (mis. foto): body Blob dikirim apa adanya dengan
 * Content-Type dari `contentType` (atau blob.type), TANPA JSON.stringify. Respons tetap JSON
 * dan galat ditangani sama seperti apiJson.
 */
export async function apiKirimBiner(input, { body, contentType, headers, ...options } = {}) {
  const tipe = contentType || body?.type;
  if (!tipe) throw new Error("apiKirimBiner butuh contentType.");
  const init = { ...options, headers: { ...(headers || {}), "Content-Type": tipe }, body };
  const res = await apiFetch(input, init);
  return bacaJsonRespons(res);
}

/** Baca body JSON; status bukan 2xx -> ApiError dengan pesan dari server (diterjemahkan). */
async function bacaJsonRespons(res) {
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    // 503 (server sibuk) hanya ditampilkan sebagai pesan; sesi tidak dihapus.
    const fallback =
      res.status === 403
        ? "Anda tidak punya izin untuk melakukan aksi ini."
        : res.status === 429
          ? TOO_MANY_REQUESTS_MESSAGE
          : res.status === 503
            ? "Server sedang sibuk, silakan coba lagi."
            : `Permintaan gagal (status ${res.status}).`;
    const message =
      data?.code === MUST_CHANGE_PASSWORD_CODE
        ? "Anda wajib mengganti password terlebih dahulu."
        : translateError(data?.error) || fallback;
    const retryAfter = res.status === 429 ? getRetryAfterSeconds(data, res.headers) : null;
    throw new ApiError(message, res.status, data, retryAfter);
  }
  return data;
}

// Pesan error server (bahasa Inggris) yang sering muncul -> Bahasa Indonesia.
const ERROR_MESSAGES = {
  "Current password is required.": "Password lama wajib diisi.",
  "Current password is incorrect.": "Password lama salah.",
  "New password must be different from the current password.":
    "Password baru harus berbeda dari password lama.",
  [`Password must be at least ${MIN_PASSWORD} characters.`]: `Password minimal ${MIN_PASSWORD} karakter.`,
  "Password must be at most 72 bytes.": "Password terlalu panjang (maksimal 72 byte).",
  "Username is required.": "Username wajib diisi.",
  "Username must be 3-32 characters.": "Username harus 3-32 karakter.",
  "Username is already taken.": "Username sudah dipakai.",
  "This player already has an account.": "Pemain ini sudah punya akun.",
  "Player not found.": "Pemain tidak ditemukan.",
  "Player is not active.": "Pemain tidak aktif.",
  "User not found.": "User tidak ditemukan.",
  "Invalid user id.": "ID user tidak valid.",
  "You cannot deactivate your own account.": "Anda tidak bisa menonaktifkan akun sendiri.",
  "You cannot deactivate the player linked to your own account.":
    "Anda tidak bisa menonaktifkan pemain yang terhubung ke akun Anda sendiri.",
  "Use your profile to change your own password.":
    "Ganti password Anda lewat Profil Saya.",
  "Not found.": "Data tidak ditemukan.",
  // Event & pendaftaran (F3)
  "Event not found": "Event tidak ditemukan.",
  "Player not found": "Pemain tidak ditemukan.",
  "Participant not found": "Peserta tidak ditemukan.",
  "Player is already a participant in this event": "Pemain sudah menjadi peserta event ini.",
  "Your account is not linked to a player.":
    "Akun belum terhubung ke data pemain. Hubungi admin.",
  "Registration for this event is not open.": "Pendaftaran event ini tidak dibuka.",
  "The registration deadline has passed.": "Batas waktu pendaftaran sudah lewat.",
  "Teams for this event have already been drawn.": "Tim untuk event ini sudah diacak.",
  "Already registered": "Sudah terdaftar di event ini.",
  "You are not registered for this event.": "Anda tidak terdaftar di event ini.",
  "Event quota is full.": "Kuota event sudah penuh.",
  "Invalid position. Use GK, DEF, MID or FW.": "Posisi tidak valid. Gunakan GK, DEF, MID, atau FW.",
  "Event has no valid formation or number of teams.":
    "Event belum punya formasi atau jumlah tim yang valid.",
  "Inactive players cannot be registered.": "Pemain nonaktif tidak bisa didaftarkan.",
  "Positions are only used for football events.":
    "Posisi hanya dipakai untuk event fun football.",
  "Event type (jenis) cannot be changed once the event has participants.":
    "Jenis event tidak bisa diubah karena sudah ada peserta.",
  "Server is busy, please try again.": "Server sedang sibuk, silakan coba lagi.",
  "batasDaftar must be on or before tglEvent":
    "Batas daftar harus sebelum atau sama dengan tanggal event.",
  // Kehadiran, poin & leaderboard (F4)
  "Attendance can only be recorded for events with status closed or completed.":
    "Kehadiran hanya bisa dicatat untuk event berstatus Ditutup atau Selesai.",
  "Attendance can only be recorded on or after the event date.":
    "Kehadiran baru bisa dicatat pada atau setelah tanggal event.",
  "kehadiran must be a non-empty list of { participantId, hadir }.":
    "Data kehadiran kosong atau tidak valid.",
  "Each kehadiran item needs an integer participantId and hadir true or false.":
    "Setiap peserta harus ditandai hadir atau tidak hadir.",
  "Each participantId may appear only once.": "Peserta yang sama tercantum lebih dari sekali.",
  "periode must be one of: semua, tahun": "Periode tidak valid. Pilih Semua waktu atau Per tahun.",
  "tahun can only be used with periode=tahun": "Tahun hanya bisa dipakai untuk periode Per tahun.",
  "Attendance for this event has been confirmed or points were given; it cannot be deleted.":
    "Kehadiran event ini sudah dikonfirmasi atau poin sudah diberikan; event tidak bisa dihapus.",
  "Attendance for this event has been confirmed or the participant has points from it; the participant cannot be removed.":
    "Kehadiran event ini sudah dikonfirmasi atau peserta sudah mendapat poin dari event ini; peserta tidak bisa dihapus atau dibatalkan.",
  "Attendance for this event has been confirmed; status can only be closed or completed.":
    "Kehadiran event ini sudah dikonfirmasi; status hanya bisa Ditutup atau Selesai.",
  "Attendance for this event has been confirmed; the event date (tglEvent) cannot be changed.":
    "Kehadiran event ini sudah dikonfirmasi; tanggal event tidak bisa diubah.",
  "Cannot confirm attendance for an event without participants.":
    "Tidak bisa mengonfirmasi kehadiran: event ini belum punya peserta.",
  // Drawing & hasil tim per event (F5a)
  "Invalid teams data.": "Data tim tidak valid.",
  "Team drawing is only available for football events.":
    "Drawing tim hanya tersedia untuk event fun football.",
  "At least one team is required.": "Minimal harus ada satu tim.",
  "Each team needs a color of 1 to 30 characters.": "Setiap tim harus punya warna (1-30 karakter).",
  "Each team must have a different color.": "Setiap tim harus memiliki warna yang berbeda.",
  "Unknown position. Allowed: GK, DEF, MID, FW.":
    "Posisi tidak dikenal. Yang diizinkan: GK, DEF, MID, FW.",
  "Each player must have a valid id.": "Setiap pemain harus punya id yang valid.",
  "At least one player must be assigned to a team.": "Minimal satu pemain harus masuk ke tim.",
  "Player or event no longer exists. Reload and try again.":
    "Pemain atau event sudah tidak ada. Muat ulang halaman lalu coba lagi.",
  // Galat umum server
  "Server error.": "Terjadi kesalahan di server. Silakan coba lagi.",
  "Invalid request data.": "Data permintaan tidak valid.",
  "Invalid JSON body.": "Data yang dikirim tidak valid.",
  "Request body too large.": "Data yang dikirim terlalu besar.",
  "Data not found.": "Data tidak ditemukan.",
  // Jadwal pertandingan, statistik & MOTM (F5b, pertandinganService.MSG)
  "Teams must be a list of at least 2 different positive whole team numbers.":
    "Minimal harus ada 2 tim yang berbeda.",
  "putaran must be one of: 1, 2": "Putaran harus 1 atau 2.",
  "Event data must be an object.": "Data yang dikirim tidak valid.",
  "jenis must be one of: gol, kartu_kuning, kartu_merah":
    "Jenis kejadian harus gol, kartu kuning, atau kartu merah.",
  "tim must be a positive whole team number.": "Tim tidak valid.",
  "tim must be one of the two teams of this match.":
    "Tim harus salah satu dari dua tim di pertandingan ini.",
  "playerId must be a positive whole number or empty.": "Pemain tidak valid.",
  "assistPlayerId must be a positive whole number or empty.": "Pemain assist tidak valid.",
  "bunuhDiri must be true or false.": "Nilai gol bunuh diri tidak valid.",
  "menit must be a whole number between 0 and 200 or empty.":
    "Menit harus bilangan bulat 0 sampai 200, atau dikosongkan.",
  "A card must name the player.": "Kartu wajib mencantumkan pemain.",
  "Assist can only be recorded for a goal.": "Assist hanya bisa dicatat untuk gol.",
  "Own goal can only be recorded for a goal.": "Gol bunuh diri hanya bisa dicatat untuk gol.",
  "An own goal must name the player.": "Gol bunuh diri wajib mencantumkan pemain.",
  "An own goal cannot have an assist.": "Gol bunuh diri tidak boleh punya assist.",
  "An assist needs a known scorer.": "Assist hanya bisa dicatat bila pencetak gol diketahui.",
  "The assist player cannot be the scorer.": "Pemberi assist tidak boleh sama dengan pencetak gol.",
  "The player is not on a team in this event.": "Pemain tidak ada di tim mana pun di event ini.",
  "The player is not on the team given in tim.": "Pemain bukan anggota tim yang dipilih.",
  "For an own goal the player must be on the other team of this match.":
    "Untuk gol bunuh diri, pemain harus dari tim lawan di pertandingan ini.",
  "The assist player is not on a team in this event.":
    "Pemberi assist tidak ada di tim mana pun di event ini.",
  "The assist player is not on the team given in tim.": "Pemberi assist bukan anggota tim yang dipilih.",
  "The player was marked absent for this event.": "Pemain ditandai tidak hadir di event ini.",
  "The assist player was marked absent for this event.":
    "Pemberi assist ditandai tidak hadir di event ini.",
  "An event may have at most 50 matches.": "Satu event maksimal punya 50 pertandingan.",
  "A match may have at most 100 goals and cards.":
    "Satu pertandingan maksimal punya 100 gol dan kartu.",
  "Match not found": "Pertandingan tidak ditemukan.",
  "Goal or card not found": "Gol atau kartu tidak ditemukan.",
  "Matches are only available for football events.":
    "Pertandingan hanya tersedia untuk event fun football.",
  "Matches can only be scheduled for events with status closed or completed.":
    "Jadwal pertandingan hanya bisa dibuat untuk event berstatus Ditutup atau Selesai.",
  "Teams for this event have not been saved yet.": "Tim untuk event ini belum disimpan.",
  "timA and timB must be team numbers of this event.":
    "Tim A dan Tim B harus tim yang ada di event ini.",
  "timA and timB must be different teams.": "Tim A dan Tim B harus berbeda.",
  "timA must be a positive whole team number.": "Tim A tidak valid.",
  "timB must be a positive whole team number.": "Tim B tidak valid.",
  "waktuMulai must be a valid date or empty.": "Waktu mulai tidak valid.",
  "status must be one of: terjadwal, selesai": "Status pertandingan harus Terjadwal atau Selesai.",
  "Nothing to update. Send timA, timB, waktuMulai or status.": "Tidak ada perubahan yang dikirim.",
  "This event already has matches; delete them before creating a round robin schedule.":
    "Event ini sudah punya pertandingan; hapus semua pertandingan sebelum membuat jadwal round robin.",
  "This match already has goals or cards; delete them first.":
    "Pertandingan ini sudah punya gol atau kartu; hapus dulu gol dan kartunya.",
  "Goals, cards, finished matches and MOTM can only be recorded for events with status closed or completed, on or after the event date.":
    "Gol, kartu, pertandingan selesai, dan MOTM hanya bisa dicatat untuk event berstatus Ditutup atau Selesai, pada atau setelah tanggal event.",
  "playerId must be a positive whole number, or null to remove the MOTM.": "Pemain MOTM tidak valid.",
  "The MOTM must be a player on a team in this event.": "MOTM harus pemain yang masuk tim di event ini.",
  "The MOTM was marked absent for this event.": "Pemain MOTM ditandai tidak hadir di event ini.",
  // Voting MOTM (services/motmVotingService.js)
  "MOTM voting is only available for football events.": "Voting MOTM hanya untuk event fun football.",
  "playerId must be a positive whole number.": "Pilih pemain terlebih dahulu.",
  "MOTM voting is not open. It opens on the event date once teams are saved, for events with status closed or completed.":
    "Voting MOTM belum dibuka. Voting dibuka pada tanggal event setelah tim disimpan (event berstatus Ditutup atau Selesai).",
  "MOTM voting is closed.": "Voting MOTM sudah ditutup.",
  "Only players on a team in this event can vote.": "Hanya pemain yang masuk tim di event ini yang bisa memilih.",
  "You were marked absent for this event and cannot vote.": "Kamu ditandai tidak hadir di event ini sehingga tidak bisa memilih.",
  "You cannot vote for yourself.": "Kamu tidak bisa memilih diri sendiri.",
  "The chosen player is not on a team in this event or was marked absent.":
    "Pemain yang dipilih tidak ada di tim event ini atau ditandai tidak hadir.",
  "There are no valid votes yet. Wait for votes, or set the MOTM manually.":
    "Belum ada suara yang sah. Tunggu suara masuk, atau tetapkan MOTM secara manual.",
  "Several players have the most votes. Choose one of them as MOTM.":
    "Ada beberapa pemain dengan suara terbanyak. Pilih salah satunya sebagai MOTM.",
  "The chosen player does not have the most votes.": "Pemain yang dipilih bukan peraih suara terbanyak.",
  "Player or match no longer exists. Reload and try again.":
    "Pemain atau pertandingan sudah tidak ada. Muat ulang halaman lalu coba lagi.",
  "The data was changed at the same time. Reload and try again.":
    "Data diubah oleh pengguna lain pada saat yang sama. Muat ulang halaman lalu coba lagi.",
  "Teams cannot be saved again because this event already has matches.":
    "Tim tidak bisa disimpan ulang karena event ini sudah punya pertandingan. Hapus semua pertandingan terlebih dahulu.",
  "This event has matches; the number of teams, formation, type and status draft/open cannot be changed.":
    "Event ini sudah punya pertandingan; jumlah tim, formasi, jenis, dan status Draft/Dibuka tidak bisa diubah.",
  "This event has a MOTM; the number of teams, formation, type and status draft/open cannot be changed.":
    "Event ini sudah punya MOTM; jumlah tim, formasi, jenis, dan status Draft/Dibuka tidak bisa diubah.",
  "This event has matches or a MOTM; it cannot be deleted.":
    "Event ini sudah punya pertandingan atau MOTM; event tidak bisa dihapus.",
  "This event has matches or the player is its MOTM; the participant cannot be removed.":
    "Event ini sudah punya pertandingan atau pemain ini MOTM event; peserta tidak bisa dihapus.",
  // Link dokumentasi event (dokumentasiService.MSG); "Event not found" sudah ada di atas.
  "Documentation link not found": "Link dokumentasi tidak ditemukan.",
  "url is required.": "Link wajib diisi.",
  "url must be a valid https link.": "Link harus berupa alamat https yang valid.",
  "url must be at most 2048 characters.": "Link maksimal 2048 karakter.",
  "judul must be text of at most 120 characters.": "Judul maksimal 120 karakter.",
  "jenis must be one of: foto, video, lainnya": "Jenis harus foto, video, atau lainnya.",
  "urutan must be a whole number from 1 to 1000.": "Urutan harus angka 1 sampai 1000.",
  "Nothing to update.": "Tidak ada yang diubah.",
  "An event can have at most 20 documentation links.": "Satu event maksimal 20 link dokumentasi.",
  "This link is already saved for this event.": "Link ini sudah tersimpan di event ini.",
  "Request body must be an object.": "Data yang dikirim tidak valid.",
  // HTM & status bayar peserta (pembayaranService.MSG, registrationService.MSG)
  "Nothing to update. Send sudahBayar and/or catatan.": "Tidak ada perubahan status bayar atau catatan yang dikirim.",
  "sudahBayar must be true or false.": "Status bayar tidak valid.",
  "catatan must be text of at most 200 characters (no control characters except new lines).":
    "Catatan maksimal 200 karakter, berupa teks biasa (boleh beberapa baris).",
  "Your payment is already recorded; contact the admin to cancel.":
    "Pembayaran Anda sudah tercatat; hubungi admin untuk membatalkan pendaftaran.",
  // Pot per event (potEventService.MSG); "Event not found"/"Participant not found" sudah ada di atas.
  "Send pot as a non-empty list of { participantId, pot }.": "Data pot kosong atau tidak valid.",
  "Each item needs a whole number participantId and a pot from 1 to 5 (or null to use the player's skill pot).":
    "Setiap pot harus bilangan bulat 1 sampai 5 (atau ikut skill pot master pemain).",
  "Each participant may appear only once.": "Peserta yang sama tercantum lebih dari sekali.",
  "The list has too many items (at most 500).":
    "Data pot terlalu banyak (maksimal 500). Muat ulang halaman lalu coba lagi.",
  "Event pots are only available for football events.":
    "Pot per event hanya tersedia untuk event fun football.",
  // Warna jersey saat drawing event (randomizerService.WARNA_MSG); duplikat warna sudah ada di atas.
  "warna must be a list of team colors.": "Data warna jersey tidak valid.",
  "Each color in warna must be text of 1 to 30 characters.": "Setiap warna jersey harus 1-30 karakter.",
  "Each color in warna must be an active team color.":
    "Setiap warna jersey harus warna jersey yang aktif. Muat ulang halaman lalu coba lagi.",
  // Rate limit login
  "Too many login attempts. Please try again later.": TOO_MANY_REQUESTS_MESSAGE,
  // Pencarian daftar event (riwayat event)
  "q must be text of at most 100 characters.": "Kata kunci maksimal 100 karakter.",
  "pemain must be text of at most 60 characters.": "Nama pemain maksimal 60 karakter.",
  "dari and sampai must be valid dates (YYYY-MM-DD).": "Tanggal tidak valid.",
  "dari must be on or before sampai.": 'Tanggal "dari" harus sebelum atau sama dengan "sampai".',
  "waktu must be one of: lalu, akan": "Pilihan waktu tidak valid.",
  "urut must be one of: terbaru, terlama": "Pilihan urutan tidak valid.",
  // Merchandise: katalog (merchandiseService.MSG). "Request body must be an object." dan
  // "Nothing to update." sudah ada di atas.
  "Merchandise not found": "Barang merchandise tidak ditemukan.",
  "fotoUrl must be a valid https link (or empty).":
    "URL foto harus berupa alamat https yang valid (atau dikosongkan).",
  "ukuran must not contain the same size twice.": "Ukuran yang sama tidak boleh dicantumkan dua kali.",
  "aktif must be true or false.": "Status aktif tidak valid.",
  "status must be one of: buka, tutup": "Filter status tidak valid. Pilih Dibuka atau Ditutup.",
  "Sizes that still have active orders cannot be removed or renamed.":
    "Ukuran yang masih punya pesanan aktif tidak bisa dihapus atau diganti namanya.",
  "Cannot switch between sized and unsized while the item has active orders.":
    "Barang yang sudah punya pesanan aktif tidak bisa diubah dari berukuran ke tanpa ukuran (atau sebaliknya).",
  "Merchandise with orders cannot be deleted; deactivate it instead.":
    "Barang yang sudah punya pesanan tidak bisa dihapus; nonaktifkan saja.",
  // Merchandise: pesanan (pesananMerchandiseService.MSG). NOT_LINKED sudah ada di atas.
  "Your player is not active.": "Data pemain Anda tidak aktif. Hubungi admin.",
  "Order not found": "Pesanan tidak ditemukan.",
  "ukuran must be one of the sizes of this item.": "Pilih salah satu ukuran yang tersedia untuk barang ini.",
  "This item has no sizes; ukuran must be empty.": "Barang ini tidak punya pilihan ukuran.",
  "Pre-order for this item is closed.": "Pre-order barang ini sudah ditutup.",
  "Only orders with status dipesan can be cancelled.":
    "Hanya pesanan berstatus Dipesan yang bisa dibatalkan.",
  "dari (the current status) is required when changing status.":
    "Status asal wajib dikirim saat mengubah status. Muat ulang halaman lalu coba lagi.",
  "Order status has changed; reload.":
    "Status pesanan sudah berubah. Muat ulang halaman lalu coba lagi.",
  "pesananIds must not contain the same id twice.": "Pesanan yang sama terpilih lebih dari sekali.",
};

// Pesan dengan bagian dinamis: [regex, fungsi pembuat pesan Indonesia].
const ERROR_PATTERNS = [
  [/^Position (GK|DEF|MID|FW) is full\.$/, (m) => `Posisi ${m[1]} sudah penuh.`],
  [
    /^Quota cannot be lower than the number of registered participants \((\d+)\)\.$/,
    (m) => `Kuota tidak boleh lebih kecil dari jumlah peserta terdaftar (${m[1]}).`,
  ],
  [
    /^New formation\/number of teams leaves (\d+) place\(s\) for (\w+), but (\d+) participant\(s\) are registered at \w+\.$/,
    (m) =>
      `Formasi/jumlah tim baru hanya menyisakan ${m[1]} tempat untuk ${m[2]}, padahal sudah ada ${m[3]} peserta terdaftar di ${m[2]}.`,
  ],
  [
    /^New formation\/number of teams leaves (\d+) place\(s\), but (\d+) participant\(s\) are registered\.$/,
    (m) =>
      `Formasi/jumlah tim baru hanya menyisakan ${m[1]} tempat, padahal sudah ada ${m[2]} peserta terdaftar.`,
  ],
  [
    /^kehadiran may contain at most (\d+) items\.$/,
    (m) => `Maksimal ${m[1]} peserta per penyimpanan kehadiran.`,
  ],
  // Drawing & hasil tim per event (F5a)
  [
    /^Number of teams must match the event \(expected (\d+)\)\.$/,
    (m) => `Jumlah tim harus sama dengan event (seharusnya ${m[1]}).`,
  ],
  [
    /^Each teamId must be a unique whole number from 1 to (\d+)\.$/,
    (m) => `Setiap nomor tim harus unik, bilangan bulat 1 sampai ${m[1]}.`,
  ],
  [
    /^Player (\S+) is not a participant of this event\.$/,
    (m) => `Pemain ${m[1]} bukan peserta event ini.`,
  ],
  [/^Player (\S+) appears more than once\.$/, (m) => `Pemain ${m[1]} tercantum lebih dari sekali.`],
  [
    /^warna must have exactly one color per team \((\d+)\)\.$/,
    (m) => `Pilih tepat satu warna jersey untuk setiap tim (${m[1]} tim).`,
  ],
  [
    /^tahun must be a year between (\d+) and (\d+)$/,
    (m) => `Tahun harus antara ${m[1]} dan ${m[2]}.`,
  ],
  // Merchandise: katalog (merchandiseService.MSG, batas angka diambil dari pesan server)
  [
    /^nama is required and must be plain text of at most (\d+) characters\.$/,
    (m) => `Nama barang wajib diisi, berupa teks biasa maksimal ${m[1]} karakter.`,
  ],
  [
    /^deskripsi must be text of at most (\d+) characters\.$/,
    (m) => `Deskripsi maksimal ${m[1]} karakter.`,
  ],
  [/^fotoUrl must be at most (\d+) characters\.$/, (m) => `URL foto maksimal ${m[1]} karakter.`],
  [
    /^harga must be a whole number from (\d+) to (\d+)\.$/,
    (m) => `Harga harus bilangan bulat ${formatAngkaId(m[1])} sampai ${formatAngkaId(m[2])} rupiah.`,
  ],
  [
    /^ukuran must be a list of at most (\d+) sizes, each 1 to (\d+) characters \(letters, digits, space, - or \/\)\.$/,
    (m) =>
      `Maksimal ${m[1]} ukuran, masing-masing 1-${m[2]} karakter (huruf, angka, spasi, - atau /).`,
  ],
  [
    /^batasPesan must be a valid date and time \(year (\d+)-(\d+)\)\.$/,
    (m) => `Batas pesan harus tanggal dan jam yang valid (tahun ${m[1]}-${m[2]}).`,
  ],
  // Merchandise: pesanan & status (pesananMerchandiseService.MSG)
  [
    /^jumlah must be a whole number from (\d+) to (\d+)\.$/,
    (m) => `Jumlah harus bilangan bulat ${m[1]} sampai ${m[2]}.`,
  ],
  [
    /^keterangan must be plain text of at most (\d+) characters\.$/,
    (m) => `Keterangan berupa teks biasa satu baris, maksimal ${m[1]} karakter.`,
  ],
  [
    /^catatanAdmin must be plain text of at most (\d+) characters\.$/,
    (m) => `Catatan admin berupa teks biasa satu baris, maksimal ${m[1]} karakter.`,
  ],
  [
    /^You can have at most (\d+) active orders for this item\.$/,
    (m) => `Anda maksimal boleh punya ${m[1]} pesanan aktif untuk barang ini.`,
  ],
  [/^status must be one of: dipesan, /, () => "Status pesanan tidak valid."],
  [/^dari must be one of: /, () => "Status asal pesanan tidak valid."],
  [/^ke must be one of: /, () => "Status tujuan pesanan tidak valid."],
  [
    /^Cannot change order status from (\w+) to (\w+)\.$/,
    (m) =>
      `Status pesanan tidak bisa diubah dari ${labelStatusPesanan(m[1])} ke ${labelStatusPesanan(m[2])}. ` +
      "Status hanya bisa maju atau mundur satu langkah, dan pembatalan hanya dari Dipesan atau Dibayar.",
  ],
  [
    /^pesananIds must be a list of 1 to (\d+) order ids\.$/,
    (m) => `Pilih 1 sampai ${m[1]} pesanan.`,
  ],
  [
    /^Order status has changed; reload\. (\d+) of (\d+) orders are missing or no longer have the expected status; nothing was changed\.$/,
    (m) =>
      `Status pesanan sudah berubah: ${m[1]} dari ${m[2]} pesanan tidak ditemukan atau statusnya sudah berbeda. ` +
      "Tidak ada yang diubah. Muat ulang halaman lalu coba lagi.",
  ],
];

/** "10000000" -> "10.000.000" (untuk pesan galat). */
function formatAngkaId(text) {
  const n = Number(text);
  return Number.isFinite(n) ? n.toLocaleString("id-ID") : text;
}

// Pesan validasi event: server menggabungkan beberapa pesan dengan ", ",
// jadi tiap frasa diganti di dalam string.
const VALIDATION_PHRASES = [
  ['Invalid formation format. Expected: DEF-MID-FW (e.g., "4-4-2")', 'Format formasi tidak valid (contoh: "4-4-2")'],
  ["Formation must contain valid numbers", "Formasi harus berisi angka yang valid"],
  ["Judul must be less than 200 characters", "Judul maksimal 200 karakter"],
  ["Judul is required", "Judul wajib diisi"],
  ["tglEvent is required", "Tanggal event wajib diisi"],
  ["tglEvent must be a valid date", "Tanggal event tidak valid"],
  ["Number of teams must be between 2 and 10", "Jumlah tim harus 2 sampai 10"],
  ["Formasi is required for football events", "Formasi wajib diisi untuk event fun football"],
  ["jumlahTim is required for football events", "Jumlah tim wajib diisi untuk event fun football"],
  ["jenisKegiatan is required for non-football events", "Jenis kegiatan wajib diisi untuk event non-football"],
  ["jenisKegiatan must be less than 100 characters", "Jenis kegiatan maksimal 100 karakter"],
  ["jenisKegiatan must be text", "Jenis kegiatan harus berupa teks"],
  ["jenis must be one of: football, non_football", "Jenis event tidak valid"],
  ["status must be one of: draft, open, closed, completed", "Status event tidak valid"],
  ["nilaiPoin must be a whole number >= 0", "Nilai poin harus bilangan bulat 0 atau lebih"],
  [
    "kuota must be a whole number >= 1 (or empty for no limit)",
    "Kuota harus bilangan bulat 1 atau lebih (kosongkan bila tanpa batas)",
  ],
  ["batasDaftar must be a valid date", "Batas daftar tidak valid"],
  ["batasDaftar must be on or before tglEvent", "Batas daftar harus sebelum atau sama dengan tanggal event"],
  [
    "htm must be a whole number from 0 to 10000000 (or empty).",
    "HTM harus bilangan bulat 0 sampai 10.000.000 (kosongkan bila belum ditentukan).",
  ],
];

// Frasa validasi dengan batas angka (nilaiPoin 0..100000, kuota 1..10000);
// rumusan server bisa bervariasi, jadi dicocokkan dengan regex dan angkanya diambil.
const VALIDATION_PATTERNS = [
  [
    /nilaiPoin must be (?:a whole number |an integer )?(?:between )?(\d+) (?:and|to|-) (\d+)/g,
    (_, min, max) => `Nilai poin harus bilangan bulat ${min} sampai ${max}`,
  ],
  [
    /kuota must be (?:a whole number |an integer )?(?:between )?(\d+) (?:and|to|-) (\d+)(?: \(or empty for no limit\))?/g,
    (_, min, max) => `Kuota harus bilangan bulat ${min} sampai ${max} (kosongkan bila tanpa batas)`,
  ],
  [/nilaiPoin must be (?:at most|<=) (\d+)/g, (_, max) => `Nilai poin maksimal ${max}`],
  [/kuota must be (?:at most|<=) (\d+)/g, (_, max) => `Kuota maksimal ${max}`],
];

/** Terjemahkan pesan error server yang dikenal; pesan lain dikembalikan apa adanya. */
export function translateError(message) {
  if (!message) return message;
  if (ERROR_MESSAGES[message]) return ERROR_MESSAGES[message];
  for (const [pattern, build] of ERROR_PATTERNS) {
    const m = message.match(pattern);
    if (m) return build(m);
  }
  let translated = message;
  for (const [en, id] of VALIDATION_PHRASES) {
    translated = translated.split(en).join(id);
  }
  for (const [pattern, build] of VALIDATION_PATTERNS) {
    translated = translated.replace(pattern, build);
  }
  return translated;
}

// --- Pendaftaran event (F3) ---

/** GET /events/:id/quota -> data kuota, status pendaftaran, dan terdaftarSaya. */
export async function getEventQuota(eventId) {
  const res = await apiJson(`/events/${eventId}/quota`);
  return res?.data || null;
}

/** Daftar diri sendiri ke event. posisi hanya untuk event fun football. */
export function registerForEvent(eventId, posisi) {
  return apiJson(`/events/${eventId}/registration`, {
    method: "POST",
    body: posisi ? { posisi } : {},
  });
}

/** Batalkan pendaftaran diri sendiri. */
export function cancelEventRegistration(eventId) {
  return apiJson(`/events/${eventId}/registration`, { method: "DELETE" });
}

// --- Daftar tunggu event (rencana 2026-12-22) ---
// entri: { id, urutan, posisi, player: { id, nama }, didaftarkanOleh: "self"|"admin", dibuatPada }

/** GET /events/:id/daftar-tunggu (member + admin) -> entri urut posisi lalu urutan. */
export async function getDaftarTunggu(eventId) {
  const res = await apiJson(`/events/${idUrl(eventId)}/daftar-tunggu`);
  return Array.isArray(res?.data) ? res.data : [];
}

/** POST /events/:id/daftar-tunggu (member sendiri). posisi hanya untuk fun football. -> entri */
export async function masukDaftarTunggu(eventId, posisi) {
  const res = await apiJson(`/events/${idUrl(eventId)}/daftar-tunggu`, {
    method: "POST",
    body: posisi ? { posisi } : {},
  });
  return res?.data || null;
}

/** DELETE /events/:id/daftar-tunggu (member sendiri): keluar dari daftar tunggu. */
export async function keluarDaftarTunggu(eventId) {
  const res = await apiJson(`/events/${idUrl(eventId)}/daftar-tunggu`, { method: "DELETE" });
  return res?.data || null;
}

/** POST /events/:id/daftar-tunggu/admin (admin) body { playerId, posisi? } -> entri */
export async function tambahDaftarTungguAdmin(eventId, playerId, posisi) {
  const body = { playerId: Number(playerId) };
  if (posisi) body.posisi = posisi;
  const res = await apiJson(`/events/${idUrl(eventId)}/daftar-tunggu/admin`, { method: "POST", body });
  return res?.data || null;
}

/** DELETE /events/:id/daftar-tunggu/:entriId (admin). */
export async function hapusDaftarTunggu(eventId, entriId) {
  const res = await apiJson(`/events/${idUrl(eventId)}/daftar-tunggu/${idUrl(entriId)}`, {
    method: "DELETE",
  });
  return res?.data || null;
}

/** POST /events/:id/daftar-tunggu/:entriId/jadikan-peserta (admin) -> peserta baru (409 bila tidak ada slot). */
export async function jadikanPesertaDariDaftarTunggu(eventId, entriId) {
  const res = await apiJson(
    `/events/${idUrl(eventId)}/daftar-tunggu/${idUrl(entriId)}/jadikan-peserta`,
    { method: "POST" }
  );
  return res?.data || null;
}

// --- Status bayar & catatan peserta (admin) ---

/**
 * PUT /events/:id/participants/:participantId/pembayaran (admin).
 * body: { sudahBayar?: boolean, catatan?: string|null } (minimal satu).
 * @returns {Promise<object|null>} baris peserta terbaru (dengan player)
 */
export async function ubahPembayaranPeserta(eventId, participantId, body) {
  const res = await apiJson(`/events/${eventId}/participants/${participantId}/pembayaran`, {
    method: "PUT",
    body,
  });
  return res?.data || null;
}

/**
 * PUT /events/:id/participants/:participantId (admin): pindahkan peserta fun football ke posisi lain.
 * Server mengecek kuota posisi tujuan, menolak 409 bila tim sudah disimpan, dan menaikkan daftar tunggu
 * posisi lama bila ada slot (rencana 2026-12-25).
 * @returns {Promise<object|null>} baris peserta terbaru
 */
export async function ubahPosisiPeserta(eventId, participantId, posisiUntukEvent) {
  const res = await apiJson(`/events/${idUrl(eventId)}/participants/${idUrl(participantId)}`, {
    method: "PUT",
    body: { posisiUntukEvent },
  });
  return res?.data || null;
}

// --- Kehadiran & poin (F4) ---

/** GET /events/:id/attendance (admin) -> ringkasan kehadiran + peserta. */
export async function getEventAttendance(eventId) {
  const res = await apiJson(`/events/${eventId}/attendance`);
  return res?.data || null;
}

/** PUT /events/:id/attendance (admin). kehadiran: [{participantId, hadir: boolean}]. */
export async function saveEventAttendance(eventId, kehadiran) {
  const res = await apiJson(`/events/${eventId}/attendance`, {
    method: "PUT",
    body: { kehadiran },
  });
  return res?.data || null;
}

/** POST /events/:id/attendance/confirm (admin). Tidak bisa dibatalkan. */
export async function confirmEventAttendance(eventId) {
  const res = await apiJson(`/events/${eventId}/attendance/confirm`, { method: "POST" });
  return res?.data || null;
}

/**
 * GET /points/leaderboard. periode "semua" (tanpa tahun) atau "tahun" (+ tahun YYYY).
 * @returns {Promise<{periode, tahun, peringkat: Array}>}
 */
export async function getLeaderboard(periode = "semua", tahun) {
  const params = new URLSearchParams({ periode });
  if (periode === "tahun" && tahun) params.set("tahun", String(tahun));
  const res = await apiJson(`/points/leaderboard?${params}`);
  return res?.data || null;
}

/**
 * GET /leaderboard/statistik. kategori: gol | assist | motm | kartu_kuning | kartu_merah.
 * periode "semua" (tanpa tahun) atau "tahun" (+ tahun YYYY), sama dengan getLeaderboard.
 * @returns {Promise<{kategori, periode, tahun, peringkat: Array<{rank, playerId, nama, jumlah, jumlahEvent}>}>}
 */
export async function getLeaderboardStatistik(kategori, periode = "semua", tahun) {
  const params = new URLSearchParams({ kategori: String(kategori), periode });
  if (periode === "tahun" && tahun) params.set("tahun", String(tahun));
  const res = await apiJson(`/leaderboard/statistik?${params}`);
  return res?.data || null;
}

// --- Drawing & hasil tim per event (F5a) ---

/** GET /config/colors -> [{colorName, hexCode, ...}] warna jersey aktif (publik). */
export async function getTeamColors() {
  const res = await apiJson("/config/colors");
  return Array.isArray(res?.data) ? res.data : [];
}

/**
 * POST /events/:id/randomize (admin): pratinjau acak, BELUM disimpan.
 * options.warna (opsional): nama warna aktif, satu per tim, diberikan berurutan ke tim 1..n.
 * Tanpa warna: warna aktif diacak server (perilaku lama).
 * Tiap pemain membawa `pot` (efektif untuk event ini) dan `skillPot` (master).
 * @returns {Promise<{teams: Array, cadangan: Array}>}
 */
export async function randomizeEventTeams(eventId, { warna } = {}) {
  const init = { method: "POST" };
  if (Array.isArray(warna)) init.body = { warna };
  const res = await apiJson(`/events/${eventId}/randomize`, init);
  return { teams: res?.data?.teams || [], cadangan: res?.data?.cadangan || [] };
}

/**
 * PUT /events/:id/pot (admin). pot: [{ participantId, pot: 1..5 | null }] (null = ikut skillPot master).
 * Tidak mengubah skillPot master pemain.
 * @returns {Promise<Array<{participantId, playerId, potUntukEvent, potEfektif}>>} semua peserta event
 */
export async function simpanPotEvent(eventId, pot) {
  const res = await apiJson(`/events/${eventId}/pot`, { method: "PUT", body: { pot } });
  return Array.isArray(res?.data) ? res.data : [];
}

/**
 * PUT /events/:id (admin) hanya untuk jumlah tim (2..10). Ditolak 409 bila kapasitas
 * turun di bawah jumlah peserta atau event sudah punya pertandingan.
 * updatedAtAwal: `updatedAt` event yang sedang tampil; bila event sudah berubah di server,
 * ditolak 409 dengan code "EVENT_BERUBAH" (lihat galatEventBerubah di aksiEvent.js).
 * @returns {Promise<object|null>} event terbaru
 */
export async function ubahJumlahTimEvent(eventId, jumlahTim, updatedAtAwal) {
  const res = await apiJson(`/events/${eventId}`, { method: "PUT", body: { jumlahTim, updatedAtAwal } });
  return res?.data || null;
}

/**
 * POST /events/:id/save-teams (admin). teams dari pratinjau; pemain dikirim hanya id-nya.
 * Event draft/open menjadi closed setelah disimpan.
 * @returns {Promise<Array>} hasil tersimpan [{teamNumber, teamColor, players}]
 */
export async function saveEventTeams(eventId, teams) {
  const body = {
    teams: teams.map((t) => ({
      teamId: t.teamId,
      teamColor: t.teamColor,
      players: Object.fromEntries(
        ["GK", "DEF", "MID", "FW"].map((pos) => [
          pos,
          (t.players?.[pos] || []).map((p) => ({ id: p.id })),
        ])
      ),
    })),
  };
  const res = await apiJson(`/events/${eventId}/save-teams`, { method: "POST", body });
  return Array.isArray(res?.data) ? res.data : [];
}

/** GET /events/:id/teams -> hasil tim tersimpan (kosong bila belum ada). */
export async function getEventTeams(eventId) {
  const res = await apiJson(`/events/${eventId}/teams`);
  return Array.isArray(res?.data) ? res.data : [];
}

// --- Jadwal pertandingan, statistik & MOTM (F5b) ---
// Semua tulis (admin) membalas ringkasan terbaru dengan bentuk yang sama seperti GET.

/**
 * GET /events/:id/pertandingan -> ringkasan:
 * { eventId, jenis, status, bolehDicatat, tim: [{teamNumber, teamColor}],
 *   pertandingan: [{id, urutan, timA, timB, warnaA, warnaB, waktuMulai, status, skorA, skorB, kejadian}],
 *   rekapPemain: [{playerId, nama, teamNumber, gol, assist, golBunuhDiri, kartuKuning, kartuMerah}],
 *   motm: {id, nama} | null }
 */
export async function getEventPertandingan(eventId) {
  const res = await apiJson(`/events/${eventId}/pertandingan`);
  return res?.data || null;
}

/** POST /events/:id/pertandingan (admin). waktuMulai: ISO 8601 lengkap dengan offset, atau null. */
export async function createPertandingan(eventId, { timA, timB, waktuMulai = null }) {
  const res = await apiJson(`/events/${eventId}/pertandingan`, {
    method: "POST",
    body: { timA, timB, waktuMulai },
  });
  return res?.data || null;
}

/** POST /events/:id/pertandingan/round-robin (admin). putaran 1 atau 2. */
export async function createRoundRobin(eventId, putaran = 1) {
  const res = await apiJson(`/events/${eventId}/pertandingan/round-robin`, {
    method: "POST",
    body: { putaran },
  });
  return res?.data || null;
}

/** PUT /events/:id/pertandingan/:pertandinganId (admin). changes: sebagian dari {timA, timB, waktuMulai, status}. */
export async function updatePertandingan(eventId, pertandinganId, changes) {
  const res = await apiJson(`/events/${eventId}/pertandingan/${pertandinganId}`, {
    method: "PUT",
    body: changes,
  });
  return res?.data || null;
}

/** DELETE /events/:id/pertandingan/:pertandinganId (admin). Ditolak 409 bila sudah ada gol/kartu. */
export async function deletePertandingan(eventId, pertandinganId) {
  const res = await apiJson(`/events/${eventId}/pertandingan/${pertandinganId}`, { method: "DELETE" });
  return res?.data || null;
}

/** POST .../kejadian (admin). kejadian: {jenis, tim, playerId?, assistPlayerId?, bunuhDiri?, menit?}. */
export async function addKejadian(eventId, pertandinganId, kejadian) {
  const res = await apiJson(`/events/${eventId}/pertandingan/${pertandinganId}/kejadian`, {
    method: "POST",
    body: kejadian,
  });
  return res?.data || null;
}

/** DELETE .../kejadian/:kejadianId (admin). */
export async function deleteKejadian(eventId, pertandinganId, kejadianId) {
  const res = await apiJson(`/events/${eventId}/pertandingan/${pertandinganId}/kejadian/${kejadianId}`, {
    method: "DELETE",
  });
  return res?.data || null;
}

/** PUT /events/:id/motm (admin). playerId angka untuk menetapkan, null untuk menghapus. */
/** GET /events/:id/motm/voting. Member: kandidat, saya, motm. Admin juga: perolehan, suara, teratas. */
export async function getMotmVoting(eventId) {
  const res = await apiJson(`/events/${eventId}/motm/voting`);
  return res?.data || null;
}

/** POST /events/:id/motm/vote: pilih (atau ganti) suara sendiri. */
export async function pilihMotm(eventId, playerId) {
  const res = await apiJson(`/events/${eventId}/motm/vote`, { method: "POST", body: { playerId } });
  return res?.data || null;
}

/** POST /events/:id/motm/voting/tutup (admin). playerId hanya saat suara terbanyak seri. */
export async function tutupMotmVoting(eventId, playerId = null) {
  const res = await apiJson(`/events/${eventId}/motm/voting/tutup`, {
    method: "POST",
    body: playerId ? { playerId } : {},
  });
  return res?.data || null;
}

export async function setEventMotm(eventId, playerId) {
  const res = await apiJson(`/events/${eventId}/motm`, {
    method: "PUT",
    body: { playerId: playerId ?? null },
  });
  return res?.data || null;
}

// --- Link dokumentasi event ---
// Semua tulis (admin) membalas daftar lengkap terbaru dengan bentuk yang sama seperti GET.
// item: { id, url, judul, jenis: "foto"|"video"|"lainnya", urutan, createdAt }

/** GET /events/:id/dokumentasi -> daftar link (urut `urutan`). Event draft 404 untuk member. */
export async function getEventDokumentasi(eventId) {
  const res = await apiJson(`/events/${eventId}/dokumentasi`);
  return Array.isArray(res?.data) ? res.data : [];
}

/** POST /events/:id/dokumentasi (admin). link: { url, judul?, jenis? }. */
export async function tambahDokumentasi(eventId, { url, judul, jenis }) {
  const res = await apiJson(`/events/${eventId}/dokumentasi`, {
    method: "POST",
    body: { url, judul, jenis },
  });
  return Array.isArray(res?.data) ? res.data : [];
}

/** PUT /events/:id/dokumentasi/:dokumentasiId (admin). changes: sebagian dari { url, judul, jenis, urutan }. */
export async function ubahDokumentasi(eventId, dokumentasiId, changes) {
  const res = await apiJson(`/events/${eventId}/dokumentasi/${dokumentasiId}`, {
    method: "PUT",
    body: changes,
  });
  return Array.isArray(res?.data) ? res.data : [];
}

/** DELETE /events/:id/dokumentasi/:dokumentasiId (admin). */
export async function hapusDokumentasi(eventId, dokumentasiId) {
  const res = await apiJson(`/events/${eventId}/dokumentasi/${dokumentasiId}`, { method: "DELETE" });
  return Array.isArray(res?.data) ? res.data : [];
}

// --- Detail event (riwayat event, halaman /events/:id) ---

/**
 * GET /events/:id -> event + participants + teams (sudah disaring server per peran:
 * member tanpa noHp, tanpa field bayar/catatan/pot, hadir null sebelum konfirmasi).
 * Event draft 404 untuk member.
 */
export async function getEventDetail(eventId) {
  const res = await apiJson(`/events/${encodeURIComponent(eventId)}`);
  return res?.data || null;
}

// --- Pencarian daftar event (riwayat event) ---

/** Parameter yang dikenal GET /events; kunci lain diabaikan. */
const PARAM_CARI_EVENT = ["q", "pemain", "dari", "sampai", "waktu", "urut", "status", "jenis", "limit", "offset"];

/**
 * GET /events dengan filter: { q, pemain, dari, sampai, waktu, urut, status, jenis, limit, offset }.
 * Nilai kosong (undefined/null/"" atau teks berisi spasi saja) tidak dikirim.
 * Mengembalikan { events, pagination: { total, limit, offset } }.
 */
export async function cariEvent(filter = {}, options = {}) {
  const params = new URLSearchParams();
  for (const key of PARAM_CARI_EVENT) {
    const value = filter?.[key];
    if (value === undefined || value === null) continue;
    const text = String(value).trim();
    if (text !== "") params.append(key, text);
  }
  const qs = params.toString();
  const res = await apiJson(qs ? `/events?${qs}` : "/events", options);
  return {
    events: Array.isArray(res?.events) ? res.events : [],
    pagination: res?.pagination || null,
  };
}

// --- Drawing Tim tanpa event (pengacakan generik, admin) ---
// Endpoint dan logika sama dengan halaman Configuration/Results lama (kini satu halaman /drawing).
// Catatan: warna jersey per event berasal dari tabel teamColor (GET /config/colors), bukan dari
// konfigurasi ini, dan belum punya UI pengelola.

/** GET /config (admin) -> konfigurasi drawing: { jumlah_tim, clr, gk, pots, ... }. */
export async function getKonfigurasiDrawing() {
  return apiJson("/config");
}

/** POST /config (admin): simpan konfigurasi drawing. */
export async function simpanKonfigurasiDrawing(config) {
  const data = await apiJson("/config", { method: "POST", body: config });
  if (!data?.success) {
    throw new ApiError(translateError(data?.error) || "Gagal menyimpan pengaturan.", 500, data);
  }
  return data;
}

/**
 * POST /randomize (kapabilitas drawingGenerik: admin, EO) -> [{ teamId, players }].
 * config (opsional): { jumlah_tim, clr, gk, pots } dikirim sebagai `{ config }` dan dipakai
 * untuk acak ini saja, TIDAK disimpan. Tanpa config: server memakai konfigurasi tersimpan.
 */
export async function acakTimDrawing(config) {
  const init = { method: "POST" };
  if (config) init.body = { config };
  return apiJson("/randomize", init);
}

// --- Beranda ---

/** GET /players dengan filter opsional ({ isActive: true }, ...). Member menerima data tanpa noHp. */
export async function getPlayers(filter = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filter || {})) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  const qs = params.toString();
  const res = await apiJson(qs ? `/players?${qs}` : "/players");
  return Array.isArray(res?.data) ? res.data : [];
}

// --- Merchandise: katalog (peta fitur 5.1) ---
// item member: { id, nama, deskripsi, fotoUrl, fotoVersi, jenis, harga, ukuran: string[], batasPesan, dibuka }
//   jenis: "jersey" | "lainnya"; fotoVersi: versi foto unggahan atau null.
// item admin : + { aktif, jumlahPesananAktif, dibuatOleh, createdAt, updatedAt }

const idUrl = (id) => encodeURIComponent(String(id));

/**
 * GET /merchandise. status opsional: "buka" | "tutup".
 * Member hanya menerima barang aktif; admin menerima semua.
 * @returns {Promise<Array>}
 */
export async function getDaftarMerchandise(status, options = {}) {
  const qs = status ? `?${new URLSearchParams({ status })}` : "";
  const res = await apiJson(`/merchandise${qs}`, options);
  return Array.isArray(res?.data) ? res.data : [];
}

/** GET /merchandise/:id. Barang nonaktif 404 untuk member. */
export async function getMerchandise(merchandiseId) {
  const res = await apiJson(`/merchandise/${idUrl(merchandiseId)}`);
  return res?.data || null;
}

/**
 * POST /merchandise (admin).
 * body: { nama, deskripsi?, fotoUrl?, harga, ukuran: string[] ([] = tanpa ukuran),
 *         batasPesan: ISO (tanpa offset = WIB), aktif?: boolean }
 * @returns {Promise<object|null>} item admin
 */
export async function buatMerchandise(body) {
  const res = await apiJson("/merchandise", { method: "POST", body });
  return res?.data || null;
}

/** PUT /merchandise/:id (admin), parsial. Ditolak 409 bila ukuran yang masih dipesan dihapus. */
export async function ubahMerchandise(merchandiseId, changes) {
  const res = await apiJson(`/merchandise/${idUrl(merchandiseId)}`, { method: "PUT", body: changes });
  return res?.data || null;
}

/** DELETE /merchandise/:id (admin). Ditolak 409 bila sudah ada pesanan. */
export async function hapusMerchandise(merchandiseId) {
  const res = await apiJson(`/merchandise/${idUrl(merchandiseId)}`, { method: "DELETE" });
  return res?.data || null;
}

// --- Merchandise: foto unggahan (rencana 2026-12-21) ---

/**
 * PUT /merchandise/:id/foto (admin): body mentah gambar (Blob JPEG/PNG/WebP, maks. 1 MB).
 * @returns {Promise<object|null>} item admin (dengan fotoVersi baru)
 */
export async function unggahFotoMerchandise(merchandiseId, blob) {
  try {
    const res = await apiKirimBiner(`/merchandise/${idUrl(merchandiseId)}/foto`, {
      method: "PUT",
      body: blob,
      contentType: blob?.type,
    });
    return res?.data || null;
  } catch (err) {
    // Platform (mis. Vercel, body > 4,5 MB) bisa menolak dengan 413 bukan-JSON sebelum Express.
    if (err instanceof ApiError && err.status === 413 && !err.data?.error) {
      throw new ApiError(PESAN_FOTO_413, 413, err.data);
    }
    throw err;
  }
}

export const PESAN_FOTO_413 = "Ukuran foto maksimal 1 MB.";

/** DELETE /merchandise/:id/foto (admin). @returns {Promise<object|null>} item admin (fotoVersi null) */
export async function hapusFotoMerchandise(merchandiseId) {
  const res = await apiJson(`/merchandise/${idUrl(merchandiseId)}/foto`, { method: "DELETE" });
  return res?.data || null;
}

// Cache object URL foto per "id:fotoVersi" dengan hitungan pemakai.
// - Versi baru untuk id yang sama menandai versi lama usang: di-revoke saat tak dipakai lagi.
// - Entri tak terpakai disimpan (dipakai ulang saat kembali ke katalog) sampai MAKS_CACHE_FOTO.
// - Logout (clearSession) me-revoke semuanya.
const fotoCache = new Map(); // kunci -> { id, url, promise, pemakai, usang }
const MAKS_CACHE_FOTO = 40;

function revokeEntri(kunci, entri) {
  if (entri.url) URL.revokeObjectURL(entri.url);
  fotoCache.delete(kunci);
}

function rapikanCacheFoto() {
  for (const [kunci, entri] of fotoCache) {
    if (entri.pemakai <= 0 && entri.usang && entri.url) revokeEntri(kunci, entri);
  }
  let lebih = fotoCache.size - MAKS_CACHE_FOTO;
  for (const [kunci, entri] of fotoCache) {
    if (lebih <= 0) break;
    if (entri.pemakai <= 0 && entri.url) {
      revokeEntri(kunci, entri);
      lebih -= 1;
    }
  }
}

/** Revoke semua object URL foto (logout). */
function kosongkanCacheFoto() {
  for (const [kunci, entri] of fotoCache) revokeEntri(kunci, entri);
  fotoCache.clear();
}

/**
 * Muat foto unggahan barang sebagai object URL (GET /merchandise/:id/foto dengan token,
 * karena <img src> tidak bisa membawa header Authorization). Pemanggil WAJIB memanggil
 * lepasFotoMerchandise(id, versi) setelah selesai (mis. saat unmount).
 * Galat: ApiError (404 = tanpa foto; 401 ditangani apiFetch seperti panggilan lain).
 * @returns {Promise<string>} object URL
 */
export function ambilFotoMerchandise(merchandiseId, fotoVersi) {
  const kunci = `${merchandiseId}:${fotoVersi}`;
  let entri = fotoCache.get(kunci);
  if (!entri) {
    for (const lain of fotoCache.values()) {
      if (String(lain.id) === String(merchandiseId)) lain.usang = true;
    }
    entri = { id: merchandiseId, url: null, promise: null, pemakai: 0, usang: false };
    // ?v= agar cache HTTP browser (max-age) tidak mengembalikan foto versi lama.
    const path = `/merchandise/${idUrl(merchandiseId)}/foto?${new URLSearchParams({ v: String(fotoVersi) })}`;
    entri.promise = (async () => {
      const res = await apiFetch(path);
      if (!res.ok) {
        let data = null;
        try {
          data = await res.json();
        } catch {
          data = null;
        }
        throw new ApiError(translateError(data?.error) || `Foto gagal dimuat (status ${res.status}).`, res.status, data);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      if (fotoCache.get(kunci) !== entri) {
        // Cache dikosongkan (logout) selama memuat.
        URL.revokeObjectURL(url);
        throw new ApiError("Foto tidak lagi diperlukan.", 0);
      }
      entri.url = url;
      rapikanCacheFoto();
      return url;
    })();
    entri.promise.catch(() => {
      if (fotoCache.get(kunci) === entri) fotoCache.delete(kunci);
    });
    fotoCache.set(kunci, entri);
    rapikanCacheFoto();
  }
  entri.pemakai += 1;
  return entri.promise;
}

/** Lepas satu pemakai foto; object URL di-revoke bila usang atau cache penuh. */
export function lepasFotoMerchandise(merchandiseId, fotoVersi) {
  const entri = fotoCache.get(`${merchandiseId}:${fotoVersi}`);
  if (!entri) return;
  entri.pemakai = Math.max(0, entri.pemakai - 1);
  rapikanCacheFoto();
}

// --- Merchandise: pesanan (peta fitur 5.2-5.4) ---
// pesanan member: { id, merchandiseId, ukuran, jumlah, hargaSatuan, totalHarga, keterangan,
//                   status, createdAt, bisaDibatalkan, nomorPunggung, namaSet (jersey; selain itu null),
//                   merchandise: { id, nama, fotoUrl } }

/**
 * POST /merchandise/:id/pesanan. Pemesan selalu akun yang login (playerId dari server).
 * ukuran null/"" untuk barang tanpa ukuran; keterangan opsional (maks. 100).
 * @returns {Promise<object|null>} pesanan member
 */
export async function pesanMerchandise(merchandiseId, { ukuran, jumlah, keterangan, nomorPunggung, namaSet }) {
  const body = { ukuran: ukuran || null };
  if (jumlah !== undefined) body.jumlah = jumlah;
  if (keterangan) body.keterangan = keterangan;
  // Khusus jersey (nomor 0-99 sebagai angka, nama set); barang lainnya tidak mengirim field ini.
  if (nomorPunggung !== undefined && nomorPunggung !== null) body.nomorPunggung = nomorPunggung;
  if (namaSet !== undefined && namaSet !== null) body.namaSet = namaSet;
  const res = await apiJson(`/merchandise/${idUrl(merchandiseId)}/pesanan`, { method: "POST", body });
  return res?.data || null;
}

/** GET /me/pesanan-merchandise -> pesanan milik sendiri (terbaru dulu). */
export async function getPesananSaya() {
  const res = await apiJson("/me/pesanan-merchandise");
  return Array.isArray(res?.data) ? res.data : [];
}

/** POST /me/pesanan-merchandise/:pesananId/batal. Hanya status dipesan dan sebelum batas pesan. */
export async function batalkanPesananSaya(pesananId) {
  const res = await apiJson(`/me/pesanan-merchandise/${idUrl(pesananId)}/batal`, { method: "POST" });
  return res?.data || null;
}

/**
 * GET /merchandise/:id/pesanan (admin). status opsional (dipesan, dibayar, ...).
 * Item admin: kolom pesanan + { playerId, catatanAdmin, dibuatOleh, statusDiubahPada,
 * statusDiubahOleh, updatedAt, pemain: { id, nama, noHp } }.
 * @returns {Promise<Array>}
 */
export async function getPesananMerchandiseAdmin(merchandiseId, status) {
  const qs = status ? `?${new URLSearchParams({ status })}` : "";
  const res = await apiJson(`/merchandise/${idUrl(merchandiseId)}/pesanan${qs}`);
  return Array.isArray(res?.data) ? res.data : [];
}

/**
 * GET /me/profile -> profil pemain milik akun sendiri (totalPoin, events, ...),
 * atau null bila akun belum terhubung ke pemain.
 */
export async function getMyProfile() {
  const res = await apiJson("/me/profile");
  return res?.data || null;
}

/**
 * GET /me/profile beserta tanda `belumAdaPemain` (rencana 2026-12-28, D6):
 * -> { profile: object|null, belumAdaPemain: boolean }.
 */
export async function getProfilSaya() {
  const res = await apiJson("/me/profile");
  return { profile: res?.data || null, belumAdaPemain: res?.belumAdaPemain === true };
}

/**
 * POST /me/pemain (rencana 2026-12-28, D6): lengkapi data pemain untuk akun yang belum punya pemain.
 * Hanya { nama, posisiDefault, email? }; No. HP diambil server dari username. 409 bila akun sudah
 * terhubung ke pemain, belum diverifikasi, atau nomornya dipakai pemain lain.
 * @returns {Promise<object|null>} profil (bentuk sama dengan getMyProfile)
 */
export async function lengkapiDataPemain({ nama, posisiDefault, email }) {
  const body = { nama, posisiDefault };
  if (email) body.email = email;
  const res = await apiJson("/me/pemain", { method: "POST", body });
  return res?.data || null;
}

/**
 * PUT /me/profile (rencana 2026-12-26): ubah data pemain milik sendiri. Hanya field yang diizinkan dikirim:
 * { nama?, email? (""/null = hapus), posisiDefault? }; server menolak field lain (400).
 * @returns {Promise<object|null>} profil terbaru (bentuk sama dengan getMyProfile)
 */
export async function ubahProfilSaya({ nama, email, posisiDefault } = {}) {
  const body = {};
  if (nama !== undefined) body.nama = nama;
  if (email !== undefined) body.email = email;
  if (posisiDefault !== undefined) body.posisiDefault = posisiDefault;
  const res = await apiJson("/me/profile", { method: "PUT", body });
  return res?.data || null;
}

/**
 * PUT /merchandise/:id/pesanan/:pesananId (admin).
 * changes: { status?, dari? (wajib bila status dikirim), catatanAdmin? (null = hapus) }.
 * @returns {Promise<object|null>} pesanan admin terbaru
 */
export async function ubahPesananMerchandise(merchandiseId, pesananId, changes) {
  const res = await apiJson(`/merchandise/${idUrl(merchandiseId)}/pesanan/${idUrl(pesananId)}`, {
    method: "PUT",
    body: changes,
  });
  return res?.data || null;
}

/**
 * POST /merchandise/:id/pesanan/status (admin): ubah massal, semua atau tidak sama sekali.
 * @returns {Promise<{diubah: number}>}
 */
export async function ubahStatusPesananMassal(merchandiseId, { pesananIds, dari, ke }) {
  const res = await apiJson(`/merchandise/${idUrl(merchandiseId)}/pesanan/status`, {
    method: "POST",
    body: { pesananIds, dari, ke },
  });
  return res?.data || { diubah: 0 };
}

/**
 * GET /merchandise/:id/rekap (admin).
 * @returns {Promise<{merchandise, ukuran, perUkuran, total, daftarPemesan}|null>}
 */
export async function getRekapMerchandise(merchandiseId) {
  const res = await apiJson(`/merchandise/${idUrl(merchandiseId)}/rekap`);
  return res?.data || null;
}

// --- Keuangan event dan jurnal (admin; rencana 2026-12-21-keuangan-event-dan-jurnal) ---

/** Isi respons: `{ data }` dibuka bila ada, selain itu objek apa adanya (kontrak memakai objek langsung). */
function isiRespons(res) {
  if (res && typeof res === "object" && !Array.isArray(res) && Object.prototype.hasOwnProperty.call(res, "data")) {
    return res.data;
  }
  return res ?? null;
}

/** Parameter kueri keuangan: hanya kunci yang dikenal dan bernilai. */
function kueriKeuangan(params, kunci) {
  const qs = new URLSearchParams();
  for (const k of kunci) {
    const v = params?.[k];
    if (v === undefined || v === null) continue;
    const teks = String(v).trim();
    if (teks !== "") qs.append(k, teks);
  }
  const s = qs.toString();
  return s ? `?${s}` : "";
}

/**
 * GET /events/:id/keuangan (admin) -> { event, kategori, htmOtomatis, baris, total, posting,
 * bisaPosting, alasanTidakBisaPosting, jurnal }.
 */
export async function ambilKeuanganEvent(eventId) {
  return isiRespons(await apiJson(`/events/${idUrl(eventId)}/keuangan`));
}

/** POST /events/:id/keuangan (admin). body: { kategori, jumlah, keterangan? } -> baris baru. */
export async function tambahBarisKeuangan(eventId, { kategori, jumlah, keterangan }) {
  const res = await apiJson(`/events/${idUrl(eventId)}/keuangan`, {
    method: "POST",
    body: { kategori, jumlah, keterangan },
  });
  return isiRespons(res);
}

/** PUT /events/:id/keuangan/:barisId (admin). changes: sebagian dari { kategori, jumlah, keterangan }. */
export async function ubahBarisKeuangan(eventId, barisId, changes) {
  const res = await apiJson(`/events/${idUrl(eventId)}/keuangan/${idUrl(barisId)}`, {
    method: "PUT",
    body: changes,
  });
  return isiRespons(res);
}

/** DELETE /events/:id/keuangan/:barisId (admin) -> 204. */
export async function hapusBarisKeuangan(eventId, barisId) {
  await apiJson(`/events/${idUrl(eventId)}/keuangan/${idUrl(barisId)}`, { method: "DELETE" });
  return true;
}

/** POST /events/:id/keuangan/posting (admin) -> keuangan event terbaru (bentuk sama dengan GET). */
export async function postingJurnalEvent(eventId) {
  return isiRespons(await apiJson(`/events/${idUrl(eventId)}/keuangan/posting`, { method: "POST" }));
}

/** POST /events/:id/keuangan/batal-posting (admin) -> keuangan event terbaru (jurnal pembalik ditulis). */
export async function batalPostingJurnalEvent(eventId) {
  return isiRespons(await apiJson(`/events/${idUrl(eventId)}/keuangan/batal-posting`, { method: "POST" }));
}

/**
 * GET /keuangan/ringkasan?dari=&sampai= (admin; tanggal "YYYY-MM-DD" WIB, opsional) ->
 * { periode, saldoKas, totalPemasukan, totalPengeluaran, selisih, perAkun, perEvent, belumDiposting }.
 */
export async function ambilRingkasanKeuangan({ dari, sampai } = {}, options = {}) {
  const qs = kueriKeuangan({ dari, sampai }, ["dari", "sampai"]);
  return isiRespons(await apiJson(`/keuangan/ringkasan${qs}`, options));
}

/**
 * GET /keuangan/jurnal?dari=&sampai=&page=&pageSize= (admin; pageSize maks 100) ->
 * { items, total, page, pageSize }.
 */
export async function ambilJurnalKeuangan({ dari, sampai, page, pageSize } = {}, options = {}) {
  const qs = kueriKeuangan({ dari, sampai, page, pageSize }, ["dari", "sampai", "page", "pageSize"]);
  const res = isiRespons(await apiJson(`/keuangan/jurnal${qs}`, options));
  return {
    items: Array.isArray(res?.items) ? res.items : [],
    total: Number(res?.total) || 0,
    page: Number(res?.page) || 1,
    pageSize: Number(res?.pageSize) || Number(pageSize) || 20,
  };
}

// --- Aksi sesi ---

/**
 * Login: POST /login. Bila berhasil, sesi disimpan di localStorage (persist true,
 * "Ingat saya di perangkat ini") atau sessionStorage (persist false).
 * Galat jaringan dilempar sebagai ApiError code "NETWORK" (lihat apiFetch).
 * @returns {Promise<{ok: boolean, status: number, data: object|null, headers: Headers}>}
 *   ok true berarti sesi sudah tersimpan dan data.user tersedia.
 */
export async function login(username, password, { persist = false } = {}) {
  const res = await apiFetch("/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  const ok = Boolean(res.ok && data?.success && data.token && data.user);
  if (ok) setSession(data.token, data.user, { persist: Boolean(persist) });
  return { ok, status: res.status, data, headers: res.headers };
}

/**
 * Logout: minta server mencabut semua sesi user (POST /logout), lalu hapus sesi
 * lokal. Error jaringan/server diabaikan agar user tetap bisa keluar.
 */
export async function logout() {
  if (getToken()) {
    try {
      await apiFetch("/logout", { method: "POST" });
    } catch (err) {
      console.error("Logout ke server gagal (diabaikan):", err);
    }
  }
  clearSession();
}

/**
 * Segarkan data user dari GET /me (role, playerId, mustChangePassword, terverifikasi dibaca
 * ulang server dari DB). Dipanggil saat aplikasi dimuat dan saat kembali dibuka, jadi
 * verifikasi oleh admin terlihat tanpa login ulang. Sesi hanya ditulis bila data berubah.
 * 401 ditangani apiFetch (logout); galat lain dilempar ke pemanggil.
 */
export async function segarkanSesi() {
  if (!getToken()) return null;
  const data = await apiJson("/me");
  const user = data?.user || null;
  if (user && JSON.stringify(user) !== JSON.stringify(getUser())) setSession(null, user);
  return user;
}

/**
 * Ganti password sendiri. Server mencabut token lama dan memberi token baru,
 * jadi token + user baru wajib disimpan. Error 400 dilempar sebagai ApiError
 * (pesan sudah diterjemahkan); sesi TIDAK dihapus.
 * @returns {Promise<object>} user terbaru
 */
export async function changeOwnPassword(currentPassword, newPassword) {
  const data = await apiJson("/me/password", {
    method: "POST",
    body: { currentPassword, newPassword },
  });
  if (!data?.token || !data?.user) {
    throw new ApiError("Respons server tidak lengkap.", 500, data);
  }
  // Tanpa options.persist: ditulis ke penyimpanan yang sama dengan sesi saat ini.
  setSession(data.token, data.user);
  return data.user;
}

// --- Daftar member mandiri (publik, rencana 2026-12-19) ---
// Halaman /daftar hanya untuk yang belum login (App mengalihkan user login ke /), jadi
// tidak ada token yang terpasang. Galat 400/409/429 dilempar sebagai ApiError
// (429: err.retryAfter berisi detik tunggu).

/**
 * POST /daftar/cek-nohp -> { terdaftar, bisaKlaim } (rencana 2026-12-28):
 * - { false, false }: nomor baru, form daftar biasa;
 * - { true, true }: pemain ada tanpa akun, layar buat akun (klaim);
 * - { true, false }: nomor dikenal lainnya, layar Masuk / Lupa password.
 */
export async function cekNoHpDaftar(noHp) {
  const data = await apiJson("/daftar/cek-nohp", { method: "POST", body: { noHp } });
  const terdaftar = data?.terdaftar === true;
  return { terdaftar, bisaKlaim: terdaftar && data?.bisaKlaim === true };
}

/**
 * POST /daftar/klaim (rencana 2026-12-28, K1-K3): buat akun untuk pemain yang sudah ada tanpa akun.
 * Hanya { noHp, password }. -> { username, terverifikasi: false, menungguPersetujuan: true }.
 * Akun tidak bisa login sampai disetujui admin. 409 bila nomor tidak bisa diklaim.
 */
export async function klaimAkunPemain({ noHp, password }) {
  const data = await apiJson("/daftar/klaim", { method: "POST", body: { noHp, password } });
  return data?.data || null;
}

/**
 * POST /daftar -> { username, nama, terverifikasi: false }. Akun langsung bisa login,
 * tetapi belum bisa daftar event / pesan merchandise sampai diverifikasi admin.
 * `email` opsional: hanya dikirim bila tidak kosong.
 */
export async function daftarMember({ noHp, nama, posisiDefault, password, email }) {
  const body = { noHp, nama, posisiDefault, password };
  if (email) body.email = email;
  const data = await apiJson("/daftar", { method: "POST", body });
  return data?.data || null;
}

// --- Lupa password (rencana 2026-12-23) ---

/**
 * POST /lupa-password (publik, tanpa token) -> { pesan }. Jawaban selalu sama apa pun
 * nomornya. 400 (format nomor) dan 429 (err.retryAfter) dilempar sebagai ApiError.
 */
export async function ajukanLupaPassword(noHp) {
  const data = await apiJson("/lupa-password", { method: "POST", body: { noHp }, tanpaToken: true });
  return { pesan: typeof data?.data?.pesan === "string" ? data.data.pesan : "" };
}

/**
 * GET /permintaan-reset-password (admin) -> permintaan menunggu, terlama dulu:
 * [{ id, dibuatPada, user: { id, username }, pemain: { id, nama, noHp } | null }]
 */
export async function getPermintaanResetPassword() {
  const data = await apiJson("/permintaan-reset-password");
  return Array.isArray(data?.data) ? data.data : [];
}

/**
 * POST /permintaan-reset-password/:id/setujui (admin)
 * -> { passwordSementara, username, nama, noHp } (hanya sekali; tidak disimpan server).
 */
export async function setujuiPermintaanReset(id) {
  const data = await apiJson(`/permintaan-reset-password/${encodeURIComponent(id)}/setujui`, { method: "POST" });
  return data?.data || null;
}

/** POST /permintaan-reset-password/:id/tolak (admin) -> { id, status: "ditolak" } */
export async function tolakPermintaanReset(id) {
  const data = await apiJson(`/permintaan-reset-password/${encodeURIComponent(id)}/tolak`, { method: "POST" });
  return data?.data || null;
}

/**
 * POST /users/:id/reset-password (admin).
 * - `password` diisi: password ketikan admin -> { passwordSementara: null }.
 * - `password` kosong: body `{ acak: true }` (tanpa password), server membuat 6 digit
 *   -> { passwordSementara }.
 */
export async function resetPasswordUser(id, password) {
  const body = password ? { password } : { acak: true };
  const data = await apiJson(`/users/${encodeURIComponent(id)}/reset-password`, { method: "POST", body });
  return { passwordSementara: data?.data?.passwordSementara ?? null };
}

// --- Kelola User (admin) ---

/** GET /users (admin) -> daftar user, termasuk daftarMandiri, disetujuiPada, status (unverified|aktif|nonaktif). */
export async function getUsers() {
  const data = await apiJson("/users");
  return Array.isArray(data?.data) ? data.data : [];
}

/**
 * POST /users/:id/setujui (admin): verifikasi akun daftar mandiri (Unverified -> Aktif;
 * ikut mengaktifkan akun dan pemainnya bila nonaktif).
 */
export async function setujuiUser(id) {
  const data = await apiJson(`/users/${encodeURIComponent(id)}/setujui`, { method: "POST" });
  return data?.data || null;
}

/**
 * POST /users/:id/tolak (admin): hapus permanen akun daftar mandiri yang belum
 * diverifikasi beserta pemainnya. Untuk akun klaim pemain (`klaimPemain`), hanya akunnya
 * yang dihapus; data pemain tetap. -> { id, username }
 */
export async function tolakUser(id) {
  const data = await apiJson(`/users/${encodeURIComponent(id)}/tolak`, { method: "POST" });
  return data?.data || null;
}
