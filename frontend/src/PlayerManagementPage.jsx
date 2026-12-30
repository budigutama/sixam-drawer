import { useState, useEffect, useCallback, useId, useMemo } from "react";
import { MIN_PASSWORD, apiFetch, apiJson, translateError, useBisa } from "./api";
import { KAP } from "./peran";
import { MAKS_EMAIL, cekEmail, normalisasiEmail } from "./email";
import { hariIniWib, isoKeTanggalWib } from "./format";
import { IkonAksi } from "./ikonAksi";
import { saringDanUrutPemain } from "./tabelPemain";
import { propMemuat } from "./sedangMemuat";

const USERNAME_MIN = 3;
const USERNAME_MAX = 32;
const USERNAME_PATTERN = /^[A-Za-z0-9._-]+$/;

const POSISI_LIST = ["GK", "DEF", "MID", "FW"];
const POSISI_LABEL = {
  GK: "Kiper (GK)",
  DEF: "Bek (DEF)",
  MID: "Gelandang (MID)",
  FW: "Penyerang (FW)",
};
const LABEL_URUT = { nama: "Nama", posisi: "Posisi", pot: "Pot" };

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

const formatDate = (dateString) => {
  if (!dateString) return "-";
  const d = new Date(dateString);
  return Number.isNaN(d.getTime()) ? "-" : d.toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta" });
};

/** Header kolom yang bisa diurutkan: tombol di dalam <th> dengan aria-sort. */
function HeaderUrut({ kolom, urut, onUrut, className }) {
  const aktif = urut.kolom === kolom;
  const ariaSort = aktif ? (urut.arah === "asc" ? "ascending" : "descending") : "none";
  const ikon = aktif ? (urut.arah === "asc" ? "▲" : "▼") : "↕";
  return (
    <th scope="col" aria-sort={ariaSort} className={className}>
      <button type="button" className="tombol-urut" onClick={() => onUrut(kolom)}>
        {LABEL_URUT[kolom]}
        <span className="tombol-urut-ikon" aria-hidden="true">
          {ikon}
        </span>
      </button>
    </th>
  );
}

function PlayerManagementPage() {
  // Kolom No. HP: lihatNoHp (admin, EO, keuangan; server melucuti noHp untuk yang lain).
  // Email, tambah/ubah/hapus pemain: kelolaPemain (admin). Kolom Akun dan buat akun: kelolaUser (admin).
  const bisaLihatNoHp = useBisa(KAP.LIHAT_NO_HP);
  const bisaKelolaPemain = useBisa(KAP.KELOLA_PEMAIN);
  const bisaKelolaUser = useBisa(KAP.KELOLA_USER);
  const [players, setPlayers] = useState([]);
  const [filters, setFilters] = useState({ posisi: "", skillPot: "" });
  const [cari, setCari] = useState("");
  const [urut, setUrut] = useState({ kolom: "nama", arah: "asc" });
  const [showModal, setShowModal] = useState(false);
  const [editingPlayer, setEditingPlayer] = useState(null);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [messageGalat, setMessageGalat] = useState(false);
  // Galat isian di dalam modal tambah/ubah (mis. email tidak valid).
  const [formGalat, setFormGalat] = useState("");
  const [gagalMuat, setGagalMuat] = useState(false);

  const [accountTarget, setAccountTarget] = useState(null);
  const [accountForm, setAccountForm] = useState({ username: "", password: "" });
  const [accountError, setAccountError] = useState("");
  const [accountSaving, setAccountSaving] = useState(false);

  const [formData, setFormData] = useState({
    nama: "",
    noHp: "",
    email: "",
    tglBergabung: "",
    posisiDefault: "",
    skillPot: 1,
  });

  const idCari = useId();
  const idForm = useId();

  const tampilkanPesan = (teks, galat = false) => {
    setMessage(teks);
    setMessageGalat(galat);
  };

  const fetchPlayers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filters.posisi) params.append("posisi", filters.posisi);
      if (filters.skillPot) params.append("skillPot", filters.skillPot);

      const res = await apiFetch(`/players?${params}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(translateError(data.error) || `HTTP ${res.status}`);
      setPlayers(Array.isArray(data.data) ? data.data : []);
      setGagalMuat(false);
    } catch (err) {
      console.error("Failed to fetch players:", err);
      setGagalMuat(true);
      setPlayers([]);
      setMessage("Gagal memuat daftar pemain.");
      setMessageGalat(true);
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

  /** Cari nama (abaikan aksen dan huruf besar/kecil) lalu urutkan, semua di browser. */
  const hasil = useMemo(() => saringDanUrutPemain(players, cari, urut), [players, cari, urut]);

  const adaSaringan = Boolean(cari.trim() || filters.posisi || filters.skillPot);

  const gantiUrut = (kolom) => {
    setUrut((u) =>
      u.kolom === kolom ? { kolom, arah: u.arah === "asc" ? "desc" : "asc" } : { kolom, arah: "asc" },
    );
  };

  const handleAddClick = () => {
    setEditingPlayer(null);
    setFormData({
      nama: "",
      noHp: "",
      email: "",
      tglBergabung: hariIniWib(),
      posisiDefault: "DEF",
      skillPot: 1,
    });
    setFormGalat("");
    setShowModal(true);
  };

  const handleEditClick = (player) => {
    setEditingPlayer(player);
    setFormData({
      nama: player.nama,
      noHp: player.noHp || "",
      email: player.email || "",
      tglBergabung: isoKeTanggalWib(player.tglBergabung),
      posisiDefault: player.posisiDefault,
      skillPot: player.skillPot,
    });
    setFormGalat("");
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    tampilkanPesan("");
    // Email opsional; dicek seperti server (dipangkas, huruf kecil). Kosong -> null (dihapus).
    const galatEmail = cekEmail(formData.email);
    setFormGalat(galatEmail);
    if (galatEmail) return;
    setLoading(true);

    try {
      const url = editingPlayer
        ? `/players/${editingPlayer.id}`
        : "/players";
      const method = editingPlayer ? "PUT" : "POST";

      const res = await apiFetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...formData, email: normalisasiEmail(formData.email) || null }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Gagal menyimpan pemain.");
      }

      tampilkanPesan(editingPlayer ? "Data pemain berhasil diperbarui." : "Pemain berhasil ditambahkan.");
      setShowModal(false);
      fetchPlayers();
      fetchStats();
    } catch (err) {
      tampilkanPesan(`Gagal: ${err.message}`, true);
    }
    setLoading(false);
  };

  const handleDelete = async (player) => {
    const { id } = player;
    const question = player.account
      ? `Hapus (nonaktifkan) pemain "${player.nama}"?\n\n` +
        `Akun login "${player.account.username}" milik pemain ini juga akan ` +
        "dinonaktifkan sehingga tidak bisa login lagi."
      : `Yakin ingin menghapus pemain "${player.nama}"?`;
    if (!confirm(question)) return;

    setLoading(true);
    try {
      const res = await apiFetch(`/players/${id}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(translateError(data.error) || "Gagal menghapus pemain.");
      }

      tampilkanPesan("Pemain berhasil dihapus.");
      fetchPlayers();
      fetchStats();
    } catch (err) {
      tampilkanPesan(`Gagal: ${err.message}`, true);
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
      tampilkanPesan(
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

  return (
    <div>
      <h2>Pemain</h2>

      {/* Saringan server (posisi, pot) */}
      <fieldset className="config-section">
        <legend><h3>Saringan</h3></legend>
        <div className="baris-isian">
          <div className="form-group">
            <label htmlFor={`${idForm}-saring-posisi`}>Posisi</label>
            <select
              id={`${idForm}-saring-posisi`}
              value={filters.posisi}
              onChange={(e) => setFilters({ ...filters, posisi: e.target.value })}
            >
              <option value="">Semua</option>
              {POSISI_LIST.map((p) => (
                <option key={p} value={p}>{POSISI_LABEL[p]}</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor={`${idForm}-saring-pot`}>Skill pot</label>
            <select
              id={`${idForm}-saring-pot`}
              value={filters.skillPot}
              onChange={(e) => setFilters({ ...filters, skillPot: e.target.value })}
            >
              <option value="">Semua</option>
              <option value="1">Pot 1</option>
              <option value="2">Pot 2</option>
              <option value="3">Pot 3</option>
              <option value="4">Pot 4</option>
              <option value="5">Pot 5</option>
            </select>
          </div>
        </div>
      </fieldset>

      {/* Ringkasan */}
      {stats && (
        <div className="stats-summary">
          <strong>Statistik:</strong> Total: {stats.total} |{" "}
          {stats.byPosition.map((p) => `${p.posisiDefault}: ${p._count}`).join(" | ")}
        </div>
      )}

      {/* Tambah pemain (kelolaPemain) */}
      {bisaKelolaPemain && (
        <div className="aksi-halaman">
          <button type="button" onClick={handleAddClick} className="tombol-utama tombol-penuh-hp">
            + Tambah Pemain
          </button>
        </div>
      )}

      {message && (
        <p className={messageGalat ? "pesan-status pesan-galat" : "pesan-status"} role="status">
          {message}
        </p>
      )}

      {/* Cari nama (di browser) */}
      <div className="pemain-alat">
        <div className="form-group">
          <label htmlFor={idCari}>Cari nama</label>
          <input
            id={idCari}
            type="search"
            placeholder="Ketik nama pemain..."
            value={cari}
            onChange={(e) => setCari(e.target.value)}
            autoComplete="off"
          />
        </div>
      </div>

      {loading && <p>Memuat...</p>}

      {/* Jumlah hanya bila ada data: tidak bersama "Belum ada pemain." atau saat gagal memuat. */}
      {!gagalMuat && players.length > 0 ? (
        <p className="pemain-jumlah" aria-live="polite">
          {hasil.length === players.length
            ? `${players.length} pemain`
            : `Menampilkan ${hasil.length} dari ${players.length} pemain`}
        </p>
      ) : null}

      {hasil.length > 0 && (
        <div className="table-wrapper tabel-gulir">
          <table className="data-table tabel-pemain">
            <caption className="sr-only">
              Daftar pemain. Klik judul kolom Nama, Posisi, atau Pot untuk mengurutkan.
            </caption>
            <thead>
              <tr>
                <HeaderUrut kolom="nama" urut={urut} onUrut={gantiUrut} className="kolom-nama" />
                <HeaderUrut kolom="posisi" urut={urut} onUrut={gantiUrut} />
                <HeaderUrut kolom="pot" urut={urut} onUrut={gantiUrut} />
                <th scope="col">Bergabung</th>
                <th scope="col">Status</th>
                {bisaLihatNoHp && <th scope="col">No. HP</th>}
                {bisaKelolaPemain && <th scope="col">Email</th>}
                {bisaKelolaUser && <th scope="col">Akun</th>}
                {bisaKelolaPemain && <th scope="col">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {hasil.map((player) => (
                <tr key={player.id} className={player.isActive ? undefined : "pemain-nonaktif"}>
                  <td className="kolom-nama">{player.nama}</td>
                  <td>{player.posisiDefault || "-"}</td>
                  <td>{player.skillPot ?? "-"}</td>
                  <td>{formatDate(player.tglBergabung)}</td>
                  <td>
                    {player.isActive ? (
                      <span className="badge badge-sukses">Aktif</span>
                    ) : (
                      <span className="badge badge-netral">Nonaktif</span>
                    )}
                  </td>
                  {bisaLihatNoHp && <td>{player.noHp || "-"}</td>}
                  {bisaKelolaPemain && <td className="kolom-email">{player.email || "-"}</td>}
                  {bisaKelolaUser && (
                    <td>
                      {player.account ? (
                        <span className="akun-sel">
                          {player.account.username}
                          <span className={player.account.isActive ? "badge badge-sukses" : "badge badge-netral"}>
                            {player.account.isActive ? "aktif" : "nonaktif"}
                          </span>
                        </span>
                      ) : (
                        <span className="teks-lemah">Belum punya akun</span>
                      )}
                    </td>
                  )}
                  {bisaKelolaPemain && (
                    <td>
                      <div className="aksi-ikon">
                        <button
                          type="button"
                          onClick={() => handleEditClick(player)}
                          aria-label={`Edit ${player.nama}`}
                          title={`Edit ${player.nama}`}
                          className="tombol-ikon ikon-aksi"
                        >
                          <IkonAksi nama="pensil" />
                        </button>
                        {bisaKelolaUser && player.isActive && !player.account && (
                          <button
                            type="button"
                            onClick={() => openAccountModal(player)}
                            disabled={accountSaving}
                            aria-label={`Buat akun untuk ${player.nama}`}
                            title={`Buat akun untuk ${player.nama}`}
                            className="tombol-ikon ikon-aksi"
                          >
                            <IkonAksi nama="tambahOrang" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(player)}
                          aria-label={`Hapus ${player.nama}`}
                          title={`Hapus ${player.nama}`}
                          className="tombol-ikon ikon-aksi ikon-bahaya"
                        >
                          <IkonAksi nama="sampah" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {hasil.length === 0 && !loading && !gagalMuat && (
        <p className="pesan-kosong">
          {players.length === 0 && !adaSaringan
            ? "Belum ada pemain."
            : "Tidak ada pemain yang cocok dengan pencarian."}
        </p>
      )}

      {/* Modal buat akun */}
      {bisaKelolaUser && accountTarget && (
        <div
          className="modal-overlay"
          onClick={() => {
            // Selama menyimpan modal tetap terbuka: respons yang datang menutup modal ini, bukan modal pemain lain.
            if (!accountSaving) closeAccountModal();
          }}
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Buat Akun - {accountTarget.nama}</h3>
            <form onSubmit={handleCreateAccount}>
              <div className="form-group">
                <label htmlFor={`${idForm}-akun-username`}>
                  Username * ({USERNAME_MIN}-{USERNAME_MAX} karakter: huruf, angka, . _ -)
                </label>
                <input
                  id={`${idForm}-akun-username`}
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
                <label htmlFor={`${idForm}-akun-password`}>Password awal * (min. {MIN_PASSWORD} karakter)</label>
                <input
                  id={`${idForm}-akun-password`}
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
              <p className="form-hint">
                Akun dibuat dengan peran Member. Member wajib mengganti password ini saat
                login pertama.
              </p>
              {accountError && <p className="login-error">{accountError}</p>}
              <div className="modal-actions">
                <button type="button" onClick={closeAccountModal} disabled={accountSaving}>
                  Batal
                </button>
                <button type="submit" {...propMemuat(accountSaving, "tombol-utama")} disabled={accountSaving}>
                  {accountSaving ? "Menyimpan..." : "Buat Akun"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal tambah/ubah pemain */}
      {bisaKelolaPemain && showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{editingPlayer ? "Edit Pemain" : "Tambah Pemain"}</h3>
            <form onSubmit={handleSubmit}>
              <div className="form-group">
                <label htmlFor={`${idForm}-nama`}>Nama *</label>
                <input
                  id={`${idForm}-nama`}
                  type="text"
                  value={formData.nama}
                  onChange={(e) => setFormData({ ...formData, nama: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor={`${idForm}-nohp`}>No. HP</label>
                <input
                  id={`${idForm}-nohp`}
                  type="text"
                  inputMode="tel"
                  placeholder="08xxxxxxxxxx atau +62xxxxxxxxxx"
                  value={formData.noHp}
                  onChange={(e) => setFormData({ ...formData, noHp: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label htmlFor={`${idForm}-email`}>Email (opsional)</label>
                <input
                  id={`${idForm}-email`}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={MAKS_EMAIL}
                  placeholder="nama@contoh.com"
                  value={formData.email}
                  onChange={(e) => {
                    setFormData({ ...formData, email: e.target.value });
                    setFormGalat("");
                  }}
                  aria-invalid={formGalat ? true : undefined}
                />
                {formGalat && (
                  <p className="login-error" role="alert">
                    {formGalat}
                  </p>
                )}
              </div>
              <div className="form-group">
                <label htmlFor={`${idForm}-tgl`}>Tanggal bergabung *</label>
                <input
                  id={`${idForm}-tgl`}
                  type="date"
                  value={formData.tglBergabung}
                  onChange={(e) => setFormData({ ...formData, tglBergabung: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor={`${idForm}-posisi`}>Posisi *</label>
                <select
                  id={`${idForm}-posisi`}
                  value={formData.posisiDefault}
                  onChange={(e) => setFormData({ ...formData, posisiDefault: e.target.value })}
                  required
                >
                  {POSISI_LIST.map((p) => (
                    <option key={p} value={p}>{POSISI_LABEL[p]}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label htmlFor={`${idForm}-pot`}>Skill pot (1-5) *</label>
                <input
                  id={`${idForm}-pot`}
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
                  Batal
                </button>
                <button type="submit" className="tombol-utama" disabled={loading}>
                  {editingPlayer ? "Simpan" : "Tambah"}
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
