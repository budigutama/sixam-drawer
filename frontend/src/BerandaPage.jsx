import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  KAP,
  bisa,
  cariEvent,
  getEventDokumentasi,
  getEventPertandingan,
  getLeaderboard,
  getMyProfile,
  getPlayers,
  getUsers,
  isNetworkError,
  isStaf,
  NETWORK_ERROR_MESSAGE,
  useCurrentUser,
} from "./api";
import BannerBelumTerverifikasi from "./BannerBelumTerverifikasi";
import { BadgeJenisDokumentasi, DokumentasiLink } from "./EventDocsPage";
import { formatRupiah, htmBerlaku, minPoinEvent, labelWarna } from "./format";
import { hitungPerluVerifikasi, hitungPermintaanReset } from "./saringUser";
import { ALASAN_BELUM_TERVERIFIKASI, belumTerverifikasi } from "./statusAkun";
import { gabungEventSaya, labelDaftarTunggu } from "./daftarTunggu";
import { STATISTIK_TOTAL_FIELDS, nilaiStatistik } from "./statistikPemain";

/**
 * Beranda (/) untuk semua yang login; isi berbeda untuk staf dan member.
 * Staf (admin, EO, keuangan, pengurus; rencana 2026-12-27) memakai dashboard admin yang
 * disaring per kapabilitas: kartu yang butuh endpoint di luar kapabilitasnya tidak dirender
 * dan datanya tidak dimuat.
 * Semua data dari endpoint yang sudah ada (tanpa endpoint admin di beranda member).
 * Setiap sumber data dimuat sendiri dengan status muat/galat/kosong dan "Coba lagi",
 * jadi satu kartu yang gagal tidak merusak kartu lain.
 */

const STATUS_LABEL = { draft: "Draft", open: "Dibuka", closed: "Ditutup", completed: "Selesai" };
const statusLabel = (status) => STATUS_LABEL[status] || status || "-";
const isFootball = (event) => (event?.jenis || "football") === "football";
const MAKS_DAFTAR = 5;
// Batas server untuk satu halaman GET /events.
const BATAS_HALAMAN_EVENT = 100;
// Batas server untuk parameter q di GET /events.
const MAKS_KATA_KUNCI = 100;

const formatTanggal = (value) => {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) return "-";
  return `${d.toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })} WIB`;
};

/** Tahun berjalan dalam WIB (sama dengan server). */
const tahunWib = () =>
  Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jakarta", year: "numeric" }).format(new Date())) ||
  new Date().getFullYear();

// null/undefined/"" = tidak diisi -> null. Tanpa cek ini new Date(null) = 1 Jan 1970, sehingga event
// tanpa batas daftar salah dianggap sudah ditutup.
const waktuOf = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
};

/** Total kuota peserta: football dari formasi x jumlah tim, non-football dari kuota; null bila tanpa batas/tidak diketahui. */
const kuotaTotal = (event) => {
  if (isFootball(event)) {
    const perTim =
      (event.jumlahGk || 0) + (event.jumlahDef || 0) + (event.jumlahMid || 0) + (event.jumlahFw || 0);
    return event.jumlahTim && perTim ? perTim * event.jumlahTim : null;
  }
  return event?.kuota || null;
};

/** Peserta / kuota, sama dengan daftar event. */
const kuotaRingkas = (event) => {
  const terisi = event?._count?.participants || 0;
  const total = kuotaTotal(event);
  if (isFootball(event)) return total ? `${terisi}/${total}` : `${terisi}`;
  return total ? `${terisi}/${total}` : `${terisi} (tanpa batas)`;
};

const SATU_HARI_MS = 24 * 60 * 60 * 1000;
// WIB = UTC+7 tanpa daylight saving.
const OFFSET_WIB_MS = 7 * 60 * 60 * 1000;

/** Awal hari ini (00:00 WIB) dalam milidetik epoch. */
const awalHariWib = (sekarang) =>
  Math.floor((sekarang + OFFSET_WIB_MS) / SATU_HARI_MS) * SATU_HARI_MS - OFFSET_WIB_MS;

/**
 * Alasan event tidak bisa didaftar dari data daftar event saja (tanpa panggilan per event),
 * atau null bila tampaknya masih bisa. Kuota per posisi tidak terlihat di sini; halaman
 * detail event tetap jadi penentu akhir.
 */
const alasanTidakBisaDaftar = (event, sekarang) => {
  const batas = waktuOf(event.batasDaftar) ?? waktuOf(event.tglEvent);
  if (batas !== null && batas <= sekarang) return "Pendaftaran ditutup";
  if ((event._count?.assignments || 0) > 0) return "Tim sudah diacak";
  const total = kuotaTotal(event);
  if (total && (event._count?.participants || 0) >= total) return "Kuota penuh";
  return null;
};

const pesanGalat = (err) =>
  isNetworkError(err) ? NETWORK_ERROR_MESSAGE : `Gagal memuat data. ${err?.message || ""}`.trim();

/**
 * Muat data sekali saat tampil; `cobaLagi` memuat ulang. `muat` harus stabil (fungsi tingkat modul).
 * Hasil yang datang setelah komponen dilepas (unmount) atau setelah muat ulang diabaikan.
 * `aktif` false (user tidak punya kapabilitasnya): `muat` tidak pernah dipanggil, data tetap null.
 */
function useMuat(muat, aktif = true) {
  const [state, setState] = useState({ data: null, memuat: aktif, galat: "" });
  const [versi, setVersi] = useState(0);

  useEffect(() => {
    if (!aktif) return undefined;
    let batal = false;
    setState((s) => ({ ...s, memuat: true, galat: "" }));
    muat()
      .then((data) => {
        if (!batal) setState({ data, memuat: false, galat: "" });
      })
      .catch((err) => {
        if (batal) return;
        console.error("Gagal memuat data beranda:", err);
        setState({ data: null, memuat: false, galat: pesanGalat(err) });
      });
    return () => {
      batal = true;
    };
  }, [muat, aktif, versi]);

  const cobaLagi = useCallback(() => setVersi((v) => v + 1), []);
  return { ...state, cobaLagi };
}

// --- Sumber data (fungsi tingkat modul agar stabil untuk useMuat) ---

async function muatRingkasanAdmin() {
  const tahun = tahunWib();
  const [pemainAktif, akan, selesai] = await Promise.all([
    getPlayers({ isActive: true }),
    cariEvent({ waktu: "akan", limit: 1 }),
    cariEvent({ status: "completed", dari: `${tahun}-01-01`, sampai: `${tahun}-12-31`, limit: 1 }),
  ]);
  return {
    tahun,
    pemainAktif: pemainAktif.length,
    eventAkan: akan.pagination?.total ?? akan.events.length,
    selesaiTahunIni: selesai.pagination?.total ?? selesai.events.length,
  };
}

async function muatEventMendatang() {
  const res = await cariEvent({ waktu: "akan", urut: "terlama", limit: MAKS_DAFTAR });
  return { events: res.events, total: res.pagination?.total ?? res.events.length };
}

/**
 * Perlu tindakan: event Ditutup yang tanggalnya sudah lewat, punya peserta, dan kehadirannya
 * belum dikonfirmasi. Diambil maks. 100 event terbaru. Event Selesai tidak dimuat karena kartunya
 * hanya untuk melihat, tanpa ikon Kehadiran (rencana 2026-12-30-perbaikan-event-selesai, M1).
 */
async function muatPerluTindakan() {
  const res = await cariEvent({ waktu: "lalu", status: "closed", limit: BATAS_HALAMAN_EVENT });
  const events = res.events
    .filter((e) => !e.kehadiranDikonfirmasiPada && (e._count?.participants || 0) > 0)
    .sort((a, b) => (waktuOf(b.tglEvent) ?? 0) - (waktuOf(a.tglEvent) ?? 0));
  const terpotong = (res.pagination?.total ?? 0) > res.events.length;
  return { events, terpotong };
}

/**
 * Perlu tindakan (admin), dari satu GET /users (admin), helper sama dengan saring Kelola User:
 * - belumVerifikasi: akun daftar mandiri yang belum diverifikasi;
 * - mintaReset: akun dengan permintaan reset password menunggu (rencana 2026-12-23).
 * Gagal memuat -> bagian ini tidak ditampilkan.
 */
async function muatBelumDiverifikasi() {
  const users = await getUsers();
  return { belumVerifikasi: hitungPerluVerifikasi(users), mintaReset: hitungPermintaanReset(users) };
}

async function muatLeaderboard() {
  const res = await getLeaderboard("semua");
  return Array.isArray(res?.peringkat) ? res.peringkat : [];
}

async function muatEventTerbuka() {
  const res = await cariEvent({ status: "open", waktu: "akan", urut: "terlama", limit: MAKS_DAFTAR });
  return { events: res.events, total: res.pagination?.total ?? res.events.length };
}

/**
 * Hasil event terakhir (rencana 2026-12-28): event completed terbaru, lalu pertandingan
 * (football saja; klasemen dari server) dan dokumentasi (semua jenis) secara paralel.
 * Tiap bagian opsional: galat satu bagian hanya menampilkan pesan di bagian itu.
 */
async function muatHasilTerakhir() {
  const res = await cariEvent({ status: "completed", limit: 1 });
  const event = res.events[0] || null;
  if (!event) return { event, pertandingan: null, galatPertandingan: "", dokumentasi: [], galatDokumentasi: "" };
  const football = isFootball(event);
  const [hasilPertandingan, hasilDokumentasi] = await Promise.allSettled([
    football ? getEventPertandingan(event.id) : Promise.resolve(null),
    getEventDokumentasi(event.id),
  ]);
  if (hasilPertandingan.status === "rejected") {
    console.error("Gagal memuat skor event terakhir:", hasilPertandingan.reason);
  }
  if (hasilDokumentasi.status === "rejected") {
    console.error("Gagal memuat dokumentasi event terakhir:", hasilDokumentasi.reason);
  }
  return {
    event,
    pertandingan: hasilPertandingan.status === "fulfilled" ? hasilPertandingan.value : null,
    galatPertandingan: hasilPertandingan.status === "rejected" ? "Skor gagal dimuat." : "",
    dokumentasi:
      hasilDokumentasi.status === "fulfilled" && Array.isArray(hasilDokumentasi.value) ? hasilDokumentasi.value : [],
    galatDokumentasi: hasilDokumentasi.status === "rejected" ? "Dokumentasi gagal dimuat." : "",
  };
}

// --- Komponen tampilan ---

/**
 * Kartu beranda: judul, tautan opsional, `sebelum` (opsional, selalu tampil, tidak
 * bergantung pada `sumber`), lalu status muat/galat atau isi.
 */
function Kartu({ judul, tautan, sumber, className, sebelum, children }) {
  return (
    <section className={`beranda-kartu${className ? ` ${className}` : ""}`}>
      <div className="beranda-kartu-header">
        <h3>{judul}</h3>
        {tautan}
      </div>
      {sebelum}
      {sumber?.memuat ? (
        <p className="registration-muted" role="status">
          Memuat...
        </p>
      ) : sumber?.galat ? (
        <div className="beranda-galat" role="alert">
          <p className="login-error">{sumber.galat}</p>
          <button type="button" onClick={sumber.cobaLagi}>
            Coba lagi
          </button>
        </div>
      ) : (
        children
      )}
    </section>
  );
}

/** Bar kuota (dekoratif; angkanya selalu tertulis di dekatnya). Tidak tampil bila tanpa batas. */
function BarKuota({ event }) {
  const total = kuotaTotal(event);
  if (!total) return null;
  const terisi = Math.min(total, event._count?.participants || 0);
  return <progress className="bar-kuota" value={terisi} max={total} aria-hidden="true" />;
}

function BadgeStatus({ status }) {
  return <span className={`badge badge-status-${status}`}>{statusLabel(status)}</span>;
}

function DaftarLeaderboard({ peringkat, myPlayerId }) {
  const top = peringkat.slice(0, MAKS_DAFTAR);
  if (top.length === 0) {
    return <p className="registration-muted">Belum ada poin.</p>;
  }
  return (
    <ol className="beranda-daftar beranda-leaderboard">
      {top.map((row) => {
        const saya = myPlayerId !== null && row.playerId === myPlayerId;
        return (
          <li key={row.playerId} className={saya ? "beranda-saya" : undefined}>
            <span className="beranda-rank">#{row.rank}</span>
            <span className="beranda-nama">
              {row.nama}
              {saya && (
                <span className="badge-success ml-2">
                  Anda
                </span>
              )}
            </span>
            <span className="beranda-poin">{row.totalPoin} poin</span>
          </li>
        );
      })}
    </ol>
  );
}

function KartuLeaderboard({ sumber, myPlayerId = null }) {
  return (
    <Kartu
      judul="Top 5 Leaderboard"
      tautan={<Link to="/leaderboard">Lihat semua</Link>}
      sumber={sumber}
    >
      <DaftarLeaderboard peringkat={sumber.data || []} myPlayerId={myPlayerId} />
    </Kartu>
  );
}

// --- Beranda admin ---

function BerandaAdmin({ user }) {
  // Kartu per kapabilitas (rencana 2026-12-27). Ringkasan, event mendatang, dan leaderboard
  // hanya memakai GET yang terbuka untuk semua yang login.
  const bisaKelolaEvent = bisa(user, KAP.KELOLA_EVENT);
  const bisaKelolaUser = bisa(user, KAP.KELOLA_USER);
  const pintasan = [
    bisaKelolaEvent && { ke: "/events", label: "Buat event" },
    bisa(user, KAP.DRAWING_GENERIK) && { ke: "/drawing", label: "Drawing Tim" },
    bisa(user, KAP.KELOLA_PEMAIN) && { ke: "/players", label: "Kelola pemain" },
    bisaKelolaUser && { ke: "/users", label: "Kelola user" },
    bisa(user, KAP.LIHAT_LAPORAN_KEUANGAN) && { ke: "/keuangan", label: "Laporan keuangan" },
    (bisa(user, KAP.KELOLA_MERCHANDISE) || bisa(user, KAP.LIHAT_LAPORAN_PO)) && {
      ke: "/merchandise",
      label: "Merchandise",
    },
  ].filter(Boolean);
  const ringkasan = useMuat(muatRingkasanAdmin);
  const mendatang = useMuat(muatEventMendatang);
  const tindakan = useMuat(muatPerluTindakan, bisaKelolaEvent);
  const pendaftar = useMuat(muatBelumDiverifikasi, bisaKelolaUser);
  const papan = useMuat(muatLeaderboard);
  // Hanya tampil bila berhasil dimuat dan ada yang belum diverifikasi; galat diabaikan di sini.
  const jumlahPendaftar = pendaftar.data?.belumVerifikasi || 0;
  const jumlahMintaReset = pendaftar.data?.mintaReset || 0;

  return (
    <>
      <h2>Beranda</h2>
      <p className="beranda-sapaan">Halo, {user.username}. Ringkasan komunitas hari ini.</p>

      <div className="beranda-grid">
        <Kartu judul="Ringkasan" sumber={ringkasan} className="beranda-kartu-lebar">
          {ringkasan.data && (
            <div className="stat-grid">
              <div className="stat-item">
                <span className="stat-item-value">{ringkasan.data.pemainAktif}</span>
                <span className="stat-item-label">Pemain aktif</span>
              </div>
              <div className="stat-item">
                <span className="stat-item-value">{ringkasan.data.eventAkan}</span>
                <span className="stat-item-label">Event akan datang</span>
              </div>
              <div className="stat-item">
                <span className="stat-item-value">{ringkasan.data.selesaiTahunIni}</span>
                <span className="stat-item-label">Event selesai {ringkasan.data.tahun}</span>
              </div>
            </div>
          )}
        </Kartu>

        <Kartu
          judul="Event mendatang"
          tautan={<Link to="/events?waktu=akan&urut=terlama">Lihat semua</Link>}
          sumber={mendatang}
        >
          {mendatang.data && mendatang.data.events.length === 0 && (
            <p className="registration-muted">Belum ada event yang akan datang.</p>
          )}
          {mendatang.data && mendatang.data.events.length > 0 && (
            <ul className="beranda-daftar">
              {mendatang.data.events.map((event) => (
                <li key={event.id}>
                  <div className="beranda-item-judul">
                    <strong>{event.judul}</strong>
                    <BadgeStatus status={event.status} />
                  </div>
                  <span className="beranda-item-info">
                    {formatTanggal(event.tglEvent)} - Peserta {kuotaRingkas(event)}
                  </span>
                  <BarKuota event={event} />
                  <div className="beranda-aksi">
                    <Link to={`/events/${event.id}`}>Detail</Link>
                    {bisaKelolaEvent && isFootball(event) && (
                      <Link to={`/events/${event.id}/tim`}>Drawing Tim</Link>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Kartu>

        {bisaKelolaEvent && (
          <Kartu
            judul="Perlu tindakan"
            sumber={tindakan}
            sebelum={
              (jumlahPendaftar > 0 || jumlahMintaReset > 0) && (
                <>
                  {jumlahPendaftar > 0 && (
                    <div className="beranda-pendaftar" role="status">
                      <span className="beranda-item-judul">
                        <strong>{jumlahPendaftar} member belum diverifikasi</strong>
                      </span>
                      <div className="beranda-aksi">
                        <Link to="/users?filter=unverified">Verifikasi member</Link>
                      </div>
                    </div>
                  )}
                  {jumlahMintaReset > 0 && (
                    <div className="beranda-pendaftar" role="status">
                      <span className="beranda-item-judul">
                        <strong>{jumlahMintaReset} permintaan reset password</strong>
                      </span>
                      <div className="beranda-aksi">
                        <Link to="/users?filter=reset-password">Tinjau permintaan</Link>
                      </div>
                    </div>
                  )}
                </>
              )
            }
          >
            {tindakan.data && tindakan.data.events.length === 0 && (
              <p className="registration-muted">
                Tidak ada event Ditutup yang sudah lewat dan kehadirannya belum dikonfirmasi.
              </p>
            )}
            {tindakan.data && tindakan.data.events.length > 0 && (
              <>
                <p className="form-hint mt-0">
                  {tindakan.data.events.length} event sudah lewat, kehadirannya belum dikonfirmasi
                  (poin belum diberikan).
                </p>
                <ul className="beranda-daftar">
                  {tindakan.data.events.slice(0, MAKS_DAFTAR).map((event) => {
                    const q = Array.from(String(event.judul || "")).slice(0, MAKS_KATA_KUNCI).join("").trim();
                    const params = new URLSearchParams({ status: event.status });
                    if (q) params.set("q", q);
                    return (
                      <li key={event.id}>
                        <div className="beranda-item-judul">
                          <strong>{event.judul}</strong>
                          <BadgeStatus status={event.status} />
                        </div>
                        <span className="beranda-item-info">
                          {formatTanggal(event.tglEvent)} - {event._count?.participants || 0} peserta
                        </span>
                        <div className="beranda-aksi">
                          <Link to={`/events/${event.id}`}>Detail</Link>
                          <Link to={`/events?${params}`}>Tandai kehadiran</Link>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {(tindakan.data.events.length > MAKS_DAFTAR || tindakan.data.terpotong) && (
                  <p className="form-hint">
                    Menampilkan {Math.min(MAKS_DAFTAR, tindakan.data.events.length)} event terbaru.
                    Event lain ada di halaman <Link to="/events?waktu=lalu&status=closed">Event</Link>.
                  </p>
                )}
              </>
            )}
          </Kartu>
        )}

        <KartuLeaderboard sumber={papan} />

        {pintasan.length > 0 && (
          <section className="beranda-kartu">
            <div className="beranda-kartu-header">
              <h3>Pintasan</h3>
            </div>
            <div className="beranda-pintasan">
              {pintasan.map((p) => (
                <Link key={p.ke} to={p.ke}>
                  {p.label}
                </Link>
              ))}
            </div>
            {bisaKelolaEvent && (
              <p className="form-hint">&quot;Buat event&quot; membuka halaman Event; klik &quot;+ Buat Event Baru&quot;.</p>
            )}
          </section>
        )}
      </div>
    </>
  );
}

// --- Beranda member ---

function KartuSapaan({ user, profil, papan }) {
  const myPlayerId = user.playerId ?? null;
  const baris =
    myPlayerId !== null && Array.isArray(papan.data)
      ? papan.data.find((r) => r.playerId === myPlayerId)
      : null;

  return (
    <Kartu judul="Poin saya" sumber={profil}>
      {!profil.data ? (
        <p className="registration-muted">
          Halo, {user.username}. Akun Anda belum terhubung ke data pemain; hubungi admin.
        </p>
      ) : (
        <>
          <p className="beranda-sapaan mt-0">
            Halo, {profil.data.nama || user.username}!
          </p>
          <div className="stat-grid">
            <div className="stat-item">
              <span className="stat-item-value">{profil.data.totalPoin ?? 0}</span>
              <span className="stat-item-label">Total poin</span>
            </div>
            <div className="stat-item">
              <span className="stat-item-value">
                {papan.memuat ? "..." : baris ? `#${baris.rank}` : "-"}
              </span>
              <span className="stat-item-label">Peringkat</span>
            </div>
          </div>
          {papan.galat && (
            <p className="form-hint">
              Peringkat belum bisa dimuat.{" "}
              <button type="button" className="beranda-tombol-teks" onClick={papan.cobaLagi}>
                Coba lagi
              </button>
            </p>
          )}
          {!papan.memuat && !papan.galat && !baris && (
            <p className="form-hint">Anda belum punya poin. Ikuti event untuk mendapatkan poin.</p>
          )}
        </>
      )}
    </Kartu>
  );
}

/**
 * Event mendatang yang sudah saya daftar (riwayat event di /me/profile), ditambah event yang
 * sedang saya tunggu (profil.daftarTunggu) dengan label "Daftar tunggu #N".
 */
/** Statistik pertandingan saya (total semua event fun football), dari /me/profile. */
function KartuStatistikSaya({ profil }) {
  // Tanpa data pemain: kartu Poin saya sudah menjelaskannya, kartu ini tidak ditampilkan.
  if (!profil.memuat && !profil.galat && !profil.data) return null;
  return (
    <Kartu
      judul="Statistik Pertandingan"
      tautan={<Link to="/leaderboard?kategori=gol">Leaderboard</Link>}
      sumber={profil}
      className="beranda-kartu-lebar"
    >
      <div className="stat-grid">
        {STATISTIK_TOTAL_FIELDS.map((f) => (
          <div key={f.key} className="stat-item">
            <span className="stat-item-value">{nilaiStatistik(profil.data?.statistikTotal, f.key)}</span>
            <span className="stat-item-label">{f.label}</span>
          </div>
        ))}
      </div>
      <p className="form-hint">
        Total dari semua event fun football. Rincian per event ada di <Link to="/profile">Profil Saya</Link>.
      </p>
    </Kartu>
  );
}

/** Event mendatang yang sudah saya daftar, dari riwayat event di /me/profile. */
function KartuEventSaya({ profil }) {
  // Event hari ini tetap tampil sampai akhir hari WIB walau jam mulainya sudah lewat.
  const awalHari = awalHariWib(Date.now());
  const mendatang = gabungEventSaya(profil.data?.events, profil.data?.daftarTunggu, awalHari);
  const berikut = mendatang[0];

  // Akun tanpa data pemain: sudah dijelaskan di kartu Poin saya.
  if (!profil.memuat && !profil.galat && !profil.data) return null;

  return (
    <Kartu judul="Event saya berikutnya" sumber={profil} className="beranda-kartu-lebar beranda-sorotan">
      {!berikut ? (
        <p className="registration-muted">
          Anda belum terdaftar di event mendatang. Lihat event yang dibuka di bawah atau di halaman{" "}
          <Link to="/events">Event</Link>.
        </p>
      ) : (
        <div className="beranda-event-saya">
          <div className="beranda-item-judul">
            <strong>{berikut.judul}</strong>
            <BadgeStatus status={berikut.status} />
            {berikut.menunggu && (
              <span className="badge-warning badge-daftar-tunggu">{labelDaftarTunggu(berikut.urutan)}</span>
            )}
          </div>
          <p className="beranda-sorotan-waktu">{formatTanggal(berikut.tglEvent)}</p>
          {berikut.posisiUntukEvent && <p className="beranda-item-info">Posisi: {berikut.posisiUntukEvent}</p>}
          {berikut.menunggu && berikut.posisi && (
            <p className="beranda-item-info">Menunggu posisi: {berikut.posisi}</p>
          )}
          {berikut.menunggu && (
            <p className="beranda-item-info">
              {berikut.status === "open"
                ? "Anda otomatis menjadi peserta bila ada slot."
                : "Menunggu keputusan admin."}
            </p>
          )}
          {berikut.tim && (
            <p className="beranda-item-info">
              Tim {berikut.tim.teamNumber}
              {berikut.tim.teamColor ? ` (${labelWarna(berikut.tim.teamColor)})` : ""}
            </p>
          )}
          {!berikut.menunggu && Number(htmBerlaku(berikut)) > 0 && (
            <p className="beranda-item-info">
              HTM {formatRupiah(htmBerlaku(berikut))} -{" "}
              {berikut.sudahBayar ? (
                <span className="text-open">Sudah bayar</span>
              ) : (
                <span className="text-closed">Belum bayar</span>
              )}
            </p>
          )}
          <div className="beranda-aksi">
            <Link to={`/events/${berikut.eventId}`}>Lihat event saya</Link>
          </div>
          {mendatang.length > 1 && (
            <p className="form-hint">
              Dan {mendatang.length - 1} event lain yang sudah Anda daftar atau tunggu. Lihat di{" "}
              <Link to="/profile">Profil Saya</Link>.
            </p>
          )}
        </div>
      )}
    </Kartu>
  );
}

function KartuEventTerbuka({ sumber, profil, belumVerifikasi }) {
  const terdaftar = new Set((profil.data?.events || []).map((e) => e.eventId));
  const antreSaya = new Map((profil.data?.daftarTunggu || []).map((e) => [e.eventId, e]));
  const sekarang = Date.now();
  // Poin saya dari profil yang sudah dimuat (tanpa /quota per event); null bila belum ada.
  const poinSaya = profil.data ? Number(profil.data.totalPoin ?? 0) : null;
  return (
    <Kartu
      judul="Event yang bisa didaftar"
      tautan={<Link to="/events?status=open&waktu=akan&urut=terlama">Lihat semua</Link>}
      sumber={sumber}
      className="beranda-kartu-dua"
    >
      {sumber.data && sumber.data.events.length === 0 && (
        <p className="registration-muted">Belum ada event yang membuka pendaftaran.</p>
      )}
      {sumber.data && sumber.data.events.length > 0 && (
        <ul className="beranda-daftar">
          {sumber.data.events.map((event) => {
            const sudahDaftar = terdaftar.has(event.id);
            const antre = sudahDaftar ? null : antreSaya.get(event.id);
            const minPoin = minPoinEvent(event);
            const poinKurang = !sudahDaftar && minPoin !== null && poinSaya !== null && poinSaya < minPoin;
            const alasan = sudahDaftar || antre
              ? null
              : alasanTidakBisaDaftar(event, sekarang) ||
                (belumVerifikasi ? ALASAN_BELUM_TERVERIFIKASI : null) ||
                (poinKurang ? `Butuh ${minPoin} poin` : null);
            return (
              <li key={event.id}>
                <div className="beranda-item-judul">
                  <strong>{event.judul}</strong>
                  {sudahDaftar && <span className="badge-success">Terdaftar</span>}
                  {antre && <span className="badge-warning">{labelDaftarTunggu(antre.urutan)}</span>}
                  {alasan && <span className="badge-warning">{alasan}</span>}
                </div>
                <span className="beranda-item-info">
                  {formatTanggal(event.tglEvent)} - Peserta {kuotaRingkas(event)}
                </span>
                <BarKuota event={event} />
                <div className="beranda-aksi">
                  <Link to={`/events/${event.id}`}>{sudahDaftar || antre || alasan ? "Lihat" : "Lihat / Daftar"}</Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Kartu>
  );
}

const namaTim = (nomor, warna) => `Tim ${nomor}${warna ? ` (${labelWarna(warna)})` : ""}`;
const formatSelisih = (n) => (n > 0 ? `+${n}` : String(n ?? 0));

/**
 * Klasemen ringkas untuk kartu: baris dan urutan apa adanya dari server (`ringkasan.klasemen`,
 * sama dengan halaman detail), tanpa hitung ulang di klien.
 */
function KlasemenRingkas({ klasemen }) {
  return (
    <div className="beranda-klasemen">
      <h4>Klasemen akhir</h4>
      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th className="num" scope="col">#</th>
              <th scope="col">Tim</th>
              <th className="num" scope="col" title="Menang">M</th>
              <th className="num" scope="col" title="Seri">S</th>
              <th className="num" scope="col" title="Kalah">K</th>
              <th className="num" scope="col" title="Selisih gol">SG</th>
              <th className="num" scope="col">Poin</th>
            </tr>
          </thead>
          <tbody>
            {klasemen.map((r) => (
              <tr key={r.teamNumber}>
                <td className="num">{r.peringkat}</td>
                <td>{namaTim(r.teamNumber, r.teamColor)}</td>
                <td className="num">{r.menang}</td>
                <td className="num">{r.seri}</td>
                <td className="num">{r.kalah}</td>
                <td className="num">{formatSelisih(r.selisihGol)}</td>
                <td className="num">
                  <strong>{r.poin}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="form-hint">M menang, S seri, K kalah, SG selisih gol</p>
    </div>
  );
}

/**
 * Galat sebagian di kartu hasil event (skor atau dokumentasi): pesan + "Coba lagi" opsional.
 * `cobaLagi` = `sumber.cobaLagi` dari useMuat (memuat ulang seluruh kartu, request lewat api.js).
 */
function GalatSebagian({ pesan, cobaLagi }) {
  return (
    <div className="beranda-galat beranda-galat-sebagian">
      <p className="registration-muted">{pesan}</p>
      {cobaLagi && (
        <button type="button" onClick={cobaLagi}>
          Coba lagi
        </button>
      )}
    </div>
  );
}

const MAKS_DOKUMENTASI_BERANDA = 3;

/** Maksimal 3 link dokumentasi (judul/hostname, jenis); `dibuatOleh` tidak pernah dirender. */
function DokumentasiRingkas({ eventId, items, galat, cobaLagi }) {
  if (galat) {
    return (
      <div className="beranda-dokumentasi">
        <h4>Dokumentasi</h4>
        <GalatSebagian pesan={galat} cobaLagi={cobaLagi} />
      </div>
    );
  }
  if (!items.length) return null;
  const sisa = items.length - MAKS_DOKUMENTASI_BERANDA;
  return (
    <div className="beranda-dokumentasi">
      <h4>Dokumentasi</h4>
      <ul className="beranda-dokumentasi-daftar">
        {items.slice(0, MAKS_DOKUMENTASI_BERANDA).map((item) => (
          <li key={item.id}>
            <BadgeJenisDokumentasi jenis={item.jenis} />
            <DokumentasiLink item={item} />
          </li>
        ))}
      </ul>
      {sisa > 0 && (
        <p className="form-hint">
          <Link to={`/events/${eventId}`}>Dan {sisa} link lain</Link>
        </p>
      )}
    </div>
  );
}

function KartuHasilTerakhir({ sumber }) {
  const event = sumber.data?.event;
  const football = event ? isFootball(event) : false;
  const ringkasan = football ? sumber.data?.pertandingan : null;
  const galatPertandingan = football ? sumber.data?.galatPertandingan : "";
  const selesai = (ringkasan?.pertandingan || []).filter((m) => m.status === "selesai");
  const klasemen = Array.isArray(ringkasan?.klasemen) ? ringkasan.klasemen : [];
  const tampilKlasemen = selesai.length > 0 && klasemen.length >= 2;
  const galatDokumentasi = sumber.data?.galatDokumentasi || "";
  // Satu tombol "Coba lagi" per kartu: keduanya memuat ulang seluruh kartu, jadi bila skor dan
  // dokumentasi sama-sama gagal, tombol hanya di bagian dokumentasi (paling bawah).

  return (
    <Kartu judul="Hasil event terakhir" sumber={sumber} className="beranda-kartu-dua">
      {sumber.data && !event && <p className="registration-muted">Belum ada event yang selesai.</p>}
      {event && (
        <>
          <div className="beranda-item-judul">
            <strong>{event.judul}</strong>
          </div>
          <p className="beranda-item-info">{formatTanggal(event.tglEvent)}</p>
          {galatPertandingan && (
            <GalatSebagian pesan={galatPertandingan} cobaLagi={galatDokumentasi ? null : sumber.cobaLagi} />
          )}
          {selesai.length > 0 && (
            <ul className="beranda-daftar beranda-skor">
              {selesai.slice(0, 4).map((m) => (
                <li key={m.id}>
                  <span>{namaTim(m.timA, m.warnaA)}</span> <strong>{m.skorA ?? 0} - {m.skorB ?? 0}</strong>{" "}
                  <span className="tim-kanan">{namaTim(m.timB, m.warnaB)}</span>
                </li>
              ))}
            </ul>
          )}
          {selesai.length > 4 && <p className="form-hint">Dan {selesai.length - 4} pertandingan lain.</p>}
          {tampilKlasemen && <KlasemenRingkas klasemen={klasemen} />}
          {ringkasan?.motm?.nama && (
            <p className="beranda-item-info">
              MOTM: <strong>{ringkasan.motm.nama}</strong>
            </p>
          )}
          <DokumentasiRingkas
            eventId={event.id}
            items={sumber.data?.dokumentasi || []}
            galat={sumber.data?.galatDokumentasi || ""}
            cobaLagi={sumber.cobaLagi}
          />
          <div className="beranda-aksi">
            <Link to={`/events/${event.id}`}>Lihat detail</Link>
          </div>
        </>
      )}
    </Kartu>
  );
}

function BerandaMember({ user }) {
  const profil = useMuat(getMyProfile);
  const papan = useMuat(muatLeaderboard);
  const terbuka = useMuat(muatEventTerbuka);
  const hasil = useMuat(muatHasilTerakhir);
  const belumVerifikasi = belumTerverifikasi(user);

  return (
    <>
      <h2>Beranda</h2>
      {belumVerifikasi && <BannerBelumTerverifikasi />}
      <div className="beranda-grid">
        {/* Urutan: yang perlu dilakukan dulu (event), baru angka. */}
        <KartuEventSaya profil={profil} />
        <KartuEventTerbuka sumber={terbuka} profil={profil} belumVerifikasi={belumVerifikasi} />
        <KartuSapaan user={user} profil={profil} papan={papan} />
        <KartuStatistikSaya profil={profil} />
        <KartuHasilTerakhir sumber={hasil} />
        <KartuLeaderboard sumber={papan} myPlayerId={user.playerId ?? null} />
      </div>
    </>
  );
}

function BerandaPage() {
  const user = useCurrentUser();
  if (!user) return null;
  return (
    <div className="beranda-page">
      {isStaf(user) ? <BerandaAdmin user={user} /> : <BerandaMember user={user} />}
    </div>
  );
}

export default BerandaPage;
