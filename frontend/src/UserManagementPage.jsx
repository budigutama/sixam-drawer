import { useState, useEffect, useCallback, useId, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  MIN_PASSWORD,
  apiJson,
  getPermintaanResetPassword,
  getUsers,
  resetPasswordUser,
  setujuiPermintaanReset,
  setujuiUser,
  tolakPermintaanReset,
  tolakUser,
  useCurrentUser,
} from "./api";
import { PILIHAN_ROLE, bolehResetAcak, labelRole } from "./peran";
import { salinTeks } from "./drawingTimUx";
import { IkonAksi } from "./ikonAksi";
import { noHpAkun, tautanWhatsAppKe, teksPesanPasswordSementara } from "./lupaPassword";
import {
  FILTER_MINTA_RESET,
  FILTER_UNVERIFIED,
  LABEL_STATUS_USER,
  STATUS_USER,
  filterMintaReset,
  filterUnverified,
  hitungPerluVerifikasi,
  hitungPermintaanReset,
  klaimMenunggu,
  klaimNomorBerbeda,
  mintaResetPassword,
  perluVerifikasi,
  permintaanAkunKlaim,
  saringUserLengkap,
  statusUser,
} from "./saringUser";
import { propMemuat } from "./sedangMemuat";

// Klaim pemain setelah review keamanan (rencana 2026-12-28, K10-K12).
const PESAN_KLAIM_NOMOR_BERBEDA = "No. HP pemain berubah sejak klaim — tolak klaim ini.";
const PETUNJUK_K11 =
  "Setujui reset ini dulu (password dikirim ke nomor tercatat), lalu setujui klaimnya.";

// Kelas badge per status akun (rencana 2026-12-20).
const KELAS_BADGE_STATUS = {
  [STATUS_USER.UNVERIFIED]: "badge badge-peringatan",
  [STATUS_USER.AKTIF]: "badge badge-sukses",
  [STATUS_USER.NONAKTIF]: "badge badge-netral",
};

// Lima peran (rencana 2026-12-27): Admin, EO, Keuangan, Pengurus, Member. Sumber: peran.js.
const ROLE_OPTIONS = PILIHAN_ROLE;

const roleLabel = labelRole;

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

const emptyForm ={ username: "", password: "", role: "user" };

function UserManagementPage() {
  const currentUser = useCurrentUser();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [gagalMuat, setGagalMuat] = useState(false);
  const [cari, setCari] = useState("");
  const idCari = useId();
  // Saring "Unverified" disimpan di URL (?filter=unverified; ?filter=menunggu lama tetap
  // diterima) agar bisa ditautkan dari Beranda admin.
  const [searchParams, setSearchParams] = useSearchParams();
  const hanyaUnverified = filterUnverified(searchParams.get("filter"));
  // Saring "Minta reset password" (?filter=reset-password), ditautkan dari Beranda admin.
  const hanyaMintaReset = filterMintaReset(searchParams.get("filter"));

  const [formData, setFormData] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  // Tombol berteks yang memicu `saving` (hanya untuk spinner): "tambah", "reset", "acak", atau "".
  const [aksi, setAksi] = useState("");

  const [resetTarget, setResetTarget] = useState(null);
  const [resetPassword, setResetPassword] = useState("");
  const [resetError, setResetError] = useState("");

  // Permintaan reset password menunggu (GET /permintaan-reset-password), per user.id.
  const [permintaanReset, setPermintaanReset] = useState([]);
  // Password sementara yang baru dibuat: { username, nama, noHp, passwordSementara }.
  // Hanya di state (tidak disimpan di mana pun); hilang saat modal ditutup.
  const [sandiSementara, setSandiSementara] = useState(null);
  const [statusSalin, setStatusSalin] = useState("");

  // Pemain (untuk menghubungkan akun ke pemain).
  const [players, setPlayers] = useState([]);
  const [linkTarget, setLinkTarget] = useState(null);
  const [linkPlayerId, setLinkPlayerId] = useState("");
  const [linkError, setLinkError] = useState("");

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError("");
    setGagalMuat(false);
    try {
      setUsers(await getUsers());
    } catch (err) {
      setError(`Gagal memuat daftar user: ${err.message}`);
      setGagalMuat(true);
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

  const fetchPermintaanReset = useCallback(async () => {
    try {
      setPermintaanReset(await getPermintaanResetPassword());
    } catch (err) {
      console.error("Gagal memuat permintaan reset password:", err);
      setPermintaanReset([]);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
    fetchPlayers();
    fetchPermintaanReset();
  }, [fetchUsers, fetchPlayers, fetchPermintaanReset]);

  /** Permintaan menunggu per id user (string), untuk tombol Setujui/Tolak di baris user. */
  const permintaanPerUser = useMemo(() => {
    const peta = new Map();
    for (const p of permintaanReset) {
      if (p?.user?.id != null) peta.set(String(p.user.id), p);
    }
    return peta;
  }, [permintaanReset]);

  // Pemain aktif yang belum punya akun, urut nama.
  const availablePlayers = players
    .filter((p) => p.isActive && !p.account)
    .sort((a, b) => a.nama.localeCompare(b.nama, "id"));

  /** Cari username atau nama pemain terhubung (abaikan aksen dan huruf besar/kecil), di browser. */
  const hasil = useMemo(
    () => saringUserLengkap(users, cari, hanyaUnverified, hanyaMintaReset),
    [users, cari, hanyaUnverified, hanyaMintaReset],
  );
  const jumlahUnverified = useMemo(() => hitungPerluVerifikasi(users), [users]);
  const jumlahMintaReset = useMemo(() => hitungPermintaanReset(users), [users]);
  const adaKlaimMenunggu = useMemo(() => users.some(klaimMenunggu), [users]);

  const toggleUnverified = () => {
    const next = new URLSearchParams(searchParams);
    if (hanyaUnverified) next.delete("filter");
    else next.set("filter", FILTER_UNVERIFIED);
    setSearchParams(next, { replace: true });
  };

  const toggleMintaReset = () => {
    const next = new URLSearchParams(searchParams);
    if (hanyaMintaReset) next.delete("filter");
    else next.set("filter", FILTER_MINTA_RESET);
    setSearchParams(next, { replace: true });
  };

  /** No. HP pemain terhubung (dari daftar pemain admin), untuk tautan WhatsApp. */
  const noHpPemainUser = (user) =>
    players.find((p) => user.playerId != null && String(p.id) === String(user.playerId))?.noHp || null;

  const tampilkanSandiSementara = (info) => {
    setStatusSalin("");
    setSandiSementara(info);
  };

  const tutupSandiSementara = () => {
    setSandiSementara(null);
    setStatusSalin("");
  };

  const handleSalinSandi = async () => {
    if (!sandiSementara) return;
    const ok = await salinTeks(sandiSementara.passwordSementara);
    setStatusSalin(ok ? "Password disalin." : "Gagal menyalin. Salin manual.");
  };

  const handleSetujuiReset = async (user, permintaan) => {
    const nama = user.player?.nama ? ` (${user.player.nama})` : "";
    const pesanKlaim = permintaanAkunKlaim(permintaan) ? `\n\nAkun klaim menunggu. ${PETUNJUK_K11}` : "";
    if (
      !confirm(
        `Setujui permintaan reset password "${user.username}"${nama}? ` +
          "Password lama langsung tidak berlaku dan semua sesinya keluar. " +
          "Pastikan permintaan ini benar dari pemilik akun (mis. cek lewat WhatsApp)." +
          pesanKlaim,
      )
    ) {
      return;
    }
    setError("");
    setMessage("");
    setSaving(true);
    try {
      const data = await setujuiPermintaanReset(permintaan.id);
      if (!data?.passwordSementara) throw new Error("Respons server tidak berisi password sementara.");
      setMessage(`Permintaan reset password "${user.username}" disetujui.`);
      tampilkanSandiSementara({
        username: data.username || user.username,
        nama: data.nama ?? user.player?.nama ?? null,
        noHp: noHpAkun(data.noHp, data.username || user.username),
        passwordSementara: data.passwordSementara,
      });
    } catch (err) {
      setError(`Gagal menyetujui reset password "${user.username}": ${err.message}`);
    }
    setSaving(false);
    // Muat ulang juga saat 404/409 (mis. sudah diproses admin lain).
    fetchUsers();
    fetchPermintaanReset();
  };

  const handleTolakReset = async (user, permintaan) => {
    if (
      !confirm(
        `Tolak permintaan reset password "${user.username}"? Password lama tetap berlaku.`,
      )
    ) {
      return;
    }
    setError("");
    setMessage("");
    setSaving(true);
    try {
      await tolakPermintaanReset(permintaan.id);
      setMessage(`Permintaan reset password "${user.username}" ditolak.`);
    } catch (err) {
      setError(`Gagal menolak reset password "${user.username}": ${err.message}`);
    }
    setSaving(false);
    fetchUsers();
    fetchPermintaanReset();
  };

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
    setAksi("tambah");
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
    setAksi("");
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

  const handleVerifikasi = async (user) => {
    // K10: nomor pemain berubah sejak klaim -> server pasti menolak (409). Tombol sudah nonaktif; jaga juga di sini.
    if (klaimNomorBerbeda(user)) {
      setMessage("");
      setError(`Akun "${user.username}": ${PESAN_KLAIM_NOMOR_BERBEDA}`);
      return;
    }
    const nama = user.player?.nama ? ` (${user.player.nama})` : "";
    // Klaim pemain (rencana 2026-12-28, K5): siapa pun yang tahu nomor bisa mengajukan klaim.
    const pesanKlaim = klaimMenunggu(user)
      ? `\n\nIni klaim atas data pemain yang sudah ada. Cek ke pemilik nomor ${user.player?.noHp || "yang tercatat"} ` +
        "(mis. lewat WhatsApp) sebelum menyetujui."
      : "";
    if (
      !confirm(
        `Verifikasi akun "${user.username}"${nama}? Status menjadi Aktif` +
          (user.isActive ? "" : " (akun dan data pemainnya ikut diaktifkan)") +
          ", lalu member bisa mendaftar event dan memesan merchandise." +
          pesanKlaim,
      )
    ) {
      return;
    }
    setError("");
    setMessage("");
    setSaving(true);
    try {
      await setujuiUser(user.id);
      setMessage(`Akun "${user.username}" sudah diverifikasi. Status: Aktif.`);
    } catch (err) {
      setError(`Gagal memverifikasi "${user.username}": ${err.message}`);
    }
    setSaving(false);
    // Muat ulang juga saat 409 (mis. sudah diverifikasi admin lain).
    fetchUsers();
    fetchPlayers();
  };

  const handleTolak = async (user) => {
    // Klaim pemain (K4): hanya akun klaim yang dihapus; data pemain dan riwayatnya tetap.
    const klaim = klaimMenunggu(user);
    const nama = user.player?.nama ? ` (${user.player.nama})` : "";
    const setuju = klaim
      ? confirm(
          `Tolak klaim akun ${user.username}? Hanya akun ini yang dihapus; data pemain${nama} dan riwayatnya tetap. Lanjutkan?`,
        )
      : confirm(`Pendaftaran ${user.username} akan dihapus permanen. Lanjutkan?`);
    if (!setuju) {
      return;
    }
    setError("");
    setMessage("");
    setSaving(true);
    try {
      await tolakUser(user.id);
      setMessage(
        klaim
          ? `Klaim akun "${user.username}" ditolak. Akun dihapus, data pemain tetap.`
          : `Pendaftaran "${user.username}" ditolak dan dihapus.`,
      );
    } catch (err) {
      setError(`Gagal menolak "${user.username}": ${err.message}`);
    }
    setSaving(false);
    fetchUsers();
    fetchPlayers();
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
    setAksi("reset");
    setSaving(true);
    try {
      await resetPasswordUser(resetTarget.id, resetPassword);
      setMessage(`Password "${resetTarget.username}" berhasil di-reset.`);
      closeReset();
      fetchUsers();
      fetchPermintaanReset();
    } catch (err) {
      setResetError(err.message);
    }
    setSaving(false);
    setAksi("");
  };

  /** Reset dengan password acak 6 digit buatan server (body tanpa password). */
  const handleResetAcak = async () => {
    setResetError("");
    const target = resetTarget;
    if (!bolehResetAcak(target)) return;
    if (
      !confirm(
        `Buat password acak untuk "${target.username}"? Password lama langsung tidak berlaku dan semua sesinya keluar.`
      )
    ) {
      return;
    }
    setAksi("acak");
    setSaving(true);
    try {
      const { passwordSementara } = await resetPasswordUser(target.id);
      if (!passwordSementara) throw new Error("Respons server tidak berisi password sementara.");
      setMessage(`Password "${target.username}" berhasil di-reset dengan password acak.`);
      closeReset();
      tampilkanSandiSementara({
        username: target.username,
        nama: target.player?.nama ?? null,
        noHp: noHpAkun(noHpPemainUser(target), target.username),
        passwordSementara,
      });
      fetchUsers();
      fetchPermintaanReset();
    } catch (err) {
      setResetError(err.message);
    }
    setSaving(false);
    setAksi("");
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
            <button type="submit" {...propMemuat(saving && aksi === "tambah", "primary-action")} disabled={saving}>
              {saving ? "Menyimpan..." : "+ Tambah User"}
            </button>
          </div>
        </form>
      </fieldset>

      {message && <p className="pesan-status">{message}</p>}
      {error && <p className="login-error">{error}</p>}
      {loading && <p>Memuat...</p>}

      {/* Cari user (di browser) */}
      <div className="pemain-alat">
        <div className="form-group">
          <label htmlFor={idCari}>Cari user</label>
          <input
            id={idCari}
            type="search"
            placeholder="Ketik username atau nama pemain..."
            value={cari}
            onChange={(e) => setCari(e.target.value)}
            autoComplete="off"
          />
        </div>
        <button
          type="button"
          className="tombol-sekunder saring-menunggu"
          aria-pressed={hanyaUnverified}
          onClick={toggleUnverified}
        >
          Unverified
          <span className="saring-menunggu-jumlah" aria-label={`${jumlahUnverified} akun`}>
            {jumlahUnverified}
          </span>
        </button>
        <button
          type="button"
          className="tombol-sekunder saring-menunggu"
          aria-pressed={hanyaMintaReset}
          onClick={toggleMintaReset}
        >
          Minta reset password
          <span className="saring-menunggu-jumlah" aria-label={`${jumlahMintaReset} akun`}>
            {jumlahMintaReset}
          </span>
        </button>
      </div>

      {/* Jumlah hanya bila ada data: tidak bersama "Belum ada user." atau saat gagal memuat. */}
      {!gagalMuat && users.length > 0 ? (
        <p className="pemain-jumlah" aria-live="polite">
          {hasil.length === users.length
            ? `${users.length} user`
            : `Menampilkan ${hasil.length} dari ${users.length} user`}
          {hanyaUnverified && " (hanya yang belum diverifikasi)"}
          {hanyaMintaReset && " (hanya yang meminta reset password)"}
        </p>
      ) : null}

      {!gagalMuat && jumlahUnverified > 0 && (
        <p className="form-hint petunjuk-menunggu">
          Pastikan nomor HP benar milik pendaftar (mis. cek lewat WhatsApp) sebelum memverifikasi.
        </p>
      )}
      {!gagalMuat && adaKlaimMenunggu && (
        <p className="form-hint petunjuk-menunggu">
          Akun bertanda Klaim pemain dibuat untuk data pemain yang sudah ada dan belum bisa login sampai disetujui.
          Siapa pun yang tahu nomornya bisa mengajukan klaim: cek ke pemilik No. HP yang tercatat sebelum menyetujui.
          Menolak klaim hanya menghapus akunnya; data pemain tetap.
        </p>
      )}
      {!gagalMuat && jumlahMintaReset > 0 && (
        <p className="form-hint petunjuk-menunggu">
          Permintaan reset password bisa dikirim siapa saja yang tahu nomor HP. Pastikan pemilik akun yang meminta
          sebelum menyetujui.
        </p>
      )}

      {hasil.length > 0 && (
        <div className="table-wrapper tabel-gulir">
          <table className="data-table tabel-pemain tabel-user">
            <caption className="sr-only">
              Daftar user. Kolom Aksi berisi tombol ikon untuk memverifikasi atau menolak pendaftaran, mengaktifkan
              atau menonaktifkan, reset password, dan menghubungkan atau melepas pemain.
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
              {hasil.map((user) => {
                const self = isSelf(user);
                const belumVerifikasi = perluVerifikasi(user);
                const klaim = klaimMenunggu(user);
                const nomorBerbeda = klaimNomorBerbeda(user);
                const status = statusUser(user);
                const mintaReset = mintaResetPassword(user);
                const permintaan = permintaanPerUser.get(String(user.id)) || null;
                const resetAkunKlaim = permintaanAkunKlaim(permintaan);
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
                        disabled={self || belumVerifikasi}
                        title={
                          self
                            ? "Anda tidak bisa mengubah peran sendiri"
                            : belumVerifikasi
                              ? "Verifikasi akun dulu untuk mengubah peran"
                              : ""
                        }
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
                        <span
                          className={KELAS_BADGE_STATUS[status]}
                          title={
                            status !== STATUS_USER.UNVERIFIED
                              ? undefined
                              : klaim
                                ? "Akun klaim pemain, belum disetujui admin: belum bisa login"
                                : "Akun daftar mandiri, belum diverifikasi admin: bisa login, belum bisa daftar event dan PO"
                          }
                        >
                          {LABEL_STATUS_USER[status]}
                        </span>
                        {/* Nonaktif tetapi belum pernah diverifikasi: tetap bisa Verifikasi/Tolak. */}
                        {belumVerifikasi && status !== STATUS_USER.UNVERIFIED && (
                          <span className="badge badge-peringatan" title="Akun daftar mandiri, belum diverifikasi admin">
                            Belum diverifikasi
                          </span>
                        )}
                        {klaim && (
                          <span
                            className="badge badge-peringatan"
                            title="Akun dibuat untuk data pemain yang sudah ada (klaim pemain)"
                          >
                            Klaim pemain
                          </span>
                        )}
                        {nomorBerbeda && (
                          <span className="badge badge-bahaya" title={PESAN_KLAIM_NOMOR_BERBEDA}>
                            No. HP berubah
                          </span>
                        )}
                        {user.mustChangePassword && (
                          <span
                            className="badge badge-peringatan"
                            title="User harus mengganti password saat login berikutnya"
                          >
                            Wajib ganti password
                          </span>
                        )}
                        {(mintaReset || permintaan) && (
                          <span
                            className="badge badge-peringatan"
                            title={
                              permintaan?.dibuatPada
                                ? `Diminta ${formatDateTime(permintaan.dibuatPada)} lewat halaman Lupa password`
                                : "Diminta lewat halaman Lupa password"
                            }
                          >
                            Minta reset password
                          </span>
                        )}
                        {resetAkunKlaim && (
                          <span className="badge badge-peringatan" title={PETUNJUK_K11}>
                            Akun klaim menunggu
                          </span>
                        )}
                      </span>
                      {klaim && (
                        <p className="form-hint info-klaim-pemain">
                          No. HP pemain tercatat: <strong>{user.player?.noHp || "-"}</strong>.{" "}
                          {nomorBerbeda ? "" : "Cek ke pemilik nomor ini sebelum menyetujui."}
                        </p>
                      )}
                      {nomorBerbeda && (
                        <p className="form-hint info-klaim-pemain peringatan-klaim-nomor" role="note">
                          {PESAN_KLAIM_NOMOR_BERBEDA} Verifikasi pasti ditolak server.
                        </p>
                      )}
                      {permintaan && resetAkunKlaim && (
                        <p className="form-hint info-klaim-pemain">
                          Akun klaim menunggu. {PETUNJUK_K11}
                        </p>
                      )}
                      {permintaan && (
                        <div className="aksi-minta-reset">
                          <button
                            type="button"
                            className="tombol-sekunder"
                            onClick={() => handleSetujuiReset(user, permintaan)}
                            disabled={saving}
                            aria-label={`Setujui permintaan reset password ${user.username}`}
                          >
                            Setujui
                          </button>
                          <button
                            type="button"
                            className="tombol-sekunder tombol-tolak-reset"
                            onClick={() => handleTolakReset(user, permintaan)}
                            disabled={saving}
                            aria-label={`Tolak permintaan reset password ${user.username}`}
                          >
                            Tolak
                          </button>
                        </div>
                      )}
                    </td>
                    <td>{formatDateTime(user.createdAt)}</td>
                    <td>{formatDateTime(user.lastLogin)}</td>
                    <td>
                      <div className="aksi-ikon">
                        {/* Akun belum diverifikasi (aktif atau nonaktif): Verifikasi + Tolak. */}
                        {belumVerifikasi && (
                          <>
                            {/* K10: No. HP pemain berubah sejak klaim -> Verifikasi pasti 409; tombol dinonaktifkan. */}
                            {nomorBerbeda ? (
                              <button
                                type="button"
                                disabled
                                aria-label={`Verifikasi akun ${user.username} tidak tersedia: ${PESAN_KLAIM_NOMOR_BERBEDA}`}
                                title={PESAN_KLAIM_NOMOR_BERBEDA}
                                className="tombol-ikon ikon-aksi"
                              >
                                <IkonAksi nama="verifikasi" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleVerifikasi(user)}
                                disabled={saving}
                                aria-label={`Verifikasi akun ${user.username}`}
                                title="Verifikasi akun"
                                className="tombol-ikon ikon-aksi"
                              >
                                <IkonAksi nama="verifikasi" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleTolak(user)}
                              disabled={saving}
                              aria-label={`Tolak pendaftaran ${user.username}`}
                              title="Tolak pendaftaran"
                              className="tombol-ikon ikon-aksi ikon-bahaya"
                            >
                              <IkonAksi nama="tolak" />
                            </button>
                          </>
                        )}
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
                          <IkonAksi nama={user.isActive ? "blokir" : "centang"} />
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
                            <IkonAksi nama="kunci" />
                          </button>
                        )}
                        {/* Hubungkan/lepas pemain memakai PATCH: ditolak server (409) sebelum diverifikasi. */}
                        {belumVerifikasi ? null : user.playerId ? (
                          <button
                            type="button"
                            onClick={() => handleUnlink(user)}
                            disabled={saving}
                            aria-label={`Lepas ${user.username} dari pemain`}
                            title={`Lepas ${user.username} dari pemain`}
                            className="tombol-ikon ikon-aksi ikon-bahaya"
                          >
                            <IkonAksi nama="tautanPutus" />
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
                            <IkonAksi nama="tautan" />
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

      {hasil.length === 0 && !loading && !gagalMuat && (
        <p className="pesan-kosong">
          {users.length === 0
            ? "Belum ada user."
            : hanyaUnverified && jumlahUnverified === 0
              ? "Tidak ada akun yang belum diverifikasi."
              : hanyaMintaReset && jumlahMintaReset === 0
                ? "Tidak ada permintaan reset password."
                : "Tidak ada user yang cocok dengan pencarian."}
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
                  {...propMemuat(saving, "primary-action")}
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
            {/* Password acak 6 digit hanya untuk akun member (role user), sama dengan server. */}
            {bolehResetAcak(resetTarget) && <div className="reset-acak">
              <button type="button" {...propMemuat(saving && aksi === "acak", "tombol-sekunder")} onClick={handleResetAcak} disabled={saving}>
                Buat password acak 6 digit
              </button>
              <p className="form-hint">
                Server membuat password sementara 6 angka (berlaku 48 jam) dan menampilkannya sekali untuk dikirim lewat WhatsApp.
              </p>
            </div>}
            {bolehResetAcak(resetTarget) && <p className="form-hint reset-atau">atau ketik password sendiri:</p>}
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
                <button type="submit" {...propMemuat(saving && aksi === "reset", "primary-action")} disabled={saving}>
                  {saving ? "Menyimpan..." : "Simpan Password"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {sandiSementara && (
        <div className="modal-overlay">
          <div
            className="modal modal-sempit"
            role="dialog"
            aria-modal="true"
            aria-labelledby="judul-sandi-sementara"
          >
            <h3 id="judul-sandi-sementara">Password sementara - {sandiSementara.username}</h3>
            <p className="form-hint">
              Password ini hanya ditampilkan sekali. Kirim ke pemilik akun; ia wajib membuat password baru setelah
              login.
            </p>
            <p className="sandi-sementara" aria-label="Password sementara">
              {sandiSementara.passwordSementara}
            </p>
            <div className="sandi-sementara-aksi">
              <button type="button" className="tombol-sekunder" onClick={handleSalinSandi}>
                Salin
              </button>
              <a
                className="tombol-utama tombol-tautan-wa"
                href={tautanWhatsAppKe(
                  sandiSementara.noHp,
                  teksPesanPasswordSementara({
                    nama: sandiSementara.nama,
                    username: sandiSementara.username,
                    passwordSementara: sandiSementara.passwordSementara,
                    linkAplikasi: window.location.origin,
                  }),
                )}
                target="_blank"
                rel="noopener noreferrer"
              >
                Kirim via WhatsApp
              </a>
            </div>
            {statusSalin && (
              <p className="pesan-status" role="status">
                {statusSalin}
              </p>
            )}
            {!sandiSementara.noHp && (
              <p className="form-hint">Nomor HP tidak diketahui: pilih kontak sendiri di WhatsApp.</p>
            )}
            <div className="modal-actions">
              <button type="button" onClick={tutupSandiSementara} autoFocus>
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default UserManagementPage;
