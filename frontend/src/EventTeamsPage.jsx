import { useState, useEffect, useCallback, useRef } from "react";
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
  useIsAdmin,
} from "./api";
import {
  bacaAcakKe,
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
  teksBagikanTim,
} from "./drawingTimUx";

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
// Animasi acak: durasi minimal (walau API lebih cepat) dan selang pergantian nama.
const DURASI_ANIMASI_MS = 1500;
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

/** Pot efektif pemain di hasil drawing: pot event bila ada, selain itu skillPot master. */
const potPemain = (p) => p?.pot ?? p?.skillPot ?? null;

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
function TeamCard({ team, colorMap, showPot }) {
  const nomor = team.teamNumber ?? team.teamId;
  const warna = resolveColor(team.teamColor, colorMap);
  return (
    <div className="team-card" style={{ borderTop: `5px solid ${warna}` }}>
      <h3>
        Tim {nomor}
        <span className="badge">
          <span className="profile-color-dot" style={{ backgroundColor: warna }} />
          {team.teamColor || "-"}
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
                  <li key={p.id}>
                    {p.nama}
                    {showPot && potPemain(p) != null && (
                      <span className="teks-lemah teks-kecil"> (Pot {potPemain(p)})</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {jumlahPemain(team) === 0 && <p className="registration-muted">Belum ada pemain.</p>}
      </div>
    </div>
  );
}

/**
 * Overlay "Mengacak tim...": kartu tim berwarna jersey, nama peserta berganti cepat masuk ke
 * kartu acak. Satu setInterval saja, dibersihkan saat overlay hilang/halaman ditutup.
 * Hanya dipakai bila pengguna tidak meminta gerak dikurangi (prefers-reduced-motion).
 */
function AnimasiAcak({ tim, nama }) {
  const [isi, setIsi] = useState(() => tim.map(() => []));

  useEffect(() => {
    if (tim.length === 0 || nama.length === 0) return undefined;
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
  }, [tim, nama]);

  return (
    <div className="modal-overlay acak-overlay">
      <div className="acak-panel" role="status" aria-live="polite" aria-busy="true">
        <h3 className="acak-judul">Mengacak tim...</h3>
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

const alasanCadangan = (p) =>
  p.posisiUntukEvent ? `kuota posisi ${p.posisiUntukEvent} penuh` : "belum memilih posisi";

/**
 * Drawing dan hasil tim per event (F5a), route /events/:id/tim.
 * - Admin: atur jumlah tim + warna jersey per tim, atur pot pemain untuk event ini,
 *   acak (pratinjau, belum disimpan), lihat cadangan, simpan hasil.
 * - Member: hanya hasil tersimpan, read-only.
 */
function EventTeamsPage() {
  const { id } = useParams();
  const isAdmin = useIsAdmin();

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
  // Penjaga klik ganda: setState belum tentu sudah dirender saat klik kedua datang.
  const prosesRef = useRef(false);

  // Section Pot Pemain dilipat (diingat per perangkat di localStorage); default terbuka.
  const [potDilipat, setPotDilipat] = useState(() => bacaPotDilipat());
  // Overlay animasi acak: {tim:[{nomor, warna}], nama:[...]} selama mengacak, null bila tidak.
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

  useEffect(() => {
    if (!preview || !gulirKePratinjauRef.current) return;
    gulirKePratinjauRef.current = false;
    pratinjauRef.current?.scrollIntoView?.({ behavior: kurangiGerak() ? "auto" : "smooth", block: "start" });
  }, [preview]);

  /** Tunggu ms milidetik; selesai lebih cepat bila halaman ditutup. */
  const tunggu = (ms) =>
    new Promise((resolve) => {
      const t = setTimeout(() => {
        timerRef.current.delete(t);
        resolve();
      }, ms);
      timerRef.current.set(t, resolve);
    });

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
  const busy = loading || randomizing || saving || savingJumlahTim || savingPot || Boolean(animasi);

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

  const load = useCallback(async () => {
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
      setEvent(eventRes?.data || null);
      setSaved(teams);
      setJumlahPertandingan(jumlah);
      setPertandinganGagal(jumlah === null);
    } catch (err) {
      if (err.status === 404) setNotFound(true);
      else setLoadError(err.message);
    }
    setLoading(false);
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
        await ubahJumlahTimEvent(id, n);
        // Muat ulang event agar jumlah tim, kuota, dan peserta terbaru tampil.
        try {
          const eventRes = await apiJson(`/events/${id}`);
          if (eventRes?.data) setEvent(eventRes.data);
        } catch {
          setEvent((ev) => (ev ? { ...ev, jumlahTim: n } : ev));
        }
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
        setError(`Gagal menyimpan jumlah tim: ${err.message}`);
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
      if (potBelumDisimpan && !(await simpanPot())) return;
      // Pengaturan yang dipakai pratinjau ini: keadaan saat klik (pot yang berubah baru saja disimpan).
      const kunci = kunciSekarang;
      // Animasi hanya bila pengguna tidak meminta gerak dikurangi; minimal DURASI_ANIMASI_MS,
      // lebih lama bila API lebih lambat, dan langsung berhenti bila API gagal.
      const beranimasi = !kurangiGerak();
      setRandomizing(true);
      if (beranimasi) setAnimasi({ tim: timAnimasi, nama: namaAnimasi });
      const minimal = beranimasi ? tunggu(DURASI_ANIMASI_MS) : null;
      try {
        const hasil = await randomizeEventTeams(id, { warna });
        if (minimal) await minimal;
        if (!mountedRef.current) return;
        setAcakKe(naikkanAcakKe(id));
        gulirKePratinjauRef.current = true;
        setPreview(hasil);
        setKunciPreview(kunci);
        if (beranimasi) setMunculKe((n) => n + 1);
      } catch (err) {
        if (!mountedRef.current) return;
        setError(err.message);
      }
      setAnimasi(null);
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
          if (STATUS_DITUTUP_SAAT_SIMPAN.includes(statusSebelum)) {
            setEvent((ev) => (ev ? { ...ev, status: "closed" } : ev));
          }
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

  if (notFound || (!isAdmin && !event && !loadError)) {
    return (
      <div>
        {header}
        <div className="centered-message">
          <h2>{isAdmin ? "Event tidak ditemukan." : "Tim belum diumumkan"}</h2>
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

  // Peserta event yang tidak ada di hasil tersimpan (admin saja).
  const idTersimpan = new Set(
    saved.flatMap((team) =>
      posisiTim(team).flatMap((pos) =>
        (Array.isArray(team.players?.[pos]) ? team.players[pos] : []).map((p) => p.id)
      )
    )
  );
  const pesertaTanpaTim =
    isAdmin && football && saved.length > 0 && Array.isArray(event?.participants)
      ? event.participants.filter((ep) => !idTersimpan.has(ep.playerId ?? ep.player?.id))
      : [];

  return (
    <div>
      {header}
      <div className="page-header">
        <h2>Tim - {event?.judul}</h2>
      </div>

      {event && (
        <div className="badge-row">
          <span className={`badge badge-status-${event.status}`}>
            {STATUS_LABEL[event.status] || event.status}
          </span>
          {isAdmin && sudahDikonfirmasi && (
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

      {isAdmin && football && adaPertandingan && (
        <p className="form-hint">
          Event ini sudah punya {jumlahPertandingan} pertandingan, jadi tim tidak bisa diacak ulang atau disimpan
          ulang (nomor tim dipakai di jadwal dan statistik); pengaturan tim dan pot pemain juga dikunci. Untuk
          mengubah tim, hapus dulu semua pertandingan di
          halaman <Link to={`/events/${id}/pertandingan`}>Pertandingan</Link>.
        </p>
      )}
      {isAdmin && football && pertandinganTakDiketahui && (
        <div className="login-error">
          <p className="m-0">
            {memuatPertandingan ? PESAN_PERTANDINGAN_MEMUAT : PESAN_PERTANDINGAN_GAGAL} Pengaturan tim, pot pemain,
            acak, dan simpan dikunci sampai status pertandingan berhasil dimuat.
          </p>
          <button
            type="button"
            onClick={handleMuatUlangPertandingan}
            disabled={memuatPertandingan || loading}
            className="mt-2"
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

      {isAdmin && football && (
        <fieldset className="config-section">
          <legend>
            <h3>Pengaturan Tim</h3>
          </legend>
          <div className="team-settings-row">
            <div className="form-group team-settings-jumlah">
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
                  onClick={handleSimpanJumlahTim}
                  disabled={
                    busy ||
                    kontrolTerkunci ||
                    jumlahTimInput === null ||
                    Number(jumlahTimInput) === jumlahTim
                  }
                  title={alasanKunci}
                >
                  {savingJumlahTim ? "Menyimpan..." : "Simpan jumlah tim"}
                </button>
              </div>
              <span className="form-hint">
                {MIN_JUMLAH_TIM} sampai {MAX_JUMLAH_TIM} tim. Kuota peserta = formasi x jumlah tim, tidak boleh di
                bawah jumlah peserta terdaftar ({participants.length}).
              </span>
            </div>
          </div>

          <h4>Warna jersey per tim</h4>
          {warnaAktif === null ? (
            <p className="form-hint">
              Daftar warna jersey belum dimuat; warna akan diacak otomatis dari warna aktif.
            </p>
          ) : !warnaCukup ? (
            <p className="form-hint">
              Warna jersey aktif ({daftarWarna.length}) kurang dari jumlah tim ({jumlahTim}); warna akan dibagikan
              otomatis. Hubungi pengelola aplikasi untuk menambah warna jersey agar bisa memilih warna per tim.
            </p>
          ) : (
            <>
              <div className="team-color-grid">
                {warnaTim.map((w, i) => (
                  <label key={i} className="team-color-item">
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
                    >
                      {!w && <option value="">- pilih warna -</option>}
                      {daftarWarna.map((c) => (
                        <option key={c.nama} value={c.nama}>
                          {c.nama}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              {warnaDuplikat.size > 0 && (
                <p className="login-error">Setiap tim harus memiliki warna yang berbeda.</p>
              )}
              <span className="form-hint">
                Warna diberikan berurutan ke Tim 1 sampai Tim {jumlahTim}; pemain tetap diacak. Warna tidak disimpan
                di event, hanya dipakai saat "Acak".
              </span>
            </>
          )}
        </fieldset>
      )}

      {isAdmin && football && (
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
          <div id="pot-pemain-isi" hidden={potDilipat}>
            <p className="form-hint mt-0">
              Pot diisi dari peserta yang mendaftar. Ubah pot hanya untuk event ini; skill pot master pemain tidak
              berubah. "Ikut master" memakai skill pot master pemain.
            </p>
            {participants.length === 0 ? (
              <p className="registration-muted">Belum ada peserta terdaftar.</p>
            ) : (
              <>
                <div className="table-wrapper">
                  <table className="data-table pot-table">
                    <thead>
                      <tr>
                        <th>Nama</th>
                        <th>Posisi</th>
                        <th className="num">Pot master</th>
                        <th>Pot event</th>
                      </tr>
                    </thead>
                    {[...POSISI_LIST, null].map((pos) => {
                      const rows = participants
                        .filter((ep) =>
                          pos ? ep.posisiUntukEvent === pos : !POSISI_LIST.includes(ep.posisiUntukEvent)
                        )
                        .sort((a, b) => String(a.player?.nama || "").localeCompare(String(b.player?.nama || "")));
                      if (rows.length === 0) return null;
                      const kap = pos ? kapasitasPerTim(event?.formasi) : null;
                      const tempat = kap && jumlahTim ? kap[pos] * jumlahTim : null;
                      return (
                        <tbody key={pos || "tanpa-posisi"}>
                          <tr className="pot-group-row">
                            <td colSpan={4}>
                              {pos ? (
                                <>
                                  {POSISI_LABEL[pos]}: {rows.length}
                                  {tempat != null && ` / ${tempat} tempat`}
                                  {tempat != null && rows.length > tempat && " (kelebihan menjadi cadangan)"}
                                </>
                              ) : (
                                <>Tanpa posisi valid: {rows.length} (akan menjadi cadangan, tidak masuk tim)</>
                              )}
                            </td>
                          </tr>
                          {rows.map((ep) => {
                            const nilai = potEdits[ep.id] ?? potAwal(ep);
                            const berubah = nilai !== potAwal(ep);
                            const master = ep.player?.skillPot ?? null;
                            return (
                              <tr key={ep.id} className={berubah ? "pot-row-changed" : undefined}>
                                <td>{ep.player?.nama || `Pemain #${ep.playerId}`}</td>
                                <td>{ep.posisiUntukEvent || "-"}</td>
                                <td className="num">{master ?? "-"}</td>
                                <td>
                                  <select
                                    value={nilai}
                                    onChange={(e) => setPotEdits((prev) => ({ ...prev, [ep.id]: e.target.value }))}
                                    disabled={busy || kontrolTerkunci}
                                    title={alasanKunci}
                                    aria-label={`Pot event ${ep.player?.nama || ep.playerId}`}
                                  >
                                    <option value="">Ikut master ({master ?? "-"})</option>
                                    {POT_LIST.map((n) => (
                                      <option key={n} value={String(n)}>
                                        Pot {n}
                                      </option>
                                    ))}
                                  </select>
                                  {berubah && <span className="pot-changed-mark"> diubah</span>}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      );
                    })}
                  </table>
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
          <div className="pot-bar">
            <button
              type="button"
              className="pot-bar-simpan"
              onClick={handleSimpanPot}
              disabled={busy || kontrolTerkunci || !potBelumDisimpan}
              title={alasanKunci}
            >
              {savingPot && !randomizing
                ? "Menyimpan..."
                : `Simpan pot${potBelumDisimpan ? ` (${potPerubahan.length})` : ""}`}
            </button>
            <button
              type="button"
              className="primary-action pot-bar-acak"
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
          </div>
        </fieldset>
      )}

      {isAdmin && preview && (
        <fieldset className="config-section pratinjau-section" ref={pratinjauRef}>
          <legend>
            <h3>
              Pratinjau <span className="badge-warning">Belum disimpan</span>
            </h3>
          </legend>
          <div className="pratinjau-kepala">
            {acakKe > 0 && (
              <span className="badge acak-ke" aria-live="polite">
                Acak ke-{acakKe}
              </span>
            )}
            <button
              type="button"
              className="primary-action"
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
          </div>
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
              <TeamCard key={team.teamId} team={team} colorMap={colorMap} showPot />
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
                    <span className="teks-lemah">
                      {" "}
                      (Pot {potPemain(p) ?? "-"}) - {alasanCadangan(p)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </fieldset>
      )}

      {football && (
        <fieldset className="config-section">
          <legend>
            <h3>{isAdmin ? "Hasil tersimpan" : "Tim"}</h3>
          </legend>
          {isAdmin && (
            <div className="hasil-tersimpan-kepala">
              {saved.length > 0 && disimpanDari && (
                <span className="badge">Disimpan dari acak ke-{disimpanDari}</span>
              )}
              <span className="tombol-bagikan-wadah" title={saved.length === 0 ? PESAN_BELUM_ADA_HASIL : undefined}>
                <button
                  type="button"
                  onClick={handleBagikan}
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
          {isAdmin && bagikanInfo && (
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
                <TeamCard key={team.teamNumber} team={team} colorMap={colorMap} showPot={isAdmin} />
              ))}
            </div>
          ) : (
            <p className="registration-muted">
              {isAdmin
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

      {animasi && <AnimasiAcak tim={animasi.tim} nama={animasi.nama} />}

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
                className="primary-action"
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
