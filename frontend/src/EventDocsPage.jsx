import { useState, useEffect, useCallback, useRef } from "react";
import { Link, useParams } from "react-router-dom";
import {
  apiJson,
  getEventDokumentasi,
  hapusDokumentasi,
  tambahDokumentasi,
  ubahDokumentasi,
  useBisa,
} from "./api";
import { KAP } from "./peran";
import { propMemuat } from "./sedangMemuat";

const STATUS_LABEL = {
  draft: "Draft",
  open: "Dibuka",
  closed: "Ditutup",
  completed: "Selesai",
};
const JENIS_DOKUMENTASI = [
  { value: "foto", label: "Foto" },
  { value: "video", label: "Video" },
  { value: "lainnya", label: "Lainnya" },
];
const JENIS_LABEL = Object.fromEntries(JENIS_DOKUMENTASI.map((j) => [j.value, j.label]));
// Sama dengan batas server (dokumentasiService).
const MAKS_LINK = 20;
const MAKS_URL = 2048;
const MAKS_JUDUL = 120;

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

/**
 * Cek ulang di klien: hanya URL https yang boleh menjadi href.
 * @returns {URL|null} URL terurai bila aman, selain itu null (ditampilkan sebagai teks biasa).
 */
function parseHttpsUrl(url) {
  if (typeof url !== "string" || url === "") return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname ? parsed : null;
  } catch {
    return null;
  }
}

/** Validasi form di klien (server tetap memvalidasi ulang). Mengembalikan pesan galat atau "". */
function cekForm({ url, judul }) {
  const u = url.trim();
  if (!u) return "Link wajib diisi.";
  const parsed = u.startsWith("https://") ? parseHttpsUrl(u) : null;
  // Panjang dihitung dari bentuk ternormalisasi (new URL().href), sama seperti yang disimpan server.
  if ((parsed ? parsed.href : u).length > MAKS_URL) return `Link maksimal ${MAKS_URL} karakter.`;
  if (!parsed) return "Link harus berupa alamat https yang valid.";
  if (judul.trim().length > MAKS_JUDUL) return `Judul maksimal ${MAKS_JUDUL} karakter.`;
  return "";
}

/** Form tambah/ubah link (kelolaEvent). */
function DokumentasiForm({ initial, submitLabel, busy, onSubmit, onCancel, idPrefix }) {
  const [url, setUrl] = useState(initial?.url || "");
  const [judul, setJudul] = useState(initial?.judul || "");
  const [jenis, setJenis] = useState(initial?.jenis || "lainnya");
  const [formError, setFormError] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    const pesan = cekForm({ url, judul });
    setFormError(pesan);
    if (pesan) return;
    const ok = await onSubmit({ url: url.trim(), judul: judul.trim() || null, jenis });
    if (ok && !initial) {
      setUrl("");
      setJudul("");
      setJenis("lainnya");
    }
  };

  return (
    <form className="doc-form" onSubmit={submit} noValidate>
      <div className="form-group">
        <label htmlFor={`${idPrefix}-url`}>Link (https)</label>
        <input
          id={`${idPrefix}-url`}
          type="text"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://..."
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          disabled={busy}
          required
        />
      </div>
      <div className="form-row">
        <div className="form-group">
          <label htmlFor={`${idPrefix}-judul`}>Judul (opsional)</label>
          <input
            id={`${idPrefix}-judul`}
            type="text"
            placeholder="mis. Album foto pertandingan"
            value={judul}
            maxLength={MAKS_JUDUL}
            onChange={(e) => setJudul(e.target.value)}
            disabled={busy}
          />
        </div>
        <div className="form-group doc-form-jenis">
          <label htmlFor={`${idPrefix}-jenis`}>Jenis</label>
          <select
            id={`${idPrefix}-jenis`}
            value={jenis}
            onChange={(e) => setJenis(e.target.value)}
            disabled={busy}
          >
            {JENIS_DOKUMENTASI.map((j) => (
              <option key={j.value} value={j.value}>
                {j.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      {formError && <p className="login-error">{formError}</p>}
      <div className="event-actions">
        <button type="submit" className="primary-action" disabled={busy}>
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={busy}>
            Batal
          </button>
        )}
      </div>
    </form>
  );
}

/** Badge jenis dokumentasi (Foto/Video/Lainnya). Dipakai juga di kartu Beranda. */
export function BadgeJenisDokumentasi({ jenis }) {
  return <span className={`badge doc-jenis doc-jenis-${jenis}`}>{JENIS_LABEL[jenis] || "Lainnya"}</span>;
}

/**
 * Teks/tautan satu link. Hanya URL https yang menjadi <a>; hostname selalu ditampilkan.
 * Diekspor untuk kartu "Hasil event terakhir" di Beranda.
 */
export function DokumentasiLink({ item }) {
  const parsed = parseHttpsUrl(item.url);
  if (!parsed) {
    return (
      <div className="doc-link">
        <span className="doc-link-title">{item.judul || "Link tidak valid"}</span>
        <span className="doc-link-host doc-link-raw">{String(item.url ?? "")}</span>
        <span className="form-hint">Link tidak bisa dibuka karena bukan alamat https yang valid.</span>
      </div>
    );
  }
  return (
    <div className="doc-link">
      <a className="doc-link-title" href={parsed.href} target="_blank" rel="noopener noreferrer">
        {item.judul || parsed.hostname}
      </a>
      <span className="doc-link-host">{parsed.hostname}</span>
    </div>
  );
}

/**
 * Daftar link dokumentasi. Tanpa props kelola: hanya baca.
 * kelolaEvent: onEdit/onDelete/onMove dan editingId + renderEditForm untuk ubah di tempat.
 */
export function DokumentasiList({ items, bisaKelolaEvent = false, busy = false, editingId, onEdit, onDelete, onMove, renderEditForm }) {
  if (!items.length) {
    return <p className="registration-muted">Belum ada dokumentasi.</p>;
  }
  return (
    <ul className="doc-list">
      {items.map((item, index) => (
        <li key={item.id} className="doc-item">
          {bisaKelolaEvent && editingId === item.id && renderEditForm ? (
            renderEditForm(item)
          ) : (
            <>
              <div className="doc-item-main">
                <BadgeJenisDokumentasi jenis={item.jenis} />
                <DokumentasiLink item={item} />
              </div>
              {bisaKelolaEvent && (
                <div className="event-actions doc-item-actions">
                  <button
                    type="button"
                    onClick={() => onMove(index, -1)}
                    disabled={busy || index === 0}
                    aria-label="Naikkan urutan"
                    title="Naikkan urutan"
                  >
                    &uarr;
                  </button>
                  <button
                    type="button"
                    onClick={() => onMove(index, 1)}
                    disabled={busy || index === items.length - 1}
                    aria-label="Turunkan urutan"
                    title="Turunkan urutan"
                  >
                    &darr;
                  </button>
                  <button type="button" onClick={() => onEdit(item.id)} disabled={busy}>
                    Ubah
                  </button>
                  <button type="button" onClick={() => onDelete(item)} disabled={busy} className="doc-delete">
                    Hapus
                  </button>
                </div>
              )}
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

function EventDocsPage() {
  const { id } = useParams();
  const bisaKelolaEvent = useBisa(KAP.KELOLA_EVENT);

  const [event, setEvent] = useState(null);
  const [items, setItems] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    setNotFound(false);
    // Daftar link menentukan halaman; judul event hanya pelengkap.
    const [eventRes, docsRes] = await Promise.allSettled([apiJson(`/events/${id}`), getEventDokumentasi(id)]);
    if (docsRes.status === "fulfilled") {
      setItems(docsRes.value);
      setEvent(eventRes.status === "fulfilled" ? eventRes.value?.data || null : null);
    } else if (docsRes.reason?.status === 404) {
      setNotFound(true);
    } else {
      setLoadError(docsRes.reason?.message || "Terjadi kesalahan.");
    }
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // Penjaga sinkron agar klik beruntun tidak menjalankan dua aksi sekaligus.
  const runningRef = useRef(false);

  /**
   * Jalankan aksi admin; daftar dari server menggantikan data. Mengembalikan true bila berhasil.
   * Bila gagal karena 404/409/5xx/jaringan (atau `muatUlangSaatGagal`), daftar dimuat ulang
   * tepat sekali agar sesuai server.
   */
  const run = async (fn, successMessage, { muatUlangSaatGagal = false } = {}) => {
    if (runningRef.current) return false;
    runningRef.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const list = await fn();
      setItems(list);
      setMessage(successMessage);
      return true;
    } catch (err) {
      const status = typeof err?.status === "number" ? err.status : 0;
      const galatServer = status >= 500;
      const galatJaringan = status === 0;
      let pesan = galatJaringan
        ? "Tidak dapat terhubung ke server. Periksa koneksi internet Anda."
        : err?.message || "Terjadi kesalahan.";
      if (galatServer || galatJaringan) pesan += " Data mungkin sudah tersimpan; daftar dimuat ulang.";
      setError(pesan);
      if (muatUlangSaatGagal || galatServer || galatJaringan || status === 404 || status === 409) {
        load();
      }
      return false;
    } finally {
      runningRef.current = false;
      setBusy(false);
    }
  };

  const handleTambah = (link) => run(() => tambahDokumentasi(id, link), "Link dokumentasi ditambahkan.");

  const handleUbah = async (itemId, link) => {
    const ok = await run(() => ubahDokumentasi(id, itemId, link), "Link dokumentasi diperbarui.");
    if (ok) setEditingId(null);
    return ok;
  };

  const handleHapus = (item) => {
    const nama = item.judul || parseHttpsUrl(item.url)?.hostname || "link ini";
    if (!window.confirm(`Hapus link dokumentasi "${nama}"?`)) return;
    if (editingId === item.id) setEditingId(null);
    run(() => hapusDokumentasi(id, item.id), "Link dokumentasi dihapus.");
  };

  /**
   * Naik/turun: selalu menomori ulang 1..n dari urutan tampil sekarang (aman walau ada
   * urutan kembar), lalu PUT berurutan hanya untuk link yang nilai urutannya berubah.
   * Gagal di tengah (sebagian PUT sudah tersimpan): run() memuat ulang sekali.
   */
  const handleMove = (index, arah) => {
    const target = index + arah;
    if (!items || target < 0 || target >= items.length) return;
    const baru = [...items];
    [baru[index], baru[target]] = [baru[target], baru[index]];
    const perubahan = baru
      .map((item, i) => ({ id: item.id, urutan: i + 1, lama: item.urutan }))
      .filter((p) => p.lama !== p.urutan);
    if (!perubahan.length) return;
    run(
      async () => {
        let list = items;
        for (const p of perubahan) {
          list = await ubahDokumentasi(id, p.id, { urutan: p.urutan });
        }
        return list;
      },
      "Urutan diperbarui.",
      { muatUlangSaatGagal: true }
    );
  };

  const header = (
    <p className="match-nav mt-0">
      <Link to="/events">&larr; Kembali ke daftar event</Link>
      <Link to={`/events/${id}`}>Ringkasan event</Link>
    </p>
  );

  if (loading && !items) {
    return (
      <div>
        {header}
        <p>Memuat...</p>
      </div>
    );
  }

  if (notFound) {
    return (
      <div>
        {header}
        <div className="centered-message">
          <h2>Event tidak ditemukan.</h2>
        </div>
      </div>
    );
  }

  if (loadError || !items) {
    return (
      <div>
        {header}
        <p className="login-error">Gagal memuat dokumentasi: {loadError || "data kosong"}</p>
        <button type="button" onClick={load}>
          Coba lagi
        </button>
      </div>
    );
  }

  const penuh = items.length >= MAKS_LINK;

  return (
    <div className="docs-page">
      {header}
      <div className="page-header">
        <h2>Dokumentasi{event?.judul ? ` - ${event.judul}` : ""}</h2>
        <div className="header-actions">
          <button type="button" onClick={load} {...propMemuat(loading)} disabled={loading || busy}>
            {loading ? "Memuat..." : "Muat ulang"}
          </button>
        </div>
      </div>

      {event && (
        <div className="badge-row">
          <span className={`badge badge-status-${event.status}`}>{STATUS_LABEL[event.status] || event.status}</span>
          <span className="badge">{formatDateTime(event.tglEvent)}</span>
          {bisaKelolaEvent && (
            <span className="badge">
              {items.length} / {MAKS_LINK} link
            </span>
          )}
        </div>
      )}

      {message && <p className="registration-info">{message}</p>}
      {error && <p className="login-error">{error}</p>}

      {bisaKelolaEvent && (
        <fieldset className="config-section">
          <legend>
            <h3>Tambah link</h3>
          </legend>
          {penuh ? (
            <p className="form-hint">Satu event maksimal {MAKS_LINK} link dokumentasi. Hapus link lain untuk menambah.</p>
          ) : (
            <>
              <p className="form-hint mt-0">
                Hanya link https (mis. album Google Photos, folder Drive, YouTube). Pastikan pengaturan akses album
                sudah benar: siapa pun yang memegang link bisa membukanya.
              </p>
              <DokumentasiForm submitLabel="Tambah" busy={busy} onSubmit={handleTambah} idPrefix="doc-baru" />
            </>
          )}
        </fieldset>
      )}

      <fieldset className="config-section">
        <legend>
          <h3>Link dokumentasi</h3>
        </legend>
        <DokumentasiList
          items={items}
          bisaKelolaEvent={bisaKelolaEvent}
          busy={busy}
          editingId={editingId}
          onEdit={(itemId) => {
            setError("");
            setMessage("");
            setEditingId(itemId);
          }}
          onDelete={handleHapus}
          onMove={handleMove}
          renderEditForm={(item) => (
            <DokumentasiForm
              key={item.id}
              initial={item}
              submitLabel="Simpan"
              busy={busy}
              onSubmit={(link) => handleUbah(item.id, link)}
              onCancel={() => setEditingId(null)}
              idPrefix={`doc-${item.id}`}
            />
          )}
        />
        {items.length > 0 && (
          <p className="form-hint">Link dibuka di tab baru. Periksa nama situs (ditampilkan di bawah judul) sebelum membuka.</p>
        )}
      </fieldset>
    </div>
  );
}

export default EventDocsPage;
