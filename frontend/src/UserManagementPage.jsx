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

// Ikon garis (SVG inline, warna mengikuti teks tombol). Dekoratif: nama aksi ada di aria-label/title.
const svgProps = {
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  focusable: "false",
};

const IKON = {
  // Lingkaran dicoret (nonaktifkan)
  blokir: (
    <svg {...svgProps}>
      <circle cx="12" cy="12" r="9" />
      <path d="m5.6 5.6 12.8 12.8" />
    </svg>
  ),
  // Lingkaran dengan centang (aktifkan)
  centang: (
    <svg {...svgProps}>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12.5 2.8 2.8L16.5 9.5" />
    </svg>
  ),
  // Gembok (reset password)
  kunci: (
    <svg {...svgProps}>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      <path d="M12 15v2" />
    </svg>
  ),
  // Rantai (hubungkan ke pemain)
  tautan: (
    <svg {...svgProps}>
      <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2" />
      <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
    </svg>
  ),
  // Rantai putus (lepas pemain)
  tautanPutus: (
    <svg {...svgProps}>
      <path d="m15.5 12.5 3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5" />
      <path d="m8.5 11.5-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5" />
      <path d="M4 4l2 2M20 20l-2-2M9 3v2M3 9h2M15 21v-2M21 15h-2" />
    </svg>
  ),
};

const emptyForm ={ username: "", password: "", role: "user" };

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
          <div className="baris-isian">
            <div className="form-group">
              <label>Username *</label>
              <input
                type="text"
                value={formData.username}
                autoComplete="off"
                onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                required
              />
            </div>
            <div className="form-group">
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
            <div className="form-group isian-sempit">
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

      {message && <p className="pesan-status">{message}</p>}
      {error && <p className="login-error">{error}</p>}
      {loading && <p>Memuat...</p>}

      {users.length > 0 && (
        <div className="table-wrapper tabel-gulir">
          <table className="data-table tabel-pemain tabel-user">
            <caption className="sr-only">
              Daftar user. Kolom Aksi berisi tombol ikon untuk mengaktifkan atau menonaktifkan,
              reset password, dan menghubungkan atau melepas pemain.
            </caption>
            <thead>
              <tr>
                <th scope="col" className="kolom-nama">Username</th>
                <th scope="col">Peran</th>
                <th scope="col">Pemain terhubung</th>
                <th scope="col">Status</th>
                <th scope="col">Dibuat</th>
                <th scope="col">Login terakhir</th>
                <th scope="col">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => {
                const self = isSelf(user);
                const toggleLabel = user.isActive
                  ? `Nonaktifkan ${user.username}${self ? " (tidak bisa untuk akun sendiri)" : ""}`
                  : `Aktifkan ${user.username}`;
                return (
                  <tr key={user.id} className={user.isActive ? undefined : "pemain-nonaktif"}>
                    <td className="kolom-nama">
                      {user.username}
                      {self && <span className="teks-lemah ml-2 label-anda">(Anda)</span>}
                    </td>
                    <td>
                      <select
                        className="pilih-peran"
                        aria-label={`Peran ${user.username}`}
                        value={user.role}
                        disabled={self}
                        title={self ? "Anda tidak bisa mengubah peran sendiri" : ""}
                        onChange={(e) => handleRoleChange(user, e.target.value)}
                      >
                        {ROLE_OPTIONS.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>{user.player?.nama || (user.playerId ? `#${user.playerId}` : "-")}</td>
                    <td>
                      <span className="akun-sel">
                        {user.isActive ? (
                          <span className="badge badge-sukses">Aktif</span>
                        ) : (
                          <span className="badge badge-netral">Nonaktif</span>
                        )}
                        {user.mustChangePassword && (
                          <span
                            className="badge badge-peringatan"
                            title="User harus mengganti password saat login berikutnya"
                          >
                            Wajib ganti password
                          </span>
                        )}
                      </span>
                    </td>
                    <td>{formatDateTime(user.createdAt)}</td>
                    <td>{formatDateTime(user.lastLogin)}</td>
                    <td>
                      <div className="aksi-ikon">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(user)}
                          disabled={self || saving}
                          aria-label={toggleLabel}
                          title={toggleLabel}
                          className={
                            user.isActive ? "tombol-ikon ikon-aksi ikon-bahaya" : "tombol-ikon ikon-aksi"
                          }
                        >
                          {user.isActive ? IKON.blokir : IKON.centang}
                        </button>
                        {!self && (
                          <button
                            type="button"
                            onClick={() => openReset(user)}
                            disabled={saving}
                            aria-label={`Reset password ${user.username}`}
                            title={`Reset password ${user.username}`}
                            className="tombol-ikon ikon-aksi"
                          >
                            {IKON.kunci}
                          </button>
                        )}
                        {user.playerId ? (
                          <button
                            type="button"
                            onClick={() => handleUnlink(user)}
                            disabled={saving}
                            aria-label={`Lepas ${user.username} dari pemain`}
                            title={`Lepas ${user.username} dari pemain`}
                            className="tombol-ikon ikon-aksi ikon-bahaya"
                          >
                            {IKON.tautanPutus}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openLink(user)}
                            disabled={saving}
                            aria-label={`Hubungkan ${user.username} ke pemain`}
                            title={`Hubungkan ${user.username} ke pemain`}
                            className="tombol-ikon ikon-aksi"
                          >
                            {IKON.tautan}
                          </button>
                        )}
                      </div>
                      {self && (
                        <p className="form-hint aksi-catatan">
                          Ganti password Anda lewat <Link to="/profile">Profil Saya</Link>.
                        </p>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {users.length === 0 && !loading && !error && (
        <p className="pesan-kosong">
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
                <p className="form-hint">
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
