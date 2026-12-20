import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import ChangePasswordForm from "./ChangePasswordForm";
import { apiJson, cancelEventRegistration, logout, useCurrentUser } from "./api";
import BannerBelumTerverifikasi from "./BannerBelumTerverifikasi";
import BayarBadge from "./BayarBadge";
import { PilihTema } from "./PilihTema";
import { formatRupiah, htmBerlaku } from "./format";
import { belumTerverifikasi } from "./statusAkun";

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
          title={tim.teamColor}
        />
      )}
      Tim {tim.teamNumber}
      {tim.teamColor ? ` (${tim.teamColor})` : ""}
      {tim.posisi ? ` - ${tim.posisi}` : ""}
    </span>
  );
}

// Statistik pertandingan (F5b) dari /me/profile: statistik per event dan statistikTotal.
const STATISTIK_FIELDS = [
  { key: "gol", label: "Gol" },
  { key: "assist", label: "Assist" },
  { key: "golBunuhDiri", label: "Gol bunuh diri" },
  { key: "kartuKuning", label: "Kartu kuning" },
  { key: "kartuMerah", label: "Kartu merah" },
];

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
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    apiJson("/me/profile")
      .then((data) => {
        if (!cancelled) setProfile(data?.data || null);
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
          <strong>Peran:</strong> {user?.role === "admin" ? "Admin" : "Member"}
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
        {!loading && !error && !profile && (
          <p className="teks-lemah">
            Akun belum terhubung ke data pemain. Hubungi admin.
          </p>
        )}
        {profile && (
          <>
            <p>
              <strong>Nama:</strong> {profile.nama}
            </p>
            <p>
              <strong>No. HP:</strong> {profile.noHp || "-"}
            </p>
            <p>
              <strong>Email:</strong> {profile.email || "-"}
            </p>
            <p>
              <strong>Posisi favorit:</strong> {positionLabel(profile.posisiDefault)}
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
            {STATISTIK_FIELDS.map((f) => (
              <div key={f.key} className="stat-item">
                <span className="stat-item-value">{profile.statistikTotal?.[f.key] ?? 0}</span>
                <span className="stat-item-label">{f.label}</span>
              </div>
            ))}
            <div className="stat-item">
              <span className="stat-item-value">{profile.statistikTotal?.motm ?? 0}</span>
              <span className="stat-item-label">MOTM</span>
            </div>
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
        <button type="button" className="logout-button" onClick={handleLogout} disabled={keluar}>
          {keluar ? "Keluar..." : "Keluar"}
        </button>
        <p className="form-hint">Keluar mengakhiri sesi Anda di semua perangkat (butuh koneksi internet).</p>
      </div>
    </div>
  );
}

export default ProfilePage;
