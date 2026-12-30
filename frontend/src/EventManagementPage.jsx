import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import AttendancePanel from "./AttendancePanel";
import BayarBadge from "./BayarBadge";
import { IkonAksi } from "./ikonAksi";
import {
  LABEL_STATUS_EVENT,
  alasanTutupKartu,
  bolehAksiKeuangan,
  bolehTandaiSelesai,
  eventUntukFormulir,
  gabungEventTersimpan,
  galatEventBerubah,
  kartuHanyaLihat,
  pilihanUbahStatus,
  statusAwalUbahStatus,
  statusUntukDisimpan,
  teksKonfirmasiSelesai,
} from "./aksiEvent";

import {
  apiJson,
  cancelEventRegistration,
  cariEvent,
  getEventDetail,
  getEventQuota,
  keluarDaftarTunggu,
  masukDaftarTunggu,
  registerForEvent,
  translateError,
  useBisa,
  useCurrentUser,
} from "./api";
import { KAP } from "./peran";
import {
  MAX_HTM,
  MAX_MIN_POIN,
  formatRupiah,
  htmBerlaku,
  htmGkBerbeda,
  minPoinEvent,
  parseHtmInput,
  parseMinPoinInput,
  teksHtmEvent,
} from "./format";
import { ALASAN_BELUM_TERVERIFIKASI, PESAN_BELUM_TERVERIFIKASI, belumTerverifikasi } from "./statusAkun";
import {
  jumlahAntre,
  posisiBerkuota,
  slotPenuh,
  teksDaftarTungguSaya,
} from "./daftarTunggu";
import { propMemuat } from "./sedangMemuat";

const JENIS_OPTIONS = [
  { value: "football", label: "Fun football" },
  { value: "non_football", label: "Non-football" },
];

const STATUS_OPTIONS = [
  { value: "draft", label: "Draft" },
  { value: "open", label: "Dibuka" },
  { value: "closed", label: "Ditutup" },
  { value: "completed", label: "Selesai" },
];

const POSISI_LIST = ["GK", "DEF", "MID", "FW"];
const DEFAULT_FORMASI = "4-4-2";
// Batas sama dengan validasi server.
const MAX_NILAI_POIN = 100000;
const MAX_KUOTA = 10000;
const MIN_JUMLAH_TIM = 2;
const MAX_JUMLAH_TIM = 10;
const DEFAULT_JUMLAH_TIM = 2;
const jenisLabel = (jenis) =>
  JENIS_OPTIONS.find((o) => o.value === (jenis || "football"))?.label || jenis;
const statusLabel = (status) => STATUS_OPTIONS.find((o) => o.value === status)?.label || status || "-";
const isFootball = (event) => (event?.jenis || "football") === "football";
// Kehadiran (F4) hanya bisa dicatat untuk event berstatus closed/completed.
const STATUS_KEHADIRAN = ["closed", "completed"];
// Jadwal pertandingan (F5b) hanya untuk event berstatus closed/completed yang timnya sudah disimpan.
const STATUS_JADWAL = ["closed", "completed"];
const kehadiranDikonfirmasi = (event) => Boolean(event?.kehadiranDikonfirmasiPada);
// Hasil tim tersimpan (F5a). Bila _count.assignments tidak ada, anggap ada untuk event non-draft.
const punyaTim = (event) => {
  const n = event?._count?.assignments;
  return typeof n === "number" ? n > 0 : event?.status !== "draft";
};

/** Date/ISO -> nilai input datetime-local (waktu lokal browser). */
const toLocalInput = (value) => {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

/** Nilai datetime-local (waktu lokal) -> ISO string, atau null bila kosong. */
const localInputToIso = (value) => (value ? new Date(value).toISOString() : null);

/** Tanggal + jam dalam WIB (sama dengan pencarian tanggal di server). */
const formatDateTime = (dateString) => {
  const d = new Date(dateString);
  if (!dateString || Number.isNaN(d.getTime())) return "-";
  return `${d.toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })} WIB`;
};

/** Ringkasan kuota dari data event di daftar (tanpa request tambahan). */
const kuotaRingkas = (event) => {
  const terisi = event._count?.participants || 0;
  if (isFootball(event)) {
    const perTim =
      (event.jumlahGk || 0) + (event.jumlahDef || 0) + (event.jumlahMid || 0) + (event.jumlahFw || 0);
    const total = event.jumlahTim && perTim ? perTim * event.jumlahTim : null;
    return total ? `${terisi}/${total}` : `${terisi}`;
  }
  return event.kuota ? `${terisi}/${event.kuota}` : `${terisi} (tanpa batas)`;
};

/**
 * Formulir buat/edit event. onSaved(event) menerima event dari respons server. Bila simpan ditolak karena
 * event sudah berubah, isian tetap dan tombol "Muat data terbaru" tampil: onDimuatUlang(event) memasang
 * ulang formulir dengan data terbaru, onKembali(teks) kembali ke daftar tanpa menyimpan.
 */
function EventFormPage({ editingEvent, pesanAwal = "", onSaved, onCancel, onDimuatUlang, onKembali }) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  // Pesan status: { teks, galat } (bukan menebak dari awalan "Gagal").
  const [pesan, setPesan] = useState({ teks: pesanAwal, galat: false });
  const setMessage = (teks, galat = false) => setPesan({ teks, galat });
  // Sekali event diketahui berubah, formulir ini tetap usang sampai dimuat ulang.
  const [eventBerubah, setEventBerubah] = useState(false);
  const [memuatTerbaru, setMemuatTerbaru] = useState(false);
  // Tombol mana yang menyimpan (hanya untuk spinner): true = "Simpan & Drawing tim".
  const [keDrawing, setKeDrawing] = useState(false);
  // Hasil simpan dan "Muat data terbaru" diabaikan bila formulir sudah ditutup sebelum respons datang.
  const terpasangRef = useRef(true);
  useEffect(() => {
    terpasangRef.current = true;
    return () => {
      terpasangRef.current = false;
    };
  }, []);

  const [eventData, setEventData] = useState({
    judul: editingEvent?.judul || "",
    tglEvent: editingEvent ? toLocalInput(editingEvent.tglEvent) : toLocalInput(new Date()),
    notes: editingEvent?.notes || "",
    jenis: editingEvent?.jenis || "football",
    jenisKegiatan: editingEvent?.jenisKegiatan || "",
    nilaiPoin: editingEvent?.nilaiPoin ?? 0,
    kuota: editingEvent?.kuota ?? "",
    status: editingEvent?.status || "draft",
    batasDaftar: toLocalInput(editingEvent?.batasDaftar),
    formasi: editingEvent?.formasi || DEFAULT_FORMASI,
    jumlahTim: editingEvent?.jumlahTim ?? DEFAULT_JUMLAH_TIM,
    htm: editingEvent?.htm ?? "",
    // HTM kiper (fun football): kosong = sama dengan HTM pemain, 0 = gratis.
    htmGk: editingEvent?.htmGk ?? "",
    // Minimum poin untuk mendaftar: kosong/0 = tanpa syarat.
    minPoin: editingEvent?.minPoin ?? "",
  });
  const football = eventData.jenis === "football";
  // HTM GK yang diketik sebelum beralih ke non-football (dipulihkan saat kembali ke football).
  const htmGkSementara = useRef(eventData.htmGk);
  // Jenis tidak bisa diubah setelah event punya peserta (server menolak 409).
  const jenisLocked = Boolean(editingEvent && (editingEvent._count?.participants || 0) > 0);
  // Setelah kehadiran dikonfirmasi, status tidak bisa kembali ke draft/open (server 409).
  const statusLocked = kehadiranDikonfirmasi(editingEvent);
  // Selesai tidak bisa dipilih di formulir; jalannya ikon "Tandai selesai" di kartu, yang memberi peringatan
  // (rencana 2026-12-30-perbaikan-event-selesai, M5). Bila formulir tetap terbuka untuk event Selesai, status
  // dikunci di Selesai dan tidak dikirim (statusUntukDisimpan).
  const statusSelesai = kartuHanyaLihat(editingEvent);
  const opsiStatus = STATUS_OPTIONS.filter((o) => (o.value === "completed") === statusSelesai);
  // Setelah kehadiran dikonfirmasi, tanggal event juga dikunci (server 409).
  const tglLocked = kehadiranDikonfirmasi(editingEvent);
  const nilaiPoinAwal = editingEvent?.nilaiPoin ?? 0;
  // Mengubah nilai poin setelah konfirmasi menyesuaikan poin semua peserta yang hadir.
  const poinAkanDisesuaikan =
    kehadiranDikonfirmasi(editingEvent) &&
    eventData.nilaiPoin !== "" &&
    Number(eventData.nilaiPoin) !== Number(nilaiPoinAwal);

  const [formations, setFormations] = useState([]);

  useEffect(() => {
    apiJson("/config/formations")
      .then((res) => setFormations(Array.isArray(res?.data) ? res.data : []))
      .catch(() => setFormations([]));
  }, []);

  /** Validasi sisi klien; mengembalikan pesan error atau "" bila valid. */
  const validateForm = () => {
    if (!eventData.judul.trim()) return "Judul event wajib diisi.";
    if (!eventData.tglEvent) return "Tanggal event wajib diisi.";
    const poin = Number(eventData.nilaiPoin);
    if (eventData.nilaiPoin === "" || !Number.isInteger(poin) || poin < 0 || poin > MAX_NILAI_POIN) {
      return `Nilai poin harus bilangan bulat 0 sampai ${MAX_NILAI_POIN}.`;
    }
    const htm = parseHtmInput(eventData.htm);
    if (htm.error) return htm.error;
    if (football) {
      const htmGk = parseHtmInput(eventData.htmGk);
      if (htmGk.error) return `HTM GK: ${htmGk.error}`;
    }
    const minPoin = parseMinPoinInput(eventData.minPoin);
    if (minPoin.error) return minPoin.error;
    if (eventData.batasDaftar) {
      const batas = new Date(eventData.batasDaftar).getTime();
      const tgl = new Date(eventData.tglEvent).getTime();
      if (Number.isNaN(batas)) return "Batas daftar tidak valid.";
      if (!Number.isNaN(tgl) && batas > tgl) {
        return "Batas daftar harus sebelum atau sama dengan tanggal event.";
      }
    }
    if (football) {
      if (!eventData.formasi) return "Formasi wajib dipilih.";
      const jumlahTim = Number(eventData.jumlahTim);
      if (
        eventData.jumlahTim === "" ||
        !Number.isInteger(jumlahTim) ||
        jumlahTim < MIN_JUMLAH_TIM ||
        jumlahTim > MAX_JUMLAH_TIM
      ) {
        return `Jumlah tim wajib diisi, bilangan bulat ${MIN_JUMLAH_TIM} sampai ${MAX_JUMLAH_TIM}.`;
      }
    } else {
      if (!eventData.jenisKegiatan.trim()) return "Jenis kegiatan wajib diisi untuk event non-football.";
      if (eventData.kuota !== "" && eventData.kuota !== null) {
        const kuota = Number(eventData.kuota);
        if (!Number.isInteger(kuota) || kuota < 1 || kuota > MAX_KUOTA) {
          return `Kuota harus bilangan bulat 1 sampai ${MAX_KUOTA} (kosongkan bila tanpa batas).`;
        }
      }
    }
    return "";
  };

  const buildEventPayload = () => {
    const payload = {
      judul: eventData.judul,
      notes: eventData.notes,
      jenis: eventData.jenis,
      nilaiPoin: Number(eventData.nilaiPoin),
      // Saat edit, status hanya dikirim bila diubah di formulir ini.
      ...statusUntukDisimpan(editingEvent, eventData.status),
      batasDaftar: localInputToIso(eventData.batasDaftar),
      // Kosong = null (belum ditentukan), 0 = gratis.
      htm: parseHtmInput(eventData.htm).value ?? null,
      // Kosong/0 = tanpa syarat poin.
      minPoin: parseMinPoinInput(eventData.minPoin).value ?? null,
      // HTM GK hanya untuk fun football; non-football selalu null (server menolak nilai lain).
      htmGk: football ? parseHtmInput(eventData.htmGk).value ?? null : null,
    };
    // Tanggal terkunci tidak dikirim, agar pembulatan detik tidak dianggap perubahan.
    if (!tglLocked) payload.tglEvent = localInputToIso(eventData.tglEvent);
    if (football) {
      payload.jumlahTim = Number(eventData.jumlahTim);
      payload.formasi = eventData.formasi;
    } else {
      payload.jenisKegiatan = eventData.jenisKegiatan.trim();
      payload.kuota = eventData.kuota === "" || eventData.kuota === null ? null : Number(eventData.kuota);
    }
    return payload;
  };

  /**
   * Buat/ubah event. Form event tidak lagi membaca/menulis config global
   * (/api/config); config itu hanya untuk Drawing Tim tanpa event (/drawing).
   * Saat edit, updatedAtAwal dikirim agar server menolak formulir yang usang (409 EVENT_BERUBAH).
   * Mengembalikan event dari respons server.
   */
  const saveEvent = async () => {
    const saved = await apiJson(editingEvent ? `/events/${editingEvent.id}` : "/events", {
      method: editingEvent ? "PUT" : "POST",
      body: editingEvent
        ? { ...buildEventPayload(), updatedAtAwal: editingEvent.updatedAt }
        : buildEventPayload(),
    });
    return saved?.data || null;
  };

  /** Galat simpan: isian tidak disentuh; event yang sudah berubah menampilkan "Muat data terbaru". */
  const tampilkanGalatSimpan = (err) => {
    if (galatEventBerubah(err)) {
      setEventBerubah(true);
      setMessage(err.message, true);
    } else {
      setMessage(`Gagal: ${err.message}`, true);
    }
  };

  /** Ganti isian dengan data terbaru dari server, setelah konfirmasi. */
  const handleMuatTerbaru = async () => {
    if (!confirm("Isian di formulir akan diganti dengan data terbaru. Lanjutkan?")) return;
    setLoading(true);
    setMemuatTerbaru(true);
    try {
      const terbaru = eventUntukFormulir(await getEventDetail(editingEvent.id));
      if (!terpasangRef.current) return;
      if (!terbaru) throw new Error("Data event kosong.");
      if (kartuHanyaLihat(terbaru)) onKembali("Event sudah Selesai; perubahan tidak disimpan.");
      else onDimuatUlang(terbaru);
      return;
    } catch (err) {
      if (!terpasangRef.current) return;
      if (err.status === 404) {
        onKembali("Event sudah tidak ada; perubahan tidak disimpan.");
        return;
      }
      setMessage(`Gagal memuat data terbaru: ${err.message}`, true);
    }
    setMemuatTerbaru(false);
    setLoading(false);
  };

  /** Konfirmasi admin bila nilai poin berubah setelah kehadiran dikonfirmasi. */
  const setujuPenyesuaianPoin = () =>
    !poinAkanDisesuaikan ||
    confirm(
      `Poin peserta yang hadir akan disesuaikan dari ${nilaiPoinAwal} ke ${Number(eventData.nilaiPoin)}. Lanjutkan?`
    );

  const handleSaveAndRandomize = async () => {
    const invalid = validateForm();
    if (invalid) {
      setMessage(`Gagal: ${invalid}`, true);
      return;
    }
    if (!setujuPenyesuaianPoin()) return;
    setLoading(true);
    setMessage("");
    try {
      // 1. Simpan event.
      const tersimpan = await saveEvent();
      const savedId = tersimpan?.id ?? editingEvent?.id;
      if (!savedId) throw new Error("Event tersimpan, tetapi id event tidak diketahui.");

      if (!terpasangRef.current) return;

      // 2. Drawing tim per event (F5a): pengacakan dilakukan admin di halaman tim.
      navigate(`/events/${savedId}/tim`);
      return;
    } catch (err) {
      tampilkanGalatSimpan(err);
    }
    setLoading(false);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const invalid = validateForm();
    if (invalid) {
      setMessage(`Gagal: ${invalid}`, true);
      return;
    }
    if (!setujuPenyesuaianPoin()) return;
    setLoading(true);
    setMessage("");
    try {
      const tersimpan = await saveEvent();
      if (!terpasangRef.current) return;
      onSaved(tersimpan);
    } catch (err) {
      tampilkanGalatSimpan(err);
    }
    setLoading(false);
  };

  const setField = (field) => (e) => setEventData({ ...eventData, [field]: e.target.value });
  // Ganti ke non-football: HTM GK dikosongkan (server menolak htmGk untuk non-football), tetapi
  // nilai yang sudah diketik disimpan sementara dan dipulihkan saat kembali ke fun football.
  const setJenis = (e) => {
    const jenis = e.target.value;
    if (jenis !== "football" && football) htmGkSementara.current = eventData.htmGk;
    const pulihkan = jenis === "football" && !football ? { htmGk: htmGkSementara.current } : {};
    setEventData({ ...eventData, jenis, ...(jenis === "football" ? {} : { htmGk: "" }), ...pulihkan });
  };
  const htmParsed = parseHtmInput(eventData.htm);
  const htmPreview = htmParsed.error
    ? "tidak valid"
    : htmParsed.value === null
      ? "belum ditentukan"
      : formatRupiah(htmParsed.value);
  const htmGkParsed = parseHtmInput(eventData.htmGk);
  const htmGkPreview = htmGkParsed.error
    ? "tidak valid"
    : htmGkParsed.value === null
      ? "sama dengan HTM pemain"
      : formatRupiah(htmGkParsed.value);
  // Aturan panjang dikumpulkan jadi satu catatan kecil di bawah form.
  const catatanAturan = [
    "Batas daftar tidak boleh setelah tanggal event.",
    jenisLocked && "Jenis tidak bisa diubah karena event sudah punya peserta.",
    football &&
      "Kuota = formasi x jumlah tim; tidak boleh turun di bawah jumlah peserta. Formasi dan jumlah tim terkunci setelah ada pertandingan.",
    tglLocked && "Kehadiran sudah dikonfirmasi: tanggal terkunci.",
    statusLocked && !statusSelesai && "Status tetap Ditutup.",
    !statusSelesai && "Untuk menyelesaikan event, pakai ikon Tandai selesai di kartu event; ikon tampil setelah status Ditutup dan tanggal event lewat.",
  ].filter(Boolean);

  return (
    <div className="form-event">
      <h2>{editingEvent ? "Edit Event" : "Buat Event Baru"}</h2>

      <fieldset className="config-section form-event-kartu">
        <legend>
          <h3>Detail Event</h3>
        </legend>
        <div className="form-event-grid form-event-judul">
          <div className="form-group">
            <label htmlFor="ev-judul">Judul *</label>
            <input
              id="ev-judul"
              type="text"
              value={eventData.judul}
              placeholder="Contoh: Futsal 6AM Week 12"
              onChange={setField("judul")}
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="ev-tgl">Tanggal *</label>
            <input
              id="ev-tgl"
              type="datetime-local"
              value={eventData.tglEvent}
              onChange={setField("tglEvent")}
              disabled={tglLocked}
              required
            />
          </div>
        </div>
        <div className="form-group form-event-baris">
          <label htmlFor="ev-catatan">Catatan</label>
          <textarea
            id="ev-catatan"
            rows="2"
            value={eventData.notes}
            placeholder="Opsional"
            onChange={setField("notes")}
          />
        </div>

        <h4 className="form-event-subjudul">Jenis & Pendaftaran</h4>
        <div className="form-event-grid kolom-4">
          <div className="form-group">
            <label htmlFor="ev-jenis">Jenis *</label>
            <select id="ev-jenis" value={eventData.jenis} onChange={setJenis} disabled={jenisLocked}>
              {JENIS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          {football ? (
            <>
              <div className="form-group">
                <label htmlFor="ev-formasi">Formasi *</label>
                <select id="ev-formasi" value={eventData.formasi} onChange={setField("formasi")}>
                  {!formations.some((f) => f.value === eventData.formasi) && (
                    <option value={eventData.formasi}>{eventData.formasi}</option>
                  )}
                  {formations.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label htmlFor="ev-jumlah-tim">Jumlah Tim *</label>
                <input
                  id="ev-jumlah-tim"
                  type="number"
                  min={MIN_JUMLAH_TIM}
                  max={MAX_JUMLAH_TIM}
                  step="1"
                  value={eventData.jumlahTim}
                  onChange={setField("jumlahTim")}
                />
              </div>
            </>
          ) : (
            <>
              <div className="form-group">
                <label htmlFor="ev-kegiatan">Kegiatan *</label>
                <input
                  id="ev-kegiatan"
                  type="text"
                  value={eventData.jenisKegiatan}
                  placeholder="Touring, jalan-jalan"
                  maxLength={100}
                  onChange={setField("jenisKegiatan")}
                />
              </div>
              <div className="form-group">
                <label htmlFor="ev-kuota">Kuota</label>
                <input
                  id="ev-kuota"
                  type="number"
                  min="1"
                  max={MAX_KUOTA}
                  step="1"
                  value={eventData.kuota}
                  placeholder="Tanpa batas"
                  onChange={setField("kuota")}
                />
              </div>
            </>
          )}
          <div className="form-group">
            <label htmlFor="ev-status">Status</label>
            <select
              id="ev-status"
              value={eventData.status}
              onChange={setField("status")}
              disabled={statusSelesai}
            >
              {opsiStatus.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  disabled={statusLocked && !STATUS_KEHADIRAN.includes(opt.value)}
                >
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="form-event-grid kolom-3">
          <div className="form-group">
            <label htmlFor="ev-poin">Nilai Poin *</label>
            <input
              id="ev-poin"
              type="number"
              min="0"
              max={MAX_NILAI_POIN}
              step="1"
              value={eventData.nilaiPoin}
              onChange={setField("nilaiPoin")}
            />
            {poinAkanDisesuaikan && (
              <small className="form-hint">Poin peserta yang hadir akan disesuaikan.</small>
            )}
          </div>
          <div className="form-group">
            <label htmlFor="ev-min-poin">Min. Poin</label>
            <input
              id="ev-min-poin"
              type="number"
              min="0"
              max={MAX_MIN_POIN}
              step="1"
              value={eventData.minPoin}
              placeholder="Tanpa syarat"
              onChange={setField("minPoin")}
            />
          </div>
          <div className="form-group isian-penuh-hp">
            <label htmlFor="ev-batas">Batas Daftar</label>
            <input
              id="ev-batas"
              type="datetime-local"
              value={eventData.batasDaftar}
              max={eventData.tglEvent || undefined}
              onChange={setField("batasDaftar")}
            />
            <small className="form-hint">Kosong = sampai tanggal event.</small>
          </div>
        </div>

        <h4 className="form-event-subjudul">Biaya</h4>
        <div className="form-event-grid kolom-htm">
          <div className="form-group">
            <label htmlFor="ev-htm">{football ? "HTM Pemain (Rp)" : "HTM (Rp)"}</label>
            <input
              id="ev-htm"
              type="number"
              min="0"
              max={MAX_HTM}
              step="1"
              value={eventData.htm}
              placeholder="Kosong = belum ada, 0 = gratis"
              onChange={setField("htm")}
            />
            <small className="form-hint">{htmPreview}</small>
          </div>
          {football && (
            <div className="form-group">
              <label htmlFor="ev-htm-gk">HTM GK (Rp)</label>
              <input
                id="ev-htm-gk"
                type="number"
                min="0"
                max={MAX_HTM}
                step="1"
                value={eventData.htmGk}
                placeholder="Kosong = sama, 0 = gratis"
                onChange={setField("htmGk")}
              />
              <small className="form-hint">{htmGkPreview}</small>
            </div>
          )}
        </div>

        {catatanAturan.length > 0 && (
          <small className="form-hint form-event-catatan">{catatanAturan.join(" ")}</small>
        )}
      </fieldset>

      {pesan.teks && (
        <p
          className={pesan.galat ? "pesan-status pesan-galat" : "pesan-status"}
          role={pesan.galat ? "alert" : "status"}
        >
          {pesan.teks}
        </p>
      )}
      {eventBerubah && (
        <button type="button" onClick={handleMuatTerbaru} disabled={loading} {...propMemuat(memuatTerbaru, "tombol-penuh-hp")}>
          {memuatTerbaru ? "Memuat..." : "Muat data terbaru"}
        </button>
      )}

      <div className="actions form-event-aksi">
        <button
          type="button"
          onClick={(e) => {
            setKeDrawing(false);
            handleSave(e);
          }}
          disabled={loading}
          {...propMemuat(loading && !memuatTerbaru && !keDrawing, football ? "tombol-penuh-hp" : "tombol-utama tombol-penuh-hp")}
        >
          {loading && !memuatTerbaru ? "Menyimpan..." : "Simpan"}
        </button>
        {football && (
          <button
            type="button"
            onClick={() => {
              setKeDrawing(true);
              handleSaveAndRandomize();
            }}
            {...propMemuat(loading && !memuatTerbaru && keDrawing, "primary-action tombol-penuh-hp")}
            disabled={loading}
          >
            {loading && !memuatTerbaru ? "Memproses..." : "Simpan & Drawing tim"}
          </button>
        )}
        <button
          type="button"
          onClick={onCancel}
          disabled={loading && !memuatTerbaru}
          className="tombol-penuh-hp"
        >
          Batal
        </button>
      </div>
    </div>
  );
}

/** Ringkasan kuota dari GET /events/:id/quota (football: per posisi). */
function QuotaSummary({ quota }) {
  if (!quota) return null;
  const { kuota } = quota;
  if (kuota.perPosisi) {
    return (
      <div className="quota-grid">
        {POSISI_LIST.map((pos) => {
          const p = kuota.perPosisi[pos];
          if (!p) return null;
          const penuh = p.sisa !== null && p.sisa <= 0;
          return (
            <span key={pos} className={`quota-chip${penuh ? " quota-full" : ""}`}>
              {pos}: {p.terisi}/{p.kuota ?? "?"}
              {p.sisa !== null && ` (sisa ${p.sisa})`}
            </span>
          );
        })}
      </div>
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

/** Panel pendaftaran member di kartu event (T6). */
function MemberRegistration({ event, user, onChanged }) {
  const [quota, setQuota] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [posisi, setPosisi] = useState("");
  const linked = user?.playerId !== null && user?.playerId !== undefined;
  // Akun daftar mandiri yang belum diverifikasi admin: tombol Daftar nonaktif (server menolak 403).
  const belumVerifikasi = belumTerverifikasi(user);
  const football = isFootball(event);

  const loadQuota = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setQuota(await getEventQuota(event.id));
    } catch (err) {
      setError(err.message);
    }
    setLoading(false);
  }, [event.id]);

  // Hemat request: kuota dimuat otomatis hanya untuk event berstatus open.
  useEffect(() => {
    if (linked && event.status === "open") loadQuota();
  }, [linked, event.status, loadQuota]);

  // Pendaftaran tutup (status bukan open): satu baris alasan, tanpa tombol dan tanpa request /quota.
  if (event.status !== "open") {
    return (
      <div className="registration-panel">
        <p>
          <strong>Pendaftaran:</strong> <span className="text-closed">Ditutup</span>
          <span className="registration-muted"> - {alasanTutupKartu(event)}</span>
        </p>
      </div>
    );
  }

  if (!linked) {
    return (
      <div className="registration-panel">
        <p className="registration-muted">Akun belum terhubung ke data pemain. Hubungi admin.</p>
      </div>
    );
  }

  const perPosisi = quota?.kuota?.perPosisi;
  const posisiTersedia = (pos) => {
    const p = perPosisi?.[pos];
    return Boolean(p && p.kuota !== null && p.sisa > 0);
  };
  // Posisi penuh tetap bisa dipilih untuk masuk daftar tunggu (asal posisi itu punya kuota).
  const posisiDipilih =
    posisi && posisiBerkuota(quota, posisi) ? posisi : POSISI_LIST.find(posisiTersedia) || "";
  const nonFootballPenuh = !football && quota?.kuota?.total !== null && quota?.kuota?.sisa <= 0;
  // Slot pilihan penuh -> tombol "Masuk daftar tunggu".
  const keDaftarTunggu = football ? Boolean(posisiDipilih) && slotPenuh(quota, posisiDipilih) : nonFootballPenuh;

  const handleDaftar = async () => {
    setLoading(true);
    setError("");
    setInfo("");
    try {
      if (keDaftarTunggu) {
        await masukDaftarTunggu(event.id, football ? posisiDipilih : undefined);
        setInfo("Anda masuk daftar tunggu.");
      } else {
        await registerForEvent(event.id, football ? posisiDipilih : undefined);
        setInfo("Berhasil mendaftar.");
      }
      onChanged?.();
    } catch (err) {
      setError(err.message);
    }
    await loadQuota();
  };

  const handleKeluarDaftarTunggu = async () => {
    if (!confirm(`Keluar dari daftar tunggu "${event.judul}"?`)) return;
    setLoading(true);
    setError("");
    setInfo("");
    try {
      await keluarDaftarTunggu(event.id);
      setInfo("Anda keluar dari daftar tunggu.");
      onChanged?.();
    } catch (err) {
      setError(err.message);
    }
    await loadQuota();
  };

  const handleBatal = async () => {
    if (!confirm(`Batalkan pendaftaran Anda di "${event.judul}"?`)) return;
    setLoading(true);
    setError("");
    setInfo("");
    try {
      await cancelEventRegistration(event.id);
      setInfo("Pendaftaran dibatalkan.");
      onChanged?.();
    } catch (err) {
      setError(err.message);
    }
    await loadQuota();
  };

  if (!quota) {
    return (
      <div className="registration-panel">
        {error && <p className="login-error">{error}</p>}
        {loading ? (
          <p className="registration-muted">Memuat status pendaftaran...</p>
        ) : (
          <button type="button" onClick={loadQuota}>
            Muat ulang status
          </button>
        )}
      </div>
    );
  }

  const { statusPendaftaran, terdaftarSaya, daftarTungguSaya } = quota;
  const terbuka = statusPendaftaran?.terbuka;
  // Syarat minimum poin (server tetap penentu akhir saat mendaftar).
  const poinKurang = quota.memenuhiMinPoin === false;
  // HTM sesuai posisi pendaftaran saya (htmSaya), fallback HTM event.
  const htmSaya = htmBerlaku({ htm: event.htm, htmSaya: terdaftarSaya?.htmSaya });

  return (
    <div className="registration-panel">
      <p>
        <strong>Pendaftaran:</strong>{" "}
        {terbuka ? (
          <span className="text-open">Dibuka</span>
        ) : (
          <>
            <span className="text-closed">Ditutup</span>
            {statusPendaftaran?.alasan && (
              <span className="registration-muted"> - {translateError(statusPendaftaran.alasan)}</span>
            )}
          </>
        )}
      </p>
      {quota.batasDaftar && (
        <p>
          <strong>Batas daftar:</strong> {formatDateTime(quota.batasDaftar)}
        </p>
      )}
      <p>
        <strong>HTM:</strong> {teksHtmEvent(event)}
      </p>
      <div>
        <strong>Sisa kuota:</strong> <QuotaSummary quota={quota} />
      </div>

      {terdaftarSaya ? (
        <div className="registration-actions">
          <span className="badge-success">
            Anda terdaftar{terdaftarSaya.posisi ? ` (${terdaftarSaya.posisi})` : ""}
          </span>
          <BayarBadge sudahBayar={terdaftarSaya.sudahBayar === true} htm={htmSaya} />
          {htmGkBerbeda(event) && (
            <span className="registration-muted">HTM Anda: {formatRupiah(htmSaya)}</span>
          )}
          {terbuka && !terdaftarSaya.sudahBayar && (
            <button type="button" onClick={handleBatal} disabled={loading}>
              Batalkan
            </button>
          )}
          {terbuka && terdaftarSaya.sudahBayar && (
            <span className="registration-muted">
              Pembayaran sudah tercatat; hubungi admin untuk membatalkan.
            </span>
          )}
        </div>
      ) : daftarTungguSaya ? (
        <div className="registration-actions">
          <span className="badge-warning badge-daftar-tunggu">{teksDaftarTungguSaya(daftarTungguSaya)}</span>
          <button type="button" onClick={handleKeluarDaftarTunggu} disabled={loading}>
            Keluar dari daftar tunggu
          </button>
        </div>
      ) : (
        terbuka && (
          <div className="registration-actions">
            {football && (
              <select
                value={posisiDipilih}
                onChange={(e) => setPosisi(e.target.value)}
                disabled={loading}
                aria-label="Pilih posisi"
              >
                {!posisiDipilih && <option value="">Pilih posisi</option>}
                {POSISI_LIST.map((pos) => (
                  <option key={pos} value={pos} disabled={!posisiBerkuota(quota, pos)}>
                    {pos}
                    {posisiTersedia(pos)
                      ? ` (sisa ${perPosisi[pos].sisa})`
                      : ` (penuh, antre ${jumlahAntre(quota, pos)})`}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              className="primary-action"
              onClick={handleDaftar}
              disabled={loading || belumVerifikasi || poinKurang || (football && !posisiDipilih)}
            >
              {belumVerifikasi
                ? ALASAN_BELUM_TERVERIFIKASI
                : poinKurang
                  ? "Poin belum cukup"
                  : keDaftarTunggu
                    ? "Masuk daftar tunggu"
                    : "Daftar"}
            </button>
          </div>
        )
      )}
      {!terdaftarSaya && terbuka && belumVerifikasi && (
        <p className="registration-muted">{PESAN_BELUM_TERVERIFIKASI}</p>
      )}
      {!terdaftarSaya && terbuka && poinKurang && (
        <p className="registration-muted">
          Butuh minimal {quota.minPoin} poin (poin Anda {quota.poinSaya ?? 0}).
        </p>
      )}

      {error && <p className="login-error">{error}</p>}
      {info && <p className="registration-info">{info}</p>}
    </div>
  );
}

// --- Pencarian & paginasi daftar event (riwayat event) ---

const PER_HALAMAN = 20;
// Batas sama dengan server (eventService: q 100, pemain 60 karakter setelah trim).
const MAKS_KATA_KUNCI = 100;
const MAKS_NAMA_PEMAIN = 60;
const WAKTU_OPTIONS = [
  { value: "", label: "Semua" },
  { value: "akan", label: "Akan datang" },
  { value: "lalu", label: "Sudah lewat" },
];
const URUT_OPTIONS = [
  { value: "terbaru", label: "Terbaru" },
  { value: "terlama", label: "Terlama" },
];
// Kunci filter yang disimpan di URL (selain "hal" = nomor halaman).
const KUNCI_FILTER = ["q", "pemain", "dari", "sampai", "waktu", "urut", "status", "jenis"];
const FORMAT_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;

/** Filter dari query string URL; nilai kosong menjadi "". */
const bacaFilter = (searchParams) => {
  const filter = {};
  for (const key of KUNCI_FILTER) filter[key] = (searchParams.get(key) || "").trim();
  return filter;
};

/** Nomor halaman dari URL (bilangan bulat >= 1, selain itu 1). */
const bacaHalaman = (searchParams) => {
  const n = Number(searchParams.get("hal"));
  return Number.isInteger(n) && n >= 1 ? n : 1;
};

const adaFilter = (filter) => KUNCI_FILTER.some((key) => key !== "urut" && filter[key]);

/**
 * Validasi ringan sisi klien; server tetap sumber kebenaran.
 * Mengembalikan { field, pesan } (field = kunci isian yang salah) atau null bila valid.
 */
const validasiFilter = (filter) => {
  if (filter.q.length > MAKS_KATA_KUNCI) {
    return { field: "q", pesan: `Isian "Judul / kegiatan" maksimal ${MAKS_KATA_KUNCI} karakter.` };
  }
  if (filter.pemain.length > MAKS_NAMA_PEMAIN) {
    return { field: "pemain", pesan: `Isian "Nama pemain" maksimal ${MAKS_NAMA_PEMAIN} karakter.` };
  }
  if (filter.dari && !FORMAT_TANGGAL.test(filter.dari)) {
    return { field: "dari", pesan: 'Isian "Dari tanggal" tidak valid.' };
  }
  if (filter.sampai && !FORMAT_TANGGAL.test(filter.sampai)) {
    return { field: "sampai", pesan: 'Isian "Sampai tanggal" tidak valid.' };
  }
  if (filter.dari && filter.sampai && filter.dari > filter.sampai) {
    return {
      field: "dari",
      pesan: 'Isian "Dari tanggal" harus sebelum atau sama dengan "Sampai tanggal".',
    };
  }
  return null;
};

/**
 * Panel pencarian. Kata kunci, nama pemain, dan tanggal baru diterapkan lewat
 * tombol "Cari" (atau Enter); pilihan Status/Jenis/Waktu/Urutan langsung diterapkan.
 * Komponen di-remount (key) saat URL berubah, jadi isian selalu sama dengan URL.
 */
function PanelCariEvent({ filter, onTerapkan, onReset, terbuka, onToggle }) {
  const [draft, setDraft] = useState(filter);
  // { field, pesan } dari validasiFilter, atau null.
  const [error, setError] = useState(null);

  /** dariPilihan: dipanggil dari dropdown (pesan galat menjelaskan bahwa pilihan belum diterapkan). */
  const terapkan = (next, dariPilihan = false) => {
    const bersih = { ...next, q: next.q.trim(), pemain: next.pemain.trim() };
    const invalid = validasiFilter(bersih);
    if (invalid) {
      setError({
        ...invalid,
        pesan: dariPilihan
          ? `${invalid.pesan} Pilihan baru belum diterapkan; perbaiki isian itu lalu klik "Cari".`
          : invalid.pesan,
      });
      return;
    }
    setError(null);
    onTerapkan(bersih);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    terapkan(draft);
  };

  const setTeks = (key) => (e) => setDraft({ ...draft, [key]: e.target.value });
  // Pilihan langsung diterapkan bersama isian teks yang sedang diketik. Draft diperbarui dulu
  // agar pilihan tetap terlihat walau isian lain tidak valid (lalu tidak diterapkan).
  const setPilihan = (key) => (e) => {
    const next = { ...draft, [key]: e.target.value };
    setDraft(next);
    terapkan(next, true);
  };
  // Atribut aksesibilitas untuk isian yang ditunjuk pesan galat.
  const tandaGalat = (key) =>
    error?.field === key ? { "aria-invalid": true, "aria-describedby": "cari-event-error" } : {};
  const jumlahAktif = KUNCI_FILTER.filter((key) => key !== "urut" && filter[key]).length;

  // Layar sempit: isi panel bisa dilipat lewat tombol "Filter" (CSS menyembunyikan tombol
  // dan mengabaikan status lipat di layar lebar). Status lipat disimpan di induk karena
  // panel di-remount setiap filter diterapkan.
  return (
    <fieldset className={`config-section cari-event${terbuka ? "" : " terlipat"}`}>
      <legend>
        <h3>Cari & Filter</h3>
      </legend>
      <button
        type="button"
        className="cari-event-toggle"
        aria-expanded={terbuka}
        aria-controls="cari-event-isi"
        onClick={onToggle}
      >
        <span>
          Filter{jumlahAktif > 0 ? ` (${jumlahAktif} aktif)` : ""}
        </span>
        <span aria-hidden="true">{terbuka ? "\u25B2" : "\u25BC"}</span>
      </button>
      <form id="cari-event-isi" className="cari-event-isi" onSubmit={handleSubmit} noValidate>
        <div className="cari-event-grid">
          <div className="form-group">
            <label htmlFor="cari-q">Judul / kegiatan</label>
            <input
              id="cari-q"
              type="search"
              value={draft.q}
              maxLength={MAKS_KATA_KUNCI}
              placeholder="Contoh: Futsal, Touring"
              onChange={setTeks("q")}
              {...tandaGalat("q")}
            />
          </div>
          <div className="form-group">
            <label htmlFor="cari-pemain">Nama pemain</label>
            <input
              id="cari-pemain"
              type="search"
              value={draft.pemain}
              maxLength={MAKS_NAMA_PEMAIN}
              placeholder="Nama peserta"
              onChange={setTeks("pemain")}
              {...tandaGalat("pemain")}
            />
          </div>
          <div className="form-group">
            <label htmlFor="cari-dari">Dari tanggal</label>
            <input
              id="cari-dari"
              type="date"
              value={draft.dari}
              max={draft.sampai || undefined}
              onChange={setTeks("dari")}
              {...tandaGalat("dari")}
            />
          </div>
          <div className="form-group">
            <label htmlFor="cari-sampai">Sampai tanggal</label>
            <input
              id="cari-sampai"
              type="date"
              value={draft.sampai}
              min={draft.dari || undefined}
              onChange={setTeks("sampai")}
              {...tandaGalat("sampai")}
            />
          </div>
          <div className="form-group">
            <label htmlFor="cari-waktu">Waktu</label>
            <select id="cari-waktu" value={draft.waktu} onChange={setPilihan("waktu")}>
              {WAKTU_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="cari-urut">Urutan</label>
            <select id="cari-urut" value={draft.urut || "terbaru"} onChange={setPilihan("urut")}>
              {URUT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="cari-status">Status</label>
            <select id="cari-status" value={draft.status} onChange={setPilihan("status")}>
              <option value="">Semua</option>
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="cari-jenis">Jenis</label>
            <select id="cari-jenis" value={draft.jenis} onChange={setPilihan("jenis")}>
              <option value="">Semua</option>
              {JENIS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        {error && (
          <p id="cari-event-error" className="login-error" role="alert">
            {error.pesan}
          </p>
        )}
        <div className="cari-event-actions">
          <button type="submit" className="primary-action">
            Cari
          </button>
          <button type="button" onClick={onReset}>
            Reset filter
          </button>
        </div>
      </form>
    </fieldset>
  );
}

/** Navigasi halaman: Sebelumnya / Berikutnya + "Halaman x dari y". */
function PaginasiEvent({ halaman, totalHalaman, total, disabled, onPindah }) {
  if (!total) return null;
  return (
    <nav className="paginasi-event" aria-label="Halaman daftar event">
      <button type="button" onClick={() => onPindah(halaman - 1)} disabled={disabled || halaman <= 1}>
        Sebelumnya
      </button>
      <span className="paginasi-info">
        Halaman {halaman} dari {totalHalaman}
      </span>
      <button
        type="button"
        onClick={() => onPindah(halaman + 1)}
        disabled={disabled || halaman >= totalHalaman}
      >
        Berikutnya
      </button>
    </nav>
  );
}

function EventManagementPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  // kelolaEvent (admin, EO): buat/ubah/hapus event, status, kehadiran, drawing.
  // Peran lain (keuangan, pengurus, member) di kartu hanya mendaftar dan membuka Detail
  // (keuangan juga tombol Keuangan); status bayar peserta untuk keuangan dibuka dari halaman Detail.
  // Event Selesai (kartuHanyaLihat): aksi kelola tidak dirender untuk siapa pun (rencana 2026-12-29).
  const bisaKelolaEvent = useBisa(KAP.KELOLA_EVENT);
  // kelolaKeuangan (admin, keuangan): pintasan Keuangan event di kartu (bukan event Draft).
  const bisaKelolaKeuangan = useBisa(KAP.KELOLA_KEUANGAN);
  // Hanya admin: ubah status event bebas (termasuk event Selesai yang kartunya hanya-lihat).
  const bisaUbahStatusTerkunci = useBisa(KAP.UBAH_STATUS_EVENT_TERKUNCI);
  const user = useCurrentUser();
  const [view, setView] = useState("list");
  const [events, setEvents] = useState([]);
  const [totalEvent, setTotalEvent] = useState(0);
  const [memuatDaftar, setMemuatDaftar] = useState(false);
  const [errorDaftar, setErrorDaftar] = useState("");
  // Dinaikkan saat "Reset filter" agar panel pencarian di-remount walau URL sudah kosong.
  const [versiPanel, setVersiPanel] = useState(0);
  // Panel filter di layar sempit: mulai terlipat agar daftar event langsung terlihat.
  const [filterTerbuka, setFilterTerbuka] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  // Naik setiap "Muat data terbaru" (key formulir, agar dipasang ulang); 0 lagi saat formulir ditutup.
  const [versiForm, setVersiForm] = useState(0);
  const [loading, setLoading] = useState(false);
  // Pesan status: { teks, galat } (bukan menebak dari awalan "Gagal").
  const [pesan, setPesan] = useState({ teks: "", galat: false });
  const setMessage = (teks, galat = false) => setPesan({ teks, galat });
  // Panel kehadiran: simpan id saja; event diambil dari `events` setiap render agar status
  // terbaru dipakai (mis. setelah ditandai Selesai panel tidak lagi dirender).
  const [attendanceEventId, setAttendanceEventId] = useState(null);
  const eventKehadiran =
    attendanceEventId == null ? null : events.find((e) => e.id === attendanceEventId) || null;
  // Dialog "Ubah status" (admin): satu kartu terbuka sekaligus.
  const [ubahStatusEventId, setUbahStatusEventId] = useState(null);
  const [statusPilihan, setStatusPilihan] = useState("");
  // Galat simpan di dalam dialog "Ubah status"; dibersihkan saat dialog dibuka/ditutup.
  const [galatUbahStatus, setGalatUbahStatus] = useState("");

  // Filter dan halaman disimpan di URL (tahan tombol Kembali/refresh, bisa dibagikan).
  const queryString = searchParams.toString();
  const filter = useMemo(() => bacaFilter(new URLSearchParams(queryString)), [queryString]);
  const halaman = useMemo(() => bacaHalaman(new URLSearchParams(queryString)), [queryString]);
  const kunciFilter = KUNCI_FILTER.map((key) => filter[key]).join("\u0001");
  const totalHalaman = Math.max(1, Math.ceil(totalEvent / PER_HALAMAN));
  const filterAktif = adaFilter(filter);

  /** Tulis filter + halaman ke URL; "urut=terbaru" (default) dan "hal=1" tidak ditulis. */
  const tulisUrl = useCallback(
    (filterBaru, hal, opsi) => {
      const params = new URLSearchParams();
      for (const key of KUNCI_FILTER) {
        const value = (filterBaru[key] || "").trim();
        if (value && !(key === "urut" && value === "terbaru")) params.set(key, value);
      }
      if (hal > 1) params.set("hal", String(hal));
      setSearchParams(params, opsi);
      return params.toString();
    },
    [setSearchParams]
  );

  // Hanya respons permintaan terakhir yang dipakai; permintaan lama dibatalkan.
  const permintaanRef = useRef(0);
  const abortRef = useRef(null);

  /**
   * Muat daftar. Mengembalikan true bila daftar terbaru sudah terpasang, false bila gagal, dan null bila
   * digantikan permintaan lain yang masih berjalan (memuatDaftar tetap true sampai permintaan itu selesai).
   */
  const fetchEvents = useCallback(async () => {
    const id = ++permintaanRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setMemuatDaftar(true);
    setErrorDaftar("");
    try {
      const hasil = await cariEvent(
        { ...filter, limit: PER_HALAMAN, offset: (halaman - 1) * PER_HALAMAN },
        { signal: controller.signal }
      );
      if (id !== permintaanRef.current) return null;
      const total = Number(hasil.pagination?.total ?? hasil.events.length) || 0;
      // Halaman kosong di luar jangkauan (mis. setelah hapus event terakhir di halaman itu, atau
      // "hal" di URL lebih besar dari total halaman): ganti URL ke halaman terakhir yang ada;
      // bila total 0, "hal" dihapus (halaman 1).
      if (hasil.events.length === 0 && halaman > 1) {
        const halamanTerakhir = Math.max(1, Math.ceil(total / PER_HALAMAN));
        if (halamanTerakhir < halaman) {
          tulisUrl(filter, halamanTerakhir, { replace: true });
          return null;
        }
      }
      setEvents(hasil.events);
      setTotalEvent(total);
      return true;
    } catch (err) {
      if (id !== permintaanRef.current || err?.name === "AbortError") return null;
      setEvents([]);
      setTotalEvent(0);
      setErrorDaftar(`Gagal memuat event. ${err.message}`);
      return false;
    } finally {
      if (id === permintaanRef.current) setMemuatDaftar(false);
    }
  }, [filter, halaman, tulisUrl]);

  // Batalkan permintaan yang masih berjalan saat halaman ditinggalkan.
  useEffect(() => () => abortRef.current?.abort(), []);

  /** Terapkan filter dari panel: selalu kembali ke halaman 1. */
  const handleTerapkanFilter = (filterBaru) => {
    const sebelum = queryString;
    const sesudah = tulisUrl(filterBaru, 1);
    // URL tidak berubah (mis. klik "Cari" lagi): muat ulang secara eksplisit.
    if (sesudah === sebelum) fetchEvents();
  };

  const handleResetFilter = () => {
    setVersiPanel((v) => v + 1);
    if (queryString === "") fetchEvents();
    else tulisUrl({}, 1);
  };

  const handlePindahHalaman = (hal) => {
    const target = Math.min(Math.max(1, hal), totalHalaman);
    if (target === halaman) return;
    tulisUrl(filter, target);
    window.scrollTo({ top: 0 });
  };

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  /** Pasang event dari respons PUT ke baris daftar, agar aksi berikutnya memakai updatedAt terbaru. */
  const pasangKeDaftar = (tersimpan) => {
    if (!tersimpan) return;
    setEvents((daftar) => daftar.map((e) => (e.id === tersimpan.id ? gabungEventTersimpan(e, tersimpan) : e)));
  };

  /** Tutup formulir dan muat ulang daftar, agar Edit berikutnya tidak memakai baris yang usang. */
  const tutupFormulir = () => {
    setView("list");
    setEditingEvent(null);
    setVersiForm(0);
    fetchEvents();
  };

  const handleFormSaved = (tersimpan) => {
    if (editingEvent) pasangKeDaftar(tersimpan);
    setMessage(editingEvent ? "Event berhasil diupdate" : "Event berhasil dibuat");
    tutupFormulir();
  };

  const handleFormCancel = () => tutupFormulir();

  /** "Muat data terbaru" tidak bisa dilanjutkan (event sudah Selesai atau sudah tidak ada). */
  const handleFormKembali = (teks) => {
    setMessage(teks, true);
    tutupFormulir();
  };

  const handleFormDimuatUlang = (terbaru) => {
    setEditingEvent(terbaru);
    setVersiForm((v) => v + 1);
  };

  const handleDeleteEvent = async (id) => {
    if (!confirm("Yakin ingin menghapus event ini?")) return;
    setLoading(true);
    try {
      await apiJson(`/events/${id}`, { method: "DELETE" });
      setMessage("Event berhasil dihapus");
      fetchEvents();
    } catch (err) {
      setMessage(`Gagal: ${err.message}`, true);
    }
    setLoading(false);
  };

  /**
   * Pesan sukses ubah status. Buka/Tutup pendaftaran dan Tandai selesai memakai pesan khusus;
   * transisi lain (mis. Selesai -> Ditutup lewat dialog admin) memakai pesan umum.
   */
  const pesanStatusBerhasil = (event, status) => {
    const dari = event.status;
    if (status === "completed" && dari === "closed") return `Event "${event.judul}" ditandai selesai.`;
    if (status === "open" && (dari === "draft" || dari === "closed")) return `Pendaftaran "${event.judul}" dibuka.`;
    if (status === "closed" && dari === "open") return `Pendaftaran "${event.judul}" ditutup.`;
    return `Status "${event.judul}" diubah menjadi ${LABEL_STATUS_EVENT[status] || status}.`;
  };

  /** Ubah status event lewat PUT /events/:id. Mengembalikan "" bila berhasil, atau teks galat. */
  const handleSetStatus = async (event, status) => {
    setLoading(true);
    setMessage("");
    let galat = "";
    try {
      const res = await apiJson(`/events/${event.id}`, {
        method: "PUT",
        body: { status, updatedAtAwal: event.updatedAt },
      });
      pasangKeDaftar(res?.data);
      setMessage(pesanStatusBerhasil(event, status));
      fetchEvents();
    } catch (err) {
      if (galatEventBerubah(err)) {
        // Kartu ini usang: tunggu daftar terbaru dulu, supaya klik berikutnya memakai data baru.
        const termuat = await fetchEvents();
        if (termuat) {
          galat = "Event sudah diubah sejak halaman dibuka. Daftar sudah dimuat ulang; periksa lalu coba lagi.";
        } else if (termuat === false) {
          galat = "Event sudah diubah sejak halaman dibuka, tetapi daftar gagal dimuat ulang. Muat ulang halaman lalu coba lagi.";
        } else {
          galat = "Event sudah diubah sejak halaman dibuka. Tunggu daftar selesai dimuat, periksa, lalu coba lagi.";
        }
        setMessage(galat, true);
      } else {
        galat = `Gagal: ${translateError(err.message)}`;
        setMessage(galat, true);
      }
    }
    setLoading(false);
    return galat;
  };

  /** Buka dialog "Ubah status" (admin) di kartu; pilihan awal dari statusAwalUbahStatus (event Selesai -> Ditutup). */
  const bukaDialogUbahStatus = (event) => {
    setGalatUbahStatus("");
    if (ubahStatusEventId === event.id) {
      setUbahStatusEventId(null);
      return;
    }
    setStatusPilihan(statusAwalUbahStatus(event));
    setUbahStatusEventId(event.id);
  };

  const tutupDialogUbahStatus = () => {
    setUbahStatusEventId(null);
    setStatusPilihan("");
    setGalatUbahStatus("");
  };

  /** Simpan dari dialog: confirm() lalu PUT status. Galat server (409) tampil "Gagal: ...". */
  const simpanUbahStatus = async (event) => {
    const terpilih = pilihanUbahStatus(event).find((p) => p.value === statusPilihan);
    if (!terpilih || terpilih.disabled) return;
    const dariLabel = LABEL_STATUS_EVENT[event.status] || event.status;
    if (!confirm(`Ubah status "${event.judul}" dari ${dariLabel} menjadi ${terpilih.label}?`)) return;
    setGalatUbahStatus("");
    const galat = await handleSetStatus(event, terpilih.value);
    if (galat) setGalatUbahStatus(galat);
    else tutupDialogUbahStatus();
  };

  /** Tandai event selesai (status closed -> completed) setelah konfirmasi. */
  const handleTandaiSelesai = (event) => {
    if (!confirm(teksKonfirmasiSelesai(event))) return;
    handleSetStatus(event, "completed");
  };

  // Drawing & hasil tim per event (F5a) ada di halaman /events/:id/tim.
  const openTeamsPage = (eventId) => navigate(`/events/${eventId}/tim`);
  // Jadwal, skor, statistik & MOTM (F5b) ada di halaman /events/:id/pertandingan.
  const openMatchesPage = (eventId) => navigate(`/events/${eventId}/pertandingan`);
  // Link dokumentasi (foto/video) ada di halaman /events/:id/dokumentasi (semua jenis event).
  const openDocsPage = (eventId) => navigate(`/events/${eventId}/dokumentasi`);

  if (view === "form") {
    return (
      <EventFormPage
        key={`${editingEvent?.id ?? "baru"}-${versiForm}`}
        editingEvent={editingEvent}
        pesanAwal={versiForm > 0 ? "Data terbaru sudah dimuat. Periksa isian, ubah yang perlu, lalu simpan." : ""}
        onSaved={handleFormSaved}
        onCancel={handleFormCancel}
        onDimuatUlang={handleFormDimuatUlang}
        onKembali={handleFormKembali}
      />
    );
  }

  return (
    <div>
      <h2>{bisaKelolaEvent ? "Kelola Event" : "Event"}</h2>

      <PanelCariEvent
        key={`${kunciFilter}|${versiPanel}`}
        filter={filter}
        onTerapkan={handleTerapkanFilter}
        onReset={handleResetFilter}
        terbuka={filterTerbuka}
        onToggle={() => setFilterTerbuka((v) => !v)}
      />

      <div className="aksi-halaman">
        {bisaKelolaEvent && <button onClick={() => { setEditingEvent(null); setView("form"); }} className="tombol-utama tombol-penuh-hp">
          + Buat Event Baru
        </button>}
      </div>

      {pesan.teks && (
        <p
          className={pesan.galat ? "pesan-status pesan-galat" : "pesan-status"}
          role={pesan.galat ? "alert" : "status"}
        >
          {pesan.teks}
        </p>
      )}
      <div role="status" aria-live="polite">
        {(loading || memuatDaftar) && <p>Memuat...</p>}
      </div>
      {errorDaftar && (
        <p className="login-error" role="alert">
          {errorDaftar}
        </p>
      )}

      {!errorDaftar && totalEvent > 0 && (
        <p className="cari-event-ringkasan">
          {totalEvent} event ditemukan
          {totalHalaman > 1 && ` - halaman ${halaman} dari ${totalHalaman}`}
        </p>
      )}

      <div className="events-grid">
        {events.map((event) => {
          const football = isFootball(event);
          // Ikon Tim (lihat tim + drawing tim digabung) aktif bila ada peserta atau tim tersimpan.
          const timAktif = (event._count?.participants || 0) > 0 || punyaTim(event);
          const bukaDetail = () =>
            navigate(`/events/${event.id}`, {
              state: { kembaliKe: `/events${location.search}` },
            });
          // Event Selesai: kartu hanya untuk melihat (semua role, termasuk admin); admin tetap bisa ubah status.
          const hanyaLihat = kartuHanyaLihat(event);
          const tampilKeuangan = bisaKelolaKeuangan && bolehAksiKeuangan(event);
          const bukaKeuangan = () =>
            navigate(`/events/${event.id}/keuangan`, {
              state: { kembaliKe: `/events${location.search}` },
            });
          const dialogUbahStatusTerbuka = bisaUbahStatusTerkunci && ubahStatusEventId === event.id;
          const pilihanStatus = dialogUbahStatusTerbuka ? pilihanUbahStatus(event) : [];
          const statusTerpilih = pilihanStatus.find((p) => p.value === statusPilihan);
          const alasanNonaktif = [
            ...new Set(
              pilihanStatus
                .filter((p) => p.disabled && p.value !== event.status)
                .map((p) => p.alasan)
            ),
          ];
          const teksAlasanStatus = [
            statusTerpilih?.alasan || alasanNonaktif.join(" "),
            event.status === "completed"
              ? "Bila rekap keuangan sudah diposting, batalkan posting dulu sebelum mengembalikan ke Ditutup."
              : "",
          ]
            .filter(Boolean)
            .join(" ");
          const idSelectStatus = `ubah-status-${event.id}`;
          const idAlasanStatus = `ubah-status-alasan-${event.id}`;
          const tombolDetailIkon = (
            <button
              type="button"
              className="tombol-ikon ikon-aksi"
              onClick={bukaDetail}
              aria-label={`Detail ${event.judul}`}
              title={`Detail ${event.judul}`}
            >
              <IkonAksi nama="detail" />
            </button>
          );
          const tombolKeuanganIkon = tampilKeuangan && (
            <button
              type="button"
              className="tombol-ikon ikon-aksi"
              onClick={bukaKeuangan}
              aria-label={`Keuangan ${event.judul}`}
              title={`Keuangan ${event.judul}`}
            >
              <IkonAksi nama="keuangan" />
            </button>
          );
          const tombolUbahStatus = bisaUbahStatusTerkunci && (
            <button
              type="button"
              className="tombol-ikon ikon-aksi"
              onClick={() => bukaDialogUbahStatus(event)}
              disabled={loading || memuatDaftar}
              aria-label={`Ubah status ${event.judul}`}
              aria-expanded={dialogUbahStatusTerbuka}
              title={loading || memuatDaftar ? "Sedang memproses..." : `Ubah status ${event.judul}`}
            >
              <IkonAksi nama="ubahStatus" />
            </button>
          );
          return (
            <div key={event.id} className="event-card">
              <h3>{event.judul}</h3>
              <div className="badge-row">
                <span className={`badge badge-jenis-${football ? "football" : "non-football"}`}>
                  {jenisLabel(event.jenis)}
                </span>
                <span className={`badge badge-status-${event.status}`}>{statusLabel(event.status)}</span>
                {bisaKelolaEvent && kehadiranDikonfirmasi(event) && (
                  <span className="badge badge-status-open" title="Poin sudah diberikan ke peserta yang hadir">
                    Kehadiran dikonfirmasi
                  </span>
                )}
              </div>
              <p><strong>Tanggal:</strong> {formatDateTime(event.tglEvent)}</p>
              {football ? (
                <p><strong>Tim:</strong> {event.jumlahTim} | <strong>Formasi:</strong> {event.formasi}</p>
              ) : (
                <p><strong>Kegiatan:</strong> {event.jenisKegiatan || "-"}</p>
              )}
              <p><strong>Nilai poin:</strong> {event.nilaiPoin ?? 0}</p>
              {minPoinEvent(event) && <p><strong>Min. poin:</strong> {minPoinEvent(event)}</p>}
              <p><strong>HTM:</strong> {teksHtmEvent(event)}</p>
              <p><strong>Peserta:</strong> {kuotaRingkas(event)}</p>
              {event.batasDaftar && (
                <p><strong>Batas daftar:</strong> {formatDateTime(event.batasDaftar)}</p>
              )}
              {event.notes && <p><em>{event.notes}</em></p>}
              {!bisaKelolaEvent && (
                <MemberRegistration event={event} user={user} onChanged={fetchEvents} />
              )}
              <div className="event-actions aksi-kartu-event">
                {bisaKelolaEvent && hanyaLihat ? (
                  <>
                    {tombolDetailIkon}
                    {tombolKeuanganIkon}
                    {tombolUbahStatus}
                  </>
                ) : bisaKelolaEvent ? (
                  <>
                    {tombolDetailIkon}
                    {tombolKeuanganIkon}
                    <button
                      type="button"
                      className="tombol-ikon ikon-aksi"
                      onClick={() => { setEditingEvent(event); setView("form"); }}
                      disabled={loading || memuatDaftar}
                      aria-label={`Edit ${event.judul}`}
                      title={loading || memuatDaftar ? "Sedang memproses..." : `Edit ${event.judul}`}
                    >
                      <IkonAksi nama="pensil" />
                    </button>
                    <button
                      type="button"
                      className="tombol-ikon ikon-aksi"
                      onClick={() =>
                        navigate(`/events/${event.id}/peserta`, {
                          state: { kembaliKe: `/events${location.search}` },
                        })
                      }
                      aria-label={`Kelola peserta ${event.judul}`}
                      title={`Kelola peserta ${event.judul}`}
                    >
                      <IkonAksi nama="peserta" />
                    </button>
                    {football && (
                      <button
                        type="button"
                        className="tombol-ikon ikon-aksi"
                        onClick={() => openTeamsPage(event.id)}
                        disabled={!timAktif}
                        aria-label={`Tim dan drawing ${event.judul}`}
                        title={
                          timAktif
                            ? `Tim dan drawing ${event.judul}`
                            : `Tim dan drawing ${event.judul}: belum ada peserta`
                        }
                      >
                        <IkonAksi nama="tim" />
                      </button>
                    )}
                    {football && punyaTim(event) && STATUS_JADWAL.includes(event.status) && (
                      <button
                        type="button"
                        className="tombol-ikon ikon-aksi"
                        onClick={() => openMatchesPage(event.id)}
                        aria-label={`Pertandingan ${event.judul}`}
                        title={`Pertandingan ${event.judul}`}
                      >
                        <IkonAksi nama="pertandingan" />
                      </button>
                    )}
                    <button
                      type="button"
                      className="tombol-ikon ikon-aksi"
                      onClick={() => openDocsPage(event.id)}
                      aria-label={`Dokumentasi ${event.judul}`}
                      title={`Dokumentasi ${event.judul}`}
                    >
                      <IkonAksi nama="dokumentasi" />
                    </button>
                    {(event.status === "draft" || event.status === "closed") && !kehadiranDikonfirmasi(event) &&
                      !((event._count?.assignments || 0) > 0) && (
                      <button
                        type="button"
                        className="tombol-ikon ikon-aksi"
                        onClick={() => handleSetStatus(event, "open")}
                        disabled={loading || memuatDaftar}
                        aria-label={`Buka pendaftaran ${event.judul}`}
                        title={loading || memuatDaftar ? "Sedang memproses..." : `Buka pendaftaran ${event.judul}`}
                      >
                        <IkonAksi nama="gembokBuka" />
                      </button>
                    )}
                    {event.status === "open" && (
                      <button
                        type="button"
                        className="tombol-ikon ikon-aksi"
                        onClick={() => handleSetStatus(event, "closed")}
                        disabled={loading || memuatDaftar}
                        aria-label={`Tutup pendaftaran ${event.judul}`}
                        title={loading || memuatDaftar ? "Sedang memproses..." : `Tutup pendaftaran ${event.judul}`}
                      >
                        <IkonAksi nama="kunci" />
                      </button>
                    )}
                    {STATUS_KEHADIRAN.includes(event.status) && (
                      <button
                        type="button"
                        className="tombol-ikon ikon-aksi"
                        onClick={() => setAttendanceEventId(event.id)}
                        disabled={loading}
                        aria-label={`Kehadiran ${event.judul}`}
                        title={loading ? "Sedang memproses..." : `Kehadiran ${event.judul}`}
                      >
                        <IkonAksi nama="kehadiran" />
                      </button>
                    )}
                    {bolehTandaiSelesai(event) && (
                      <button
                        type="button"
                        className="tombol-ikon ikon-aksi"
                        onClick={() => handleTandaiSelesai(event)}
                        disabled={loading || memuatDaftar}
                        aria-label={`Tandai selesai ${event.judul}`}
                        title={loading || memuatDaftar ? "Sedang memproses..." : `Tandai selesai ${event.judul}`}
                      >
                        <IkonAksi nama="selesai" />
                      </button>
                    )}
                    {tombolUbahStatus}
                    <button
                      type="button"
                      className="tombol-ikon ikon-aksi ikon-bahaya"
                      onClick={() => handleDeleteEvent(event.id)}
                      aria-label={`Hapus ${event.judul}`}
                      title={`Hapus ${event.judul}`}
                    >
                      <IkonAksi nama="sampah" />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="tombol-ikon-teks"
                      onClick={bukaDetail}
                      aria-label={`Detail ${event.judul}`}
                      title={`Detail ${event.judul}`}
                    >
                      <IkonAksi nama="detail" />
                      <span>Detail</span>
                    </button>
                    {tampilKeuangan && (
                      <button
                        type="button"
                        className="tombol-ikon-teks"
                        onClick={bukaKeuangan}
                        aria-label={`Keuangan ${event.judul}`}
                        title={`Keuangan ${event.judul}`}
                      >
                        <IkonAksi nama="keuangan" />
                        <span>Keuangan</span>
                      </button>
                    )}
                  </>
                )}
              </div>
              {dialogUbahStatusTerbuka && (
                <div className="dialog-ubah-status">
                  <div className="bidang-status">
                    <label htmlFor={idSelectStatus}>Status baru</label>
                    <select
                      id={idSelectStatus}
                      value={statusPilihan}
                      onChange={(e) => setStatusPilihan(e.target.value)}
                      disabled={loading}
                      aria-describedby={teksAlasanStatus ? idAlasanStatus : undefined}
                    >
                      {pilihanStatus.map((p) => (
                        <option key={p.value} value={p.value} disabled={p.disabled}>
                          {p.label}
                          {p.value === event.status ? " (saat ini)" : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="tombol-dialog">
                    <button
                      type="button"
                      className="tombol-utama"
                      onClick={() => simpanUbahStatus(event)}
                      disabled={loading || memuatDaftar || !statusTerpilih || statusTerpilih.disabled}
                      title={loading || memuatDaftar ? "Sedang memproses..." : undefined}
                    >
                      Simpan
                    </button>
                    <button type="button" onClick={tutupDialogUbahStatus} disabled={loading}>
                      Batal
                    </button>
                  </div>
                  {teksAlasanStatus && (
                    <p id={idAlasanStatus} className="alasan-status">
                      {teksAlasanStatus}
                    </p>
                  )}
                  {galatUbahStatus && (
                    <p className="pesan-status pesan-galat" role="alert">
                      {galatUbahStatus}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {events.length === 0 && !memuatDaftar && !errorDaftar && (
        <p className="pesan-kosong">
          {filterAktif
            ? "Tidak ada event yang cocok."
            : bisaKelolaEvent
              ? 'Belum ada event. Klik "Buat Event Baru" untuk membuat event.'
              : "Belum ada event."}
        </p>
      )}

      <PaginasiEvent
        halaman={halaman}
        totalHalaman={totalHalaman}
        total={totalEvent}
        disabled={memuatDaftar}
        onPindah={handlePindahHalaman}
      />

      {/* Kehadiran & poin (F4) */}
      {bisaKelolaEvent && eventKehadiran && !kartuHanyaLihat(eventKehadiran) && (
        <AttendancePanel
          event={eventKehadiran}
          onClose={() => setAttendanceEventId(null)}
          onChanged={fetchEvents}
        />
      )}

    </div>
  );
}

export default EventManagementPage;
