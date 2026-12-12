const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const bcrypt = require("bcryptjs");
const { randomize } = require("./randomizer");
const { requireAuth, requireRole } = require("./middleware/auth");
const { ROLES } = require("./services/roles");
const { forViewer } = require("./services/playerPrivacy");

// Import services
const prisma = require("./services/database");
const playerService = require("./services/playerService");
const eventService = require("./services/eventService");
const formationService = require("./services/formationService");
const randomizerService = require("./services/randomizerService");
const authService = require("./services/authService");
const userService = require("./services/userService");

// Access levels (see CLAUDE.md, F1):
// - member: any logged-in active user, read-only (GET) on events, teams, players
// - admin: every data change, randomization, config and user management
const memberOnly = [requireAuth];
const adminOnly = [requireAuth, requireRole(ROLES.ADMIN)];

const app = express();
const port = process.env.PORT || 3001;

app.use(
  cors({
    origin: true,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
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
app.post("/api/login", async (req, res) => {
  try {
    const { username, password } = req.body || {};
    const result = await authService.login(username, password);
    if (!result) {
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

// Current user (from DB, via requireAuth)
app.get("/api/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// Endpoint to get the current config
app.get("/api/config", adminOnly, async (req, res) => {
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
    const newConfig = stripSecrets(req.body);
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

// Endpoint to run the randomization
app.post("/api/randomize", adminOnly, async (req, res) => {
  try {
    const config = await getConfig();
    const teams = randomize(config);
    console.log("Randomization completed successfully.");
    res.json(teams);
  } catch (error) {
    console.error("Randomization error:", error);
    res.status(500).json({
      error: "Failed to randomize teams.",
      details: error.message,
    });
  }
});

// ============================================
// PLAYER ENDPOINTS
// ============================================

// Get all players
app.get("/api/players", memberOnly, async (req, res) => {
  try {
    const players = await playerService.getAllPlayers(req.query);
    res.json({ data: forViewer(req.user, players) });
  } catch (error) {
    console.error("Error fetching players:", error);
    res.status(500).json({ error: error.message });
  }
});

// Get player by ID
app.get("/api/players/:id", memberOnly, async (req, res) => {
  try {
    const player = await playerService.getPlayerById(req.params.id);
    res.json({ data: forViewer(req.user, player) });
  } catch (error) {
    console.error("Error fetching player:", error);
    res.status(404).json({ error: error.message });
  }
});

// Create new player
app.post("/api/players", adminOnly, async (req, res) => {
  try {
    const player = await playerService.createPlayer(req.body);
    res.status(201).json({ data: player });
  } catch (error) {
    console.error("Error creating player:", error);
    res.status(400).json({ error: error.message });
  }
});

// Update player
app.put("/api/players/:id", adminOnly, async (req, res) => {
  try {
    const player = await playerService.updatePlayer(req.params.id, req.body);
    res.json({ data: player });
  } catch (error) {
    console.error("Error updating player:", error);
    res.status(400).json({ error: error.message });
  }
});

// Delete player
app.delete("/api/players/:id", adminOnly, async (req, res) => {
  try {
    await playerService.deletePlayer(req.params.id);
    res.json({ success: true });
  } catch (error) {
    console.error("Error deleting player:", error);
    res.status(400).json({ error: error.message });
  }
});

// Get player statistics
app.get("/api/players-stats", memberOnly, async (req, res) => {
  try {
    const stats = await playerService.getPlayerStats();
    res.json({ data: stats });
  } catch (error) {
    console.error("Error fetching stats:", error);
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// EVENT ENDPOINTS
// ============================================

// Get all events
app.get("/api/events", memberOnly, async (req, res) => {
  try {
    const result = await eventService.getAllEvents(req.query);
    res.json(result);
  } catch (error) {
    console.error("Error fetching events:", error);
    res.status(500).json({ error: error.message });
  }
});

// Get event by ID
app.get("/api/events/:id", memberOnly, async (req, res) => {
  try {
    const event = await eventService.getEventById(req.params.id);
    res.json({ data: forViewer(req.user, event) });
  } catch (error) {
    console.error("Error fetching event:", error);
    res.status(404).json({ error: error.message });
  }
});

// Create new event
app.post("/api/events", adminOnly, async (req, res) => {
  try {
    const event = await eventService.createEvent(req.body);
    res.status(201).json({ data: event });
  } catch (error) {
    console.error("Error creating event:", error);
    res.status(400).json({ error: error.message });
  }
});

// Update event
app.put("/api/events/:id", adminOnly, async (req, res) => {
  try {
    const event = await eventService.updateEvent(req.params.id, req.body);
    res.json({ data: event });
  } catch (error) {
    console.error("Error updating event:", error);
    res.status(400).json({ error: error.message });
  }
});

// Delete event
app.delete("/api/events/:id", adminOnly, async (req, res) => {
  try {
    await eventService.deleteEvent(req.params.id);
    res.json({ success: true });
  } catch (error) {
    console.error("Error deleting event:", error);
    res.status(400).json({ error: error.message });
  }
});

// ============================================
// EVENT PARTICIPANT ENDPOINTS
// ============================================

// Get participants for an event
app.get("/api/events/:id/participants", memberOnly, async (req, res) => {
  try {
    const event = await eventService.getEventById(req.params.id);
    res.json({ data: forViewer(req.user, event.participants) });
  } catch (error) {
    console.error("Error fetching participants:", error);
    res.status(404).json({ error: error.message });
  }
});

// Add participant to event
app.post("/api/events/:id/participants", adminOnly, async (req, res) => {
  try {
    const { playerId, posisiUntukEvent } = req.body;
    const participant = await eventService.addParticipant(
      req.params.id,
      playerId,
      posisiUntukEvent,
    );
    res.status(201).json({ data: participant });
  } catch (error) {
    console.error("Error adding participant:", error);
    res.status(400).json({ error: error.message });
  }
});

// Update participant position
app.put(
  "/api/events/:eventId/participants/:participantId",
  adminOnly,
  async (req, res) => {
    try {
      const { posisiUntukEvent } = req.body;
      const participant = await eventService.updateParticipant(
        req.params.eventId,
        req.params.participantId,
        posisiUntukEvent,
      );
      res.json({ data: participant });
    } catch (error) {
      console.error("Error updating participant:", error);
      res.status(400).json({ error: error.message });
    }
  },
);

// Remove participant from event
app.delete(
  "/api/events/:eventId/participants/:participantId",
  adminOnly,
  async (req, res) => {
    try {
      await eventService.removeParticipant(
        req.params.eventId,
        req.params.participantId,
      );
      res.json({ success: true });
    } catch (error) {
      console.error("Error removing participant:", error);
      res.status(400).json({ error: error.message });
    }
  },
);

// ============================================
// RANDOMIZATION ENDPOINTS
// ============================================

// Randomize teams for an event
app.post("/api/events/:id/randomize", adminOnly, async (req, res) => {
  try {
    const teams = await randomizerService.randomizeEvent(
      parseInt(req.params.id, 10),
    );
    res.json({ data: { teams } });
  } catch (error) {
    console.error("Randomization error:", error);
    res.status(500).json({ error: error.message });
  }
});

// Save randomized teams to history
app.post("/api/events/:id/save-teams", adminOnly, async (req, res) => {
  try {
    const { teams } = req.body;
    const assignments = await randomizerService.saveTeamAssignments(
      parseInt(req.params.id, 10),
      teams,
    );
    res.json({ data: assignments, success: true });
  } catch (error) {
    console.error("Error saving teams:", error);
    res.status(500).json({ error: error.message });
  }
});

// Get saved teams for an event
app.get("/api/events/:id/teams", memberOnly, async (req, res) => {
  try {
    const event = await eventService.getEventById(req.params.id);
    res.json({ data: forViewer(req.user, event.teams || []) });
  } catch (error) {
    console.error("Error fetching teams:", error);
    res.status(404).json({ error: error.message });
  }
});

// ============================================
// USER MANAGEMENT ENDPOINTS (admin only)
// ============================================

function sendServiceError(res, error, fallbackMessage) {
  if (error instanceof userService.ServiceError) {
    return res.status(error.status).json({ error: error.message });
  }
  console.error(fallbackMessage, error);
  return res.status(500).json({ error: "Server error." });
}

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
    const user = await userService.createUser(req.body);
    res.status(201).json({ data: user });
  } catch (error) {
    sendServiceError(res, error, "Error creating user:");
  }
});

app.patch("/api/users/:id", adminOnly, async (req, res) => {
  try {
    const user = await userService.updateUser(req.user, req.params.id, req.body);
    res.json({ data: user });
  } catch (error) {
    sendServiceError(res, error, "Error updating user:");
  }
});

app.post("/api/users/:id/reset-password", adminOnly, async (req, res) => {
  try {
    await userService.resetPassword(req.params.id, (req.body || {}).password);
    res.json({ success: true });
  } catch (error) {
    sendServiceError(res, error, "Error resetting password:");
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
    console.error("Error fetching colors:", error);
    res.status(500).json({ error: error.message });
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

// SPA fallback - serve index.html for all non-API routes
app.use((req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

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
