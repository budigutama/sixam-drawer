import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { MIN_PASSWORD, apiJson, useCurrentUser } from "./api";

const ROLE_OPTIONS = [
  { value: "admin", label: "Admin" },
  { value: "user", label: "Member" },
];

const roleLabel = (role) =>
  ROLE_OPTIONS.find((r) => r.value === role)?.label || role;

const formatDateTime = (value) =>
  value
    ? new Date(value).toLocaleString("id-ID", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "-";

const emptyForm = { username: "", password: "", role: "user" };

function UserManagementPage() {
  const currentUser = useCurrentUser();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [formData, setFormData] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const [resetTarget, setResetTarget] = useState(null);
  const [resetPassword, setResetPassword] = useState("");
  const [resetError, setResetError] = useState("");

  // Pemain (untuk menghubungkan akun ke pemain).
  const [players, setPlayers] = useState([]);
  const [linkTarget, setLinkTarget] = useState(null);
  const [linkPlayerId, setLinkPlayerId] = useState("");
  const [linkError, setLinkError] = useState("");

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await apiJson("/users");
      setUsers(data?.data || []);
    } catch (err) {
      setError(`Gagal memuat daftar user: ${err.message}`);
    }
    setLoading(false);
  }, []);

  const fetchPlayers = useCallback(async () => {
    try {
      const data = await apiJson("/players");
      setPlayers(data?.data || []);
    } catch (err) {
      console.error("Gagal memuat daftar pemain:", err);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
    fetchPlayers();
  }, [fetchUsers, fetchPlayers]);

  // Pemain aktif yang belum punya akun, urut nama.
  const availablePlayers = players
    .filter((p) => p.isActive && !p.account)
    .sort((a, b) => a.nama.localeCompare(b.nama, "id"));

  const isSelf = (user) => currentUser && String(user.id) === String(currentUser.id);

  const handleCreate = async (e) => {
    e.preventDefault();
    setFormError("");
    setMessage("");
    if (!formData.username.trim()) {
      setFormError("Username wajib diisi.");
      return;
    }
    if (formData.password.length < MIN_PASSWORD) {
      setFormError(`Password minimal ${MIN_PASSWORD} karakter.`);
      return;
    }
    setSaving(true);
    try {
      await apiJson("/users", {
        method: "POST",
        body: { ...formData, username: formData.username.trim() },
      });
      setMessage(`User "${formData.username.trim()}" berhasil ditambahkan.`);
      setFormData(emptyForm);
      fetchUsers();
    } catch (err) {
      setFormError(err.message);
    }
    setSaving(false);
  };

  const updateUser = async (user, changes, successText) => {
    setError("");
    setMessage("");
    try {
      const data = await apiJson(`/users/${user.id}`, {
        method: "PATCH",
        body: changes,
      });
      if (data?.data) {
        setUsers((prev) => prev.map((u) => (u.id === user.id ? data.data : u)));
      } else {
        fetchUsers();
      }
      setMessage(successText);
    } catch (err) {
      setError(`Gagal mengubah user "${user.username}": ${err.message}`);
    }
  };

  const handleToggleActive = (user) => {
    const next = !user.isActive;
    if (
      !next &&
      !confirm(`Nonaktifkan user "${user.username}"? User ini tidak bisa login lagi.`)
    ) {
      return;
    }
    updateUser(
      user,
      { isActive: next },
      `User "${user.username}" ${next ? "diaktifkan" : "dinonaktifkan"}.`,
    );
  };

  const handleRoleChange = (user, role) => {
    if (role === user.role) return;
    updateUser(
      user,
      { role },
      `Peran "${user.username}" diubah menjadi ${roleLabel(role)}.`,
    );
  };

  const openLink = (user) => {
    setLinkTarget(user);
    setLinkPlayerId("");
    setLinkError("");
    fetchPlayers();
  };

  const closeLink = () => {
    setLinkTarget(null);
    setLinkPlayerId("");
    setLinkError("");
  };

  const handleLink = async (e) => {
    e.preventDefault();
    setLinkError("");
    if (!linkPlayerId) {
      setLinkError("Pilih pemain terlebih dahulu.");
      return;
    }
    const player = players.find((p) => String(p.id) === String(linkPlayerId));
    setSaving(true);
    try {
      await apiJson(`/users/${linkTarget.id}`, {
        method: "PATCH",
        body: { playerId: Number(linkPlayerId) },
      });
      setMessage(
        `User "${linkTarget.username}" dihubungkan ke pemain ${player?.nama || `#${linkPlayerId}`}.`,
      );
      closeLink();
      fetchUsers();
      fetchPlayers();
    } catch (err) {
      setLinkError(err.message);
    }
    setSaving(false);
  };

  const handleUnlink = async (user) => {
    const nama = user.player?.nama || `#${user.playerId}`;
    if (
      !confirm(
        `Lepas user "${user.username}" dari pemain ${nama}? ` +
          "User tetap bisa login, tetapi tidak lagi melihat profil dan riwayat event pemain ini.",
      )
    ) {
      return;
    }
    setError("");
    setMessage("");
    try {
      await apiJson(`/users/${user.id}`, { method: "PATCH", body: { playerId: null } });
      setMessage(`User "${user.username}" dilepas dari pemain ${nama}.`);
      fetchUsers();
      fetchPlayers();
    } catch (err) {
      setError(`Gagal melepas user "${user.username}": ${err.message}`);
    }
  };

  const openReset = (user) => {
    setResetTarget(user);
    setResetPassword("");
    setResetError("");
  };

  const closeReset = () => {
    setResetTarget(null);
    setResetPassword("");
    setResetError("");
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setResetError("");
    if (resetPassword.length < MIN_PASSWORD) {
      setResetError(`Password minimal ${MIN_PASSWORD} karakter.`);
      return;
    }
    setSaving(true);
    try {
      await apiJson(`/users/${resetTarget.id}/reset-password`, {
        method: "POST",
        body: { password: resetPassword },
      });
      setMessage(`Password "${resetTarget.username}" berhasil di-reset.`);
      closeReset();
    } catch (err) {
      setResetError(err.message);
    }
    setSaving(false);
  };

  return (
    <div>
      <h2>Kelola User</h2>

      <fieldset className="config-section">
        <legend>
          <h3>Tambah User</h3>
        </legend>
        <form onSubmit={handleCreate}>
          <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap" }}>
            <div className="form-group" style={{ flex: "1 1 180px" }}>
              <label>Username *</label>
              <input
                type="text"
                value={formData.username}
                autoComplete="off"
                onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                required
              />
            </div>
            <div className="form-group" style={{ flex: "1 1 180px" }}>
              <label>Password * (min. {MIN_PASSWORD} karakter)</label>
              <input
                type="password"
                value={formData.password}
                autoComplete="new-password"
                minLength={MIN_PASSWORD}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                required
              />
            </div>
            <div className="form-group" style={{ flex: "0 1 160px" }}>
              <label>Peran *</label>
              <select
                value={formData.role}
                onChange={(e) => setFormData({ ...formData, role: e.target.value })}
              >
                {ROLE_OPTIONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {formError && <p className="login-error">{formError}</p>}
          <div className="actions">
            <button type="submit" className="primary-action" disabled={saving}>
              {saving ? "Menyimpan..." : "+ Tambah User"}
            </button>
          </div>
        </form>
      </fieldset>

      {message && <p style={{ color: "#646cff", fontStyle: "italic" }}>{message}</p>}
      {error && <p className="login-error">{error}</p>}
      {loading && <p>Memuat...</p>}

      <div className="players-grid">
        {users.map((user) => (
          <div key={user.id} className="player-card">
            <h3>
              {user.username}
              {isSelf(user) && (
                <span style={{ color: "#8a9bb5", fontSize: "0.7em", marginLeft: "0.5rem" }}>
                  (Anda)
                </span>
              )}
            </h3>
            <p>
              <strong>Status:</strong>{" "}
              <span style={{ color: user.isActive ? "#4ade80" : "#ff6b6b" }}>
                {user.isActive ? "Aktif" : "Nonaktif"}
              </span>
              {user.mustChangePassword && (
                <span
                  className="badge-warning"
                  title="User harus mengganti password saat login berikutnya"
                >
                  Wajib ganti password
                </span>
              )}
            </p>
            <p>
              <strong>Pemain:</strong>{" "}
              {user.player?.nama || (user.playerId ? `#${user.playerId}` : "-")}
            </p>
            <div className="form-group" style={{ marginBottom: "0.5rem" }}>
              <label>Peran</label>
              <select
                value={user.role}
                disabled={isSelf(user)}
                title={isSelf(user) ? "Anda tidak bisa mengubah peran sendiri" : ""}
                onChange={(e) => handleRoleChange(user, e.target.value)}
              >
                {ROLE_OPTIONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <p><strong>Dibuat:</strong> {formatDateTime(user.createdAt)}</p>
            <p><strong>Login terakhir:</strong> {formatDateTime(user.lastLogin)}</p>
            <div className="player-actions">
              <button
                onClick={() => handleToggleActive(user)}
                disabled={isSelf(user)}
                title={isSelf(user) ? "Anda tidak bisa menonaktifkan akun sendiri" : ""}
                style={user.isActive ? { backgroundColor: "#555" } : undefined}
              >
                {user.isActive ? "Nonaktifkan" : "Aktifkan"}
              </button>
              {!isSelf(user) && (
                <button onClick={() => openReset(user)}>Reset Password</button>
              )}
              {user.playerId ? (
                <button onClick={() => handleUnlink(user)} style={{ backgroundColor: "#555" }}>
                  Lepas pemain
                </button>
              ) : (
                <button onClick={() => openLink(user)}>Hubungkan ke pemain</button>
              )}
            </div>
            {isSelf(user) && (
              <p style={{ color: "#8a9bb5", fontSize: "0.9em", marginTop: "0.5rem" }}>
                Ganti password Anda lewat <Link to="/profile">Profil Saya</Link>.
              </p>
            )}
          </div>
        ))}
      </div>

      {users.length === 0 && !loading && !error && (
        <p style={{ textAlign: "center", color: "#aaa", marginTop: "2rem" }}>
          Belum ada user.
        </p>
      )}

      {linkTarget && (
        <div className="modal-overlay" onClick={closeLink}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Hubungkan ke Pemain - {linkTarget.username}</h3>
            <form onSubmit={handleLink}>
              <div className="form-group">
                <label>Pemain * (aktif dan belum punya akun)</label>
                <select
                  value={linkPlayerId}
                  onChange={(e) => {
                    setLinkPlayerId(e.target.value);
                    setLinkError("");
                  }}
                  autoFocus
                  required
                >
                  <option value="">-- Pilih pemain --</option>
                  {availablePlayers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nama} ({p.posisiDefault}, pot {p.skillPot})
                    </option>
                  ))}
                </select>
              </div>
              {availablePlayers.length === 0 && (
                <p style={{ color: "#8a9bb5", fontSize: "0.9em" }}>
                  Tidak ada pemain aktif yang belum punya akun.
                </p>
              )}
              {linkError && <p className="login-error">{linkError}</p>}
              <div className="modal-actions">
                <button type="button" onClick={closeLink}>
                  Batal
                </button>
                <button
                  type="submit"
                  className="primary-action"
                  disabled={saving || availablePlayers.length === 0}
                >
                  {saving ? "Menyimpan..." : "Hubungkan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {resetTarget && (
        <div className="modal-overlay" onClick={closeReset}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Reset Password - {resetTarget.username}</h3>
            <form onSubmit={handleResetPassword}>
              <div className="form-group">
                <label>Password baru * (min. {MIN_PASSWORD} karakter)</label>
                <input
                  type="password"
                  value={resetPassword}
                  autoComplete="new-password"
                  minLength={MIN_PASSWORD}
                  onChange={(e) => setResetPassword(e.target.value)}
                  autoFocus
                  required
                />
              </div>
              {resetError && <p className="login-error">{resetError}</p>}
              <div className="modal-actions">
                <button type="button" onClick={closeReset}>
                  Batal
                </button>
                <button type="submit" className="primary-action" disabled={saving}>
                  {saving ? "Menyimpan..." : "Simpan Password"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default UserManagementPage;
