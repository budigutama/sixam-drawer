import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import ChangePasswordForm from "./ChangePasswordForm";
import {
  apiJson,
  cancelEventRegistration,
  getProfilSaya,
  labelRole,
  lengkapiDataPemain,
  logout,
  segarkanSesi,
  ubahProfilSaya,
  useCurrentUser,
} from "./api";
import BannerBelumTerverifikasi from "./BannerBelumTerverifikasi";
import BayarBadge from "./BayarBadge";
import { PilihTema } from "./PilihTema";
import { MAKS_EMAIL, cekEmail, normalisasiEmail } from "./email";
import { formatRupiah, htmBerlaku, labelWarna } from "./format";
import { belumTerverifikasi } from "./statusAkun";
import { STATISTIK_FIELDS, STATISTIK_TOTAL_FIELDS, nilaiStatistik } from "./statistikPemain";
import { propMemuat } from "./sedangMemuat";

const POSITION_LABELS = {
  GK: "Goalkeeper (GK)",
  DEF: "Defender (DEF)",
  MID: "Midfielder (MID)",
  FW: "Forward (FW)",
};

const STATUS_LABELS = {
  draft: "Draft",
  open: "Dibuka",
  closed: "Ditutup",
  drawn: "Sudah diundi",
  completed: "Selesai",
  cancelled: "Dibatalkan",
};

const formatDate = (value) =>
  value
    ? new Date(value).toLocaleDateString("id-ID", {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : "-";

const JENIS_LABELS = {
  football: "Fun football",
  non_football: "Non-football",
};

const jenisLabel = (jenis) => JENIS_LABELS[jenis || "football"] || jenis;
const positionLabel = (posisi) => POSITION_LABELS[posisi] || posisi || "-";
const statusLabel = (status) => STATUS_LABELS[status] || status || "-";

// Sama dengan server (daftarService.validasiNama): wajib, maks. 100 karakter.
const MAKS_NAMA = 100;

/**
 * Form ubah data pemain sendiri (rencana 2026-12-26): nama, email, posisi favorit.
 * No. HP (username login), skill pot, tanggal bergabung, dan status hanya bisa diubah admin.
 */
function FormDataPemain({ profile, onBatal, onTersimpan }) {
  const [nama, setNama] = useState(profile.nama || "");
  const [email, setEmail] = useState(profile.email || "");
  const [posisi, setPosisi] = useState(profile.posisiDefault || "MID");
  const [menyimpan, setMenyimpan] = useState(false);
  const [galat, setGalat] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    const namaBersih = nama.trim();
    if (!namaBersih) {
      setGalat("Nama wajib diisi.");
      return;
    }
    if (Array.from(namaBersih).length > MAKS_NAMA) {
      setGalat(`Nama maksimal ${MAKS_NAMA} karakter.`);
      return;
    }
    // Hanya field yang berubah yang dikirim.
    const perubahan = {};
    if (namaBersih !== profile.nama) perubahan.nama = namaBersih;
    if (email.trim() !== (profile.email || "")) perubahan.email = email.trim();
    if (posisi !== profile.posisiDefault) perubahan.posisiDefault = posisi;
    if (Object.keys(perubahan).length === 0) {
      onBatal();
      return;
    }
    setMenyimpan(true);
    setGalat("");
    try {
      const baru = await ubahProfilSaya(perubahan);
      onTersimpan(baru);
    } catch (err) {
      setGalat(err.message);
      setMenyimpan(false);
    }
  };

  return (
    <form className="form-data-pemain" onSubmit={handleSubmit} noValidate>
      <div className="form-group">
        <label htmlFor="profil-nama">Nama</label>
        <input
          id="profil-nama"
          type="text"
          value={nama}
          maxLength={MAKS_NAMA * 2}
          onChange={(e) => setNama(e.target.value)}
          disabled={menyimpan}
          required
          autoComplete="name"
        />
      </div>
      <div className="form-group">
        <label htmlFor="profil-email">Email (opsional)</label>
        <input
          id="profil-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={menyimpan}
          autoComplete="email"
        />
      </div>
      <div className="form-group">
        <label htmlFor="profil-posisi">Posisi favorit</label>
        <select id="profil-posisi" value={posisi} onChange={(e) => setPosisi(e.target.value)} disabled={menyimpan}>
          {Object.entries(POSITION_LABELS).map(([kode, label]) => (
            <option key={kode} value={kode}>
              {label}
            </option>
          ))}
        </select>
        <small className="form-hint">Hanya posisi default; posisi di event yang sudah Anda daftar tidak berubah.</small>
      </div>
      {galat && (
        <p className="login-error" role="alert">
          {galat}
        </p>
      )}
      <div className="form-data-pemain-aksi">
        <button type="button" onClick={onBatal} disabled={menyimpan}>
          Batal
        </button>
        <button type="submit" {...propMemuat(menyimpan, "primary-action")} disabled={menyimpan}>
          {menyimpan ? "Menyimpan..." : "Simpan"}
        </button>
      </div>
    </form>
  );
}

/**
 * Lengkapi data pemain (rencana 2026-12-28, D6): akun yang belum punya data pemain mengisi nama,
 * posisi favorit, dan email (opsional) -> POST /me/pemain. No. HP diambil server dari username;
 * skill pot dan tanggal bergabung diatur server/admin. 409 (mis. akun belum diverifikasi admin)
 * ditampilkan apa adanya.
 */
function FormLengkapiPemain({ onTersimpan }) {
  const [nama, setNama] = useState("");
  const [email, setEmail] = useState("");
  const [posisi, setPosisi] = useState("");
  const [menyimpan, setMenyimpan] = useState(false);
  const [galat, setGalat] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (menyimpan) return;
    const namaBersih = nama.trim();
    let pesan = "";
    if (!namaBersih) pesan = "Nama wajib diisi.";
    else if (Array.from(namaBersih).length > MAKS_NAMA) pesan = `Nama maksimal ${MAKS_NAMA} karakter.`;
    else if (!POSITION_LABELS[posisi]) pesan = "Pilih posisi favorit.";
    else pesan = cekEmail(email);
    if (pesan) {
      setGalat(pesan);
      return;
    }
    setMenyimpan(true);
    setGalat("");
    try {
      const baru = await lengkapiDataPemain({
        nama: namaBersih,
        posisiDefault: posisi,
        email: normalisasiEmail(email) || undefined,
      });
      onTersimpan(baru);
    } catch (err) {
      setGalat(err.message);
      setMenyimpan(false);
    }
  };

  return (
    <form className="form-data-pemain" onSubmit={handleSubmit} noValidate>
      <div className="form-group">
        <label htmlFor="lengkapi-nama">Nama</label>
        <input
          id="lengkapi-nama"
          type="text"
          value={nama}
          maxLength={MAKS_NAMA * 2}
          onChange={(e) => {
            setNama(e.target.value);
            setGalat("");
          }}
          disabled={menyimpan}
          required
          autoComplete="name"
        />
      </div>
      <div className="form-group">
        <label htmlFor="lengkapi-posisi">Posisi favorit</label>
        <select
          id="lengkapi-posisi"
          value={posisi}
          onChange={(e) => {
            setPosisi(e.target.value);
            setGalat("");
          }}
          disabled={menyimpan}
          required
        >
          <option value="">Pilih posisi</option>
          {Object.entries(POSITION_LABELS).map(([kode, label]) => (
            <option key={kode} value={kode}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div className="form-group">
        <label htmlFor="lengkapi-email">Email (opsional)</label>
        <input
          id="lengkapi-email"
          type="email"
          value={email}
          maxLength={MAKS_EMAIL}
          onChange={(e) => {
            setEmail(e.target.value);
            setGalat("");
          }}
          disabled={menyimpan}
          autoComplete="email"
        />
      </div>
      {galat && (
        <p className="login-error" role="alert">
          {galat}
        </p>
      )}
      <div className="form-data-pemain-aksi">
        <button type="submit" {...propMemuat(menyimpan, "primary-action")} disabled={menyimpan}>
          {menyimpan ? "Menyimpan..." : "Simpan data pemain"}
        </button>
      </div>
      <p className="form-hint">No. HP diambil dari username akun. Skill pot dan tanggal bergabung diatur admin.</p>
    </form>
  );
}

/** Kolom kehadiran: hanya pasti setelah admin mengonfirmasi kehadiran event. */
function KehadiranCell({ ev }) {
  if (!ev.kehadiranDikonfirmasi) {
    return <span className="teks-lemah">Belum dikonfirmasi</span>;
  }
  if (ev.hadir === true) return <span className="text-open">Hadir</span>;
  if (ev.hadir === false) return <span className="teks-bahaya">Tidak hadir</span>;
  return "-";
}

function TeamCell({ tim }) {
  if (!tim) return <span className="teks-lemah">Belum ada tim</span>;
  return (
    <span className="sebaris">
      {tim.teamColor && (
        <span
          className="profile-color-dot"
          style={{ backgroundColor: tim.teamColor }}
          title={labelWarna(tim.teamColor)}
        />
      )}
      Tim {tim.teamNumber}
      {tim.teamColor ? ` (${labelWarna(tim.teamColor)})` : ""}
      {tim.posisi ? ` - ${tim.posisi}` : ""}
    </span>
  );
}

// Statistik pertandingan (F5b) dari /me/profile: statistik per event dan statistikTotal
// (daftar kolom di statistikPemain.js, dipakai juga di Beranda).

/** Ringkasan statistik satu event, mis. "2 gol, 1 assist, MOTM"; "-" bila kosong. */
function StatistikCell({ statistik }) {
  if (!statistik) return "-";
  const bagian = STATISTIK_FIELDS.filter((f) => (statistik[f.key] || 0) > 0).map(
    (f) => `${statistik[f.key]} ${f.label.toLowerCase()}`
  );
  if (!bagian.length && !statistik.motm) return "-";
  return (
    <span>
      {bagian.join(", ")}
      {statistik.motm && <span className="badge-warning">MOTM</span>}
    </span>
  );
}

function ProfilePage() {
  const user = useCurrentUser();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // Pesan aksi event: { teks, galat } (bukan menebak dari awalan "Gagal").
  const [eventPesan, setEventPesan] = useState({ teks: "", galat: false });
  const setEventMessage = (teks, galat = false) => setEventPesan({ teks, galat });
  const [cancellingId, setCancellingId] = useState(null);
  const [keluar, setKeluar] = useState(false);
  // Edit data pemain mandiri (rencana 2026-12-26).
  const [mengubahData, setMengubahData] = useState(false);
  const [pesanData, setPesanData] = useState("");
  // Akun tanpa data pemain (rencana 2026-12-28, D6): tampilkan "Lengkapi data pemain".
  const [belumAdaPemain, setBelumAdaPemain] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    getProfilSaya()
      .then((hasil) => {
        if (cancelled) return;
        setProfile(hasil.profile);
        setBelumAdaPemain(hasil.belumAdaPemain);
      })
      .catch((err) => {
        if (!cancelled) setError(`Gagal memuat profil: ${err.message}`);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleCancelRegistration = async (ev) => {
    if (!confirm(`Batalkan pendaftaran Anda di "${ev.judul}"?`)) return;
    setCancellingId(ev.eventId);
    setEventMessage("");
    try {
      await cancelEventRegistration(ev.eventId);
      const data = await apiJson("/me/profile");
      setProfile(data?.data || null);
      setEventMessage(`Pendaftaran di "${ev.judul}" dibatalkan.`);
    } catch (err) {
      setEventMessage(`Gagal: ${err.message}`, true);
    }
    setCancellingId(null);
  };

  // Sama dengan Logout di sidebar: cabut sesi di server (galat diabaikan), hapus sesi lokal.
  const handleLogout = async () => {
    setKeluar(true);
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="profile-page">
      <h2>Profil Saya</h2>
      {belumTerverifikasi(user) && <BannerBelumTerverifikasi />}

      <fieldset className="config-section">
        <legend>
          <h3>Akun</h3>
        </legend>
        <p>
          <strong>Username:</strong> {user?.username}
        </p>
        <p>
          <strong>Peran:</strong> {labelRole(user?.role)}
        </p>
        {belumTerverifikasi(user) && (
          <p>
            <strong>Status akun:</strong> <span className="badge badge-peringatan">Unverified</span>
          </p>
        )}
      </fieldset>

      <fieldset className="config-section">
        <legend>
          <h3>Data Pemain</h3>
        </legend>
        {loading && <p>Memuat...</p>}
        {error && <p className="login-error">{error}</p>}
        {!loading && !error && !profile && belumAdaPemain && (
          <div className="kartu-lengkapi-pemain">
            <h4>Lengkapi data pemain</h4>
            <p className="teks-lemah">
              Akun Anda belum punya data pemain. Isi data berikut agar bisa ikut event, poin, dan leaderboard.
            </p>
            <FormLengkapiPemain
              onTersimpan={(baru) => {
                setProfile(baru);
                setBelumAdaPemain(false);
                setPesanData("Data pemain disimpan.");
                // playerId di sesi lokal ikut diperbarui dari GET /me.
                segarkanSesi().catch((err) => console.error("Gagal menyegarkan sesi:", err));
              }}
            />
          </div>
        )}
        {!loading && !error && !profile && !belumAdaPemain && (
          <p className="teks-lemah">
            Akun belum terhubung ke data pemain. Hubungi admin.
          </p>
        )}
        {pesanData && (
          <p className="registration-info" role="status">
            {pesanData}
          </p>
        )}
        {profile && mengubahData && (
          <FormDataPemain
            profile={profile}
            onBatal={() => setMengubahData(false)}
            onTersimpan={(baru) => {
              if (baru) setProfile(baru);
              setMengubahData(false);
              setPesanData("Data pemain disimpan.");
            }}
          />
        )}
        {profile && (
          <>
            {!mengubahData && (
              <>
                <p>
                  <strong>Nama:</strong> {profile.nama}
                </p>
                <p>
                  <strong>Email:</strong> {profile.email || "-"}
                </p>
                <p>
                  <strong>Posisi favorit:</strong> {positionLabel(profile.posisiDefault)}
                </p>
              </>
            )}
            <p>
              <strong>No. HP:</strong> {profile.noHp || "-"}
            </p>
            <p>
              <strong>Skill pot:</strong> {profile.skillPot}
            </p>
            <p>
              <strong>Tanggal bergabung:</strong> {formatDate(profile.tglBergabung)}
            </p>
            <p>
              <strong>Status:</strong>{" "}
              <span className={profile.isActive ? "teks-sukses" : "teks-bahaya"}>
                {profile.isActive ? "Aktif" : "Nonaktif"}
              </span>
            </p>
            {!mengubahData && profile.isActive && (
              <div className="form-data-pemain-aksi">
                <button
                  type="button"
                  onClick={() => {
                    setPesanData("");
                    setMengubahData(true);
                  }}
                >
                  Ubah data
                </button>
              </div>
            )}
            <p className="form-hint">No. HP, skill pot, tanggal bergabung, dan status hanya bisa diubah admin.</p>
          </>
        )}
      </fieldset>

      {profile && (
        <fieldset className="config-section">
          <legend>
            <h3>Poin Saya</h3>
          </legend>
          <p>
            <span className="points-total">{profile.totalPoin ?? 0}</span> poin
          </p>
          <p className="form-hint">
            Poin bertambah setelah admin mengonfirmasi kehadiran Anda di sebuah event.{" "}
            <Link to="/leaderboard">Lihat leaderboard</Link>
          </p>
        </fieldset>
      )}

      {profile && (
        <fieldset className="config-section">
          <legend>
            <h3>Statistik Pertandingan</h3>
          </legend>
          <div className="stat-grid">
            {STATISTIK_TOTAL_FIELDS.map((f) => (
              <div key={f.key} className="stat-item">
                <span className="stat-item-value">{nilaiStatistik(profile.statistikTotal, f.key)}</span>
                <span className="stat-item-label">{f.label}</span>
              </div>
            ))}
          </div>
          <p className="form-hint">Total dari semua event fun football. Rincian per event ada di Riwayat Event.</p>
        </fieldset>
      )}

      {profile && (
        <fieldset className="config-section">
          <legend>
            <h3>Riwayat Event</h3>
          </legend>
          {eventPesan.teks && (
            <p className={eventPesan.galat ? "login-error" : "registration-info"}>
              {eventPesan.teks}
            </p>
          )}
          {profile.events?.length ? (
            <div className="table-wrapper">
              {/* Di layar sempit setiap baris tampil sebagai kartu (label dari data-label). */}
              <table className="data-table tabel-kartu">
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Jenis</th>
                    <th>Tanggal</th>
                    <th>Status</th>
                    <th>Posisi</th>
                    <th>HTM</th>
                    <th>Pembayaran</th>
                    <th>Tim</th>
                    <th>Kehadiran</th>
                    <th>Poin</th>
                    <th>Statistik</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {profile.events.map((ev) => (
                    <tr key={ev.eventId}>
                      <td data-label="Event">{ev.judul}</td>
                      <td data-label="Jenis">{jenisLabel(ev.jenis)}</td>
                      <td data-label="Tanggal">{formatDate(ev.tglEvent)}</td>
                      <td data-label="Status">{statusLabel(ev.status)}</td>
                      <td data-label="Posisi">{ev.posisiUntukEvent || "-"}</td>
                      <td data-label="HTM">{formatRupiah(htmBerlaku(ev))}</td>
                      <td data-label="Pembayaran">
                        <BayarBadge sudahBayar={ev.sudahBayar === true} htm={htmBerlaku(ev)} />
                      </td>
                      <td data-label="Tim">
                        {ev.jenis === "non_football" ? (
                          "-"
                        ) : (
                          <>
                            <TeamCell tim={ev.tim} />
                            {ev.status !== "draft" && (
                              <>
                                {" "}
                                <Link to={`/events/${ev.eventId}/tim`}>Lihat tim</Link>
                              </>
                            )}
                          </>
                        )}
                      </td>
                      <td data-label="Kehadiran">
                        <KehadiranCell ev={ev} />
                      </td>
                      <td data-label="Poin">{ev.kehadiranDikonfirmasi ? ev.poin ?? 0 : "-"}</td>
                      <td data-label="Statistik">
                        {ev.jenis === "non_football" ? (
                          "-"
                        ) : (
                          <>
                            <StatistikCell statistik={ev.statistik} />
                            {ev.tim && ["closed", "completed"].includes(ev.status) && (
                              <>
                                {" "}
                                <Link to={`/events/${ev.eventId}/pertandingan`}>Pertandingan</Link>
                              </>
                            )}
                          </>
                        )}
                      </td>
                      <td data-label="Aksi">
                        <div className="profile-aksi">
                          {ev.pendaftaranTerbuka && !ev.sudahBayar && (
                            <button
                              type="button"
                              onClick={() => handleCancelRegistration(ev)}
                              {...propMemuat(cancellingId === ev.eventId)}
                              disabled={cancellingId !== null}
                            >
                              {cancellingId === ev.eventId ? "Membatalkan..." : "Batalkan"}
                            </button>
                          )}
                          {/* Event draft tidak terlihat oleh member (404). */}
                          {ev.status !== "draft" && (
                            <Link to={`/events/${ev.eventId}`} state={{ kembaliKe: "/profile" }}>
                              Detail
                            </Link>
                          )}
                          {ev.status !== "draft" && (
                            <Link to={`/events/${ev.eventId}/dokumentasi`}>Dokumentasi</Link>
                          )}
                          {ev.pendaftaranTerbuka && ev.sudahBayar && (
                            <span
                              className="teks-lemah"
                              title="Pembayaran sudah tercatat; hubungi admin untuk membatalkan."
                            >
                              Hubungi admin untuk batal
                            </span>
                          )}
                          {!ev.pendaftaranTerbuka && ev.status === "draft" && "-"}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="teks-lemah">Belum pernah ikut event.</p>
          )}
        </fieldset>
      )}

      {profile && (
        <fieldset className="config-section">
          <legend>
            <h3>Pesanan Merchandise</h3>
          </legend>
          <p className="form-hint mt-0">
            Lihat status pre-order merchandise Anda atau batalkan pesanan yang masih berstatus Dipesan.
          </p>
          <p className="m-0">
            <Link to="/merchandise/pesanan-saya">Lihat Pesanan Saya</Link>
            {" | "}
            <Link to="/merchandise">Katalog merchandise</Link>
          </p>
        </fieldset>
      )}

      <fieldset className="config-section">
        <legend>
          <h3>Tampilan</h3>
        </legend>
        <PilihTema label="Pilih tema" />
      </fieldset>

      <fieldset className="config-section bagian-sempit">
        <legend>
          <h3>Ganti Password</h3>
        </legend>
        <ChangePasswordForm />
      </fieldset>

      <div className="profile-logout">
        <button type="button" {...propMemuat(keluar, "logout-button")} onClick={handleLogout} disabled={keluar}>
          {keluar ? "Keluar..." : "Keluar"}
        </button>
        <p className="form-hint">Keluar mengakhiri sesi Anda di semua perangkat (butuh koneksi internet).</p>
      </div>
    </div>
  );
}

export default ProfilePage;
