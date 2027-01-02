import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { labelWarna } from "./format";
import { Link, useParams } from "react-router-dom";
import {
  apiJson,
  getEventPertandingan,
  getEventTeams,
  getTeamColors,
  randomizeEventTeams,
  saveEventTeams,
  simpanPotEvent,
  ubahJumlahTimEvent,
  useBisa,
} from "./api";
import { galatEventBerubah, gabungEventTersimpan } from "./aksiEvent";
import { KAP } from "./peran";
import {
  bacaAcakKe,
  bandingPotPeserta,
  bacaDisimpanDari,
  bacaPotDilipat,
  bagikanTeks,
  catatDisimpanDari,
  kurangiGerak,
  naikkanAcakKe,
  resetAcakKe,
  ringkasanPot,
  simpanPotDilipat,
  tautanWhatsApp,
  selangPengundian,
  teksBagikanTim,
  timSebagian,
  urutanPengundian,
} from "./drawingTimUx";
import { propMemuat } from "./sedangMemuat";

const POSISI_LIST = ["GK", "DEF", "MID", "FW"];
const POSISI_LABEL = {
  GK: "Kiper (GK)",
  DEF: "Bek (DEF)",
  MID: "Gelandang (MID)",
  FW: "Penyerang (FW)",
};
const STATUS_LABEL = {
  draft: "Draft",
  open: "Dibuka",
  closed: "Ditutup",
  completed: "Selesai",
};
// Setelah hasil drawing disimpan, event berstatus ini otomatis menjadi "closed".
const STATUS_DITUTUP_SAAT_SIMPAN = ["draft", "open"];
const WARNA_NETRAL = "#8a9bb5";
const MIN_JUMLAH_TIM = 2;
const MAX_JUMLAH_TIM = 10;
const POT_LIST = [1, 2, 3, 4, 5];
const PESAN_ADA_PERTANDINGAN = "Event ini sudah punya pertandingan";
const PESAN_PERTANDINGAN_GAGAL = "Status pertandingan tidak bisa dimuat.";
const PESAN_PERTANDINGAN_MEMUAT = "Memuat status pertandingan...";
const PESAN_PRATINJAU_BASI = "Pengaturan berubah sejak pratinjau dibuat. Klik Acak ulang.";
// Pesan mentah server (potEventService.MSG) yang berarti daftar peserta berubah sejak halaman dimuat.
const POT_MSG_PESERTA_TIDAK_ADA = "Participant not found";
const POT_MSG_TERLALU_BANYAK = "The list has too many items (at most 500).";
// Animasi acak: durasi minimal tahap kocok (walau API lebih cepat) dan selang pergantian nama.
const DURASI_ANIMASI_MS = 1000;
const SELANG_NAMA_MS = 110;
const NAMA_PER_KARTU = 4;
const PESAN_BELUM_ADA_HASIL = "Belum ada hasil tersimpan untuk dibagikan";

/** Kapasitas per tim per posisi dari formasi "DEF-MID-FW" (GK selalu 1), sama dengan server; null bila rusak. */
function kapasitasPerTim(formasi) {
  const parts = String(formasi || "").split("-");
  if (parts.length !== 3) return null;
  const [DEF, MID, FW] = parts.map((x) => Number.parseInt(x, 10));
  if ([DEF, MID, FW].some((n) => !Number.isInteger(n) || n < 0)) return null;
  return { GK: 1, DEF, MID, FW };
}

/** Nilai select pot dari data peserta: "" = ikut master, "1".."5" = pot khusus event. */
const potAwal = (ep) => (Number.isInteger(ep?.potUntukEvent) ? String(ep.potUntukEvent) : "");

/** Pot efektif peserta untuk drawing: pot event (nilai select) bila diisi, selain itu skillPot master. */
const potEfektifPeserta = (ep, nilai) => (nilai === "" ? (ep.player?.skillPot ?? null) : Number(nilai));

/**
 * Kunci pengaturan yang memengaruhi hasil acak: jumlah tim, warna per tim (atau "otomatis"),
 * dan per peserta: id, posisi, pot efektif. Dua kunci sama = pratinjau masih sesuai pengaturan.
 */
const kunciPengaturan = ({ jumlahTim, warna, peserta }) =>
  JSON.stringify({
    jumlahTim,
    warna: warna ? warna.map((w) => String(w).toLowerCase()) : null,
    peserta: [...peserta].sort((a, b) => a[0] - b[0]),
  });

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

const isFootball = (event) => (event?.jenis || "football") === "football";

/** Nama warna jersey -> warna CSS: hexCode dari /config/colors, nama CSS valid, atau netral. */
function resolveColor(name, colorMap) {
  if (!name) return WARNA_NETRAL;
  const hex = colorMap[String(name).toLowerCase()];
  if (hex) return hex;
  if (typeof CSS !== "undefined" && CSS.supports?.("color", name)) return name;
  return WARNA_NETRAL;
}

/** Posisi yang dirender: GK/DEF/MID/FW dulu, lalu posisi lain di data (mis. data lama) apa adanya. */
const posisiTim = (team) => {
  const lain = Object.keys(team.players || {}).filter((pos) => !POSISI_LIST.includes(pos));
  return [...POSISI_LIST, ...lain.sort()];
};

const jumlahPemain = (team) =>
  posisiTim(team).reduce((total, pos) => total + (team.players?.[pos]?.length || 0), 0);

// Server memberi nama "Tim N" bila warna jersey aktif kurang dari jumlah tim.
const POLA_WARNA_PENGGANTI = /^Tim \d+$/;

/** Satu kartu tim. team: {teamId|teamNumber, teamColor, players:{GK:[...],...}}. */
// Kartu tim hanya menampilkan nama pemain (tanpa pot), di overlay, pratinjau, dan hasil tersimpan.
function TeamCard({ team, colorMap, baruId, kosongTeks = "Belum ada pemain." }) {
  const nomor = team.teamNumber ?? team.teamId;
  const warna = resolveColor(team.teamColor, colorMap);
  return (
    <div className="team-card" style={{ borderTop: `5px solid ${warna}` }}>
      <h3>
        Tim {nomor}
        <span className="badge">
          <span className="profile-color-dot" style={{ backgroundColor: warna }} />
          {labelWarna(team.teamColor) || "-"}
        </span>
      </h3>
      <div className="player-list">
        {posisiTim(team).map((pos) => {
          const players = Array.isArray(team.players?.[pos]) ? team.players[pos] : [];
          if (players.length === 0) return null;
          return (
            <div key={pos} className="role-section">
              <h4>{POSISI_LABEL[pos] || pos}</h4>
              <ul>
                {players.map((p) => (
                  <li key={p.id} className={p.id === baruId ? "pemain-baru" : undefined}>
                    {p.nama}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {jumlahPemain(team) === 0 && kosongTeks && <p className="registration-muted">{kosongTeks}</p>}
      </div>
    </div>
  );
}

/**
 * Overlay acak tiga tahap (rencana 2026-12-25, Bagian D):
 * 1. kocok: selama menunggu API, nama peserta berganti cepat di kartu tim berwarna jersey;
 * 2. undi: setelah hasil datang, pemain keluar satu per satu ke tim sebenarnya (urutanPengundian);
 * 3. selesai: overlay menjadi pratinjau melayang (hasil utuh + cadangan) dengan Simpan / Acak ulang / Tutup.
 * Tanpa animasi (prefers-reduced-motion) langsung ke tahap selesai. Satu interval per tahap, dibersihkan saat
 * tahap berganti atau overlay ditutup. Dipasang ulang (key) untuk setiap acak.
 */
function OverlayAcak({
  tim,
  nama,
  hasil,
  beranimasi,
  colorMap,
  acakKe,
  onTutup,
  onSimpan,
  onAcakUlang,
  simpanDisabled,
  simpanTitle,
  acakDisabled,
  saving,
  error,
  konfirmasiTerbuka,
}) {
  const [isi, setIsi] = useState(() => tim.map(() => []));
  const panelRef = useRef(null);
  const simpanRef = useRef(null);
  const [tampil, setTampil] = useState(0);
  const [dilewati, setDilewati] = useState(false);
  const urutan = useMemo(() => (hasil ? urutanPengundian(hasil.teams) : []), [hasil]);
  const tahap = !hasil ? "kocok" : !beranimasi || dilewati || tampil >= urutan.length ? "selesai" : "undi";

  // Tahap kocok: nama acak masuk ke kartu acak (tidak bila gerak dikurangi: panel statis).
  useEffect(() => {
    if (!beranimasi || tahap !== "kocok" || tim.length === 0 || nama.length === 0) return undefined;
    let nomor = 0;
    const interval = setInterval(() => {
      const kartu = Math.floor(Math.random() * tim.length);
      const pemain = nama[Math.floor(Math.random() * nama.length)];
      nomor += 1;
      const item = { id: nomor, nama: pemain };
      setIsi((lama) =>
        lama.map((daftar, i) => (i === kartu ? [item, ...daftar].slice(0, NAMA_PER_KARTU) : daftar))
      );
    }, SELANG_NAMA_MS);
    return () => clearInterval(interval);
  }, [beranimasi, tahap, tim, nama]);

  // Tahap undi: satu pemain keluar per selang sampai semua tampil.
  useEffect(() => {
    if (tahap !== "undi") return undefined;
    const interval = setInterval(() => setTampil((n) => n + 1), selangPengundian(urutan.length));
    return () => clearInterval(interval);
  }, [tahap, urutan.length]);

  // Esc menutup hanya setelah hasil utuh tampil, dan tidak saat modal konfirmasi simpan terbuka di atasnya.
  useEffect(() => {
    if (tahap !== "selesai" || konfirmasiTerbuka) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape" && !saving) onTutup();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tahap, saving, konfirmasiTerbuka, onTutup]);

  // Fokus: ke panel saat terbuka, ke "Simpan hasil" saat hasil utuh tampil; kembali ke elemen asal saat ditutup.
  useEffect(() => {
    const asal = document.activeElement;
    panelRef.current?.focus();
    return () => {
      if (asal && typeof asal.focus === "function" && document.contains(asal)) asal.focus();
    };
  }, []);
  useEffect(() => {
    if (tahap === "selesai") (simpanRef.current?.disabled ? panelRef.current : simpanRef.current)?.focus();
    else panelRef.current?.focus();
  }, [tahap]);

  // Tab tetap di dalam panel (halaman di belakang overlay tidak bisa dijangkau keyboard).
  const jebakTab = (e) => {
    if (e.key !== "Tab" || !panelRef.current) return;
    const fokusable = [...panelRef.current.querySelectorAll("button:not([disabled])")];
    if (fokusable.length === 0) {
      e.preventDefault();
      return;
    }
    const pertama = fokusable[0];
    const terakhir = fokusable[fokusable.length - 1];
    if (e.shiftKey && (document.activeElement === pertama || document.activeElement === panelRef.current)) {
      e.preventDefault();
      terakhir.focus();
    } else if (!e.shiftKey && document.activeElement === terakhir) {
      e.preventDefault();
      pertama.focus();
    }
  };

  if (tahap === "kocok") {
    return (
      <div className="modal-overlay acak-overlay">
        <div
          className="acak-panel"
          role="dialog"
          aria-modal="true"
          aria-busy="true"
          aria-labelledby="acak-kocok-judul"
          tabIndex={-1}
          ref={panelRef}
          onKeyDown={jebakTab}
        >
          <h3 id="acak-kocok-judul" className="acak-judul">
            Mengacak tim...
          </h3>
          <div className="acak-grid" aria-hidden="true">
            {tim.map((t, i) => (
              <div key={t.nomor} className="acak-kartu" style={{ borderTopColor: t.warna }}>
                <div className="acak-kartu-judul">
                  <span className="profile-color-dot" style={{ backgroundColor: t.warna }} />
                  Tim {t.nomor}
                </div>
                <ul className="acak-nama-daftar">
                  {(isi[i] || []).map((item) => (
                    <li key={item.id} className="acak-nama">
                      {item.nama}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const selesai = tahap === "selesai";
  const teams = selesai ? hasil.teams : timSebagian(hasil.teams, urutan, tampil);
  const baruId = selesai ? undefined : urutan[tampil - 1]?.id;
  return (
    <div
      className="modal-overlay acak-overlay"
      onClick={() => {
        if (selesai && !saving && !konfirmasiTerbuka) onTutup();
      }}
    >
      <div
        className="acak-panel acak-panel-hasil"
        role="dialog"
        aria-modal="true"
        aria-busy={!selesai}
        aria-labelledby="acak-hasil-judul"
        tabIndex={-1}
        ref={panelRef}
        onKeyDown={jebakTab}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="acak-hasil-kepala">
          <h3 id="acak-hasil-judul" className="acak-judul">
            {selesai ? "Hasil acak" : "Pengundian tim..."}
            {selesai && acakKe > 0 && <span className="badge acak-ke">Acak ke-{acakKe}</span>}
          </h3>
          {!selesai && (
            <span className="acak-progres" aria-live="off">
              {Math.min(tampil, urutan.length)} / {urutan.length}
            </span>
          )}
        </div>
        <p className="sr-only" role="status">
          {selesai ? `Hasil acak: ${hasil.teams.length} tim, ${hasil.cadangan.length} cadangan.` : ""}
        </p>
        <div className="teams-grid acak-hasil-grid">
          {teams.map((team) => (
            <TeamCard
              key={team.teamId}
              team={team}
              colorMap={colorMap}
              // Hasil acak (overlay) hanya menampilkan nama pemain, tanpa pot.
              baruId={baruId}
              kosongTeks={selesai ? undefined : ""}
            />
          ))}
        </div>
        {selesai && hasil.cadangan.length > 0 && (
          <p className="form-hint acak-cadangan">
            Cadangan ({hasil.cadangan.length}): {hasil.cadangan.map((p) => p.nama).join(", ")}. Tidak masuk tim dan
            tidak ikut disimpan.
          </p>
        )}
        {selesai && simpanDisabled && simpanTitle && <p className="badge-warning badge-blok">{simpanTitle}</p>}
        {error && (
          <p className="login-error acak-galat" role="alert">
            {error}
          </p>
        )}
        <div className="acak-aksi">
          {selesai ? (
            <>
              <button type="button" onClick={onTutup} disabled={saving}>
                Tutup
              </button>
              <button type="button" onClick={onAcakUlang} disabled={acakDisabled || saving}>
                Acak ulang
              </button>
              <button
                ref={simpanRef}
                type="button"
                {...propMemuat(saving && !konfirmasiTerbuka, "primary-action")}
                onClick={onSimpan}
                disabled={simpanDisabled || saving}
                title={simpanTitle}
              >
                {saving ? "Menyimpan..." : "Simpan hasil"}
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setDilewati(true)}>
              Lewati
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const alasanCadangan = (p) =>
  p.posisiUntukEvent ? `kuota posisi ${p.posisiUntukEvent} penuh` : "belum memilih posisi";

/**
 * Drawing dan hasil tim per event (F5a), route /events/:id/tim.
 * - kelolaEvent (admin, EO): atur jumlah tim + warna jersey per tim, atur pot pemain untuk event ini,
 *   acak (pratinjau, belum disimpan), lihat cadangan, simpan hasil.
 * - Member: hanya hasil tersimpan, read-only.
 */
function EventTeamsPage() {
  const { id } = useParams();
  const bisaKelolaEvent = useBisa(KAP.KELOLA_EVENT);

  const [event, setEvent] = useState(null);
  const [saved, setSaved] = useState([]);
  const [colorMap, setColorMap] = useState({});
  // Warna jersey aktif, urut displayOrder; null = belum/gagal dimuat.
  const [warnaAktif, setWarnaAktif] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [notFound, setNotFound] = useState(false);
  // Jumlah pertandingan (F5b); null bila belum diketahui. Bila > 0, tim tidak bisa diacak/disimpan ulang (A15).
  const [jumlahPertandingan, setJumlahPertandingan] = useState(null);
  // Status pertandingan gagal dimuat: "tidak diketahui", bukan 0; kontrol drawing dikunci sampai berhasil dimuat.
  const [pertandinganGagal, setPertandinganGagal] = useState(false);
  const [memuatPertandingan, setMemuatPertandingan] = useState(false);

  const [preview, setPreview] = useState(null); // {teams, cadangan}
  // Kunci pengaturan (kunciPengaturan) saat pratinjau dibuat; dibandingkan dengan keadaan sekarang.
  const [kunciPreview, setKunciPreview] = useState(null);
  const [randomizing, setRandomizing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Pengaturan Tim: input jumlah tim (null = ikut event) dan warna pilihan admin per indeks tim.
  const [jumlahTimInput, setJumlahTimInput] = useState(null);
  const [savingJumlahTim, setSavingJumlahTim] = useState(false);
  const [warnaPilihan, setWarnaPilihan] = useState([]);
  // Pot Pemain: perubahan yang belum disimpan, participantId -> "" | "1".."5".
  const [potEdits, setPotEdits] = useState({});
  const [savingPot, setSavingPot] = useState(false);
  // Pot disimpan karena klik Acak / Acak ulang (hanya untuk spinner), bukan dari tombol "Simpan pot".
  const [potDariAcak, setPotDariAcak] = useState(false);
  // Penjaga klik ganda: setState belum tentu sudah dirender saat klik kedua datang.
  const prosesRef = useRef(false);

  // Section Pot Pemain dilipat (diingat per perangkat di localStorage); default terbuka.
  const [potDilipat, setPotDilipat] = useState(() => bacaPotDilipat());
  // Overlay acak: {nomor, tim:[{nomor, warna}], nama:[...], beranimasi, hasil} sejak klik Acak sampai ditutup;
  // hasil null selama menunggu API. null bila overlay tidak tampil.
  const [animasi, setAnimasi] = useState(null);
  // Naik tiap acak beranimasi selesai; dipakai sebagai key agar efek masuk per tim diputar ulang.
  const [munculKe, setMunculKe] = useState(0);
  // Counter "Acak ke-N" (sessionStorage per event) dan nomor acak hasil yang terakhir disimpan.
  const [acakKe, setAcakKe] = useState(() => bacaAcakKe(id));
  const [disimpanDari, setDisimpanDari] = useState(() => bacaDisimpanDari(id));
  // Bagikan hasil tersimpan: pesan + tautan WhatsApp bila teks disalin (fallback).
  const [bagikanInfo, setBagikanInfo] = useState(null);
  const [membagikan, setMembagikan] = useState(false);
  // Timer tunggu animasi yang masih berjalan (dibersihkan saat halaman ditutup).
  const timerRef = useRef(new Map());
  const mountedRef = useRef(true);
  // Setelah acak berhasil, gulir ke pratinjau (di HP pratinjau ada di bawah section Pot Pemain).
  const pratinjauRef = useRef(null);
  const gulirKePratinjauRef = useRef(false);

  useEffect(() => {
    setAcakKe(bacaAcakKe(id));
    setDisimpanDari(bacaDisimpanDari(id));
    setBagikanInfo(null);
  }, [id]);

  useEffect(() => {
    mountedRef.current = true;
    const timers = timerRef.current;
    return () => {
      mountedRef.current = false;
      for (const [t, selesai] of timers) {
        clearTimeout(t);
        selesai();
      }
      timers.clear();
    };
  }, []);

  // Gulir ke pratinjau setelah overlay acak ditutup (tidak menggulir halaman di belakang overlay).
  const overlayTerbuka = Boolean(animasi);
  useEffect(() => {
    if (!preview || overlayTerbuka || !gulirKePratinjauRef.current) return;
    gulirKePratinjauRef.current = false;
    pratinjauRef.current?.scrollIntoView?.({ behavior: kurangiGerak() ? "auto" : "smooth", block: "start" });
  }, [preview, overlayTerbuka]);

  /** Tunggu ms milidetik; selesai lebih cepat bila halaman ditutup. */
  const tunggu = (ms) =>
    new Promise((resolve) => {
      const t = setTimeout(() => {
        timerRef.current.delete(t);
        resolve();
      }, ms);
      timerRef.current.set(t, resolve);
    });

  // Nomor overlay (key): naik terus selama halaman terbuka, agar setiap acak memasang overlay baru.
  const nomorOverlayRef = useRef(0);
  // Stabil: dipakai di efek tombol Esc overlay. Pratinjau di halaman diberi efek masuk setelah overlay ditutup.
  const tutupOverlay = useCallback(() => {
    setAnimasi(null);
    setMunculKe((n) => n + 1);
  }, []);

  const togglePot = () => {
    setPotDilipat(simpanPotDilipat(!potDilipat));
  };

  const adaPertandingan = (jumlahPertandingan ?? 0) > 0;
  // Status pertandingan belum/tidak bisa diketahui: perlakukan sebagai terkunci, bukan sebagai 0 pertandingan.
  const pertandinganTakDiketahui = pertandinganGagal || memuatPertandingan;
  const kontrolTerkunci = adaPertandingan || pertandinganTakDiketahui;
  const alasanKunci = adaPertandingan
    ? PESAN_ADA_PERTANDINGAN
    : pertandinganGagal
      ? PESAN_PERTANDINGAN_GAGAL
      : memuatPertandingan
        ? PESAN_PERTANDINGAN_MEMUAT
        : undefined;
  // Overlay hasil acak yang masih terbuka tidak dihitung sibuk: tombol Simpan/Acak ulang di overlay tetap aktif.
  const busy = loading || randomizing || saving || savingJumlahTim || savingPot || Boolean(animasi && !animasi.hasil);

  /** Ambil jumlah pertandingan; hasil null = gagal dimuat (status tidak diketahui). */
  const ambilJumlahPertandingan = useCallback(async () => {
    try {
      const ringkasan = await getEventPertandingan(id);
      return Array.isArray(ringkasan?.pertandingan) ? ringkasan.pertandingan.length : null;
    } catch {
      return null;
    }
  }, [id]);

  const terapkanJumlahPertandingan = (jumlah) => {
    setJumlahPertandingan(jumlah);
    setPertandinganGagal(jumlah === null);
  };

  /** Muat event, tim tersimpan, dan jumlah pertandingan. Mengembalikan event, atau null bila gagal. */
  const load = useCallback(async () => {
    let termuat = null;
    setLoading(true);
    setLoadError("");
    setNotFound(false);
    try {
      const [eventRes, teams, jumlah] = await Promise.all([
        apiJson(`/events/${id}`),
        getEventTeams(id),
        // Gagal memuat pertandingan tidak menggagalkan halaman tim, tetapi kontrol drawing dikunci.
        ambilJumlahPertandingan(),
      ]);
      termuat = eventRes?.data || null;
      setEvent(termuat);
      setSaved(teams);
      setJumlahPertandingan(jumlah);
      setPertandinganGagal(jumlah === null);
    } catch (err) {
      if (err.status === 404) setNotFound(true);
      else setLoadError(err.message);
    }
    setLoading(false);
    return termuat;
  }, [id, ambilJumlahPertandingan]);

  const handleMuatUlangPertandingan = async () => {
    if (memuatPertandingan) return;
    setMemuatPertandingan(true);
    terapkanJumlahPertandingan(await ambilJumlahPertandingan());
    setMemuatPertandingan(false);
  };

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    getTeamColors()
      .then((colors) => {
        if (cancelled) return;
        setWarnaAktif(
          colors
            .filter((c) => typeof c?.colorName === "string" && c.colorName.trim())
            .map((c) => ({ nama: c.colorName, hex: c.hexCode || null }))
        );
        setColorMap(
          Object.fromEntries(
            colors
              .filter((c) => c?.colorName && c?.hexCode)
              .map((c) => [String(c.colorName).toLowerCase(), c.hexCode])
          )
        );
      })
      .catch(() => {
        // Swatch memakai warna netral bila daftar warna gagal dimuat.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /** Jalankan aksi simpan/acak sekali saja sampai selesai (cegah klik ganda). */
  const sekali = async (fn) => {
    if (prosesRef.current) return;
    prosesRef.current = true;
    try {
      await fn();
    } finally {
      prosesRef.current = false;
    }
  };

  // --- Data turunan untuk Pengaturan Tim dan Pot Pemain ---
  const participants = Array.isArray(event?.participants) ? event.participants : [];
  const jumlahTim = Number.isInteger(event?.jumlahTim) ? event.jumlahTim : 0;

  // Warna per tim: pilihan admin; slot kosong diisi warna aktif berikutnya (urut displayOrder) yang belum dipakai.
  const daftarWarna = warnaAktif || [];
  const warnaCukup = warnaAktif !== null && daftarWarna.length >= jumlahTim;
  const warnaTim = (() => {
    const hasil = Array.from({ length: jumlahTim }, (_, i) => warnaPilihan[i] || "");
    const dipakai = new Set(hasil.filter(Boolean).map((w) => w.toLowerCase()));
    const sisa = daftarWarna.map((c) => c.nama).filter((nama) => !dipakai.has(nama.toLowerCase()));
    return hasil.map((w) => w || sisa.shift() || "");
  })();
  const warnaDuplikat = new Set(
    warnaTim
      .map((w) => w.toLowerCase())
      .filter((w, i, arr) => w && arr.indexOf(w) !== i)
  );

  const potPerubahan = participants
    .filter((ep) => potEdits[ep.id] !== undefined && potEdits[ep.id] !== potAwal(ep))
    .map((ep) => ({ participantId: ep.id, pot: potEdits[ep.id] === "" ? null : Number(potEdits[ep.id]) }));
  const potBelumDisimpan = potPerubahan.length > 0;
  // Peserta yang pot efektif untuk event ini berbeda dari skill pot master (termasuk yang belum disimpan).
  const jumlahPotDiubah = participants.filter((ep) => {
    const nilai = potEdits[ep.id] ?? potAwal(ep);
    return nilai !== "" && Number(nilai) !== (ep.player?.skillPot ?? null);
  }).length;

  // Pot Pemain per kolom posisi (GK, DEF, MID, FW selalu tampil; "Tanpa posisi" hanya bila ada), urut pot tersimpan lalu nama.
  const kapasitas = kapasitasPerTim(event?.formasi);
  const kolomPot = [...POSISI_LIST, null]
    .map((pos) => ({
      pos,
      rows: participants
        .filter((ep) => (pos ? ep.posisiUntukEvent === pos : !POSISI_LIST.includes(ep.posisiUntukEvent)))
        .sort(bandingPotPeserta),
      tempat: pos && kapasitas && jumlahTim ? kapasitas[pos] * jumlahTim : null,
    }))
    .filter((k) => k.pos || k.rows.length > 0);

  // Data overlay animasi: kartu per tim dengan warna jersey yang akan dipakai, dan nama peserta.
  const timAnimasi = Array.from({ length: jumlahTim }, (_, i) => ({
    nomor: i + 1,
    warna: resolveColor(warnaCukup ? warnaTim[i] : daftarWarna[i]?.nama, colorMap),
  }));
  const namaAnimasi = participants.map((ep) => ep.player?.nama || `Pemain #${ep.playerId}`);

  // Kunci pengaturan saat ini (termasuk pot yang belum disimpan dan warna yang sedang dipilih).
  const kunciSekarang = kunciPengaturan({
    jumlahTim,
    warna: warnaCukup ? warnaTim : null,
    peserta: participants.map((ep) => [
      ep.id,
      ep.posisiUntukEvent || null,
      potEfektifPeserta(ep, potEdits[ep.id] ?? potAwal(ep)),
    ]),
  });

  // Pratinjau basi: pengaturan (pot efektif, posisi/peserta, warna, jumlah tim) berbeda dari saat pratinjau dibuat.
  const previewKedaluwarsa = Boolean(
    preview && (kunciPreview !== kunciSekarang || preview.teams.length !== jumlahTim)
  );

  /**
   * Daftar peserta di server berubah (peserta dihapus/batal daftar) sehingga simpan pot ditolak:
   * muat ulang event, pertahankan perubahan pot untuk peserta yang masih ada, buang sisanya.
   */
  const muatUlangPesertaSetelahGagalPot = async () => {
    try {
      const eventRes = await apiJson(`/events/${id}`);
      const ev = eventRes?.data || null;
      if (!ev) throw new Error("Data event kosong.");
      setEvent(ev);
      const baru = new Map((Array.isArray(ev.participants) ? ev.participants : []).map((ep) => [String(ep.id), ep]));
      setPotEdits((prev) =>
        Object.fromEntries(
          Object.entries(prev).filter(([pid, nilai]) => baru.has(pid) && nilai !== potAwal(baru.get(pid)))
        )
      );
      setError(
        "Data peserta event berubah (ada peserta yang dihapus atau batal daftar) dan sudah dimuat ulang. " +
          "Perubahan pot untuk peserta yang masih terdaftar dipertahankan; periksa lagi lalu simpan ulang."
      );
    } catch (err) {
      setError(
        `Data peserta event berubah sejak halaman dimuat, tetapi gagal dimuat ulang: ${err.message}. Muat ulang halaman.`
      );
    }
  };

  /** Simpan pot yang berubah. Mengembalikan true bila berhasil (atau tidak ada perubahan). */
  const simpanPot = async () => {
    if (potPerubahan.length === 0) return true;
    setSavingPot(true);
    try {
      const hasil = await simpanPotEvent(id, potPerubahan);
      const potBaru = new Map(hasil.map((r) => [r.participantId, r.potUntukEvent ?? null]));
      setEvent((ev) =>
        ev && Array.isArray(ev.participants)
          ? {
              ...ev,
              participants: ev.participants.map((ep) =>
                potBaru.has(ep.id) ? { ...ep, potUntukEvent: potBaru.get(ep.id) } : ep
              ),
            }
          : ev
      );
      setPotEdits({});
      return true;
    } catch (err) {
      const pesanServer = err?.data?.error;
      if (
        (err?.status === 404 && pesanServer === POT_MSG_PESERTA_TIDAK_ADA) ||
        (err?.status === 400 && pesanServer === POT_MSG_TERLALU_BANYAK)
      ) {
        await muatUlangPesertaSetelahGagalPot();
      } else {
        setError(`Gagal menyimpan pot: ${err.message}`);
      }
      return false;
    } finally {
      setSavingPot(false);
    }
  };

  const handleSimpanPot = () =>
    sekali(async () => {
      setPotDariAcak(false);
      setError("");
      setMessage("");
      if (await simpanPot()) {
        setMessage(
          preview && kunciPreview !== kunciSekarang
            ? 'Pot pemain disimpan. Klik "Acak ulang" agar pratinjau memakai pot terbaru.'
            : "Pot pemain disimpan. Skill pot master pemain tidak berubah."
        );
      }
    });

  const handleSimpanJumlahTim = () =>
    sekali(async () => {
      setError("");
      setMessage("");
      const n = Number(jumlahTimInput);
      if (!Number.isInteger(n) || n < MIN_JUMLAH_TIM || n > MAX_JUMLAH_TIM) {
        setError(`Jumlah tim harus bilangan bulat ${MIN_JUMLAH_TIM} sampai ${MAX_JUMLAH_TIM}.`);
        return;
      }
      setSavingJumlahTim(true);
      try {
        const tersimpan = await ubahJumlahTimEvent(id, n, event?.updatedAt);
        // Muat ulang event agar jumlah tim, kuota, dan peserta terbaru tampil. Bila gagal, pakai event
        // dari respons simpan (updatedAt baru) agar simpan berikutnya tidak ditolak sebagai data usang.
        let terbaru = null;
        try {
          terbaru = (await apiJson(`/events/${id}`))?.data || null;
        } catch {
          terbaru = null;
        }
        setEvent((ev) => terbaru || gabungEventTersimpan(ev, tersimpan || { jumlahTim: n }));
        setJumlahTimInput(null);
        // Hitungan acak dimulai lagi dari 0 untuk jumlah tim yang baru.
        setAcakKe(resetAcakKe(id));
        let info = `Jumlah tim disimpan: ${n} tim.`;
        if (preview) {
          setPreview(null);
          setKunciPreview(null);
          info += ' Pratinjau sebelumnya dihapus; klik "Acak" untuk mengacak dengan jumlah tim baru.';
        }
        setMessage(info);
      } catch (err) {
        if (galatEventBerubah(err)) {
          // Event sudah berubah di server: muat ulang halaman ini. Angka yang diketik dipertahankan,
          // kecuali bila jumlah tim tersimpan ternyata sudah sama.
          const terbaru = await load();
          if (!terbaru) {
            setError(`Event sudah diubah sejak halaman dibuka. Isian Anda (${n}) belum disimpan; periksa lalu coba lagi.`);
          } else if (terbaru.jumlahTim === n) {
            setJumlahTimInput(null);
            setMessage(`Event sudah diubah sejak halaman dibuka. Jumlah tim tersimpan sudah ${n}, sesuai isian Anda.`);
          } else {
            setError(
              `Event sudah diubah sejak halaman dibuka. Jumlah tim tersimpan sekarang ${terbaru.jumlahTim}; ` +
                `isian Anda (${n}) belum disimpan. Tekan Simpan bila tetap ingin menggantinya.`
            );
          }
        } else {
          setError(`Gagal menyimpan jumlah tim: ${err.message}`);
        }
      }
      setSavingJumlahTim(false);
    });

  const handleWarnaChange = (index, nama) => {
    // Bekukan warna yang sedang tampil agar tim lain tidak ikut bergeser.
    setWarnaPilihan(warnaTim.map((w, i) => (i === index ? nama : w)));
  };

  const handleRandomize = () =>
    sekali(async () => {
      setError("");
      setMessage("");
      let warna;
      if (warnaCukup) {
        if (warnaTim.some((w) => !w)) {
          setError("Pilih warna jersey untuk setiap tim.");
          return;
        }
        if (warnaDuplikat.size > 0) {
          setError("Setiap tim harus memiliki warna yang berbeda.");
          return;
        }
        warna = warnaTim;
      }
      setPotDariAcak(true);
      if (potBelumDisimpan && !(await simpanPot())) return;
      // Pengaturan yang dipakai pratinjau ini: keadaan saat klik (pot yang berubah baru saja disimpan).
      const kunci = kunciSekarang;
      // Animasi hanya bila pengguna tidak meminta gerak dikurangi: tahap kocok minimal DURASI_ANIMASI_MS
      // (lebih lama bila API lebih lambat), lalu pengundian; overlay langsung ditutup bila API gagal.
      // Tanpa animasi, overlay langsung menampilkan hasil utuh (pratinjau melayang).
      const beranimasi = !kurangiGerak();
      setRandomizing(true);
      nomorOverlayRef.current += 1;
      setAnimasi(() => ({
        nomor: nomorOverlayRef.current,
        tim: timAnimasi,
        nama: namaAnimasi,
        beranimasi,
        hasil: null,
      }));
      const minimal = beranimasi ? tunggu(DURASI_ANIMASI_MS) : null;
      try {
        const hasil = await randomizeEventTeams(id, { warna });
        if (minimal) await minimal;
        if (!mountedRef.current) return;
        setAcakKe(naikkanAcakKe(id));
        gulirKePratinjauRef.current = true;
        setPreview(hasil);
        setKunciPreview(kunci);
        setAnimasi((a) => (a ? { ...a, hasil } : a));
      } catch (err) {
        if (!mountedRef.current) return;
        setError(err.message);
        setAnimasi(null);
      }
      setRandomizing(false);
    });

  const doSave = () =>
    sekali(async () => {
      if (!preview) return;
      setSaving(true);
      setError("");
      setMessage("");
      const statusSebelum = event?.status;
      try {
        const hasil = await saveEventTeams(id, preview.teams);
        setSaved(hasil);
        setAnimasi(null);
        setPreview(null);
        setKunciPreview(null);
        setShowConfirm(false);
        // "Disimpan dari acak ke-N" (sampai halaman ditutup), lalu hitungan acak mulai dari 0.
        setDisimpanDari(catatDisimpanDari(id, acakKe));
        setAcakKe(resetAcakKe(id));
        setBagikanInfo(null);
        let info = "Hasil tim berhasil disimpan.";
        if (STATUS_DITUTUP_SAAT_SIMPAN.includes(statusSebelum)) {
          info += ' Status event berubah menjadi "Ditutup"; pendaftaran tidak bisa lagi diubah.';
        }
        setMessage(info);
        // Muat ulang data event agar status terbaru tampil.
        try {
          const eventRes = await apiJson(`/events/${id}`);
          if (eventRes?.data) setEvent(eventRes.data);
        } catch {
          // updatedAt terbaru tidak diketahui (respons simpan tim tidak membawanya): simpan jumlah tim
          // berikutnya bisa ditolak sekali, lalu handleSimpanJumlahTim memuat ulang halaman.
          if (STATUS_DITUTUP_SAAT_SIMPAN.includes(statusSebelum)) {
            setEvent((ev) => (ev ? { ...ev, status: "closed" } : ev));
          }
          setMessage(`${info} Data event gagal dimuat ulang; muat ulang halaman sebelum mengubah jumlah tim.`);
        }
      } catch (err) {
        setError(err.message);
        setShowConfirm(false);
      }
      setSaving(false);
    });

  const sudahDikonfirmasi = Boolean(event?.kehadiranDikonfirmasiPada);
  const akanDitutup = STATUS_DITUTUP_SAAT_SIMPAN.includes(event?.status);
  const perluKonfirmasi = saved.length > 0 || sudahDikonfirmasi || akanDitutup;

  const handleSave = () => {
    if (previewKedaluwarsa || kontrolTerkunci) return;
    if (perluKonfirmasi) setShowConfirm(true);
    else doSave();
  };

  /** Bagikan hasil TERSIMPAN: Web Share API, atau salin teks + tautan WhatsApp. */
  const handleBagikan = async () => {
    if (saved.length === 0 || membagikan) return;
    setMembagikan(true);
    setBagikanInfo(null);
    const teks = teksBagikanTim({ event, tim: saved, acakKe: disimpanDari });
    const hasil = await bagikanTeks({ title: `Tim - ${event?.judul || "Event"}`, text: teks });
    if (!mountedRef.current) return;
    if (hasil === "disalin") {
      setBagikanInfo({
        pesan: "Teks hasil tim sudah disalin. Tempel di grup WhatsApp, atau buka WhatsApp langsung.",
        waUrl: tautanWhatsApp(teks),
      });
    } else if (hasil === "gagal") {
      setBagikanInfo({
        pesan: "Teks tidak bisa disalin otomatis di browser ini. Bagikan lewat WhatsApp.",
        waUrl: tautanWhatsApp(teks),
      });
    }
    setMembagikan(false);
  };

  const header = (
    <p className="match-nav mt-0">
      <Link to="/events">&larr; Kembali ke daftar event</Link>
      <Link to={`/events/${id}`}>Ringkasan event</Link>
      {isFootball(event) && saved.length > 0 && (
        <Link to={`/events/${id}/pertandingan`}>Jadwal &amp; skor pertandingan</Link>
      )}
    </p>
  );

  if (loading && !event) {
    return (
      <div>
        {header}
        <p>Memuat...</p>
      </div>
    );
  }

  if (notFound || (!bisaKelolaEvent && !event && !loadError)) {
    return (
      <div>
        {header}
        <div className="centered-message">
          <h2>{bisaKelolaEvent ? "Event tidak ditemukan." : "Tim belum diumumkan"}</h2>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div>
        {header}
        <p className="login-error">Gagal memuat data tim: {loadError}</p>
        <button type="button" onClick={load}>
          Coba lagi
        </button>
      </div>
    );
  }

  const football = isFootball(event);
  const previewKosong = preview ? preview.teams.every((t) => jumlahPemain(t) === 0) : true;
  const warnaKurang = Boolean(
    preview?.teams.some((t) => POLA_WARNA_PENGGANTI.test(String(t.teamColor || "")))
  );

  // Peserta event yang tidak ada di hasil tersimpan (kelolaEvent saja).
  const idTersimpan = new Set(
    saved.flatMap((team) =>
      posisiTim(team).flatMap((pos) =>
        (Array.isArray(team.players?.[pos]) ? team.players[pos] : []).map((p) => p.id)
      )
    )
  );
  const pesertaTanpaTim =
    bisaKelolaEvent && football && saved.length > 0 && Array.isArray(event?.participants)
      ? event.participants.filter((ep) => !idTersimpan.has(ep.playerId ?? ep.player?.id))
      : [];

  return (
    <div className="drawing-tim">
      {header}
      <div className="page-header">
        <h2>Tim - {event?.judul}</h2>
      </div>

      {event && (
        <div className="badge-row">
          <span className={`badge badge-status-${event.status}`}>
            {STATUS_LABEL[event.status] || event.status}
          </span>
          {bisaKelolaEvent && sudahDikonfirmasi && (
            <span className="badge badge-status-open">Kehadiran dikonfirmasi</span>
          )}
          <span className="badge">{formatDateTime(event.tglEvent)}</span>
          {football && event.formasi && (
            <span className="badge">
              {event.jumlahTim} tim | Formasi {event.formasi}
            </span>
          )}
        </div>
      )}

      {bisaKelolaEvent && football && adaPertandingan && (
        <p className="form-hint">
          Event ini sudah punya {jumlahPertandingan} pertandingan, jadi tim tidak bisa diacak ulang atau disimpan
          ulang (nomor tim dipakai di jadwal dan statistik); pengaturan tim dan pot pemain juga dikunci. Untuk
          mengubah tim, hapus dulu semua pertandingan di
          halaman <Link to={`/events/${id}/pertandingan`}>Pertandingan</Link>.
        </p>
      )}
      {bisaKelolaEvent && football && pertandinganTakDiketahui && (
        <div className="login-error">
          <p className="m-0">
            {memuatPertandingan ? PESAN_PERTANDINGAN_MEMUAT : PESAN_PERTANDINGAN_GAGAL} Pengaturan tim, pot pemain,
            acak, dan simpan dikunci sampai status pertandingan berhasil dimuat.
          </p>
          <button
            type="button"
            onClick={handleMuatUlangPertandingan}
            disabled={memuatPertandingan || loading}
            {...propMemuat(memuatPertandingan, "mt-2")}
          >
            {memuatPertandingan ? "Memuat..." : "Coba lagi"}
          </button>
        </div>
      )}
      {message && <p className="registration-info">{message}</p>}
      {error && <p className="login-error">{error}</p>}

      {!football && (
        <p className="registration-muted">Drawing tim hanya tersedia untuk event fun football.</p>
      )}

      {bisaKelolaEvent && football && (
        <fieldset className="config-section bagian-ringkas">
          <legend>
            <h3>Pengaturan Tim</h3>
          </legend>
          <div className="pengaturan-tim-baris">
            <div className="pengaturan-isian">
              <label htmlFor="jumlah-tim-drawing">Jumlah tim</label>
              <div className="inline-actions">
                <input
                  id="jumlah-tim-drawing"
                  type="number"
                  min={MIN_JUMLAH_TIM}
                  max={MAX_JUMLAH_TIM}
                  step={1}
                  value={jumlahTimInput ?? (jumlahTim || "")}
                  onChange={(e) => setJumlahTimInput(e.target.value)}
                  disabled={busy || kontrolTerkunci}
                  title={alasanKunci}
                />
                <button
                  type="button"
                  {...propMemuat(savingJumlahTim, "tombol-kecil")}
                  onClick={handleSimpanJumlahTim}
                  disabled={
                    busy ||
                    kontrolTerkunci ||
                    jumlahTimInput === null ||
                    Number(jumlahTimInput) === jumlahTim
                  }
                  title={alasanKunci}
                >
                  {savingJumlahTim ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
            </div>
            {warnaAktif !== null &&
              warnaCukup &&
              warnaTim.map((w, i) => (
                <label key={i} className="pengaturan-isian team-color-item">
                  <span className="team-color-label">
                    <span className="profile-color-dot" style={{ backgroundColor: resolveColor(w, colorMap) }} />
                    Tim {i + 1}
                  </span>
                  <select
                    value={w}
                    onChange={(e) => handleWarnaChange(i, e.target.value)}
                    disabled={busy || kontrolTerkunci}
                    className={warnaDuplikat.has(w.toLowerCase()) ? "input-invalid" : undefined}
                    title={alasanKunci}
                    aria-label={`Warna jersey Tim ${i + 1}`}
                  >
                    {!w && <option value="">- pilih warna -</option>}
                    {daftarWarna.map((c) => (
                      <option key={c.nama} value={c.nama}>
                        {labelWarna(c.nama)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
          </div>
          {warnaDuplikat.size > 0 && <p className="login-error">Setiap tim harus memiliki warna yang berbeda.</p>}
          <p className="form-hint kecil">
            {MIN_JUMLAH_TIM}-{MAX_JUMLAH_TIM} tim; kuota = formasi x jumlah tim, minimal {participants.length} peserta
            terdaftar.{" "}
            {warnaAktif === null
              ? "Daftar warna jersey belum dimuat; warna diacak otomatis dari warna aktif."
              : !warnaCukup
                ? `Warna jersey aktif (${daftarWarna.length}) kurang dari jumlah tim (${jumlahTim}); warna dibagikan otomatis.`
                : 'Warna berurutan ke Tim 1 dst., hanya dipakai saat "Acak" (tidak disimpan di event).'}
          </p>
        </fieldset>
      )}

      {bisaKelolaEvent && football && (
        <fieldset className={`config-section pot-section${potDilipat ? " pot-dilipat" : ""}`}>
          <legend>
            <h3 className="pot-judul">
              <button
                type="button"
                className="pot-lipat-tombol"
                aria-expanded={!potDilipat}
                aria-controls="pot-pemain-isi"
                onClick={togglePot}
                title={potDilipat ? "Tampilkan daftar pot pemain" : "Lipat daftar pot pemain"}
              >
                <span className="pot-chevron" aria-hidden="true" />
                Pot Pemain
              </button>
              {potBelumDisimpan && <span className="badge-warning">Ada perubahan belum disimpan</span>}
            </h3>
          </legend>
          {potDilipat && (
            <p className="form-hint mt-0 pot-ringkasan">
              {ringkasanPot({
                jumlahPemain: participants.length,
                jumlahDiubah: jumlahPotDiubah,
                jumlahBelumDisimpan: potPerubahan.length,
              })}
            </p>
          )}
          <div id="pot-pemain-isi" className="pot-isi" hidden={potDilipat}>
            <p className="form-hint mt-0 kecil">
              Pot hanya untuk event ini; skill pot master pemain tidak berubah. "Master (n)" = ikut skill pot master.
            </p>
            {participants.length === 0 ? (
              <p className="registration-muted">Belum ada peserta terdaftar.</p>
            ) : (
              <>
                <div className="pot-grid">
                  {kolomPot.map(({ pos, rows, tempat }) => (
                    <section key={pos || "tanpa-posisi"} className="pot-kolom" aria-label={pos ? POSISI_LABEL[pos] : "Tanpa posisi"}>
                      <h4 className="pot-kolom-judul">
                        <span>{pos || "Tanpa posisi"}</span>
                        <span className={`pot-kolom-jumlah${tempat != null && rows.length > tempat ? " pot-lebih" : ""}`}>
                          {rows.length}
                          {tempat != null && ` / ${tempat}`}
                        </span>
                      </h4>
                      {!pos && <p className="pot-kolom-catatan">Tanpa posisi valid: menjadi cadangan.</p>}
                      {pos && tempat != null && rows.length > tempat && (
                        <p className="pot-kolom-catatan">Kelebihan {rows.length - tempat} menjadi cadangan.</p>
                      )}
                      {rows.length === 0 ? (
                        <p className="pot-kolom-kosong">Belum ada</p>
                      ) : (
                        <ul className="pot-daftar">
                          {rows.map((ep) => {
                            const nilai = potEdits[ep.id] ?? potAwal(ep);
                            const berubah = nilai !== potAwal(ep);
                            const master = ep.player?.skillPot ?? null;
                            const namaEp = ep.player?.nama || `Pemain #${ep.playerId}`;
                            return (
                              <li key={ep.id} className={berubah ? "pot-baris pot-row-changed" : "pot-baris"}>
                                <span className="pot-nama" title={namaEp}>
                                  {namaEp}
                                </span>
                                <select
                                  value={nilai}
                                  onChange={(e) => setPotEdits((prev) => ({ ...prev, [ep.id]: e.target.value }))}
                                  disabled={busy || kontrolTerkunci}
                                  title={berubah ? "Diubah, belum disimpan" : alasanKunci}
                                  aria-label={`Pot event ${namaEp}`}
                                >
                                  <option value="">Master ({master ?? "-"})</option>
                                  {POT_LIST.map((n) => (
                                    <option key={n} value={String(n)}>
                                      Pot {n}
                                    </option>
                                  ))}
                                </select>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </section>
                  ))}
                </div>
                {potBelumDisimpan && (
                  <div className="pot-actions">
                    <button
                      type="button"
                      className="tombol-teks"
                      onClick={() => setPotEdits({})}
                      disabled={busy || kontrolTerkunci}
                      title={alasanKunci}
                    >
                      Batalkan perubahan pot
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
          {/* Baris aksi: tetap terlihat walau section dilipat; di HP menempel di bawah layar. */}
          <div className={potBelumDisimpan ? "pot-bar pot-bar-aktif" : "pot-bar"}>
            <button
              type="button"
              {...propMemuat(savingPot && !randomizing && !potDariAcak, "pot-bar-simpan")}
              onClick={handleSimpanPot}
              disabled={busy || kontrolTerkunci || !potBelumDisimpan}
              title={alasanKunci}
            >
              {savingPot && !randomizing
                ? "Menyimpan..."
                : `Simpan pot${potBelumDisimpan ? ` (${potPerubahan.length})` : ""}`}
            </button>
          </div>
        </fieldset>
      )}

      {bisaKelolaEvent && football && (
        <fieldset className="config-section pratinjau-section bagian-ringkas" ref={pratinjauRef}>
          <legend>
            <h3>
              Pratinjau {preview && <span className="badge-warning">Belum disimpan</span>}
            </h3>
          </legend>
          <div className="pratinjau-kepala">
            {acakKe > 0 && preview ? (
              <span className="badge acak-ke" aria-live="polite">
                Acak ke-{acakKe}
              </span>
            ) : (
              <span className="acak-ke" />
            )}
            <button
              type="button"
              {...propMemuat(randomizing || (savingPot && potDariAcak), preview ? "pratinjau-acak" : "primary-action pratinjau-acak")}
              onClick={handleRandomize}
              disabled={busy || kontrolTerkunci}
              title={
                kontrolTerkunci
                  ? alasanKunci
                  : potBelumDisimpan
                    ? "Pot yang berubah disimpan dulu, lalu tim diacak"
                    : undefined
              }
            >
              {savingPot && !randomizing
                ? "Menyimpan pot..."
                : randomizing
                  ? "Mengacak..."
                  : preview
                    ? "Acak ulang"
                    : "Acak"}
            </button>
            {preview && (
            <button
              type="button"
              {...propMemuat(saving && !showConfirm, "primary-action")}
              onClick={handleSave}
              disabled={busy || previewKosong || kontrolTerkunci || previewKedaluwarsa}
              title={
                kontrolTerkunci
                  ? alasanKunci
                  : previewKedaluwarsa
                    ? PESAN_PRATINJAU_BASI
                    : previewKosong
                      ? "Belum ada pemain di tim"
                      : undefined
              }
            >
              {saving ? "Menyimpan..." : "Simpan hasil"}
            </button>
            )}
          </div>
          {!preview && (
            <p className="registration-muted">
              {saved.length > 0
                ? 'Hasil sudah tersimpan (lihat di bawah). Klik "Acak" untuk membuat pembagian baru; hasil tersimpan baru ditimpa setelah "Simpan hasil".'
                : `Belum diacak. Klik "Acak" untuk membagi ${participants.length} peserta ke ${jumlahTim} tim.`}
            </p>
          )}
          {preview && (
          <>
          <p className="form-hint mt-0">
            Hasil ini belum disimpan. Klik "Simpan hasil" untuk mengumumkan tim ke member, atau "Acak ulang"
            untuk mengacak lagi.
            {STATUS_DITUTUP_SAAT_SIMPAN.includes(event?.status) &&
              ' Setelah disimpan, status event menjadi "Ditutup".'}
          </p>
          {previewKedaluwarsa && (
            <p className="badge-warning badge-blok">
              {PESAN_PRATINJAU_BASI} "Simpan hasil" dinonaktifkan karena pembagian tim ini memakai pengaturan
              lama (jumlah tim, warna jersey, atau pot pemain).
            </p>
          )}
          {warnaKurang && (
            <p className="badge-warning badge-blok">
              Warna jersey aktif kurang dari jumlah tim. Hubungi pengelola aplikasi untuk menambah warna jersey.
            </p>
          )}
          <div key={munculKe} className={munculKe > 0 ? "teams-grid acak-muncul" : "teams-grid"}>
            {preview.teams.map((team) => (
              <TeamCard key={team.teamId} team={team} colorMap={colorMap} />
            ))}
          </div>
          {preview.teams.length === 0 && <p className="registration-muted">Tidak ada tim.</p>}

          <h4>Cadangan ({preview.cadangan.length})</h4>
          {preview.cadangan.length === 0 ? (
            <p className="registration-muted">Tidak ada cadangan.</p>
          ) : (
            <>
              <p className="form-hint mt-0">
                Cadangan tidak dimasukkan ke tim dan tidak ikut disimpan.
              </p>
              <ul>
                {preview.cadangan.map((p) => (
                  <li key={p.id}>
                    <strong>{p.nama}</strong>
                    <span className="teks-lemah"> - {alasanCadangan(p)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          </>
          )}
        </fieldset>
      )}

      {football && (
        <fieldset className="config-section">
          <legend>
            <h3>{bisaKelolaEvent ? "Hasil tersimpan" : "Tim"}</h3>
          </legend>
          {bisaKelolaEvent && (
            <div className="hasil-tersimpan-kepala">
              {saved.length > 0 && disimpanDari && (
                <span className="badge">Disimpan dari acak ke-{disimpanDari}</span>
              )}
              <span className="tombol-bagikan-wadah" title={saved.length === 0 ? PESAN_BELUM_ADA_HASIL : undefined}>
                <button
                  type="button"
                  onClick={handleBagikan}
                  {...propMemuat(membagikan)}
                  disabled={saved.length === 0 || membagikan}
                  aria-describedby={saved.length === 0 ? "bagikan-keterangan" : undefined}
                >
                  {membagikan ? "Membagikan..." : "Bagikan"}
                </button>
              </span>
              {saved.length === 0 && (
                <span id="bagikan-keterangan" className="sr-only">
                  {PESAN_BELUM_ADA_HASIL}
                </span>
              )}
            </div>
          )}
          {bisaKelolaEvent && bagikanInfo && (
            <p className="registration-info bagikan-info" role="status">
              {bagikanInfo.pesan}
              {bagikanInfo.waUrl && (
                <>
                  {" "}
                  <a href={bagikanInfo.waUrl} target="_blank" rel="noopener noreferrer">
                    Buka WhatsApp
                  </a>
                </>
              )}
            </p>
          )}
          {saved.length > 0 ? (
            <div className="teams-grid">
              {saved.map((team) => (
                <TeamCard key={team.teamNumber} team={team} colorMap={colorMap} />
              ))}
            </div>
          ) : (
            <p className="registration-muted">
              {bisaKelolaEvent
                ? 'Belum ada hasil tersimpan. Klik "Acak" lalu "Simpan hasil".'
                : "Tim belum diumumkan"}
            </p>
          )}
          {pesertaTanpaTim.length > 0 && (
            <>
              <h4>Peserta tanpa tim ({pesertaTanpaTim.length})</h4>
              <p className="form-hint mt-0">
                Peserta ini terdaftar di event tetapi tidak ada di hasil tersimpan. Acak ulang dan simpan untuk
                memasukkan mereka.
              </p>
              <ul>
                {pesertaTanpaTim.map((ep) => (
                  <li key={ep.id ?? ep.playerId}>
                    <strong>{ep.player?.nama || `Pemain #${ep.playerId}`}</strong>
                    {ep.posisiUntukEvent && (
                      <span className="teks-lemah"> ({ep.posisiUntukEvent})</span>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </fieldset>
      )}

      {animasi && (
        <OverlayAcak
          key={animasi.nomor}
          tim={animasi.tim}
          nama={animasi.nama}
          hasil={animasi.hasil}
          beranimasi={animasi.beranimasi}
          colorMap={colorMap}
          acakKe={acakKe}
          onTutup={tutupOverlay}
          onSimpan={handleSave}
          onAcakUlang={handleRandomize}
          simpanDisabled={busy || previewKosong || kontrolTerkunci || previewKedaluwarsa}
          simpanTitle={previewKedaluwarsa ? PESAN_PRATINJAU_BASI : previewKosong ? "Belum ada pemain di tim" : undefined}
          acakDisabled={busy || kontrolTerkunci}
          saving={saving}
          error={error}
          konfirmasiTerbuka={showConfirm}
        />
      )}

      {showConfirm && (
        <div
          className="modal-overlay"
          onClick={() => {
            if (!saving) setShowConfirm(false);
          }}
        >
          <div className="modal modal-sempit" onClick={(e) => e.stopPropagation()}>
            <h3>Simpan hasil tim?</h3>
            {akanDitutup && (
              <p>
                Status event akan berubah menjadi <strong>Ditutup</strong>: pendaftaran ditutup dan member tidak
                bisa lagi mendaftar atau membatalkan.
              </p>
            )}
            {event?.status === "draft" && (
              <p>
                Event ini masih <strong>Draft</strong>. Setelah disimpan, event beserta timnya akan{" "}
                <strong>terlihat oleh semua member</strong>.
              </p>
            )}
            {saved.length > 0 && (
              <p>Hasil tim yang sudah tersimpan akan <strong>ditimpa</strong> dengan pratinjau ini.</p>
            )}
            {sudahDikonfirmasi && (
              <p className="login-error">
                Kehadiran event ini sudah dikonfirmasi. Mengubah tim tidak mengubah kehadiran atau poin.
              </p>
            )}
            <div className="modal-actions">
              <button type="button" onClick={() => setShowConfirm(false)} disabled={saving}>
                Batal
              </button>
              <button
                type="button"
                {...propMemuat(saving, "primary-action")}
                onClick={doSave}
                disabled={saving || previewKedaluwarsa || kontrolTerkunci}
              >
                {saving ? "Menyimpan..." : "Ya, simpan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default EventTeamsPage;
