// Halaman Kelola Peserta (kelolaEvent: admin, EO) / Peserta (member) satu event: /events/:id/peserta.
// Kolom bayar tampil bila lihatPembayaran dan bisa diubah hanya bila ubahPembayaran (EO baca saja,
// keuangan bisa menandai bayar tanpa bisa menambah/menghapus/memindah peserta). Rencana 2026-12-27.
// Rencana docs/rencana/2026-12-25-halaman-kelola-peserta.md: halaman sendiri (bukan modal), tampilan
// ringkas, ganti posisi, dan daftar peserta urut per posisi.
import { useState, useEffect, useCallback, useRef } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import PilihPemainCari from "./PilihPemainCari";
import {
  apiJson,
  getDaftarTunggu,
  getEventQuota,
  getEventTeams,
  getLeaderboard,
  getUsers,
  hapusDaftarTunggu,
  jadikanPesertaDariDaftarTunggu,
  tambahDaftarTungguAdmin,
  ubahPembayaranPeserta,
  ubahPosisiPeserta,
  useBisa,
} from "./api";
import { KAP } from "./peran";
import { formatRupiah, htmPesertaDari, minPoinEvent, ringkasanHtm, teksHtmEvent } from "./format";
import { idPemainBelumTerverifikasi, kandidatPemain } from "./cariPemain";
import {
  LABEL_AKSI_TAMBAH,
  aksiTambahAdmin,
  entriPemain,
  jumlahAntre,
  labelDaftarTunggu,
  slotPenuh,
  urutkanDaftarTunggu,
} from "./daftarTunggu";
import {
  PESAN_TIM_TERSIMPAN,
  URUTAN_POSISI,
  catatanUntukInput,
  kelompokPeserta,
  opsiPosisiPeserta,
  perubahanHtmGantiPosisi,
} from "./pesertaEvent";
import { propMemuat } from "./sedangMemuat";

const MAKS_CATATAN = 200;
// Sama dengan validasi server (pembayaranService): tanpa karakter kontrol / format arah teks.
// eslint-disable-next-line no-control-regex
const KARAKTER_TERLARANG = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
// Catatan yang hanya berisi spasi/karakter tak terlihat dianggap kosong.
const TAK_TERLIHAT = /[\s\p{Cf}\u034f\u115f\u1160\u3164\uffa0]/gu;
const SURROGATE_TUNGGAL = /\p{Cs}/u;

const isFootball = (event) => (event?.jenis || "football") === "football";

/**
 * Tujuan tautan "Kembali": daftar event dengan filternya (dari location.state.kembaliKe),
 * selain itu /events.
 */
function tujuanKembali(state) {
  const ke = typeof state?.kembaliKe === "string" ? state.kembaliKe : "";
  return /^\/events(\?[^#]*)?$/.test(ke) ? ke : "/events";
}

function QuotaSummary({ quota }) {
  if (!quota) return null;
  const { kuota } = quota;
  if (kuota.perPosisi) {
    return (
      <span className="quota-grid">
        {URUTAN_POSISI.map((pos) => {
          const p = kuota.perPosisi[pos];
          if (!p) return null;
          const penuh = p.sisa !== null && p.sisa <= 0;
          return (
            <span key={pos} className={`quota-chip${penuh ? " quota-full" : ""}`}>
              {pos} {p.terisi}/{p.kuota ?? "?"}
            </span>
          );
        })}
      </span>
    );
  }
  return (
    <span className="quota-chip">
      {kuota.total === null
        ? `${kuota.terisi} peserta (tanpa batas)`
        : `${kuota.terisi}/${kuota.total} (sisa ${kuota.sisa})`}
    </span>
  );
}

/** Catatan: "\r\n" -> "\n" dan di-trim, sama seperti server. */
const normalisasiCatatan = (text) => {
  const t = String(text ?? "").replace(/\r\n/g, "\n").trim();
  return t.replace(TAK_TERLIHAT, "") === "" ? "" : t;
};

/** Validasi catatan sisi klien; "" bila valid. */
const validasiCatatan = (text) => {
  if (KARAKTER_TERLARANG.test(text) || SURROGATE_TUNGGAL.test(text)) {
    return "Catatan hanya boleh berisi teks biasa (tanpa tab atau karakter kontrol).";
  }
  if (Array.from(text).length > MAKS_CATATAN) return `Catatan maksimal ${MAKS_CATATAN} karakter.`;
  return "";
};

/**
 * Status bayar + catatan satu peserta, hanya-baca (lihatPembayaran tanpa ubahPembayaran, mis. EO).
 */
function PembayaranPesertaBaca({ participant }) {
  const nama = participant.player?.nama || "peserta";
  const sudahBayar = participant.sudahBayar === true;
  const catatan = catatanUntukInput(participant.catatan);
  return (
    <>
      <span className="kp-sel kp-bayar kp-bayar-baca" title={sudahBayar ? "Sudah bayar" : "Belum bayar"} role="cell">
        <input type="checkbox" checked={sudahBayar} readOnly disabled aria-label={`Sudah bayar: ${nama}`} />
        <span className="kp-label-hp">{sudahBayar ? "Sudah bayar" : "Belum bayar"}</span>
      </span>
      <span className="kp-sel kp-catatan kp-catatan-baca" role="cell">
        {catatan || <span className="teks-lemah">-</span>}
      </span>
    </>
  );
}

/**
 * Status bayar + catatan satu peserta (ubahPembayaran: admin, keuangan), sebagai sel baris tabel.
 * Checkbox langsung disimpan; catatan (input satu baris) disimpan saat Enter, blur, atau tombol
 * Simpan, hanya bila berubah.
 */
function PembayaranPeserta({ eventId, participant, onUpdated }) {
  const [sudahBayar, setSudahBayar] = useState(participant.sudahBayar === true);
  // Catatan lama bisa berisi baris baru (dulu textarea): tampil dengan pemisah " / ".
  const [catatan, setCatatan] = useState(() => catatanUntukInput(participant.catatan));
  const [savingBayar, setSavingBayar] = useState(false);
  const [savingCatatan, setSavingCatatan] = useState(false);
  const [error, setError] = useState("");
  // Ref: cegah klik ganda sebelum state "menyimpan" sempat dirender.
  const bayarBusy = useRef(false);
  const catatanBusy = useRef(false);

  const catatanTersimpan = catatanUntukInput(participant.catatan);
  const catatanBerubah = normalisasiCatatan(catatan) !== catatanTersimpan;
  const nama = participant.player?.nama || "peserta";

  const handleBayar = async (e) => {
    if (bayarBusy.current) return;
    const next = e.target.checked;
    const prev = sudahBayar;
    bayarBusy.current = true;
    setSavingBayar(true);
    setSudahBayar(next);
    setError("");
    try {
      const row = await ubahPembayaranPeserta(eventId, participant.id, { sudahBayar: next });
      if (row) {
        setSudahBayar(row.sudahBayar === true);
        onUpdated(row);
      }
    } catch (err) {
      setSudahBayar(prev);
      setError(`Gagal menyimpan status bayar: ${err.message}`);
    } finally {
      bayarBusy.current = false;
      setSavingBayar(false);
    }
  };

  const handleSimpanCatatan = async () => {
    if (catatanBusy.current || !catatanBerubah) return;
    const value = normalisasiCatatan(catatan);
    const invalid = validasiCatatan(value);
    if (invalid) {
      setError(invalid);
      return;
    }
    catatanBusy.current = true;
    setSavingCatatan(true);
    setError("");
    try {
      const row = await ubahPembayaranPeserta(eventId, participant.id, {
        catatan: value === "" ? null : value,
      });
      if (row) {
        setCatatan(catatanUntukInput(row.catatan));
        onUpdated(row);
      }
    } catch (err) {
      setError(`Gagal menyimpan catatan: ${err.message}`);
    } finally {
      catatanBusy.current = false;
      setSavingCatatan(false);
    }
  };

  return (
    <>
      <label className="kp-sel kp-bayar" title="Sudah bayar" role="cell">
        <input
          type="checkbox"
          checked={sudahBayar}
          onChange={handleBayar}
          disabled={savingBayar}
          aria-label={`Sudah bayar: ${nama}`}
        />
        <span className="kp-label-hp">{savingBayar ? "Menyimpan..." : "Bayar"}</span>
      </label>
      <div className="kp-sel kp-catatan" role="cell">
        <input
          type="text"
          value={catatan}
          placeholder="Catatan"
          maxLength={MAKS_CATATAN * 2}
          aria-label={`Catatan untuk ${nama}`}
          onChange={(e) => setCatatan(e.target.value)}
          onBlur={handleSimpanCatatan}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleSimpanCatatan();
            }
          }}
          disabled={savingCatatan}
        />
        {catatanBerubah && (
          <button type="button" {...propMemuat(savingCatatan, "tombol-kecil")} onClick={handleSimpanCatatan} disabled={savingCatatan}>
            {savingCatatan ? "..." : "Simpan"}
          </button>
        )}
      </div>
      {error && (
        <p className="login-error kp-galat-baris" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

/**
 * Ganti posisi satu peserta (admin): pilih di dropdown lalu tekan "Pindah". Tidak menyimpan di onChange,
 * karena panah atas/bawah pada select tertutup langsung memicu onChange (Chrome/Edge di Windows).
 */
function PosisiPeserta({ peserta, quota, disabled, judul, onPindah }) {
  const sekarang = peserta.posisiUntukEvent || "";
  const [pilihan, setPilihan] = useState(sekarang);
  const berubah = pilihan !== "" && pilihan !== sekarang;
  return (
    <span className="kp-sel kp-posisi" role="cell">
      <select
        value={pilihan}
        onChange={(e) => setPilihan(e.target.value)}
        disabled={disabled}
        title={judul}
        aria-label={`Posisi ${peserta.player?.nama || "peserta"}`}
      >
        {!URUTAN_POSISI.includes(sekarang) && <option value="">-</option>}
        {opsiPosisiPeserta(quota, sekarang).map((o) => (
          <option key={o.posisi} value={o.posisi} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
      {berubah && (
        <button type="button" className="tombol-kecil" onClick={() => onPindah(peserta, pilihan)} disabled={disabled}>
          Pindah
        </button>
      )}
    </span>
  );
}

function KelolaPesertaPage() {
  const { id } = useParams();
  const location = useLocation();
  const bisaKelolaEvent = useBisa(KAP.KELOLA_EVENT);
  const bisaLihatPembayaran = useBisa(KAP.LIHAT_PEMBAYARAN);
  const bisaUbahPembayaran = useBisa(KAP.UBAH_PEMBAYARAN);
  const bisaKelolaUser = useBisa(KAP.KELOLA_USER);
  const kembaliKe = tujuanKembali(location.state);

  const [event, setEvent] = useState(null);
  const [quota, setQuota] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [daftarTunggu, setDaftarTunggu] = useState([]);
  const [daftarTungguGalat, setDaftarTungguGalat] = useState("");
  const [timTersimpan, setTimTersimpan] = useState(false);
  const [availablePlayers, setAvailablePlayers] = useState([]);
  // Id pemain akun daftar mandiri yang belum diverifikasi (dari GET /users, admin); tidak ditawarkan.
  const [pemainBelumVerifikasi, setPemainBelumVerifikasi] = useState(() => new Set());
  // Poin pemain (leaderboard "semua") untuk peringatan minimum poin; null = belum/tidak dimuat.
  const [poinPemain, setPoinPemain] = useState(null);
  const [poinPemainGagal, setPoinPemainGagal] = useState(false);
  const [memuat, setMemuat] = useState(true);
  const [galatMuat, setGalatMuat] = useState("");
  const [tidakDitemukan, setTidakDitemukan] = useState(false);
  const [loading, setLoading] = useState(false);
  // Pesan hasil aksi: { teks, galat }.
  const [pesan, setPesan] = useState({ teks: "", galat: false });
  // Galat muat ulang setelah aksi; terpisah dari pesan hasil aksi.
  const [galatMuatUlang, setGalatMuatUlang] = useState("");
  const [participantFormData, setParticipantFormData] = useState({ playerId: "", posisiUntukEvent: "DEF" });
  const setPesanAksi = (teks, galat = false) => setPesan({ teks, galat });

  /** Ambil peserta, kuota, daftar tunggu (dan status tim untuk kelolaEvent, football); tidak mengubah state. */
  const ambilDataPeserta = useCallback(
    async (eventId, ev) => {
      const cekTim = bisaKelolaEvent && isFootball(ev);
      const [data, kuota, antre, tim] = await Promise.all([
        apiJson(`/events/${eventId}/participants`),
        getEventQuota(eventId),
        getDaftarTunggu(eventId).then(
          (list) => ({ list }),
          (err) => ({ galat: err.message })
        ),
        // Gagal cek tim: dropdown tetap aktif, server yang menolak bila tim sudah disimpan.
        cekTim ? getEventTeams(eventId).catch(() => null) : Promise.resolve([]),
      ]);
      return { peserta: data?.data || [], kuota, antre, tim };
    },
    [bisaKelolaEvent]
  );

  const terapkanDataPeserta = ({ peserta, kuota, antre, tim }) => {
    setParticipants(peserta);
    setQuota(kuota);
    setDaftarTunggu(antre.list || []);
    setDaftarTungguGalat(antre.galat ? `Gagal memuat daftar tunggu. ${antre.galat}` : "");
    setTimTersimpan(Array.isArray(tim) && tim.length > 0);
  };

  // Hanya respons permintaan poin terakhir yang dipakai.
  const poinPemainRef = useRef(0);
  const muatPoinPemain = useCallback(
    async (ev) => {
      const nomor = ++poinPemainRef.current;
      setPoinPemain(null);
      setPoinPemainGagal(false);
      if (!bisaKelolaEvent || !minPoinEvent(ev)) return;
      try {
        const res = await getLeaderboard("semua");
        if (nomor !== poinPemainRef.current) return;
        const peta = new Map();
        for (const row of Array.isArray(res?.peringkat) ? res.peringkat : []) {
          peta.set(row.playerId, Number(row.totalPoin) || 0);
        }
        setPoinPemain(peta);
      } catch (err) {
        if (nomor !== poinPemainRef.current) return;
        console.error("Gagal memuat poin pemain:", err);
        setPoinPemainGagal(true);
      }
    },
    [bisaKelolaEvent]
  );

  const muatPemain = useCallback(async () => {
    try {
      const data = await apiJson("/players?isActive=true");
      setAvailablePlayers(data?.data || []);
    } catch (err) {
      console.error("Failed to fetch players:", err);
    }
    // Status verifikasi diambil dari daftar user (GET /users hanya kelolaUser). Tanpa akses/gagal ->
    // tanpa saringan ini (GET /players untuk EO sudah tanpa pemain Unverified; server tetap menolak).
    if (!bisaKelolaUser) return;
    try {
      setPemainBelumVerifikasi(idPemainBelumTerverifikasi(await getUsers()));
    } catch (err) {
      console.error("Gagal memuat status verifikasi akun:", err);
    }
  }, [bisaKelolaUser]);

  useEffect(() => {
    let batal = false;
    (async () => {
      setMemuat(true);
      setGalatMuat("");
      setTidakDitemukan(false);
      try {
        const res = await apiJson(`/events/${id}`);
        const ev = res?.data || null;
        const data = await ambilDataPeserta(id, ev);
        if (batal) return;
        // Event dipasang setelah semua data berhasil: galat muat tidak tampil sebagai "Belum ada peserta".
        terapkanDataPeserta(data);
        setEvent(ev);
        // Tidak ditunggu: peringatan poin hanya informasi tambahan.
        muatPoinPemain(ev);
      } catch (err) {
        if (batal) return;
        if (err.status === 404) setTidakDitemukan(true);
        else setGalatMuat(err.message);
      }
      if (!batal) setMemuat(false);
    })();
    return () => {
      batal = true;
    };
  }, [id, ambilDataPeserta, muatPoinPemain]);

  useEffect(() => {
    if (bisaKelolaEvent) muatPemain();
  }, [bisaKelolaEvent, muatPemain]);

  /** Muat ulang isi halaman; galat dilaporkan terpisah (galatMuatUlang) tanpa menimpa pesan aksi. */
  const muatUlang = async () => {
    setGalatMuatUlang("");
    try {
      terapkanDataPeserta(await ambilDataPeserta(event.id, event));
    } catch (err) {
      setGalatMuatUlang(`Gagal memuat ulang data peserta. ${err.message}`);
    }
  };

  const handleAddParticipant = async (e) => {
    e.preventDefault();
    if (!participantFormData.playerId) {
      setPesanAksi("Gagal: Pilih pemain terlebih dahulu.", true);
      return;
    }
    const football = isFootball(event);
    const posisi = football ? participantFormData.posisiUntukEvent : undefined;
    const antre = entriPemain(daftarTunggu, participantFormData.playerId);
    const aksi = aksiTambahAdmin({ quota, football, posisi, antre });
    if (aksi === "sudah-antre") {
      setPesanAksi("Gagal: Pemain ini sudah ada di daftar tunggu.", true);
      return;
    }
    setLoading(true);
    setPesanAksi("");
    try {
      if (aksi === "tunggu") {
        await tambahDaftarTungguAdmin(event.id, participantFormData.playerId, posisi);
        setPesanAksi("Pemain dimasukkan ke daftar tunggu.");
      } else if (aksi === "jadikan") {
        // Pemain sudah antre di posisi yang sama: jadikan peserta dari antreannya.
        await jadikanPesertaDariDaftarTunggu(event.id, antre.id);
        setPesanAksi("Peserta ditambahkan dari daftar tunggu.");
      } else {
        const body = { playerId: Number(participantFormData.playerId) };
        if (football) body.posisiUntukEvent = posisi;
        await apiJson(`/events/${event.id}/participants`, { method: "POST", body });
        setPesanAksi("Peserta ditambahkan.");
      }
      setParticipantFormData((f) => ({ ...f, playerId: "" }));
    } catch (err) {
      setPesanAksi(`Gagal: ${err.message}`, true);
    }
    await muatUlang();
    setLoading(false);
  };

  const handleGantiPosisi = async (p, posisiBaru) => {
    if (!posisiBaru || posisiBaru === p.posisiUntukEvent) return;
    const nama = p.player?.nama || "Peserta";
    const htm = perubahanHtmGantiPosisi(p, posisiBaru, event);
    if (
      htm &&
      !confirm(
        `${nama} sudah bayar. HTM berubah dari ${formatRupiah(htm.lama)} ke ${formatRupiah(htm.baru)}. Lanjut?`
      )
    ) {
      return;
    }
    setLoading(true);
    setPesanAksi("");
    try {
      await ubahPosisiPeserta(event.id, p.id, posisiBaru);
      setPesanAksi(`${nama} dipindah dari ${p.posisiUntukEvent || "-"} ke ${posisiBaru}.`);
    } catch (err) {
      setPesanAksi(`Gagal: ${err.message}`, true);
    }
    // Slot posisi lama bisa membuat orang pertama di daftar tunggu naik: muat ulang semuanya.
    await muatUlang();
    setLoading(false);
  };

  const handleJadikanPeserta = async (entri) => {
    setLoading(true);
    setPesanAksi("");
    try {
      await jadikanPesertaDariDaftarTunggu(event.id, entri.id);
      setPesanAksi(`${entri.player?.nama || "Pemain"} dijadikan peserta.`);
    } catch (err) {
      setPesanAksi(`Gagal: ${err.message}`, true);
    }
    await muatUlang();
    setLoading(false);
  };

  const handleHapusDaftarTunggu = async (entri) => {
    if (!confirm(`Hapus ${entri.player?.nama || "pemain ini"} dari daftar tunggu?`)) return;
    setLoading(true);
    setPesanAksi("");
    try {
      await hapusDaftarTunggu(event.id, entri.id);
      setPesanAksi("Dihapus dari daftar tunggu.");
    } catch (err) {
      setPesanAksi(`Gagal: ${err.message}`, true);
    }
    await muatUlang();
    setLoading(false);
  };

  const handleRemoveParticipant = async (participant) => {
    const pesanKonfirmasi = participant.sudahBayar
      ? "Peserta ini sudah bayar. Hapus tetap? Urus pengembalian dana secara manual."
      : "Hapus peserta ini?";
    if (!confirm(pesanKonfirmasi)) return;
    setLoading(true);
    setPesanAksi("");
    try {
      await apiJson(`/events/${event.id}/participants/${participant.id}`, { method: "DELETE" });
      setPesanAksi(`${participant.player?.nama || "Peserta"} dihapus.`);
    } catch (err) {
      setPesanAksi(`Gagal: ${err.message}`, true);
    }
    // Slot terbuka bisa membuat orang pertama di daftar tunggu naik: muat ulang semuanya.
    await muatUlang();
    setLoading(false);
  };

  /** Gabungkan baris peserta terbaru dari endpoint pembayaran (player lama dipertahankan bila tidak ada). */
  const handleParticipantUpdated = (row) => {
    setParticipants((list) =>
      list.map((p) => (p.id === row.id ? { ...p, ...row, player: row.player || p.player } : p))
    );
  };

  const navigasi = (
    <p className="match-nav mt-0">
      <Link to={kembaliKe}>&larr; Kembali ke daftar event</Link>
      <Link to={`/events/${id}`}>Ringkasan event</Link>
    </p>
  );

  if (memuat) {
    return (
      <div>
        {navigasi}
        <p className="pesan-kosong">Memuat peserta...</p>
      </div>
    );
  }
  if (tidakDitemukan || galatMuat || !event) {
    return (
      <div>
        {navigasi}
        <p className="pesan-kosong">{galatMuat ? `Gagal memuat peserta. ${galatMuat}` : "Event tidak ditemukan."}</p>
      </div>
    );
  }

  const football = isFootball(event);
  // Ringkasan pembayaran (lihatPembayaran): dihitung dari status yang sudah tersimpan.
  const jumlahSudahBayar = participants.filter((p) => p.sudahBayar === true).length;
  // HTM per peserta (htmPeserta dari server, sesuai posisi pendaftaran), lihat format.js.
  const { terkumpul, belumTerkumpul, adaHtm } = ringkasanHtm(participants, event);
  // Minimum poin event (admin boleh menambah pemain di bawahnya, hanya diberi peringatan).
  const minPoinTerpilih = minPoinEvent(event);
  const poinKurangDari = (playerId) => {
    if (!minPoinTerpilih || !poinPemain) return null;
    const poin = poinPemain.get(Number(playerId)) ?? 0;
    return poin < minPoinTerpilih ? poin : null;
  };
  const poinKurangTerpilih = participantFormData.playerId ? poinKurangDari(participantFormData.playerId) : null;
  const sisaPosisi = (pos) => quota?.kuota?.perPosisi?.[pos]?.sisa;
  // Kotak cari pemain: aktif, terverifikasi, bukan peserta; pemain di daftar tunggu diberi label.
  const kandidat = kandidatPemain(availablePlayers, {
    peserta: participants,
    daftarTunggu,
    belumTerverifikasi: pemainBelumVerifikasi,
  });
  const antrePemainTerpilih = entriPemain(daftarTunggu, participantFormData.playerId);
  const aksiTambah = aksiTambahAdmin({
    quota,
    football,
    posisi: participantFormData.posisiUntukEvent,
    antre: antrePemainTerpilih,
  });
  const daftarTungguUrut = urutkanDaftarTunggu(daftarTunggu);
  const kelompok = kelompokPeserta(participants, football);
  // Tata letak lebar (kolom HTM/Bayar/Catatan/Aksi) untuk staf yang mengelola atau melihat pembayaran.
  const tataLetakStaf = bisaKelolaEvent || bisaLihatPembayaran;
  const kelasTabel = `kp-tabel ${tataLetakStaf ? "kp-admin" : "kp-member"}${football ? "" : " kp-tanpa-posisi"}`;
  const judulHalaman = bisaKelolaEvent ? "Kelola Peserta" : bisaUbahPembayaran ? "Status Bayar Peserta" : "Peserta";

  return (
    <div className="kelola-peserta">
      {navigasi}
      <h2 className="kp-judul">
        {judulHalaman} <span className="teks-lemah">· {event.judul}</span>
      </h2>

      {bisaKelolaEvent && (
        <form onSubmit={handleAddParticipant} className="kp-tambah">
          <div className="kp-tambah-baris">
            <div className="form-group kp-isian-pemain">
              <PilihPemainCari
                label="Tambah pemain"
                kandidat={kandidat}
                value={participantFormData.playerId}
                onChange={(playerId) => setParticipantFormData((f) => ({ ...f, playerId }))}
                catatanPemain={(player) => {
                  const kurang = poinKurangDari(player.id);
                  return kurang !== null ? `di bawah minimum poin (${kurang} poin)` : "";
                }}
              />
            </div>
            {football && (
              <div className="form-group kp-isian-posisi">
                <label htmlFor="kp-posisi-tambah">Posisi</label>
                <select
                  id="kp-posisi-tambah"
                  value={participantFormData.posisiUntukEvent}
                  onChange={(e) => setParticipantFormData({ ...participantFormData, posisiUntukEvent: e.target.value })}
                >
                  {URUTAN_POSISI.map((pos) => {
                    const sisa = sisaPosisi(pos);
                    return (
                      <option key={pos} value={pos}>
                        {pos}
                        {sisa === null || sisa === undefined
                          ? ""
                          : sisa > 0
                            ? ` (sisa ${sisa})`
                            : ` (penuh, antre ${jumlahAntre(quota, pos)})`}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}
            <button type="submit" className="primary-action" disabled={loading || aksiTambah === "sudah-antre"}>
              {LABEL_AKSI_TAMBAH[aksiTambah]}
            </button>
          </div>
          {aksiTambah === "tunggu" && (
            <small className="form-hint kp-hint">
              {football ? `Posisi ${participantFormData.posisiUntukEvent}` : "Kuota event"} penuh: pemain masuk daftar
              tunggu dan naik otomatis bila ada slot.
            </small>
          )}
          {aksiTambah === "sudah-antre" && (
            <small className="form-hint kp-hint">
              Pemain ini sudah di daftar tunggu ({labelDaftarTunggu(antrePemainTerpilih.urutan)}).
            </small>
          )}
          {minPoinTerpilih && (
            <small className="form-hint kp-hint">
              Min. poin {minPoinTerpilih}; admin tetap boleh menambah pemain di bawahnya.
              {poinPemainGagal && " Poin pemain gagal dimuat, peringatan tidak ditampilkan."}
            </small>
          )}
          {poinKurangTerpilih !== null && (
            <p className="teks-peringatan kp-hint" role="status">
              Pemain ini di bawah minimum poin ({poinKurangTerpilih} poin, minimal {minPoinTerpilih}).
            </p>
          )}
        </form>
      )}

      {pesan.teks && (
        <p className={pesan.galat ? "pesan-status pesan-galat" : "pesan-status"} role="status">
          {pesan.teks}
        </p>
      )}
      {galatMuatUlang && (
        <p className="pesan-status pesan-galat" role="alert">
          {galatMuatUlang}
        </p>
      )}

      <div className="kp-ringkasan">
        <span>
          <strong>{football ? "Kuota" : "Kuota peserta"}</strong> <QuotaSummary quota={quota} />
        </span>
        <span>
          <strong>HTM</strong> {teksHtmEvent(event)}
        </span>
        {bisaLihatPembayaran && (
          <span>
            <strong>Bayar</strong> {jumlahSudahBayar}/{participants.length}
          </span>
        )}
        {bisaLihatPembayaran && adaHtm && (
          <span>
            <strong>Terkumpul (perkiraan)</strong> {formatRupiah(terkumpul)}
          </span>
        )}
        {bisaLihatPembayaran && adaHtm && (
          <span>
            <strong>Belum terkumpul</strong> {formatRupiah(belumTerkumpul)}
          </span>
        )}
      </div>
      {bisaKelolaEvent && football && timTersimpan && <p className="form-hint kp-hint">{PESAN_TIM_TERSIMPAN}</p>}

      <h3 className="kp-subjudul">Peserta ({participants.length})</h3>
      {participants.length === 0 ? (
        <p className="pesan-kosong">{bisaKelolaEvent ? "Belum ada peserta. Tambahkan pemain di atas." : "Belum ada peserta."}</p>
      ) : (
        <div className={kelasTabel} role="table" aria-label="Daftar peserta">
          <div className="kp-baris kp-kepala" role="row">
            <span role="columnheader">Nama</span>
            {football && <span role="columnheader">Posisi</span>}
            <span role="columnheader">Pot</span>
            {bisaLihatPembayaran && <span role="columnheader">HTM</span>}
            {bisaLihatPembayaran && <span role="columnheader">Bayar</span>}
            {bisaLihatPembayaran && <span role="columnheader">Catatan</span>}
            {bisaKelolaEvent && <span role="columnheader" className="kp-sr">Aksi</span>}
          </div>
          {kelompok.map((grup) => (
            <div key={grup.posisi ?? "lain"} role="rowgroup">
              {football && (
                <div className="kp-grup" role="row">
                  <span role="rowheader">
                    {grup.posisi ?? "Tanpa posisi"} ({grup.items.length})
                  </span>
                </div>
              )}
              {grup.items.map((p) => (
                <div key={p.id} className="kp-baris" role="row">
                  <span className="kp-sel kp-nama" role="cell">
                    <strong>{p.player.nama}</strong>
                    {p.didaftarkanOleh === "self" && <span className="badge-warning kp-badge">daftar sendiri</span>}
                    {p.dariDaftarTunggu === true && (
                      <span className="badge-warning badge-daftar-tunggu kp-badge">naik dari daftar tunggu</span>
                    )}
                  </span>
                  {football &&
                    (bisaKelolaEvent ? (
                      <PosisiPeserta
                        // Remount saat posisi tersimpan berubah, agar pilihan kembali ke nilai server.
                        key={`${p.id}-${p.posisiUntukEvent ?? ""}`}
                        peserta={p}
                        quota={quota}
                        disabled={loading || timTersimpan}
                        judul={timTersimpan ? PESAN_TIM_TERSIMPAN : "Ganti posisi"}
                        onPindah={handleGantiPosisi}
                      />
                    ) : (
                      <span className="kp-sel kp-posisi" role="cell">
                        {p.posisiUntukEvent || "-"}
                      </span>
                    ))}
                  <span className="kp-sel kp-pot" role="cell">
                    <span className="kp-label-hp">Pot </span>
                    {p.player.skillPot}
                  </span>
                  {bisaLihatPembayaran && (
                    <span className="kp-sel kp-htm" role="cell">
                      {formatRupiah(htmPesertaDari(p, event))}
                    </span>
                  )}
                  {bisaLihatPembayaran &&
                    (bisaUbahPembayaran ? (
                      <PembayaranPeserta
                        // Remount saat data server berubah (muat ulang/tab lain), agar
                        // checkbox dan catatan tidak menampilkan nilai lama.
                        key={`${p.id}-${p.sudahBayar === true}-${p.catatan ?? ""}`}
                        eventId={event.id}
                        participant={p}
                        onUpdated={handleParticipantUpdated}
                      />
                    ) : (
                      <PembayaranPesertaBaca participant={p} />
                    ))}
                  {bisaKelolaEvent && (
                    <span className="kp-sel kp-aksi" role="cell">
                      <button
                        type="button"
                        onClick={() => handleRemoveParticipant(p)}
                        className="tombol-bahaya tombol-kecil"
                        disabled={loading}
                      >
                        Hapus
                      </button>
                    </span>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      <div className="daftar-tunggu-bagian">
        <h3 className="kp-subjudul">Daftar tunggu ({daftarTungguUrut.length})</h3>
        {daftarTungguGalat && <p className="login-error">{daftarTungguGalat}</p>}
        {!daftarTungguGalat && daftarTungguUrut.length === 0 && (
          <p className="registration-muted">Belum ada yang menunggu.</p>
        )}
        {daftarTungguUrut.length > 0 && (
          <ol className="daftar-tunggu-list kp-antre">
            {daftarTungguUrut.map((e) => (
              <li key={e.id} className="kp-antre-baris">
                <span className="kp-nama">
                  <span className="daftar-tunggu-urutan">#{e.urutan}</span> <strong>{e.player?.nama || "-"}</strong>
                  {e.posisi && <span className="teks-lemah peserta-info">{e.posisi}</span>}
                  {e.didaftarkanOleh === "self" && <span className="badge-warning kp-badge">daftar sendiri</span>}
                </span>
                {bisaKelolaEvent && (
                  <div className="daftar-tunggu-aksi">
                    <button
                      type="button"
                      className="tombol-kecil"
                      onClick={() => handleJadikanPeserta(e)}
                      disabled={loading || slotPenuh(quota, football ? e.posisi : undefined)}
                    >
                      Jadikan peserta
                    </button>
                    <button
                      type="button"
                      className="tombol-bahaya tombol-kecil"
                      onClick={() => handleHapusDaftarTunggu(e)}
                      disabled={loading}
                    >
                      Hapus
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

export default KelolaPesertaPage;
