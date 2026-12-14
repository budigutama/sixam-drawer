import { useState, useEffect, useCallback } from "react";
import { Link, useParams } from "react-router-dom";
import {
  apiJson,
  getEventDokumentasi,
  hapusDokumentasi,
  tambahDokumentasi,
  ubahDokumentasi,
  useIsAdmin,
} from "./api";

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
  if (u.length > MAKS_URL) return `Link maksimal ${MAKS_URL} karakter.`;
  if (!u.startsWith("https://") || !parseHttpsUrl(u)) return "Link harus berupa alamat https yang valid.";
  if (judul.trim().length > MAKS_JUDUL) return `Judul maksimal ${MAKS_JUDUL} karakter.`;
  return "";
}

/** Form tambah/ubah link (admin). */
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
          maxLength={MAKS_URL}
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

/** Teks/tautan satu link. Hanya URL https yang menjadi <a>; hostname selalu ditampilkan. */
function DokumentasiLink({ item }) {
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
      <a className="doc-link-title" href={item.url} target="_blank" rel="noopener noreferrer">
        {item.judul || parsed.hostname}
      </a>
      <span className="doc-link-host">{parsed.hostname}</span>
    </div>
  );
}

/**
 * Daftar link dokumentasi. Tanpa props admin: hanya baca.
 * Admin: onEdit/onDelete/onMove dan editingId + renderEditForm untuk ubah di tempat.
 */
export function DokumentasiList({ items, isAdmin = false, busy = false, editingId, onEdit, onDelete, onMove, renderEditForm }) {
  if (!items.length) {
    return <p className="registration-muted">Belum ada dokumentasi.</p>;
  }
  return (
    <ul className="doc-list">
      {items.map((item, index) => (
        <li key={item.id} className="doc-item">
          {isAdmin && editingId === item.id && renderEditForm ? (
            renderEditForm(item)
          ) : (
            <>
              <div className="doc-item-main">
                <span className={`badge doc-jenis doc-jenis-${item.jenis}`}>
                  {JENIS_LABEL[item.jenis] || "Lainnya"}
                </span>
                <DokumentasiLink item={item} />
              </div>
              {isAdmin && (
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
  const isAdmin = useIsAdmin();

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

  /** Jalankan aksi admin; daftar dari server menggantikan data. Mengembalikan true bila berhasil. */
  const run = async (fn, successMessage) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const list = await fn();
      setItems(list);
      setMessage(successMessage);
      return true;
    } catch (err) {
      setError(err.message);
      if (err.status === 404) {
        // Link atau event sudah tidak ada: muat ulang agar daftar sesuai server.
        load();
      }
      return false;
    } finally {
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
   * Naik/turun: tukar nilai urutan dua link (2 PUT). Bila urutan sama
   * (tidak unik di server), seluruh daftar dinomori ulang 1..n.
   */
  const handleMove = async (index, arah) => {
    const target = index + arah;
    if (!items || target < 0 || target >= items.length) return;
    const a = items[index];
    const b = items[target];
    const ok = await run(async () => {
      if (a.urutan !== b.urutan) {
        await ubahDokumentasi(id, a.id, { urutan: b.urutan });
        return ubahDokumentasi(id, b.id, { urutan: a.urutan });
      }
      const baru = [...items];
      [baru[index], baru[target]] = [baru[target], baru[index]];
      let list = items;
      for (let i = 0; i < baru.length; i += 1) {
        if (baru[i].urutan !== i + 1) {
          list = await ubahDokumentasi(id, baru[i].id, { urutan: i + 1 });
        }
      }
      return list;
    }, "Urutan diperbarui.");
    // Gagal di tengah (sebagian PUT sudah tersimpan): muat ulang agar urutan sesuai server.
    if (!ok) load();
  };

  const header = (
    <p style={{ marginTop: 0 }} className="match-nav">
      <Link to="/events">&larr; Kembali ke daftar event</Link>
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
          <button type="button" onClick={load} disabled={loading || busy}>
            {loading ? "Memuat..." : "Muat ulang"}
          </button>
        </div>
      </div>

      {event && (
        <div className="badge-row">
          <span className={`badge badge-status-${event.status}`}>{STATUS_LABEL[event.status] || event.status}</span>
          <span className="badge">{formatDateTime(event.tglEvent)}</span>
          {isAdmin && (
            <span className="badge">
              {items.length} / {MAKS_LINK} link
            </span>
          )}
        </div>
      )}

      {message && <p className="registration-info">{message}</p>}
      {error && <p className="login-error">{error}</p>}

      {isAdmin && (
        <fieldset className="config-section">
          <legend>
            <h3>Tambah link</h3>
          </legend>
          {penuh ? (
            <p className="form-hint">Satu event maksimal {MAKS_LINK} link dokumentasi. Hapus link lain untuk menambah.</p>
          ) : (
            <>
              <p className="form-hint" style={{ marginTop: 0 }}>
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
          isAdmin={isAdmin}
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
