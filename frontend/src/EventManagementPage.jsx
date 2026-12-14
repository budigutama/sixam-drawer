import { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import AttendancePanel from "./AttendancePanel";
import BayarBadge from "./BayarBadge";

import {
  apiJson,
  cancelEventRegistration,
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

const formatDateTime = (dateString) =>
  new Date(dateString).toLocaleString("id-ID", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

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
  const [message, setMessage] = useState("");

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
   * (/api/config); config itu hanya untuk pengacakan generik di halaman "/".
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
      setMessage(`Error: ${invalid}`);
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
      setMessage(`Error: ${err.message}`);
    }
    setLoading(false);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const invalid = validateForm();
    if (invalid) {
      setMessage(`Error: ${invalid}`);
      return;
    }
    if (!setujuPenyesuaianPoin()) return;
    setLoading(true);
    setMessage("");
    try {
      await saveEvent();
      onSaved();
    } catch (err) {
      setMessage(`Error: ${err.message}`);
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
          <label>Notes</label>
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

      {message && (
        <p style={{ color: message.startsWith("Error") ? "#f66" : "#646cff", fontStyle: "italic" }}>
          {message}
        </p>
      )}

      <div className="actions">
        <button type="button" onClick={onCancel} style={{ marginRight: "1rem" }}>
          Batal
        </button>
        <button onClick={handleSave} disabled={loading} style={{ marginRight: "1rem" }}>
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

function EventManagementPage() {
  const navigate = useNavigate();
  const isAdmin = useIsAdmin();
  const user = useCurrentUser();
  const [view, setView] = useState("list");
  const [events, setEvents] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [jenisFilter, setJenisFilter] = useState("");
  const [editingEvent, setEditingEvent] = useState(null);
  const [showParticipantsModal, setShowParticipantsModal] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [selectedQuota, setSelectedQuota] = useState(null);
  const [availablePlayers, setAvailablePlayers] = useState([]);
  const [participants, setParticipants] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [modalMessage, setModalMessage] = useState("");
  const [attendanceEvent, setAttendanceEvent] = useState(null);
  const [participantFormData, setParticipantFormData] = useState({
    playerId: "",
    posisiUntukEvent: "DEF",
  });

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.append("status", statusFilter);
      if (jenisFilter) params.append("jenis", jenisFilter);
      const data = await apiJson(`/events?${params}`);
      setEvents(data?.events || []);
    } catch (err) {
      setMessage(`Error: Gagal memuat event. ${err.message}`);
    }
    setLoading(false);
  }, [statusFilter, jenisFilter]);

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
      setMessage(`Error: ${err.message}`);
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
      setMessage(`Error: ${err.message}`);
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
      setMessage(`Error: Gagal memuat peserta. ${err.message}`);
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
      setModalMessage("Error: Pilih player terlebih dahulu");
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
      setModalMessage(`Error: ${err.message}`);
    }
    setLoading(false);
  };

  const handleRemoveParticipant = async (participant) => {
    const participantId = participant.id;
    const pesan = participant.sudahBayar
      ? "Peserta ini sudah bayar. Hapus tetap? Urus pengembalian dana secara manual."
      : "Hapus participant ini?";
    if (!confirm(pesan)) return;
    setLoading(true);
    setModalMessage("");
    try {
      await apiJson(`/events/${selectedEvent.id}/participants/${participantId}`, {
        method: "DELETE",
      });
      await reloadParticipants(selectedEvent.id);
    } catch (err) {
      setModalMessage(`Error: ${err.message}`);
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
      <h2>{isAdmin ? "Event Management" : "Event"}</h2>

      <fieldset className="config-section">
        <legend>
          <h3>Filter</h3>
        </legend>
        <div style={{ display: "flex", gap: "1.5rem", flexWrap: "wrap" }}>
          <div>
            <label>Status: </label>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">Semua</option>
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label>Jenis: </label>
            <select value={jenisFilter} onChange={(e) => setJenisFilter(e.target.value)}>
              <option value="">Semua</option>
              {JENIS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </fieldset>

      <div style={{ marginTop: "1rem", marginBottom: "1rem" }}>
        {isAdmin && <button onClick={() => { setEditingEvent(null); setView("form"); }} className="primary-action">
          + Buat Event Baru
        </button>}
      </div>

      {message && (
        <p style={{ color: message.startsWith("Error") ? "#f66" : "#646cff", fontStyle: "italic" }}>
          {message}
        </p>
      )}
      {loading && <p>Loading...</p>}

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
                <button onClick={() => handleDeleteEvent(event.id)} style={{ backgroundColor: "#555" }}>
                  Hapus
                </button>
                </>}
              </div>
            </div>
          );
        })}
      </div>

      {events.length === 0 && !loading && (
        <p style={{ textAlign: "center", color: "#aaa", marginTop: "2rem" }}>
          {isAdmin
            ? 'Belum ada event. Klik "Buat Event Baru" untuk membuat event.'
            : "Belum ada event."}
        </p>
      )}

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
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "800px" }}>
            <h3>{isAdmin ? "Kelola Peserta" : "Peserta"} - {selectedEvent.judul}</h3>

            {isAdmin && <fieldset className="config-section" style={{ marginBottom: "1rem" }}>
              <legend><h4>Tambah Peserta</h4></legend>
              <form onSubmit={handleAddParticipant}>
                <div style={{ display: "flex", gap: "1rem", alignItems: "flex-end" }}>
                  <div className="form-group" style={{ flex: 2, marginBottom: 0 }}>
                    <label>Player</label>
                    <select
                      value={participantFormData.playerId}
                      onChange={(e) =>
                        setParticipantFormData({ ...participantFormData, playerId: e.target.value })
                      }
                    >
                      <option value="">Pilih Player</option>
                      {availablePlayers.map((player) => (
                        <option key={player.id} value={player.id}>
                          {player.nama} ({player.posisiDefault} - Pot {player.skillPot})
                        </option>
                      ))}
                    </select>
                  </div>
                  {selectedFootball && (
                    <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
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

            {modalMessage && (
              <p style={{ color: modalMessage.startsWith("Error") ? "#f66" : "#646cff", fontStyle: "italic" }}>
                {modalMessage}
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
              <div style={{ maxHeight: "420px", overflowY: "auto" }}>
                {participants.map((p) => (
                  <div key={p.id} className="peserta-row">
                  <div className="peserta-row-main">
                    <div>
                      <strong>{p.player.nama}</strong>
                      <span style={{ marginLeft: "1rem", color: "#aaa" }}>
                        {selectedFootball && <>Posisi: {p.posisiUntukEvent} | </>}
                        Pot: {p.player.skillPot}
                      </span>
                      {p.didaftarkanOleh === "self" && (
                        <span className="badge-warning">daftar sendiri</span>
                      )}
                    </div>
                    {isAdmin && <button
                      onClick={() => handleRemoveParticipant(p)}
                      style={{ backgroundColor: "#555", padding: "0.3rem 0.6rem" }}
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
                <p style={{ textAlign: "center", color: "#aaa", padding: "2rem" }}>
                  {isAdmin ? "Belum ada peserta. Tambahkan player di atas." : "Belum ada peserta."}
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
