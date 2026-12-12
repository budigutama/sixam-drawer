import { useState, useEffect, useCallback } from "react";
import { MIN_PASSWORD, apiFetch, apiJson, translateError, useIsAdmin } from "./api";

const USERNAME_MIN = 3;
const USERNAME_MAX = 32;
const USERNAME_PATTERN = /^[A-Za-z0-9._-]+$/;

/**
 * Saran username dari nama pemain: huruf kecil, spasi jadi titik, hanya
 * [a-z0-9._-], maksimal 32 karakter. Admin tetap bisa mengubahnya.
 */
function suggestUsername(nama) {
  return String(nama || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ".")
    .replace(/[^a-z0-9._-]/g, "")
    .replace(/\.{2,}/g, ".")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, USERNAME_MAX);
}

function PlayerManagementPage() {
  const isAdmin = useIsAdmin();
  const [players, setPlayers] = useState([]);
  const [filters, setFilters] = useState({ posisi: "", skillPot: "", search: "" });
  const [showModal, setShowModal] = useState(false);
  const [editingPlayer, setEditingPlayer] = useState(null);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const [accountTarget, setAccountTarget] = useState(null);
  const [accountForm, setAccountForm] = useState({ username: "", password: "" });
  const [accountError, setAccountError] = useState("");
  const [accountSaving, setAccountSaving] = useState(false);

  const [formData, setFormData] = useState({
    nama: "",
    noHp: "",
    tglBergabung: "",
    posisiDefault: "",
    skillPot: 1,
  });

  const fetchPlayers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filters.posisi) params.append("posisi", filters.posisi);
      if (filters.skillPot) params.append("skillPot", filters.skillPot);
      if (filters.search) params.append("search", filters.search);

      const res = await apiFetch(`/players?${params}`);
      const data = await res.json();
      setPlayers(data.data || []);
    } catch (err) {
      console.error("Failed to fetch players:", err);
      setMessage("Error loading players");
    }
    setLoading(false);
  }, [filters]);

  const fetchStats = useCallback(async () => {
    try {
      const res = await apiFetch("/players-stats");
      const data = await res.json();
      setStats(data.data);
    } catch (err) {
      console.error("Failed to fetch stats:", err);
    }
  }, []);

  useEffect(() => {
    fetchPlayers();
    fetchStats();
  }, [fetchPlayers, fetchStats]);

  const handleAddClick = () => {
    setEditingPlayer(null);
    setFormData({
      nama: "",
      noHp: "",
      tglBergabung: new Date().toISOString().split("T")[0],
      posisiDefault: "DEF",
      skillPot: 1,
    });
    setShowModal(true);
  };

  const handleEditClick = (player) => {
    setEditingPlayer(player);
    setFormData({
      nama: player.nama,
      noHp: player.noHp || "",
      tglBergabung: new Date(player.tglBergabung).toISOString().split("T")[0],
      posisiDefault: player.posisiDefault,
      skillPot: player.skillPot,
    });
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const url = editingPlayer
        ? `/players/${editingPlayer.id}`
        : "/players";
      const method = editingPlayer ? "PUT" : "POST";

      const res = await apiFetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to save player");
      }

      setMessage(editingPlayer ? "Player updated successfully" : "Player created successfully");
      setShowModal(false);
      fetchPlayers();
      fetchStats();
    } catch (err) {
      setMessage(`Error: ${err.message}`);
    }
    setLoading(false);
  };

  const handleDelete = async (player) => {
    const { id } = player;
    const question = player.account
      ? `Hapus (nonaktifkan) pemain "${player.nama}"?\n\n` +
        `Akun login "${player.account.username}" milik pemain ini juga akan ` +
        "dinonaktifkan sehingga tidak bisa login lagi."
      : "Are you sure you want to delete this player?";
    if (!confirm(question)) return;

    setLoading(true);
    try {
      const res = await apiFetch(`/players/${id}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(translateError(data.error) || "Failed to delete player");
      }

      setMessage("Player deleted successfully");
      fetchPlayers();
      fetchStats();
    } catch (err) {
      setMessage(`Error: ${err.message}`);
    }
    setLoading(false);
  };

  const openAccountModal = (player) => {
    setAccountTarget(player);
    setAccountForm({ username: suggestUsername(player.nama), password: "" });
    setAccountError("");
  };

  const closeAccountModal = () => {
    setAccountTarget(null);
    setAccountForm({ username: "", password: "" });
    setAccountError("");
  };

  const handleCreateAccount = async (e) => {
    e.preventDefault();
    setAccountError("");
    const username = accountForm.username.trim();
    if (username.length < USERNAME_MIN || username.length > USERNAME_MAX) {
      setAccountError(`Username harus ${USERNAME_MIN}-${USERNAME_MAX} karakter.`);
      return;
    }
    if (!USERNAME_PATTERN.test(username)) {
      setAccountError("Username hanya boleh berisi huruf, angka, titik (.), garis bawah (_) dan tanda minus (-).");
      return;
    }
    if (accountForm.password.length < MIN_PASSWORD) {
      setAccountError(`Password awal minimal ${MIN_PASSWORD} karakter.`);
      return;
    }
    setAccountSaving(true);
    try {
      await apiJson(`/players/${accountTarget.id}/account`, {
        method: "POST",
        body: { username, password: accountForm.password },
      });
      setMessage(
        `Akun "${username}" untuk ${accountTarget.nama} berhasil dibuat. ` +
          "Berikan password awal ke member; ia wajib menggantinya saat login pertama.",
      );
      closeAccountModal();
      fetchPlayers();
    } catch (err) {
      setAccountError(err.message);
    }
    setAccountSaving(false);
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString("id-ID");
  };

  return (
    <div>
      <h2>Player Management</h2>

      {/* Filters */}
      <fieldset className="config-section">
        <legend><h3>Filters</h3></legend>
        <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap" }}>
          <div>
            <label>Position: </label>
            <select
              value={filters.posisi}
              onChange={(e) => setFilters({ ...filters, posisi: e.target.value })}
            >
              <option value="">All</option>
              <option value="GK">Goalkeeper (GK)</option>
              <option value="DEF">Defender (DEF)</option>
              <option value="MID">Midfielder (MID)</option>
              <option value="FW">Forward (FW)</option>
            </select>
          </div>
          <div>
            <label>Skill Pot: </label>
            <select
              value={filters.skillPot}
              onChange={(e) => setFilters({ ...filters, skillPot: e.target.value })}
            >
              <option value="">All</option>
              <option value="1">Pot 1</option>
              <option value="2">Pot 2</option>
              <option value="3">Pot 3</option>
              <option value="4">Pot 4</option>
              <option value="5">Pot 5</option>
            </select>
          </div>
          <div style={{ flex: 1 }}>
            <label>Search: </label>
            <input
              type="text"
              placeholder="Search by name..."
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value })}
              style={{ width: "100%", maxWidth: "300px" }}
            />
          </div>
        </div>
      </fieldset>

      {/* Statistics Summary */}
      {stats && (
        <div className="stats-summary">
          <strong>Statistics:</strong> Total: {stats.total} |{" "}
          {stats.byPosition.map((p) => `${p.posisiDefault}: ${p._count}`).join(" | ")}
        </div>
      )}

      {/* Add New Player Button (admin) */}
      {isAdmin && (
        <div style={{ marginTop: "1rem", marginBottom: "1rem" }}>
          <button onClick={handleAddClick} className="primary-action">
            + Add New Player
          </button>
        </div>
      )}

      {/* Message */}
      {message && <p style={{ color: "#646cff", fontStyle: "italic" }}>{message}</p>}

      {/* Loading State */}
      {loading && <p>Loading...</p>}

      {/* Player List */}
      <div className="players-grid">
        {players.map((player) => (
          <div key={player.id} className="player-card">
            <h3>{player.nama}</h3>
            <p><strong>Phone:</strong> {player.noHp || "-"}</p>
            <p><strong>Position:</strong> {player.posisiDefault} | <strong>Pot:</strong> {player.skillPot}</p>
            <p><strong>Joined:</strong> {formatDate(player.tglBergabung)}</p>
            <p><strong>Status:</strong> {player.isActive ? "Active" : "Inactive"}</p>
            {isAdmin && (
              <p>
                <strong>Akun:</strong>{" "}
                {player.account ? (
                  <>
                    {player.account.username}{" "}
                    <span style={{ color: player.account.isActive ? "#4ade80" : "#ff6b6b" }}>
                      ({player.account.isActive ? "aktif" : "nonaktif"})
                    </span>
                  </>
                ) : (
                  <span style={{ color: "#8a9bb5" }}>Belum punya akun</span>
                )}
              </p>
            )}
            {isAdmin && (
              <div className="player-actions">
                <button onClick={() => handleEditClick(player)}>Edit</button>
                {player.isActive && !player.account && (
                  <button onClick={() => openAccountModal(player)}>Buat akun</button>
                )}
                <button onClick={() => handleDelete(player)} style={{ backgroundColor: "#555" }}>
                  Delete
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {players.length === 0 && !loading && (
        <p style={{ textAlign: "center", color: "#aaa", marginTop: "2rem" }}>
          {isAdmin
            ? 'No players found. Click "Add New Player" to create one.'
            : "Belum ada pemain."}
        </p>
      )}

      {/* Create Account Modal */}
      {isAdmin && accountTarget && (
        <div className="modal-overlay" onClick={closeAccountModal}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Buat Akun - {accountTarget.nama}</h3>
            <form onSubmit={handleCreateAccount}>
              <div className="form-group">
                <label>
                  Username * ({USERNAME_MIN}-{USERNAME_MAX} karakter: huruf, angka, . _ -)
                </label>
                <input
                  type="text"
                  value={accountForm.username}
                  autoComplete="off"
                  maxLength={USERNAME_MAX}
                  onChange={(e) => {
                    setAccountForm({ ...accountForm, username: e.target.value });
                    setAccountError("");
                  }}
                  autoFocus
                  required
                />
              </div>
              <div className="form-group">
                <label>Password awal * (min. {MIN_PASSWORD} karakter)</label>
                <input
                  type="password"
                  value={accountForm.password}
                  autoComplete="new-password"
                  minLength={MIN_PASSWORD}
                  onChange={(e) => {
                    setAccountForm({ ...accountForm, password: e.target.value });
                    setAccountError("");
                  }}
                  required
                />
              </div>
              <p style={{ color: "#8a9bb5", fontSize: "0.9em" }}>
                Akun dibuat dengan peran Member. Member wajib mengganti password ini saat
                login pertama.
              </p>
              {accountError && <p className="login-error">{accountError}</p>}
              <div className="modal-actions">
                <button type="button" onClick={closeAccountModal}>
                  Batal
                </button>
                <button type="submit" className="primary-action" disabled={accountSaving}>
                  {accountSaving ? "Menyimpan..." : "Buat Akun"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add/Edit Modal */}
      {isAdmin && showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{editingPlayer ? "Edit Player" : "Add New Player"}</h3>
            <form onSubmit={handleSubmit}>
              <div className="form-group">
                <label>Name *</label>
                <input
                  type="text"
                  value={formData.nama}
                  onChange={(e) => setFormData({ ...formData, nama: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Phone Number</label>
                <input
                  type="text"
                  placeholder="08xxxxxxxxxx or +62xxxxxxxxxx"
                  value={formData.noHp}
                  onChange={(e) => setFormData({ ...formData, noHp: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>Join Date *</label>
                <input
                  type="date"
                  value={formData.tglBergabung}
                  onChange={(e) => setFormData({ ...formData, tglBergabung: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Position *</label>
                <select
                  value={formData.posisiDefault}
                  onChange={(e) => setFormData({ ...formData, posisiDefault: e.target.value })}
                  required
                >
                  <option value="GK">Goalkeeper (GK)</option>
                  <option value="DEF">Defender (DEF)</option>
                  <option value="MID">Midfielder (MID)</option>
                  <option value="FW">Forward (FW)</option>
                </select>
              </div>
              <div className="form-group">
                <label>Skill Pot (1-5) *</label>
                <input
                  type="number"
                  min="1"
                  max="5"
                  value={formData.skillPot}
                  onChange={(e) => setFormData({ ...formData, skillPot: parseInt(e.target.value, 10) })}
                  required
                />
              </div>
              <div className="modal-actions">
                <button type="button" onClick={() => setShowModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="primary-action" disabled={loading}>
                  {editingPlayer ? "Update" : "Create"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default PlayerManagementPage;
