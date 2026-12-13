import { useSyncExternalStore } from "react";

// Base URL sama seperti sebelumnya: VITE_API_URL, atau "/api" (relatif) bila tidak diset.
export const API_URL = import.meta.env.VITE_API_URL || "/api";

const TOKEN_KEY = "authToken";
const USER_KEY = "authUser";
export const LOGOUT_EVENT = "auth:logout";
export const MUST_CHANGE_PASSWORD_EVENT = "auth:must-change-password";
export const MUST_CHANGE_PASSWORD_CODE = "MUST_CHANGE_PASSWORD";
export const MIN_PASSWORD = 8;

/** Halaman awal per peran: admin ke Configuration, member ke daftar event. */
export const homeFor = (user) => (user?.role === "admin" ? "/" : "/events");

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

/** Hook: user yang sedang login ({id, username, role, playerId, mustChangePassword}) atau null. */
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
 * - 403 dengan code MUST_CHANGE_PASSWORD: sesi ditandai wajib ganti password dan
 *   event MUST_CHANGE_PASSWORD_EVENT dikirim (App mengarahkan ke /change-password).
 *   Response tetap dikembalikan.
 * - 403 lain: Response dikembalikan apa adanya; body berisi {error} yang bisa ditampilkan.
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
  if (res.status === 403 && token) {
    let data = null;
    try {
      data = await res.clone().json();
    } catch {
      data = null;
    }
    if (data?.code === MUST_CHANGE_PASSWORD_CODE) {
      markMustChangePassword();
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
        : res.status === 503
          ? "Server sedang sibuk, silakan coba lagi."
          : `Permintaan gagal (status ${res.status}).`;
    const message =
      data?.code === MUST_CHANGE_PASSWORD_CODE
        ? "Anda wajib mengganti password terlebih dahulu."
        : translateError(data?.error) || fallback;
    throw new ApiError(message, res.status, data);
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
    /^tahun must be a year between (\d+) and (\d+)$/,
    (m) => `Tahun harus antara ${m[1]} dan ${m[2]}.`,
  ],
];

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

// --- Drawing & hasil tim per event (F5a) ---

/** GET /config/colors -> [{colorName, hexCode, ...}] warna jersey aktif (publik). */
export async function getTeamColors() {
  const res = await apiJson("/config/colors");
  return Array.isArray(res?.data) ? res.data : [];
}

/**
 * POST /events/:id/randomize (admin): pratinjau acak, BELUM disimpan.
 * @returns {Promise<{teams: Array, cadangan: Array}>}
 */
export async function randomizeEventTeams(eventId) {
  const res = await apiJson(`/events/${eventId}/randomize`, { method: "POST" });
  return { teams: res?.data?.teams || [], cadangan: res?.data?.cadangan || [] };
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

// --- Aksi sesi ---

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
  setSession(data.token, data.user);
  return data.user;
}
