const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const bcrypt = require("bcryptjs");
const { randomize } = require("./randomizer");
const { requireAuth, requireRole, requireKapabilitas } = require("./middleware/auth");
const { ROLES } = require("./services/roles");
const { KAP, bisa } = require("./services/kapabilitas");
const { forViewer } = require("./services/playerPrivacy");
const {
  eventForViewer,
  participantsForViewer,
  eventListForViewer,
  newParticipantForViewer,
  participantForViewer,
} = require("./services/attendancePrivacy");

// Import services
const prisma = require("./services/database");
const playerService = require("./services/playerService");
const eventService = require("./services/eventService");
const formationService = require("./services/formationService");
const randomizerService = require("./services/randomizerService");
const drawingGenerikService = require("./services/drawingGenerikService");
const authService = require("./services/authService");
const userService = require("./services/userService");
const memberService = require("./services/memberService");
const registrationService = require("./services/registrationService");
const pointService = require("./services/pointService");
const leaderboardStatistikService = require("./services/leaderboardStatistikService");
const pertandinganService = require("./services/pertandinganService");
const motmVotingService = require("./services/motmVotingService");
const dokumentasiService = require("./services/dokumentasiService");
const keuanganService = require("./services/keuanganService");
const pembayaranService = require("./services/pembayaranService");
const potEventService = require("./services/potEventService");
const merchandiseService = require("./services/merchandiseService");
const pesananMerchandiseService = require("./services/pesananMerchandiseService");
const fotoMerchandiseService = require("./services/fotoMerchandiseService");
const loginRateLimit = require("./services/loginRateLimitService");
const rateLimitPublik = require("./services/rateLimitPublikService");
const daftarService = require("./services/daftarService");
const daftarTungguService = require("./services/daftarTungguService");
const lupaPasswordService = require("./services/lupaPasswordService");
const { toHttpError } = require("./services/errors");

// Access levels (see CLAUDE.md, F1; rencana 2026-12-27 bagian 3.4):
// - memberOnly: any logged-in active user (staff roles included)
// - perlu(KAP.x): a staff capability from services/kapabilitas.js (admin has all)
// - adminOnly: admin-only work (POST /api/config, player data and accounts,
//   users, approval of self-registration, password reset requests)
const memberOnly = [requireAuth];
const adminOnly = [requireAuth, requireRole(ROLES.ADMIN)];
const perlu = (kap) => [requireAuth, requireKapabilitas(kap)];

// Sends { error } for a caught error. ServiceError messages (validation,
// not found, conflict) are meant for the user and are sent as is. Anything
// else is logged in full here and the client only gets a generic message.
function sendServiceError(res, error, logMessage) {
  const { status, message, expected, code } = toHttpError(error);
  if (!expected) {
    console.error(logMessage, error);
  }
  // { error } or, for a ServiceError with a code (e.g. BELUM_TERVERIFIKASI), { error, code }.
  return res.status(status).json(code ? { error: message, code } : { error: message });
}

const app = express();
const port = process.env.PORT || 3001;

app.use(
  cors({
    origin: true,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    exposedHeaders: ["Retry-After"],
  }),
);
app.use(express.json());

const configPath = path.join(__dirname, "config.json");

// Config must never carry credentials: users live in the users table.
function stripSecrets(config) {
  const { users: _users, ...rest } = config || {};
  return rest;
}

async function getConfig() {
  const row = await prisma.config.findUnique({ where: { key: "main" } });
  if (row) return stripSecrets(JSON.parse(row.value));
  // fallback: read from file and seed into DB
  const raw = fs.readFileSync(configPath, "utf8");
  const config = stripSecrets(JSON.parse(raw));
  await prisma.config.create({ data: { key: "main", value: JSON.stringify(config) } });
  return config;
}

// Serve frontend static files
app.use(express.static(path.join(__dirname, "public")));

// Endpoint for login (public). Response: { success, user, token }
// Rate limited (services/loginRateLimitService.js): every attempt is counted
// before the user lookup and bcrypt; when locked -> 429 + Retry-After.
app.post("/api/login", async (req, res) => {
  try {
    const { username, password } = req.body || {};
    const keys = loginRateLimit.kunciUntukLogin(
      username,
      loginRateLimit.clientIp(req),
      process.env.JWT_SECRET,
    );
    const batas = await loginRateLimit.catatPercobaan(keys);
    if (batas.terkunci) {
      res.set("Retry-After", String(batas.retryAfter));
      return res.status(429).json({
        success: false,
        error: loginRateLimit.MSG.TOO_MANY_ATTEMPTS,
        retryAfter: batas.retryAfter,
      });
    }
    const result = await authService.login(username, password);
    // Unverified self-registered accounts log in like any other account,
    // except a claim waiting for approval (below).
    const berhasil = Boolean(result && result.token);
    if (berhasil) await loginRateLimit.catatSukses(keys);
    await loginRateLimit.bersihkan();
    if (!berhasil && result && result.menungguPersetujuan) {
      // Right password, but a claim account (rencana 2026-12-28, K3) an admin
      // has not approved yet. Only reported when the password matched;
      // counted as a failed attempt.
      return res.status(403).json({ success: false, error: result.pesan, code: result.code });
    }
    if (!berhasil && result && result.kedaluwarsa) {
      // Right password, but an expired 6-digit temporary password (only
      // reported when the password matched; counted as a failed attempt).
      return res.status(401).json({ success: false, error: result.pesan });
    }
    if (!berhasil) {
      return res.json({ success: false });
    }
    res.json({ success: true, user: result.user, token: result.token });
  } catch (error) {
    if (error instanceof authService.AuthConfigError) {
      console.error("Login error: auth is not configured:", error.message);
    } else {
      console.error("Login error:", error);
    }
    res.status(500).json({ success: false, error: "Server error." });
  }
});

// ============================================
// SELF-REGISTRATION (public, rencana 2026-12-19)
// ============================================

// Counts one request per client IP (services/rateLimitPublikService.js).
// Sends 429 + Retry-After and returns false when the limit is reached.
async function lolosRateLimitPublik(req, res, jenis) {
  const batas = await rateLimitPublik.catatPublik(jenis, loginRateLimit.clientIp(req));
  if (!batas.terkunci) return true;
  res.set("Retry-After", String(batas.retryAfter));
  res.status(429).json({ error: rateLimitPublik.MSG_PUBLIK.TERLALU_BANYAK, retryAfter: batas.retryAfter });
  return false;
}

function sendDaftarError(res, error, logMessage) {
  if (error instanceof rateLimitPublik.RateLimitConfigError) {
    console.error(logMessage, error.message);
    return res.status(500).json({ error: "Server error." });
  }
  return sendServiceError(res, error, logMessage);
}

// { noHp } -> { terdaftar: boolean, bisaKlaim: boolean } (rencana 2026-12-28:
// bisaKlaim = an active player without account that POST /api/daftar/klaim
// accepts). Never any player data. 20 per IP per hour.
app.post("/api/daftar/cek-nohp", async (req, res) => {
  try {
    if (!(await lolosRateLimitPublik(req, res, "cek_hp"))) return;
    const hasil = await daftarService.cekNoHp((req.body || {}).noHp);
    res.json({ terdaftar: hasil.terdaftar, bisaKlaim: hasil.bisaKlaim });
  } catch (error) {
    sendDaftarError(res, error, "Error checking phone number:");
  }
});

// { noHp, nama, posisiDefault, password, email? } -> 201 { data: { username, nama, terverifikasi: false } }.
// The account is active (status Unverified) and can log in right away.
// 5 per IP per hour.
app.post("/api/daftar", async (req, res) => {
  try {
    if (!(await lolosRateLimitPublik(req, res, "daftar"))) return;
    const data = await daftarService.daftar(req.body || {});
    res.status(201).json({ data });
  } catch (error) {
    sendDaftarError(res, error, "Error registering member:");
  }
});

// Klaim pemain (public, rencana 2026-12-28 K2): { noHp, password } only (other
// fields 400) -> 201 { data: { username, terverifikasi: false,
// menungguPersetujuan: true } }. Creates an account linked to the existing
// player of that number; it cannot log in until an admin verifies it.
// 409 when the number cannot be claimed. Shares the 'daftar' rate limit.
app.post("/api/daftar/klaim", async (req, res) => {
  try {
    if (!(await lolosRateLimitPublik(req, res, "daftar"))) return;
    const data = await daftarService.klaim(req.body);
    res.status(201).json({ data });
  } catch (error) {
    sendDaftarError(res, error, "Error claiming player:");
  }
});

// Lupa password (public, rencana 2026-12-23). { noHp } -> 200
// { data: { pesan } }, the same answer for every valid number (registered or
// not, inactive, admin, already waiting); 400 for a bad format; 5 per IP per
// hour (rate limit jenis 'lupa_pw'). Nothing changes on the account until an
// admin approves.
app.post("/api/lupa-password", async (req, res) => {
  try {
    if (!(await lolosRateLimitPublik(req, res, "lupa_pw"))) return;
    const data = await lupaPasswordService.ajukan((req.body || {}).noHp, loginRateLimit.clientIp(req));
    res.json({ data });
  } catch (error) {
    sendDaftarError(res, error, "Error saving password reset request:");
  }
});

// Current user (from DB, via requireAuth):
// { user: { id, username, role, playerId, mustChangePassword, terverifikasi } }
app.get("/api/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// Change own password (any logged-in user; allowed while mustChangePassword).
// Revokes all older tokens and returns a new one: { success, user, token }
app.post("/api/me/password", requireAuth, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    const result = await authService.changeOwnPassword(req.user.id, currentPassword, newPassword);
    res.json({ success: true, user: result.user, token: result.token });
  } catch (error) {
    sendServiceError(res, error, "Error changing password:");
  }
});

// Own player profile + event history (read-only).
// { data: profile | null, belumAdaPemain: boolean } (belumAdaPemain: the
// account has no player yet, UI "Lengkapi data pemain", rencana 2026-12-28).
app.get("/api/me/profile", memberOnly, async (req, res) => {
  try {
    const profile = await memberService.getMyProfile(req.user);
    res.json({ data: profile, belumAdaPemain: memberService.belumAdaPemain(req.user) });
  } catch (error) {
    sendServiceError(res, error, "Error fetching profile:");
  }
});

// Own player data, self-edit (rencana 2026-12-26): body { nama?, email?, posisiDefault? } only;
// any other field -> 400. playerId comes from the account. { data: profile }
app.put("/api/me/profile", memberOnly, async (req, res) => {
  try {
    const profile = await memberService.ubahProfilSaya(req.user, req.body);
    res.json({ data: profile });
  } catch (error) {
    sendServiceError(res, error, "Error updating profile:");
  }
});

// Lengkapi data pemain (rencana 2026-12-28, D6): an account without a player
// creates its own. Body { nama, posisiDefault, email? } only (other fields
// 400); 409 when it already has a player, is not verified, or the number of
// its username belongs to another player. 201 { data: profile }.
app.post("/api/me/pemain", memberOnly, async (req, res) => {
  try {
    const profile = await memberService.buatPemainSaya(req.user, req.body);
    res.status(201).json({ data: profile });
  } catch (error) {
    sendServiceError(res, error, "Error creating own player:");
  }
});

// Logout: revokes every token of this user (tokenVersion + 1).
app.post("/api/logout", requireAuth, async (req, res) => {
  try {
    await authService.logout(req.user.id);
    res.json({ success: true });
  } catch (error) {
    sendServiceError(res, error, "Error logging out:");
  }
});

// Endpoint to get the current config
app.get("/api/config", perlu(KAP.DRAWING_GENERIK), async (req, res) => {
  try {
    const config = await getConfig();
    res.json(config);
  } catch (err) {
    console.error("Error reading config:", err);
    res.status(500).json({ error: "Failed to read config." });
  }
});

// Endpoint to update the config
app.post("/api/config", adminOnly, async (req, res) => {
  try {
    const newConfig = stripSecrets(req.body || {});
    await prisma.config.upsert({
      where: { key: "main" },
      update: { value: JSON.stringify(newConfig) },
      create: { key: "main", value: JSON.stringify(newConfig) },
    });
    res.json({ success: true, message: "Config updated successfully." });
  } catch (err) {
    console.error("Error writing config:", err);
    res.status(500).json({ error: "Failed to write config." });
  }
});

// Endpoint to run the randomization. Body { config: { jumlah_tim, clr, gk, pots } }
// is validated and used for this draw only (not saved); without `config` the
// stored config is used (services/drawingGenerikService.js).
app.post("/api/randomize", perlu(KAP.DRAWING_GENERIK), async (req, res) => {
  let configBody;
  try {
    configBody = drawingGenerikService.konfigurasiDariBody(req.body);
  } catch (error) {
    return sendServiceError(res, error, "Error validating drawing config:");
  }
  try {
    const config = configBody ?? (await getConfig());
    const teams = randomize(config);
    console.log("Randomization completed successfully.");
    res.json(teams);
  } catch (error) {
    console.error("Randomization error:", error);
    res.status(500).json({ error: "Failed to randomize teams." });
  }
});

// ============================================
// PLAYER ENDPOINTS
// ============================================

// Get all players
app.get("/api/players", memberOnly, async (req, res) => {
  try {
    // Account summary (userId, username, isActive): kelolaUser (admin only).
    // Players of unverified self-registered accounts: lihatPemainUnverified (admin only).
    const players = await playerService.getAllPlayers(req.query, {
      includeAccount: bisa(req.user, KAP.KELOLA_USER),
      sembunyikanUnverified: !bisa(req.user, KAP.LIHAT_PEMAIN_UNVERIFIED),
    });
    res.json({ data: forViewer(req.user, players) });
  } catch (error) {
    sendServiceError(res, error, "Error fetching players:");
  }
});

// Get player by ID
app.get("/api/players/:id", memberOnly, async (req, res) => {
  try {
    const player = await playerService.getPlayerById(req.params.id, {
      sembunyikanUnverified: !bisa(req.user, KAP.LIHAT_PEMAIN_UNVERIFIED),
    });
    res.json({ data: forViewer(req.user, player) });
  } catch (error) {
    sendServiceError(res, error, "Error fetching player:");
  }
});

// Create new player
app.post("/api/players", adminOnly, async (req, res) => {
  try {
    const player = await playerService.createPlayer(req.body || {});
    res.status(201).json({ data: player });
  } catch (error) {
    sendServiceError(res, error, "Error creating player:");
  }
});

// Update player
app.put("/api/players/:id", adminOnly, async (req, res) => {
  try {
    const player = await playerService.updatePlayer(req.params.id, req.body || {}, req.user);
    res.json({ data: player });
  } catch (error) {
    sendServiceError(res, error, "Error updating player:");
  }
});

// Delete player
app.delete("/api/players/:id", adminOnly, async (req, res) => {
  try {
    await playerService.deletePlayer(req.params.id, req.user);
    res.json({ success: true });
  } catch (error) {
    sendServiceError(res, error, "Error deleting player:");
  }
});

// Create a member login account for a player (admin)
app.post("/api/players/:id/account", adminOnly, async (req, res) => {
  try {
    const user = await userService.createAccountForPlayer(req.params.id, req.body || {});
    res.status(201).json({ data: user });
  } catch (error) {
    sendServiceError(res, error, "Error creating player account:");
  }
});

// Get player statistics
app.get("/api/players-stats", memberOnly, async (req, res) => {
  try {
    // Players of unverified self-registered accounts: counted for lihatPemainUnverified only.
    const stats = await playerService.getPlayerStats({
      sembunyikanUnverified: !bisa(req.user, KAP.LIHAT_PEMAIN_UNVERIFIED),
    });
    res.json({ data: stats });
  } catch (error) {
    sendServiceError(res, error, "Error fetching stats:");
  }
});

// ============================================
// EVENT ENDPOINTS
// ============================================

// Get all events (drafts hidden for non-admins; limit <= 100)
app.get("/api/events", memberOnly, async (req, res) => {
  try {
    const result = await eventService.getAllEvents(req.query, req.user);
    res.json(eventListForViewer(req.user, result));
  } catch (error) {
    sendServiceError(res, error, "Error fetching events:");
  }
});

// Get event by ID
app.get("/api/events/:id", memberOnly, async (req, res) => {
  try {
    const event = await eventService.getEventById(req.params.id, req.user);
    res.json({ data: eventForViewer(req.user, event) });
  } catch (error) {
    sendServiceError(res, error, "Error fetching event:");
  }
});

// Create new event
app.post("/api/events", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    const event = await eventService.createEvent(req.body || {});
    res.status(201).json({ data: event });
  } catch (error) {
    sendServiceError(res, error, "Error creating event:");
  }
});

// Update event (body must carry updatedAtAwal, see eventService.assertAdaPembanding)
app.put("/api/events/:id", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    eventService.assertAdaPembanding(req.body);
    const event = await eventService.updateEvent(req.params.id, req.body || {}, req.user);
    res.json({ data: event });
  } catch (error) {
    sendServiceError(res, error, "Error updating event:");
  }
});

// Delete event
app.delete("/api/events/:id", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    await eventService.deleteEvent(req.params.id);
    res.json({ success: true });
  } catch (error) {
    sendServiceError(res, error, "Error deleting event:");
  }
});

// ============================================
// EVENT PARTICIPANT ENDPOINTS
// ============================================

// Get participants for an event
app.get("/api/events/:id/participants", memberOnly, async (req, res) => {
  try {
    const event = await eventService.getEventById(req.params.id, req.user);
    res.json({ data: participantsForViewer(req.user, event) });
  } catch (error) {
    sendServiceError(res, error, "Error fetching participants:");
  }
});

// Add participant to event
app.post("/api/events/:id/participants", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    const { playerId, posisiUntukEvent } = req.body || {};
    const participant = await eventService.addParticipant(
      req.params.id,
      playerId,
      posisiUntukEvent,
    );
    // Same view as GET participants for this viewer (no email etc. for staff).
    res.status(201).json({ data: newParticipantForViewer(req.user, participant) });
  } catch (error) {
    sendServiceError(res, error, "Error adding participant:");
  }
});

// Update participant position
app.put(
  "/api/events/:eventId/participants/:participantId",
  perlu(KAP.KELOLA_EVENT),
  async (req, res) => {
    try {
      const { posisiUntukEvent } = req.body || {};
      const participant = await eventService.updateParticipant(
        req.params.eventId,
        req.params.participantId,
        posisiUntukEvent,
      );
      // Same view as GET participants for this viewer. The route needs
      // kelolaEvent, which sees `hadir` regardless of confirmation.
      res.json({ data: participantForViewer(req.user, participant, false) });
    } catch (error) {
      sendServiceError(res, error, "Error updating participant:");
    }
  },
);

// Remove participant from event
app.delete(
  "/api/events/:eventId/participants/:participantId",
  perlu(KAP.KELOLA_EVENT),
  async (req, res) => {
    try {
      await eventService.removeParticipant(
        req.params.eventId,
        req.params.participantId,
      );
      res.json({ success: true });
    } catch (error) {
      sendServiceError(res, error, "Error removing participant:");
    }
  },
);

// Payment status + note of a participant (ubahPembayaran): body { sudahBayar?, catatan? }.
// Other body fields are ignored. A participant of another event is 404.
app.put("/api/events/:id/participants/:participantId/pembayaran", perlu(KAP.UBAH_PEMBAYARAN), async (req, res) => {
  try {
    // Filtered for the viewer like GET participants (keuangan: no email etc.).
    const participant = await pembayaranService.ubahPembayaranUntukViewer(
      req.user,
      req.params.id,
      req.params.participantId,
      req.body,
    );
    res.json({ success: true, data: participant });
  } catch (error) {
    sendServiceError(res, error, "Error updating participant payment:");
  }
});

// ============================================
// EVENT REGISTRATION ENDPOINTS (F3, member: own registration only)
// The player always comes from req.user.playerId; ids in the body are ignored.
// ============================================

// Quota, registration status and own registration: { data }
app.get("/api/events/:id/quota", memberOnly, async (req, res) => {
  try {
    const quota = await registrationService.getQuota(req.user, req.params.id);
    res.json({ data: quota });
  } catch (error) {
    sendServiceError(res, error, "Error fetching event quota:");
  }
});

// Register self: body { posisi? } (football only)
app.post("/api/events/:id/registration", memberOnly, async (req, res) => {
  try {
    const participant = await registrationService.registerSelf(
      req.user,
      req.params.id,
      { posisi: (req.body || {}).posisi },
    );
    res.status(201).json({ data: newParticipantForViewer(req.user, participant) });
  } catch (error) {
    sendServiceError(res, error, "Error registering for event:");
  }
});

// Cancel own registration
app.delete("/api/events/:id/registration", memberOnly, async (req, res) => {
  try {
    await registrationService.cancelSelf(req.user, req.params.id);
    res.json({ success: true });
  } catch (error) {
    sendServiceError(res, error, "Error cancelling registration:");
  }
});

// ============================================
// DAFTAR TUNGGU (rencana 2026-12-22): member own entry; admin manages all.
// The player always comes from req.user.playerId for member routes.
// ============================================

// Waiting list of an event (member + admin; drafts 404 for members, no noHp)
app.get("/api/events/:id/daftar-tunggu", memberOnly, async (req, res) => {
  try {
    const data = await daftarTungguService.getDaftarTunggu(req.user, req.params.id);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error fetching waiting list:");
  }
});

// Join the waiting list (self): body { posisi? } (football only)
app.post("/api/events/:id/daftar-tunggu", memberOnly, async (req, res) => {
  try {
    const entri = await daftarTungguService.masukSendiri(req.user, req.params.id, {
      posisi: (req.body || {}).posisi,
    });
    res.status(201).json({ data: entri });
  } catch (error) {
    sendServiceError(res, error, "Error joining waiting list:");
  }
});

// Leave the waiting list (self)
app.delete("/api/events/:id/daftar-tunggu", memberOnly, async (req, res) => {
  try {
    const data = await daftarTungguService.keluarSendiri(req.user, req.params.id);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error leaving waiting list:");
  }
});

// Admin: put a player on the waiting list: body { playerId, posisi? }
app.post("/api/events/:id/daftar-tunggu/admin", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    const body = req.body || {};
    const entri = await daftarTungguService.masukOlehAdmin(req.params.id, {
      playerId: body.playerId,
      posisi: body.posisi,
    });
    res.status(201).json({ data: entri });
  } catch (error) {
    sendServiceError(res, error, "Error adding to waiting list:");
  }
});

// Admin: remove a waiting entry
app.delete("/api/events/:id/daftar-tunggu/:entriId", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    const data = await daftarTungguService.hapusOlehAdmin(req.params.id, req.params.entriId);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error removing waiting entry:");
  }
});

// Admin: promote a waiting entry manually (quota still enforced)
app.post("/api/events/:id/daftar-tunggu/:entriId/jadikan-peserta", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    const participant = await daftarTungguService.jadikanPeserta(req.params.id, req.params.entriId);
    res.status(201).json({ data: newParticipantForViewer(req.user, participant) });
  } catch (error) {
    sendServiceError(res, error, "Error promoting waiting entry:");
  }
});

// ============================================
// ATTENDANCE & POINTS (F4)
// Points are given only after the admin confirms attendance.
// ============================================

// Attendance overview (kelolaEvent): participants, hadir, net points, confirmation
app.get("/api/events/:id/attendance", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    const data = await pointService.getKehadiran(req.params.id);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error fetching attendance:");
  }
});

// Mark attendance (kelolaEvent): body { kehadiran: [{ participantId, hadir }] }
app.put("/api/events/:id/attendance", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    const data = await pointService.tandaiKehadiran(req.user, req.params.id, req.body || {});
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error saving attendance:");
  }
});

// Confirm attendance (kelolaEvent): unmarked -> absent, points are reconciled
app.post("/api/events/:id/attendance/confirm", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    const data = await pointService.konfirmasiKehadiran(req.user, req.params.id);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error confirming attendance:");
  }
});

// Leaderboard (member + admin): ?periode=semua|tahun&tahun=YYYY
app.get("/api/points/leaderboard", memberOnly, async (req, res) => {
  try {
    // Players of unverified self-registered accounts: shown to lihatPemainUnverified only.
    const data = await pointService.getLeaderboard(req.query, {}, {
      sembunyikanUnverified: !bisa(req.user, KAP.LIHAT_PEMAIN_UNVERIFIED),
    });
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error fetching leaderboard:");
  }
});

// Leaderboard per kategori (member + admin):
// ?kategori=gol|assist|motm|kartu_kuning|kartu_merah&periode=semua|tahun&tahun=YYYY
app.get("/api/leaderboard/statistik", memberOnly, async (req, res) => {
  try {
    const data = await leaderboardStatistikService.getLeaderboardStatistik(
      req.query,
      {},
      { sembunyikanUnverified: !bisa(req.user, KAP.LIHAT_PEMAIN_UNVERIFIED) },
    );
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error fetching statistics leaderboard:");
  }
});

// ============================================
// RANDOMIZATION ENDPOINTS
// ============================================

// Pot per event (kelolaEvent): body { pot: [{ participantId, pot: 1..5 | null }] }.
// Does not change players.skill_pot. A participant of another event is 404.
app.put("/api/events/:id/pot", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    const data = await potEventService.simpanPotEvent(req.params.id, req.body);
    res.json({ success: true, data });
  } catch (error) {
    sendServiceError(res, error, "Error saving event pots:");
  }
});

// Randomize teams for an event: optional body { warna: string[] } (one active
// team color per team, given to team 1..n in order).
app.post("/api/events/:id/randomize", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    const { teams, cadangan } = await randomizerService.randomizeEvent(
      parseInt(req.params.id, 10),
      req.body,
    );
    res.json({ data: { teams, cadangan } });
  } catch (error) {
    sendServiceError(res, error, "Randomization error:");
  }
});

// Save randomized teams to history
app.post("/api/events/:id/save-teams", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    const { teams } = req.body || {};
    const saved = await randomizerService.saveTeamAssignments(
      parseInt(req.params.id, 10),
      teams,
    );
    // Same shape as GET /api/events/:id/teams.
    res.json({ data: saved, success: true });
  } catch (error) {
    sendServiceError(res, error, "Error saving teams:");
  }
});

// Get saved teams for an event
app.get("/api/events/:id/teams", memberOnly, async (req, res) => {
  try {
    const event = await eventService.getEventById(req.params.id, req.user);
    res.json({ data: forViewer(req.user, event.teams || []) });
  } catch (error) {
    sendServiceError(res, error, "Error fetching teams:");
  }
});

// ============================================
// MATCHES, GOALS/CARDS AND MOTM (F5b)
// Members read only; every write needs kelolaEvent. Ids in the URL must be whole
// numbers (404 otherwise); a match / kejadian of another event is 404.
// Every write answers with the same overview as the GET.
// ============================================

// Overview: matches + goals/cards + score + per-player stats + MOTM
app.get("/api/events/:id/pertandingan", memberOnly, async (req, res) => {
  try {
    const data = await pertandinganService.ambilPertandinganEvent(req.user, req.params.id);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error fetching matches:");
  }
});

// Create one match: body { timA, timB, waktuMulai? }
app.post("/api/events/:id/pertandingan", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    const data = await pertandinganService.buatPertandingan(req.user, req.params.id, req.body || {});
    res.status(201).json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error creating match:");
  }
});

// Round robin for all saved teams: body { putaran: 1 | 2 }
app.post("/api/events/:id/pertandingan/round-robin", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    const data = await pertandinganService.buatRoundRobin(req.user, req.params.id, req.body || {});
    res.status(201).json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error creating round robin schedule:");
  }
});

// Update a match: body any of { timA, timB, waktuMulai, status }
app.put("/api/events/:id/pertandingan/:pertandinganId", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    const data = await pertandinganService.ubahPertandingan(
      req.user,
      req.params.id,
      req.params.pertandinganId,
      req.body || {},
    );
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error updating match:");
  }
});

// Delete a match (only without goals/cards)
app.delete("/api/events/:id/pertandingan/:pertandinganId", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    const data = await pertandinganService.hapusPertandingan(req.user, req.params.id, req.params.pertandinganId);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error deleting match:");
  }
});

// Add a goal or card: body { jenis, tim, playerId?, assistPlayerId?, bunuhDiri?, menit? }
app.post("/api/events/:id/pertandingan/:pertandinganId/kejadian", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    const data = await pertandinganService.tambahKejadian(
      req.user,
      req.params.id,
      req.params.pertandinganId,
      req.body || {},
    );
    res.status(201).json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error adding goal/card:");
  }
});

// Delete a goal or card
app.delete(
  "/api/events/:id/pertandingan/:pertandinganId/kejadian/:kejadianId",
  perlu(KAP.KELOLA_EVENT),
  async (req, res) => {
    try {
      const data = await pertandinganService.hapusKejadian(
        req.user,
        req.params.id,
        req.params.pertandinganId,
        req.params.kejadianId,
      );
      res.json({ data });
    } catch (error) {
      sendServiceError(res, error, "Error deleting goal/card:");
    }
  },
);

// Set / remove the MOTM: body { playerId } or { playerId: null }
app.put("/api/events/:id/motm", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    const data = await pertandinganService.setMotm(req.user, req.params.id, req.body || {});
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error saving MOTM:");
  }
});

// MOTM voting by the event's participants (services/motmVotingService.js).
// Members: candidates, own vote and (once closed) the MOTM. Admin: also counts
// and who voted for whom. The voter is always the account's own player.
app.get("/api/events/:id/motm/voting", memberOnly, async (req, res) => {
  try {
    const data = await motmVotingService.ambilVoting(req.user, req.params.id);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error fetching MOTM voting:");
  }
});

// Cast or change own vote: body { playerId }
app.post("/api/events/:id/motm/vote", memberOnly, async (req, res) => {
  try {
    const data = await motmVotingService.pilihMotm(req.user, req.params.id, req.body || {});
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error saving MOTM vote:");
  }
});

// Close voting; the top player becomes MOTM. On a tie body { playerId } picks one of the tied.
app.post("/api/events/:id/motm/voting/tutup", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    const data = await motmVotingService.tutupVoting(req.user, req.params.id, req.body || {});
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error closing MOTM voting:");
  }
});

// ============================================
// DOKUMENTASI EVENT (links to photos/videos)
// Members read (draft events are 404 for them); every write needs kelolaEvent.
// A link of another event is 404. Every write answers with the full list.
// ============================================

app.get("/api/events/:id/dokumentasi", memberOnly, async (req, res) => {
  try {
    const data = await dokumentasiService.ambilDokumentasi(req.user, req.params.id);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error fetching documentation links:");
  }
});

// Add a link: body { url, judul?, jenis? }
app.post("/api/events/:id/dokumentasi", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    const data = await dokumentasiService.tambahDokumentasi(req.user, req.params.id, req.body || {});
    res.status(201).json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error adding documentation link:");
  }
});

// Update a link: body any of { url, judul, jenis, urutan }
app.put("/api/events/:id/dokumentasi/:dokumentasiId", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    const data = await dokumentasiService.ubahDokumentasi(
      req.user,
      req.params.id,
      req.params.dokumentasiId,
      req.body || {},
    );
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error updating documentation link:");
  }
});

app.delete("/api/events/:id/dokumentasi/:dokumentasiId", perlu(KAP.KELOLA_EVENT), async (req, res) => {
  try {
    const data = await dokumentasiService.hapusDokumentasi(req.user, req.params.id, req.params.dokumentasiId);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error deleting documentation link:");
  }
});

// ============================================
// KEUANGAN EVENT + JURNAL (rencana 2026-12-21-keuangan-event-dan-jurnal.md)
// Reads: lihatLaporanKeuangan; writes/posting: kelolaKeuangan. Rekap rows are editable until posted (409 after). Posting and
// batal-posting answer with the same body as GET /api/events/:id/keuangan.
// ============================================

app.get("/api/events/:id/keuangan", perlu(KAP.LIHAT_LAPORAN_KEUANGAN), async (req, res) => {
  try {
    const data = await keuanganService.ambilKeuangan(req.user, req.params.id);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error fetching event finances:");
  }
});

// Body { kategori, jumlah, keterangan? }
app.post("/api/events/:id/keuangan", perlu(KAP.KELOLA_KEUANGAN), async (req, res) => {
  try {
    const data = await keuanganService.tambahBaris(req.user, req.params.id, req.body);
    res.status(201).json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error adding finance row:");
  }
});

// Registered before /:barisId (different method, so they never collide).
app.post("/api/events/:id/keuangan/posting", perlu(KAP.KELOLA_KEUANGAN), async (req, res) => {
  try {
    const data = await keuanganService.posting(req.user, req.params.id);
    res.status(201).json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error posting event journal:");
  }
});

app.post("/api/events/:id/keuangan/batal-posting", perlu(KAP.KELOLA_KEUANGAN), async (req, res) => {
  try {
    const data = await keuanganService.batalPosting(req.user, req.params.id);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error reversing event journal:");
  }
});

// Body any of { kategori, jumlah, keterangan }
app.put("/api/events/:id/keuangan/:barisId", perlu(KAP.KELOLA_KEUANGAN), async (req, res) => {
  try {
    const data = await keuanganService.ubahBaris(req.user, req.params.id, req.params.barisId, req.body);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error updating finance row:");
  }
});

app.delete("/api/events/:id/keuangan/:barisId", perlu(KAP.KELOLA_KEUANGAN), async (req, res) => {
  try {
    await keuanganService.hapusBaris(req.user, req.params.id, req.params.barisId);
    res.status(204).end();
  } catch (error) {
    sendServiceError(res, error, "Error deleting finance row:");
  }
});

// ?dari=YYYY-MM-DD&sampai=YYYY-MM-DD (WIB days, inclusive, both optional)
app.get("/api/keuangan/ringkasan", perlu(KAP.LIHAT_LAPORAN_KEUANGAN), async (req, res) => {
  try {
    const data = await keuanganService.ringkasan(req.user, req.query || {});
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error building finance summary:");
  }
});

// ?dari=&sampai=&page=1&pageSize=20 (pageSize max 100)
app.get("/api/keuangan/jurnal", perlu(KAP.LIHAT_LAPORAN_KEUANGAN), async (req, res) => {
  try {
    const data = await keuanganService.daftarJurnal(req.user, req.query || {});
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error listing journals:");
  }
});

// ============================================
// MERCHANDISE (pre-order, peta fitur 5): katalog
// Members read only active items (inactive -> 404); every write needs kelolaMerchandise.
// ============================================

// ?status=buka|tutup
app.get("/api/merchandise", memberOnly, async (req, res) => {
  try {
    const data = await merchandiseService.daftarMerchandise(req.user, req.query || {});
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error listing merchandise:");
  }
});

app.get("/api/merchandise/:id", memberOnly, async (req, res) => {
  try {
    const data = await merchandiseService.ambilMerchandise(req.user, req.params.id);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error fetching merchandise:");
  }
});

// Body { nama, deskripsi?, fotoUrl?, harga, ukuran, batasPesan, aktif?, jenis? }
app.post("/api/merchandise", perlu(KAP.KELOLA_MERCHANDISE), async (req, res) => {
  try {
    const data = await merchandiseService.buatMerchandise(req.user, req.body);
    res.status(201).json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error creating merchandise:");
  }
});

// Partial body: any of the POST fields
app.put("/api/merchandise/:id", perlu(KAP.KELOLA_MERCHANDISE), async (req, res) => {
  try {
    const data = await merchandiseService.ubahMerchandise(req.user, req.params.id, req.body);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error updating merchandise:");
  }
});

app.delete("/api/merchandise/:id", perlu(KAP.KELOLA_MERCHANDISE), async (req, res) => {
  try {
    const data = await merchandiseService.hapusMerchandise(req.user, req.params.id);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error deleting merchandise:");
  }
});

// ============================================
// MERCHANDISE: foto unggahan (rencana 2026-12-21)
// Upload body is the raw image, read only on this route (after the kelolaMerchandise
// check) with a 1 MB limit; the global express.json() is unchanged.
// ============================================

const bacaBodyFoto = express.raw({
  type: [...fotoMerchandiseService.TIPE_FOTO],
  limit: fotoMerchandiseService.MAKS_BYTE,
});

// express.raw for the foto route; "too large" answers 413 with the photo
// message, other body errors go to the global error handler.
function terimaBodyFoto(req, res, next) {
  bacaBodyFoto(req, res, (err) => {
    if (!err) return next();
    const status = Number(err.status || err.statusCode || 0);
    if (err.type === "entity.too.large" || status === 413) {
      return res.status(413).json({ error: fotoMerchandiseService.MSG.TERLALU_BESAR });
    }
    return next(err);
  });
}

// Raw body, Content-Type image/jpeg | image/png | image/webp, max 1 MB.
app.put("/api/merchandise/:id/foto", perlu(KAP.KELOLA_MERCHANDISE), terimaBodyFoto, async (req, res) => {
  try {
    const data = await fotoMerchandiseService.unggahFoto(
      req.user,
      req.params.id,
      req.get("Content-Type"),
      req.body,
    );
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error uploading merchandise photo:");
  }
});

// Idempotent: 200 with the item even when it had no uploaded photo.
app.delete("/api/merchandise/:id/foto", perlu(KAP.KELOLA_MERCHANDISE), async (req, res) => {
  try {
    const data = await fotoMerchandiseService.hapusFoto(req.user, req.params.id);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error deleting merchandise photo:");
  }
});

// Image bytes. Members: aktif items only (else 404). ETag = versi.
app.get("/api/merchandise/:id/foto", memberOnly, async (req, res) => {
  try {
    const foto = await fotoMerchandiseService.ambilFoto(req.user, req.params.id, req.get("If-None-Match"));
    res.set({
      "Cache-Control": fotoMerchandiseService.CACHE_CONTROL,
      ETag: fotoMerchandiseService.etagUntuk(foto.versi),
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Disposition": 'inline; filename="foto"',
      "Cross-Origin-Resource-Policy": "same-origin",
    });
    if (foto.status === 304) return res.status(304).end();
    res.set("Content-Type", foto.tipe);
    res.status(200).end(foto.data);
  } catch (error) {
    sendServiceError(res, error, "Error fetching merchandise photo:");
  }
});

// ============================================
// MERCHANDISE: pesanan (pre-order, peta fitur 5.2-5.4)
// The ordering member is always req.user.playerId (never from the body or
// URL). Own orders live under /api/me/...; writes need kelolaMerchandise,
// the order list and rekap need lihatLaporanPO.
// ============================================

// Body { ukuran, jumlah, keterangan?, nomorPunggung?, namaSet? } (jersey:
// nomorPunggung + namaSet required, jumlah 1 or absent)
app.post("/api/merchandise/:id/pesanan", memberOnly, async (req, res) => {
  try {
    const data = await pesananMerchandiseService.pesan(req.user, req.params.id, req.body);
    res.status(201).json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error creating merchandise order:");
  }
});

app.get("/api/me/pesanan-merchandise", memberOnly, async (req, res) => {
  try {
    const data = await pesananMerchandiseService.pesananSaya(req.user);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error listing own merchandise orders:");
  }
});

app.post("/api/me/pesanan-merchandise/:pesananId/batal", memberOnly, async (req, res) => {
  try {
    const data = await pesananMerchandiseService.batalOlehMember(req.user, req.params.pesananId);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error cancelling merchandise order:");
  }
});

// ?status=dipesan|dibayar|diproduksi|siap_diambil|selesai|dibatalkan
app.get("/api/merchandise/:id/pesanan", perlu(KAP.LIHAT_LAPORAN_PO), async (req, res) => {
  try {
    const data = await pesananMerchandiseService.daftarPesananAdmin(req.user, req.params.id, req.query || {});
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error listing merchandise orders:");
  }
});

// Bulk status change. Body { pesananIds, dari, ke }. Registered before the
// /:pesananId route (different method too, so they can never collide).
app.post("/api/merchandise/:id/pesanan/status", perlu(KAP.KELOLA_MERCHANDISE), async (req, res) => {
  try {
    const data = await pesananMerchandiseService.ubahStatusMassal(req.user, req.params.id, req.body);
    // Defense in depth, same as PUT .../pesanan/:pesananId: noHp only with lihatNoHp.
    res.json({ data: forViewer(req.user, data) });
  } catch (error) {
    sendServiceError(res, error, "Error changing merchandise order status:");
  }
});

// Body { status?, dari?, catatanAdmin? } (dari required with status)
app.put("/api/merchandise/:id/pesanan/:pesananId", perlu(KAP.KELOLA_MERCHANDISE), async (req, res) => {
  try {
    const data = await pesananMerchandiseService.ubahPesananAdmin(
      req.user,
      req.params.id,
      req.params.pesananId,
      req.body,
    );
    // Defense in depth: orderer noHp only with lihatNoHp (route: kelolaMerchandise).
    res.json({ data: forViewer(req.user, data) });
  } catch (error) {
    sendServiceError(res, error, "Error updating merchandise order:");
  }
});

app.get("/api/merchandise/:id/rekap", perlu(KAP.LIHAT_LAPORAN_PO), async (req, res) => {
  try {
    const data = await pesananMerchandiseService.rekapPesanan(req.user, req.params.id);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error building merchandise recap:");
  }
});

// ============================================
// USER MANAGEMENT ENDPOINTS (admin only)
// ============================================

app.get("/api/users", adminOnly, async (req, res) => {
  try {
    const users = await userService.listUsers();
    res.json({ data: users });
  } catch (error) {
    sendServiceError(res, error, "Error listing users:");
  }
});

app.post("/api/users", adminOnly, async (req, res) => {
  try {
    const user = await userService.createUser(req.body || {});
    res.status(201).json({ data: user });
  } catch (error) {
    sendServiceError(res, error, "Error creating user:");
  }
});

app.patch("/api/users/:id", adminOnly, async (req, res) => {
  try {
    const user = await userService.updateUser(req.user, req.params.id, req.body || {});
    res.json({ data: user });
  } catch (error) {
    sendServiceError(res, error, "Error updating user:");
  }
});

// Verify a self-registered account (UI: "Verifikasi"): records who/when and
// activates the user and its player when they are inactive.
// 409 when not self-registered or already verified.
app.post("/api/users/:id/setujui", adminOnly, async (req, res) => {
  try {
    const user = await daftarService.setujuiPendaftaran(req.user, req.params.id);
    res.json({ data: user });
  } catch (error) {
    sendServiceError(res, error, "Error approving user:");
  }
});

// Reject an unverified self-registered account (active or not): deletes the
// account and its player -> { data: { id, username } }. A claim account
// (klaimPemain, rencana 2026-12-28 K4) is deleted alone; its player is kept. 409 when not
// unverified or when there is related data already (then deactivate instead).
app.post("/api/users/:id/tolak", adminOnly, async (req, res) => {
  try {
    const data = await daftarService.tolakPendaftaran(req.user, req.params.id);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error rejecting user:");
  }
});

// { password } -> { success: true } (unchanged; missing/short password 400).
// { acak: true } (exactly true): the server makes a 6-digit temporary
// password (valid 48 hours) and returns it once:
// { success: true, data: { passwordSementara } }; 409 for an admin account.
app.post("/api/users/:id/reset-password", adminOnly, async (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    if (body.acak === true) {
      const hasil = await userService.resetPasswordAcak(req.user, req.params.id);
      return res.json({ success: true, data: { passwordSementara: hasil.passwordSementara } });
    }
    await userService.resetPassword(req.user, req.params.id, body.password);
    res.json({ success: true });
  } catch (error) {
    sendServiceError(res, error, "Error resetting password:");
  }
});

// Lupa password requests (admin, rencana 2026-12-23).
// Waiting requests, oldest first:
// { data: [{ id, dibuatPada, user: { id, username }, pemain: { id, nama, noHp } | null }] }
app.get("/api/permintaan-reset-password", adminOnly, async (req, res) => {
  try {
    const data = await lupaPasswordService.daftarMenunggu();
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error listing password reset requests:");
  }
});

// -> { data: { passwordSementara, username, nama, noHp } } (shown once).
// 404 unknown; 409 not waiting or the account is inactive / an admin.
app.post("/api/permintaan-reset-password/:id/setujui", adminOnly, async (req, res) => {
  try {
    const data = await lupaPasswordService.setujui(req.user, req.params.id);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error approving password reset request:");
  }
});

// -> { data: { id, status: "ditolak" } }. 404 unknown; 409 not waiting.
app.post("/api/permintaan-reset-password/:id/tolak", adminOnly, async (req, res) => {
  try {
    const data = await lupaPasswordService.tolak(req.user, req.params.id);
    res.json({ data });
  } catch (error) {
    sendServiceError(res, error, "Error rejecting password reset request:");
  }
});

// ============================================
// REFERENCE ENDPOINTS (public, read-only)
// ============================================

// Get available formations
app.get("/api/config/formations", (req, res) => {
  const formations = formationService.getAvailableFormations();
  res.json({ data: formations });
});

// Get available team colors
app.get("/api/config/colors", async (req, res) => {
  try {
    const colors = await prisma.teamColor.findMany({
      where: { isActive: true },
      orderBy: { displayOrder: "asc" },
    });
    res.json({ data: colors });
  } catch (error) {
    sendServiceError(res, error, "Error fetching colors:");
  }
});

// Get available positions
app.get("/api/config/positions", (req, res) => {
  const positions = [
    { value: "GK", label: "Goalkeeper (GK)" },
    { value: "DEF", label: "Defender (DEF)" },
    { value: "MID", label: "Midfielder (MID)" },
    { value: "FW", label: "Forward (FW)" },
  ];
  res.json({ data: positions });
});

// Unknown API paths (/api and /api/...): 404 JSON, never index.html.
// Registered after every API route, so it only catches unmatched paths; it
// has no auth middleware, so an unknown path answers 404 even without a token.
app.use("/api", (req, res) => {
  res.status(404).json({ error: "Not found." });
});

// SPA fallback - serve index.html for all non-API routes
app.use((req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// Global error handler (last in the pipeline). Only reached by errors that a
// route did not handle itself: express.json() failures (malformed JSON, body
// too large, unsupported charset), route parameter decode failures
// (URIError, e.g. /api/events/%E0%A4%A/...), sendFile failures and errors
// thrown outside a route's try/catch. Always answers JSON { error } with a
// fixed message: never err.message or the stack.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const { status, message } = mapUnhandledError(err);
  if (status >= 500) console.error("Unhandled error:", err);
  res.status(status).json({ error: message });
});

function mapUnhandledError(err) {
  const type = err && err.type;
  const status = Number((err && (err.status || err.statusCode)) || 0);
  if (type === "entity.parse.failed") return { status: 400, message: "Invalid JSON body." };
  if (type === "entity.too.large" || status === 413) {
    return { status: 413, message: "Request body too large." };
  }
  if (err instanceof URIError) return { status: 400, message: "Invalid request data." };
  if (status === 404) return { status: 404, message: "Not found." };
  // Other client errors from body-parser / the router (400 request.aborted,
  // 415 unsupported charset or encoding, ...): keep the status.
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    return { status, message: "Invalid request data." };
  }
  return { status: 500, message: "Server error." };
}

// Auto-seed initial users if DB is empty. Passwords come from the
// environment only (see backend/.env.example); never hard-code them.
async function initDatabase() {
  try {
    const userCount = await prisma.user.count();
    if (userCount === 0) {
      const defaultUsers = [
        { username: "admin", password: process.env.SEED_ADMIN_PASSWORD, role: "admin" },
        { username: "user", password: process.env.SEED_USER_PASSWORD, role: "user" },
      ].filter((u) => u.password);
      if (defaultUsers.length === 0) {
        console.warn(
          "No users found and SEED_ADMIN_PASSWORD / SEED_USER_PASSWORD are not set; skipping user seed.",
        );
        return;
      }
      console.log("No users found, seeding initial users...");
      for (const u of defaultUsers) {
        const hashedPassword = await bcrypt.hash(u.password, 10);
        await prisma.user.create({
          data: {
            username: u.username,
            passwordHash: hashedPassword,
            role: u.role,
            // Seed passwords come from env; force a change at first login.
            mustChangePassword: true,
          },
        });
        console.log(`  User seeded: ${u.username}`);
      }
    }
  } catch (error) {
    console.error("initDatabase error:", error.message);
  }
}

initDatabase().catch(console.error);

if (require.main === module) {
  app.listen(port, () => {
    console.log(`Server listening at http://localhost:${port}`);
  });
}

module.exports = app;
