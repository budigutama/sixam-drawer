import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import AttendancePanel from "./AttendancePanel";
import BayarBadge from "./BayarBadge";

import {
  apiJson,
  cancelEventRegistration,
  cariEvent,
  getEventQuota,
  registerForEvent,
  translateError,
  ubahPembayaranPeserta,
  useCurrentUser,
  useIsAdmin,
} from "./api";
import { MAX_HTM, formatRupiah, parseHtmInput } from "./format";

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
// Catatan peserta: sama dengan server (pembayaranService), maks. 200 karakter, teks biasa.
const MAKS_CATATAN = 200;
// Karakter kontrol yang ditolak server (newline boleh).
// eslint-disable-next-line no-control-regex
const KARAKTER_TERLARANG = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
// Sama dengan server: catatan yang hanya berisi karakter tak terlihat = kosong,
// dan surrogate tunggal ditolak.
const TAK_TERLIHAT = /[\s\p{Cf}\u034f\u115f\u1160\u3164\uffa0]/gu;
const SURROGATE_TUNGGAL = /\p{Cs}/u;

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

function EventFormPage({ editingEvent, onSaved, onCancel }) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  // Pesan status: { teks, galat } (bukan menebak dari awalan "Gagal").
  const [pesan, setPesan] = useState({ teks: "", galat: false });
  const setMessage = (teks, galat = false) => setPesan({ teks, galat });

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
  });
  const football = eventData.jenis === "football";
  // Jenis tidak bisa diubah setelah event punya peserta (server menolak 409).
  const jenisLocked = Boolean(editingEvent && (editingEvent._count?.participants || 0) > 0);
  // Setelah kehadiran dikonfirmasi, status tidak bisa kembali ke draft/open (server 409).
  const statusLocked = kehadiranDikonfirmasi(editingEvent);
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
      status: eventData.status,
      batasDaftar: localInputToIso(eventData.batasDaftar),
      // Kosong = null (belum ditentukan), 0 = gratis.
      htm: parseHtmInput(eventData.htm).value ?? null,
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
   */
  const saveEvent = async () => {
    const saved = await apiJson(editingEvent ? `/events/${editingEvent.id}` : "/events", {
      method: editingEvent ? "PUT" : "POST",
      body: buildEventPayload(),
    });
    return saved?.data?.id ?? editingEvent?.id;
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
      const savedId = await saveEvent();
      if (!savedId) throw new Error("Event tersimpan, tetapi id event tidak diketahui.");

      // 2. Drawing tim per event (F5a): pengacakan dilakukan admin di halaman tim.
      navigate(`/events/${savedId}/tim`);
      return;
    } catch (err) {
      setMessage(`Gagal: ${err.message}`, true);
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
      await saveEvent();
      onSaved();
    } catch (err) {
      setMessage(`Gagal: ${err.message}`, true);
    }
    setLoading(false);
  };

  const setField = (field) => (e) => setEventData({ ...eventData, [field]: e.target.value });
  const htmParsed = parseHtmInput(eventData.htm);
  const htmPreview = htmParsed.error
    ? "tidak valid"
    : htmParsed.value === null
      ? "belum ditentukan"
      : formatRupiah(htmParsed.value);

  return (
    <div>
      <h2>{editingEvent ? "Edit Event" : "Buat Event Baru"}</h2>

      {/* Event Details */}
      <fieldset className="config-section">
        <legend>
          <h3>Detail Event</h3>
        </legend>
        <div className="form-group">
          <label>Judul Event *</label>
          <input
            type="text"
            value={eventData.judul}
            placeholder="Contoh: Futsal 6AM Week 12"
            onChange={(e) => setEventData({ ...eventData, judul: e.target.value })}
            required
          />
        </div>
        <div className="form-group">
          <label>Tanggal Event *</label>
          <input
            type="datetime-local"
            value={eventData.tglEvent}
            onChange={(e) => setEventData({ ...eventData, tglEvent: e.target.value })}
            disabled={tglLocked}
            required
          />
          {tglLocked && (
            <small className="form-hint">
              Kehadiran sudah dikonfirmasi; tanggal event tidak bisa diubah.
            </small>
          )}
        </div>
        <div className="form-group">
          <label>Catatan</label>
          <textarea
            rows="2"
            value={eventData.notes}
            placeholder="Catatan tambahan (opsional)"
            onChange={(e) => setEventData({ ...eventData, notes: e.target.value })}
          />
        </div>
      </fieldset>

      {/* Jenis, poin & pendaftaran */}
      <fieldset className="config-section">
        <legend>
          <h3>Jenis & Pendaftaran</h3>
        </legend>
        <div className="form-row">
          <div className="form-group">
            <label>Jenis Event *</label>
            <select value={eventData.jenis} onChange={setField("jenis")} disabled={jenisLocked}>
              {JENIS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {jenisLocked && (
              <small className="form-hint">Jenis tidak bisa diubah karena event sudah punya peserta.</small>
            )}
          </div>
          {!football && (
            <div className="form-group">
              <label>Jenis Kegiatan *</label>
              <input
                type="text"
                value={eventData.jenisKegiatan}
                placeholder="Contoh: Touring, Jalan-jalan"
                maxLength={100}
                onChange={setField("jenisKegiatan")}
              />
            </div>
          )}
          {football && (
            <div className="form-group">
              <label>Formasi *</label>
              <select value={eventData.formasi} onChange={setField("formasi")}>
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
          )}
          {football && (
            <div className="form-group">
              <label>Jumlah Tim *</label>
              <input
                type="number"
                min={MIN_JUMLAH_TIM}
                max={MAX_JUMLAH_TIM}
                step="1"
                value={eventData.jumlahTim}
                onChange={setField("jumlahTim")}
              />
            </div>
          )}
        </div>
        <div className="form-row">
          <div className="form-group">
            <label>Nilai Poin *</label>
            <input
              type="number"
              min="0"
              max={MAX_NILAI_POIN}
              step="1"
              value={eventData.nilaiPoin}
              onChange={setField("nilaiPoin")}
            />
            {poinAkanDisesuaikan && (
              <small className="form-hint">
                Kehadiran sudah dikonfirmasi; mengubah nilai poin akan menyesuaikan poin semua peserta
                yang hadir.
              </small>
            )}
          </div>
          <div className="form-group">
            <label>HTM (Rp)</label>
            <input
              type="number"
              min="0"
              max={MAX_HTM}
              step="1"
              value={eventData.htm}
              placeholder="Kosongkan bila belum ditentukan, 0 = gratis"
              onChange={setField("htm")}
            />
            <small className="form-hint">
              Harga tiket masuk: {htmPreview}
            </small>
          </div>
          {!football && (
            <div className="form-group">
              <label>Kuota Peserta</label>
              <input
                type="number"
                min="1"
                max={MAX_KUOTA}
                step="1"
                value={eventData.kuota}
                placeholder="Kosongkan = tanpa batas"
                onChange={setField("kuota")}
              />
            </div>
          )}
          <div className="form-group">
            <label>Status</label>
            <select value={eventData.status} onChange={setField("status")}>
              {STATUS_OPTIONS.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  disabled={statusLocked && !STATUS_KEHADIRAN.includes(opt.value)}
                >
                  {opt.label}
                </option>
              ))}
            </select>
            {statusLocked && (
              <small className="form-hint">
                Kehadiran sudah dikonfirmasi; status hanya bisa Ditutup atau Selesai.
              </small>
            )}
          </div>
          <div className="form-group">
            <label>Batas Daftar</label>
            <input
              type="datetime-local"
              value={eventData.batasDaftar}
              max={eventData.tglEvent || undefined}
              onChange={setField("batasDaftar")}
            />
            <small className="form-hint">
              Kosongkan = sampai tanggal event. Tidak boleh setelah tanggal event.
            </small>
          </div>
        </div>
        {football && (
          <small className="form-hint">
            Kuota fun football = formasi x jumlah tim. Jumlah tim dan formasi tidak bisa diubah setelah event punya pertandingan, dan kuota tidak boleh turun di bawah jumlah peserta.
          </small>
        )}
      </fieldset>

      {pesan.teks && (
        <p className={pesan.galat ? "pesan-status pesan-galat" : "pesan-status"}>
          {pesan.teks}
        </p>
      )}

      <div className="actions">
        <button type="button" onClick={onCancel}>
          Batal
        </button>
        <button onClick={handleSave} disabled={loading}>
          {loading ? "Menyimpan..." : "Simpan"}
        </button>
        {football && (
          <button onClick={handleSaveAndRandomize} className="primary-action" disabled={loading}>
            {loading ? "Memproses..." : "Simpan & Drawing tim"}
          </button>
        )}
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
 * Status bayar + catatan satu peserta (admin). Checkbox langsung disimpan;
 * catatan disimpan saat blur atau tombol Simpan, hanya bila berubah.
 */
function PembayaranPeserta({ eventId, participant, onUpdated }) {
  const [sudahBayar, setSudahBayar] = useState(participant.sudahBayar === true);
  const [catatan, setCatatan] = useState(participant.catatan || "");
  const [savingBayar, setSavingBayar] = useState(false);
  const [savingCatatan, setSavingCatatan] = useState(false);
  const [error, setError] = useState("");
  // Ref: cegah klik ganda sebelum state "menyimpan" sempat dirender.
  const bayarBusy = useRef(false);
  const catatanBusy = useRef(false);

  const catatanTersimpan = participant.catatan || "";
  const catatanBerubah = normalisasiCatatan(catatan) !== catatanTersimpan;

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
        setCatatan(row.catatan || "");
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
    <div className="pembayaran-peserta">
      <label className="pembayaran-check">
        <input
          type="checkbox"
          checked={sudahBayar}
          onChange={handleBayar}
          disabled={savingBayar}
        />
        {savingBayar ? "Menyimpan..." : "Sudah bayar"}
      </label>
      <div className="pembayaran-catatan">
        <textarea
          rows="1"
          value={catatan}
          placeholder="Catatan (opsional)"
          aria-label={`Catatan untuk ${participant.player?.nama || "peserta"}`}
          onChange={(e) => setCatatan(e.target.value)}
          onBlur={handleSimpanCatatan}
          disabled={savingCatatan}
        />
        <button
          type="button"
          onClick={handleSimpanCatatan}
          disabled={savingCatatan || !catatanBerubah}
        >
          {savingCatatan ? "Menyimpan..." : "Simpan catatan"}
        </button>
      </div>
      {error && <p className="login-error pembayaran-error">{error}</p>}
    </div>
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
  const posisiDipilih = posisi && posisiTersedia(posisi) ? posisi : POSISI_LIST.find(posisiTersedia) || "";
  const nonFootballPenuh = !football && quota?.kuota?.total !== null && quota?.kuota?.sisa <= 0;

  const handleDaftar = async () => {
    setLoading(true);
    setError("");
    setInfo("");
    try {
      await registerForEvent(event.id, football ? posisiDipilih : undefined);
      setInfo("Berhasil mendaftar.");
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
        {event.status !== "open" && (
          <p>
            <strong>Pendaftaran:</strong> <span className="text-closed">Ditutup</span>
            <span className="registration-muted"> - {translateError("Registration for this event is not open.")}</span>
          </p>
        )}
        {error && <p className="login-error">{error}</p>}
        {loading ? (
          <p className="registration-muted">Memuat status pendaftaran...</p>
        ) : (
          <button type="button" onClick={loadQuota}>
            {event.status === "open" ? "Muat ulang status" : "Lihat status & kuota"}
          </button>
        )}
      </div>
    );
  }

  const { statusPendaftaran, terdaftarSaya } = quota;
  const terbuka = statusPendaftaran?.terbuka;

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
        <strong>HTM:</strong> {formatRupiah(event.htm)}
      </p>
      <div>
        <strong>Sisa kuota:</strong> <QuotaSummary quota={quota} />
      </div>

      {terdaftarSaya ? (
        <div className="registration-actions">
          <span className="badge-success">
            Anda terdaftar{terdaftarSaya.posisi ? ` (${terdaftarSaya.posisi})` : ""}
          </span>
          <BayarBadge sudahBayar={terdaftarSaya.sudahBayar === true} htm={event.htm} />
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
                {!posisiDipilih && <option value="">Semua posisi penuh</option>}
                {POSISI_LIST.map((pos) => (
                  <option key={pos} value={pos} disabled={!posisiTersedia(pos)}>
                    {pos}
                    {posisiTersedia(pos) ? ` (sisa ${perPosisi[pos].sisa})` : " (penuh)"}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              className="primary-action"
              onClick={handleDaftar}
              disabled={loading || (football ? !posisiDipilih : nonFootballPenuh)}
            >
              {nonFootballPenuh ? "Kuota penuh" : "Daftar"}
            </button>
          </div>
        )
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
  const isAdmin = useIsAdmin();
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
  const [showParticipantsModal, setShowParticipantsModal] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [selectedQuota, setSelectedQuota] = useState(null);
  const [availablePlayers, setAvailablePlayers] = useState([]);
  const [participants, setParticipants] = useState([]);
  const [loading, setLoading] = useState(false);
  // Pesan status: { teks, galat } (bukan menebak dari awalan "Gagal").
  const [pesan, setPesan] = useState({ teks: "", galat: false });
  const [pesanModal, setPesanModal] = useState({ teks: "", galat: false });
  const setMessage = (teks, galat = false) => setPesan({ teks, galat });
  const setModalMessage = (teks, galat = false) => setPesanModal({ teks, galat });
  const [attendanceEvent, setAttendanceEvent] = useState(null);
  const [participantFormData, setParticipantFormData] = useState({
    playerId: "",
    posisiUntukEvent: "DEF",
  });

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
      if (id !== permintaanRef.current) return;
      const total = Number(hasil.pagination?.total ?? hasil.events.length) || 0;
      // Halaman kosong di luar jangkauan (mis. setelah hapus event terakhir di halaman itu, atau
      // "hal" di URL lebih besar dari total halaman): ganti URL ke halaman terakhir yang ada;
      // bila total 0, "hal" dihapus (halaman 1).
      if (hasil.events.length === 0 && halaman > 1) {
        const halamanTerakhir = Math.max(1, Math.ceil(total / PER_HALAMAN));
        if (halamanTerakhir < halaman) {
          tulisUrl(filter, halamanTerakhir, { replace: true });
          return;
        }
      }
      setEvents(hasil.events);
      setTotalEvent(total);
    } catch (err) {
      if (id !== permintaanRef.current || err?.name === "AbortError") return;
      setEvents([]);
      setTotalEvent(0);
      setErrorDaftar(`Gagal memuat event. ${err.message}`);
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

  const fetchPlayers = useCallback(async () => {
    try {
      const data = await apiJson("/players?isActive=true");
      setAvailablePlayers(data?.data || []);
    } catch (err) {
      console.error("Failed to fetch players:", err);
    }
  }, []);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  useEffect(() => {
    if (isAdmin) fetchPlayers();
  }, [isAdmin, fetchPlayers]);

  const handleFormSaved = () => {
    setView("list");
    setEditingEvent(null);
    setMessage(editingEvent ? "Event berhasil diupdate" : "Event berhasil dibuat");
    fetchEvents();
  };

  const handleFormCancel = () => {
    setView("list");
    setEditingEvent(null);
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

  /** Buka/tutup pendaftaran cepat (PUT status). */
  const handleSetStatus = async (event, status) => {
    setLoading(true);
    setMessage("");
    try {
      await apiJson(`/events/${event.id}`, { method: "PUT", body: { status } });
      setMessage(
        status === "open"
          ? `Pendaftaran "${event.judul}" dibuka.`
          : `Pendaftaran "${event.judul}" ditutup.`
      );
      fetchEvents();
    } catch (err) {
      setMessage(`Gagal: ${err.message}`, true);
    }
    setLoading(false);
  };

  const reloadParticipants = async (eventId) => {
    const [data, quota] = await Promise.all([
      apiJson(`/events/${eventId}/participants`),
      getEventQuota(eventId),
    ]);
    setParticipants(data?.data || []);
    setSelectedQuota(quota);
  };

  const handleManageParticipants = async (event) => {
    setSelectedEvent(event);
    setSelectedQuota(null);
    setModalMessage("");
    setLoading(true);
    try {
      await reloadParticipants(event.id);
      setShowParticipantsModal(true);
    } catch (err) {
      setMessage(`Gagal memuat peserta. ${err.message}`, true);
    }
    setLoading(false);
  };

  const closeParticipantsModal = () => {
    setShowParticipantsModal(false);
    // Jumlah peserta di kartu bisa berubah.
    fetchEvents();
  };

  const handleAddParticipant = async (e) => {
    e.preventDefault();
    if (!participantFormData.playerId) {
      setModalMessage("Gagal: Pilih pemain terlebih dahulu.", true);
      return;
    }
    setLoading(true);
    setModalMessage("");
    try {
      const body = { playerId: Number(participantFormData.playerId) };
      if (isFootball(selectedEvent)) body.posisiUntukEvent = participantFormData.posisiUntukEvent;
      await apiJson(`/events/${selectedEvent.id}/participants`, { method: "POST", body });
      setParticipantFormData({ ...participantFormData, playerId: "" });
      setModalMessage("Peserta ditambahkan.");
      await reloadParticipants(selectedEvent.id);
    } catch (err) {
      setModalMessage(`Gagal: ${err.message}`, true);
    }
    setLoading(false);
  };

  const handleRemoveParticipant = async (participant) => {
    const participantId = participant.id;
    const pesan = participant.sudahBayar
      ? "Peserta ini sudah bayar. Hapus tetap? Urus pengembalian dana secara manual."
      : "Hapus peserta ini?";
    if (!confirm(pesan)) return;
    setLoading(true);
    setModalMessage("");
    try {
      await apiJson(`/events/${selectedEvent.id}/participants/${participantId}`, {
        method: "DELETE",
      });
      await reloadParticipants(selectedEvent.id);
    } catch (err) {
      setModalMessage(`Gagal: ${err.message}`, true);
    }
    setLoading(false);
  };

  /** Gabungkan baris peserta terbaru dari endpoint pembayaran (player lama dipertahankan bila tidak ada). */
  const handleParticipantUpdated = (row) => {
    setParticipants((list) =>
      list.map((p) => (p.id === row.id ? { ...p, ...row, player: row.player || p.player } : p))
    );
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
        editingEvent={editingEvent}
        onSaved={handleFormSaved}
        onCancel={handleFormCancel}
      />
    );
  }

  const selectedFootball = isFootball(selectedEvent);
  // Ringkasan pembayaran (admin): dihitung dari status yang sudah tersimpan.
  const jumlahSudahBayar = participants.filter((p) => p.sudahBayar === true).length;
  const htmTerpilih = Number(selectedEvent?.htm);
  const adaHtm = Number.isInteger(htmTerpilih) && htmTerpilih > 0;
  const sisaPosisi = (pos) => selectedQuota?.kuota?.perPosisi?.[pos]?.sisa;

  return (
    <div>
      <h2>{isAdmin ? "Kelola Event" : "Event"}</h2>

      <PanelCariEvent
        key={`${kunciFilter}|${versiPanel}`}
        filter={filter}
        onTerapkan={handleTerapkanFilter}
        onReset={handleResetFilter}
        terbuka={filterTerbuka}
        onToggle={() => setFilterTerbuka((v) => !v)}
      />

      <div className="aksi-halaman">
        {isAdmin && <button onClick={() => { setEditingEvent(null); setView("form"); }} className="tombol-utama tombol-penuh-hp">
          + Buat Event Baru
        </button>}
      </div>

      {pesan.teks && (
        <p className={pesan.galat ? "pesan-status pesan-galat" : "pesan-status"}>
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
          return (
            <div key={event.id} className="event-card">
              <h3>{event.judul}</h3>
              <div className="badge-row">
                <span className={`badge badge-jenis-${football ? "football" : "non-football"}`}>
                  {jenisLabel(event.jenis)}
                </span>
                <span className={`badge badge-status-${event.status}`}>{statusLabel(event.status)}</span>
                {isAdmin && kehadiranDikonfirmasi(event) && (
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
              <p><strong>HTM:</strong> {formatRupiah(event.htm)}</p>
              <p><strong>Peserta:</strong> {kuotaRingkas(event)}</p>
              {event.batasDaftar && (
                <p><strong>Batas daftar:</strong> {formatDateTime(event.batasDaftar)}</p>
              )}
              {event.notes && <p><em>{event.notes}</em></p>}
              {!isAdmin && (
                <MemberRegistration event={event} user={user} onChanged={fetchEvents} />
              )}
              <div className="event-actions">
                <button
                  onClick={() =>
                    navigate(`/events/${event.id}`, {
                      state: { kembaliKe: `/events${location.search}` },
                    })
                  }
                >
                  Detail
                </button>
                {isAdmin && <button onClick={() => { setEditingEvent(event); setView("form"); }}>Edit</button>}
                <button onClick={() => handleManageParticipants(event)}>Peserta</button>
                {football && punyaTim(event) && (
                  <button onClick={() => openTeamsPage(event.id)}>Lihat tim</button>
                )}
                {football && punyaTim(event) && STATUS_JADWAL.includes(event.status) && (
                  <button onClick={() => openMatchesPage(event.id)}>Pertandingan</button>
                )}
                <button onClick={() => openDocsPage(event.id)}>Dokumentasi</button>
                {isAdmin && <>
                {(event.status === "draft" || event.status === "closed") && !kehadiranDikonfirmasi(event) &&
                  !((event._count?.assignments || 0) > 0) && (
                  <button onClick={() => handleSetStatus(event, "open")} disabled={loading}>
                    Buka Pendaftaran
                  </button>
                )}
                {event.status === "open" && (
                  <button onClick={() => handleSetStatus(event, "closed")} disabled={loading}>
                    Tutup Pendaftaran
                  </button>
                )}
                {STATUS_KEHADIRAN.includes(event.status) && (
                  <button onClick={() => setAttendanceEvent(event)} disabled={loading}>
                    Kehadiran
                  </button>
                )}
                {football && (
                  <button
                    onClick={() => openTeamsPage(event.id)}
                    className="primary-action"
                    disabled={(event._count?.participants || 0) === 0}
                  >
                    Drawing tim
                  </button>
                )}
                <button onClick={() => handleDeleteEvent(event.id)} className="tombol-bahaya">
                  Hapus
                </button>
                </>}
              </div>
            </div>
          );
        })}
      </div>

      {events.length === 0 && !memuatDaftar && !errorDaftar && (
        <p className="pesan-kosong">
          {filterAktif
            ? "Tidak ada event yang cocok."
            : isAdmin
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
      {isAdmin && attendanceEvent && (
        <AttendancePanel
          event={attendanceEvent}
          onClose={() => setAttendanceEvent(null)}
          onChanged={fetchEvents}
        />
      )}

      {/* Manage Participants Modal */}
      {showParticipantsModal && selectedEvent && (
        <div className="modal-overlay" onClick={closeParticipantsModal}>
          <div className="modal modal-lebar" onClick={(e) => e.stopPropagation()}>
            <h3>{isAdmin ? "Kelola Peserta" : "Peserta"} - {selectedEvent.judul}</h3>

            {isAdmin && <fieldset className="config-section bagian-rapat">
              <legend><h4>Tambah Peserta</h4></legend>
              <form onSubmit={handleAddParticipant}>
                <div className="baris-isian">
                  <div className="form-group isian-lebar">
                    <label>Pemain</label>
                    <select
                      value={participantFormData.playerId}
                      onChange={(e) =>
                        setParticipantFormData({ ...participantFormData, playerId: e.target.value })
                      }
                    >
                      <option value="">Pilih pemain</option>
                      {availablePlayers.map((player) => (
                        <option key={player.id} value={player.id}>
                          {player.nama} ({player.posisiDefault} - Pot {player.skillPot})
                        </option>
                      ))}
                    </select>
                  </div>
                  {selectedFootball && (
                    <div className="form-group">
                      <label>Posisi</label>
                      <select
                        value={participantFormData.posisiUntukEvent}
                        onChange={(e) =>
                          setParticipantFormData({ ...participantFormData, posisiUntukEvent: e.target.value })
                        }
                      >
                        {POSISI_LIST.map((pos) => {
                          const sisa = sisaPosisi(pos);
                          return (
                            <option key={pos} value={pos}>
                              {pos}
                              {sisa === null || sisa === undefined ? "" : sisa > 0 ? ` (sisa ${sisa})` : " (penuh)"}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  )}
                  <button type="submit" className="primary-action" disabled={loading}>
                    Tambah
                  </button>
                </div>
              </form>
            </fieldset>}

            {pesanModal.teks && (
              <p className={pesanModal.galat ? "pesan-status pesan-galat" : "pesan-status"}>
                {pesanModal.teks}
              </p>
            )}

            <div className="participant-summary">
              <strong>{selectedFootball ? "Kuota per posisi:" : "Kuota peserta:"}</strong>{" "}
              {selectedQuota ? <QuotaSummary quota={selectedQuota} /> : "-"}
              <div className="pembayaran-ringkasan">
                <span>
                  <strong>HTM:</strong> {formatRupiah(selectedEvent.htm)}
                </span>
                {isAdmin && (
                  <span>
                    <strong>Sudah bayar:</strong> {jumlahSudahBayar} / {participants.length}
                  </span>
                )}
                {isAdmin && adaHtm && (
                  <span>
                    <strong>Terkumpul (perkiraan):</strong> {formatRupiah(jumlahSudahBayar * htmTerpilih)}
                  </span>
                )}
              </div>
            </div>

            <div>
              <h4>Peserta ({participants.length})</h4>
              <div className="gulir-modal">
                {participants.map((p) => (
                  <div key={p.id} className="peserta-row">
                  <div className="peserta-row-main">
                    <div>
                      <strong>{p.player.nama}</strong>
                      <span className="teks-lemah peserta-info">
                        {selectedFootball && <>Posisi: {p.posisiUntukEvent} | </>}
                        Pot: {p.player.skillPot}
                      </span>
                      {p.didaftarkanOleh === "self" && (
                        <span className="badge-warning">daftar sendiri</span>
                      )}
                    </div>
                    {isAdmin && <button
                      onClick={() => handleRemoveParticipant(p)}
                      className="tombol-bahaya"
                    >
                      Hapus
                    </button>}
                  </div>
                  {isAdmin && (
                    <PembayaranPeserta
                      // Remount saat data server berubah (muat ulang/tab lain), agar
                      // checkbox dan catatan tidak menampilkan nilai lama.
                      key={`${p.id}-${p.sudahBayar === true}-${p.catatan ?? ""}`}
                      eventId={selectedEvent.id}
                      participant={p}
                      onUpdated={handleParticipantUpdated}
                    />
                  )}
                  </div>
                ))}
              </div>
              {participants.length === 0 && (
                <p className="pesan-kosong">
                  {isAdmin ? "Belum ada peserta. Tambahkan pemain di atas." : "Belum ada peserta."}
                </p>
              )}
            </div>

            <div className="modal-actions">
              <button onClick={closeParticipantsModal}>Tutup</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default EventManagementPage;
