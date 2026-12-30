import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import {
  ambilKeuanganEvent,
  batalPostingJurnalEvent,
  hapusBarisKeuangan,
  postingJurnalEvent,
  tambahBarisKeuangan,
  ubahBarisKeuangan,
  useBisa,
} from "./api";
import { KAP } from "./peran";
import { formatTanggalWaktuWib, teksHtmEvent } from "./format";
import {
  MAKS_BARIS,
  MAKS_KETERANGAN,
  TEKS_KONFIRMASI_BATAL_POSTING,
  alasanTidakBisaPosting,
  daftarKategori,
  formatRupiahKeuangan,
  infoSelisih,
  jurnalAktif,
  kelompokkanBaris,
  labelJenisJurnal,
  labelKategori,
  sudahDiposting,
  susunBodyBaris,
  teksDiposting,
  teksHtmOtomatis,
  teksKonfirmasiPosting,
  totalJurnal,
} from "./keuangan";
import { propMemuat } from "./sedangMemuat";

const STATUS_LABEL = {
  draft: "Draft",
  open: "Dibuka",
  closed: "Ditutup",
  completed: "Selesai",
};

/** Form tambah/ubah baris rekap (kelolaKeuangan). */
function BarisForm({ kategori, initial, submitLabel, busy, onSubmit, onCancel, idPrefix }) {
  const [kode, setKode] = useState(initial?.kategori || "");
  const [jumlah, setJumlah] = useState(initial ? String(initial.jumlah ?? "") : "");
  const [keterangan, setKeterangan] = useState(initial?.keterangan || "");
  const [formError, setFormError] = useState("");

  const pemasukan = kategori.filter((k) => k.tipe === "pemasukan");
  const pengeluaran = kategori.filter((k) => k.tipe === "pengeluaran");

  const submit = async (e) => {
    e.preventDefault();
    const hasil = susunBodyBaris({ kategori: kode, jumlah, keterangan }, kategori);
    setFormError(hasil.error || "");
    if (hasil.error) return;
    const ok = await onSubmit(hasil.body);
    if (ok && !initial) {
      setJumlah("");
      setKeterangan("");
    }
  };

  return (
    <form className="keuangan-form" onSubmit={submit} noValidate>
      <div className="form-row">
        <div className="form-group">
          <label htmlFor={`${idPrefix}-kategori`}>Kategori</label>
          <select
            id={`${idPrefix}-kategori`}
            value={kode}
            onChange={(e) => setKode(e.target.value)}
            disabled={busy}
            required
          >
            <option value="">Pilih kategori</option>
            <optgroup label="Pemasukan">
              {pemasukan.map((k) => (
                <option key={k.kode} value={k.kode}>
                  {k.kode === "htm" ? `${k.label} tambahan` : k.label}
                </option>
              ))}
            </optgroup>
            <optgroup label="Pengeluaran">
              {pengeluaran.map((k) => (
                <option key={k.kode} value={k.kode}>
                  {k.label}
                </option>
              ))}
            </optgroup>
          </select>
        </div>
        <div className="form-group">
          <label htmlFor={`${idPrefix}-jumlah`}>Jumlah (Rp)</label>
          <input
            id={`${idPrefix}-jumlah`}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            placeholder="mis. 500000"
            value={jumlah}
            onChange={(e) => setJumlah(e.target.value)}
            disabled={busy}
            required
          />
        </div>
      </div>
      <div className="form-group">
        <label htmlFor={`${idPrefix}-keterangan`}>Keterangan (opsional)</label>
        <input
          id={`${idPrefix}-keterangan`}
          type="text"
          placeholder="mis. Sewa lapangan 2 jam"
          value={keterangan}
          maxLength={MAKS_KETERANGAN}
          onChange={(e) => setKeterangan(e.target.value)}
          disabled={busy}
        />
      </div>
      {kode === "htm" && (
        <p className="form-hint mt-0">
          HTM peserta yang sudah bayar dihitung otomatis. Baris HTM manual hanya untuk HTM tambahan, mis. tamu yang
          bukan member.
        </p>
      )}
      {formError && (
        <p className="login-error" role="alert">
          {formError}
        </p>
      )}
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

/** Tabel baris rekap satu tipe (pemasukan/pengeluaran). */
function TabelBaris({ baris, kategori, terkunci, busy, editingId, onEdit, onDelete, barisAwal, total, labelTotal }) {
  return (
    <div className="table-wrapper">
      <table className="data-table keuangan-tabel">
        <thead>
          <tr>
            <th>Kategori</th>
            <th>Keterangan</th>
            <th className="num">Jumlah</th>
            {!terkunci && <th>Aksi</th>}
          </tr>
        </thead>
        <tbody>
          {barisAwal}
          {baris.map((b) => (
            <tr key={b.id} className={editingId === b.id ? "keuangan-baris-diubah" : undefined}>
              <td>{labelKategori(b.kategori, kategori)}</td>
              <td className="keuangan-keterangan">{b.keterangan || "-"}</td>
              <td className="num">{formatRupiahKeuangan(b.jumlah)}</td>
              {!terkunci && (
                <td>
                  <div className="event-actions keuangan-aksi-baris">
                    <button type="button" onClick={() => onEdit(b.id)} disabled={busy}>
                      Ubah
                    </button>
                    <button type="button" className="tombol-bahaya" onClick={() => onDelete(b)} disabled={busy}>
                      Hapus
                    </button>
                  </div>
                </td>
              )}
            </tr>
          ))}
          {!barisAwal && baris.length === 0 && (
            <tr>
              <td colSpan={terkunci ? 3 : 4} className="registration-muted">
                Belum ada baris.
              </td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr className="keuangan-total">
            <td colSpan={2}>{labelTotal}</td>
            <td className="num">{formatRupiahKeuangan(total)}</td>
            {!terkunci && <td />}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** Tabel jurnal Akun / Debit / Kredit dengan total. */
export function TabelJurnal({ jurnal }) {
  const total = totalJurnal(jurnal);
  return (
    <div className="table-wrapper">
      <table className="data-table keuangan-tabel">
        <thead>
          <tr>
            <th>Akun</th>
            <th className="num">Debit</th>
            <th className="num">Kredit</th>
          </tr>
        </thead>
        <tbody>
          {(jurnal?.baris || []).map((b, i) => (
            <tr key={i}>
              <td className={Number(b.kredit) > 0 ? "keuangan-akun-kredit" : undefined}>
                <span className="keuangan-kode-akun">{b.akun?.kode}</span> {b.akun?.nama || "-"}
                {b.keterangan && <span className="keuangan-keterangan-baris">{b.keterangan}</span>}
              </td>
              <td className="num">{Number(b.debit) > 0 ? formatRupiahKeuangan(b.debit) : ""}</td>
              <td className="num">{Number(b.kredit) > 0 ? formatRupiahKeuangan(b.kredit) : ""}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="keuangan-total">
            <td>Total{total.seimbang ? "" : " (tidak seimbang)"}</td>
            <td className="num">{formatRupiahKeuangan(total.debit)}</td>
            <td className="num">{formatRupiahKeuangan(total.kredit)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/**
 * Tujuan tautan "Kembali": daftar event dengan filternya bila dibuka dari kartu event
 * (location.state.kembaliKe, hanya path internal "/events..."), selain itu null.
 */
function tujuanKembali(state) {
  const ke = typeof state?.kembaliKe === "string" ? state.kembaliKe : "";
  return /^\/events(\?[^#]*)?$/.test(ke) ? ke : null;
}

/**
 * Keuangan satu event, route /events/:id/keuangan (lihatLaporanKeuangan: admin, keuangan, pengurus).
 * - kelolaKeuangan (admin, keuangan): tambah/ubah/hapus baris rekap, posting, batal posting.
 * - Tanpa kelolaKeuangan (pengurus): hanya-baca, tanpa tombol tulis.
 * - ubahPembayaran: tautan ke halaman peserta untuk menandai status bayar.
 */
function EventKeuanganPage() {
  const { id } = useParams();
  const location = useLocation();
  const kembaliKe = tujuanKembali(location.state);
  const bisaKelolaKeuangan = useBisa(KAP.KELOLA_KEUANGAN);
  const bisaUbahPembayaran = useBisa(KAP.UBAH_PEMBAYARAN);

  const [data, setData] = useState(null);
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
    try {
      setData(await ambilKeuanganEvent(id));
    } catch (err) {
      if (err?.status === 404) setNotFound(true);
      else setLoadError(err?.message || "Terjadi kesalahan.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // Penjaga sinkron agar klik beruntun tidak menjalankan dua aksi sekaligus.
  const runningRef = useRef(false);

  /**
   * Jalankan aksi admin. `fn` boleh mengembalikan data keuangan lengkap (posting/batal);
   * selain itu data dimuat ulang. Gagal: data juga dimuat ulang agar sesuai server.
   */
  const run = async (fn, successMessage, { gantiData = false } = {}) => {
    if (runningRef.current) return false;
    runningRef.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const hasil = await fn();
      if (gantiData && hasil && typeof hasil === "object" && hasil.total) setData(hasil);
      else await load();
      setMessage(successMessage);
      return true;
    } catch (err) {
      const status = typeof err?.status === "number" ? err.status : 0;
      let pesan = status === 0 ? "Tidak dapat terhubung ke server. Periksa koneksi internet Anda." : err?.message || "Terjadi kesalahan.";
      if (status === 0 || status >= 500) pesan += " Data mungkin sudah tersimpan; data dimuat ulang.";
      setError(pesan);
      load();
      return false;
    } finally {
      runningRef.current = false;
      setBusy(false);
    }
  };

  const handleTambah = (body) => run(() => tambahBarisKeuangan(id, body), "Baris rekap ditambahkan.");

  const handleUbah = async (barisId, body) => {
    const ok = await run(() => ubahBarisKeuangan(id, barisId, body), "Baris rekap diperbarui.");
    if (ok) setEditingId(null);
    return ok;
  };

  const handleHapus = (baris) => {
    const nama = `${labelKategori(baris.kategori, daftarKategori(data))} ${formatRupiahKeuangan(baris.jumlah)}`;
    if (!window.confirm(`Hapus baris "${nama}"?`)) return;
    if (editingId === baris.id) setEditingId(null);
    run(() => hapusBarisKeuangan(id, baris.id), "Baris rekap dihapus.");
  };

  const handlePosting = () => {
    if (!data || alasanTidakBisaPosting(data)) return;
    if (!window.confirm(teksKonfirmasiPosting(data.total))) return;
    setEditingId(null);
    run(() => postingJurnalEvent(id), "Jurnal diposting.", { gantiData: true });
  };

  const handleBatalPosting = () => {
    if (!window.confirm(TEKS_KONFIRMASI_BATAL_POSTING)) return;
    run(() => batalPostingJurnalEvent(id), "Posting dibatalkan. Jurnal pembalik sudah dicatat.", { gantiData: true });
  };

  const header = (
    <p className="match-nav mt-0">
      {kembaliKe ? (
        <Link to={kembaliKe}>&larr; Kembali ke daftar event</Link>
      ) : (
        <Link to="/keuangan">&larr; Keuangan</Link>
      )}
      <Link to={`/events/${id}`}>Ringkasan event</Link>
      {bisaUbahPembayaran && <Link to={`/events/${id}/peserta`}>Status bayar peserta</Link>}
    </p>
  );

  if (loading && !data) {
    return (
      <div>
        {header}
        <p role="status">Memuat...</p>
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

  if (loadError || !data) {
    return (
      <div>
        {header}
        <p className="login-error" role="alert">
          Gagal memuat keuangan: {loadError || "data kosong"}
        </p>
        <button type="button" onClick={load}>
          Coba lagi
        </button>
      </div>
    );
  }

  const event = data.event || {};
  const kategori = daftarKategori(data);
  const kelompok = kelompokkanBaris(data.baris, kategori);
  const total = data.total || {};
  const selisih = infoSelisih(total.selisih);
  const terkunci = sudahDiposting(data);
  const alasan = alasanTidakBisaPosting(data);
  const aktif = jurnalAktif(data);
  const riwayat = Array.isArray(data.jurnal) ? data.jurnal : [];
  const jumlahBaris = Array.isArray(data.baris) ? data.baris.length : 0;
  const penuh = jumlahBaris >= MAKS_BARIS;
  const barisDiubah = bisaKelolaKeuangan && editingId ? (data.baris || []).find((b) => b.id === editingId) : null;
  // Kolom Aksi hanya bila rekap belum diposting DAN user boleh mengelola keuangan.
  const tanpaAksi = terkunci || !bisaKelolaKeuangan;

  const propsTabel = {
    kategori,
    terkunci: tanpaAksi,
    busy,
    editingId,
    onEdit: (barisId) => {
      setError("");
      setMessage("");
      setEditingId(barisId);
    },
    onDelete: handleHapus,
  };

  return (
    <div className="keuangan-page">
      {header}
      <div className="page-header">
        <h2>Keuangan{event.judul ? ` - ${event.judul}` : ""}</h2>
        <div className="header-actions">
          <button type="button" onClick={load} {...propMemuat(loading)} disabled={loading || busy}>
            {loading ? "Memuat..." : "Muat ulang"}
          </button>
        </div>
      </div>

      <div className="badge-row">
        {event.status && (
          <span className={`badge badge-status-${event.status}`}>{STATUS_LABEL[event.status] || event.status}</span>
        )}
        <span className="badge">{formatTanggalWaktuWib(event.tglEvent)}</span>
        <span className="badge">HTM: {teksHtmEvent(event)}</span>
        {terkunci ? (
          <span className="badge badge-sukses">{teksDiposting(data.posting)}</span>
        ) : (
          <span className="badge badge-netral">Belum diposting</span>
        )}
      </div>

      {message && (
        <p className="registration-info" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="login-error" role="alert">
          {error}
        </p>
      )}

      <div className="stat-grid keuangan-stat">
        <div className="stat-item">
          <span className="stat-item-value">{formatRupiahKeuangan(total.pemasukan)}</span>
          <span className="stat-item-label">Total pemasukan</span>
        </div>
        <div className="stat-item">
          <span className="stat-item-value">{formatRupiahKeuangan(total.pengeluaran)}</span>
          <span className="stat-item-label">Total pengeluaran</span>
        </div>
        <div className="stat-item">
          <span className={`stat-item-value ${selisih.kelas}`}>{formatRupiahKeuangan(total.selisih)}</span>
          <span className="stat-item-label">{selisih.label}</span>
        </div>
      </div>

      <div className="beranda-grid keuangan-grid">
        <section className="beranda-kartu" aria-labelledby="kartu-pemasukan">
          <div className="beranda-kartu-header">
            <h3 id="kartu-pemasukan">Pemasukan</h3>
          </div>
          <TabelBaris
            {...propsTabel}
            baris={kelompok.pemasukan}
            total={total.pemasukan}
            labelTotal="Total pemasukan"
            barisAwal={
              <tr className="keuangan-baris-otomatis">
                <td>{labelKategori("htm", kategori)} (otomatis)</td>
                <td className="keuangan-keterangan">{teksHtmOtomatis(data.htmOtomatis)}</td>
                <td className="num">{formatRupiahKeuangan(data.htmOtomatis?.total ?? 0)}</td>
                {!tanpaAksi && <td className="form-hint">Dari status bayar peserta</td>}
              </tr>
            }
          />
        </section>

        <section className="beranda-kartu" aria-labelledby="kartu-pengeluaran">
          <div className="beranda-kartu-header">
            <h3 id="kartu-pengeluaran">Pengeluaran</h3>
          </div>
          <TabelBaris
            {...propsTabel}
            baris={kelompok.pengeluaran}
            total={total.pengeluaran}
            labelTotal="Total pengeluaran"
          />
        </section>
      </div>

      {kelompok.lainnya.length > 0 && (
        <p className="form-hint">{kelompok.lainnya.length} baris dengan kategori tidak dikenal tidak ditampilkan.</p>
      )}

      {!bisaKelolaKeuangan && (
        <p className="form-hint keuangan-hanya-baca">
          Hanya-baca: rekap dan posting jurnal diisi oleh bagian keuangan atau admin.
        </p>
      )}

      {bisaKelolaKeuangan && (
        <fieldset className="config-section">
          <legend>
            <h3>{barisDiubah ? "Ubah baris" : "Tambah baris"}</h3>
          </legend>
          {terkunci ? (
            <p className="form-hint mt-0">
              Rekap sudah diposting. Batalkan posting dulu untuk menambah, mengubah, atau menghapus baris. Status bayar
              peserta juga terkunci selama diposting.
            </p>
          ) : barisDiubah ? (
            <BarisForm
              key={`ubah-${barisDiubah.id}`}
              kategori={kategori}
              initial={barisDiubah}
              submitLabel="Simpan"
              busy={busy}
              onSubmit={(body) => handleUbah(barisDiubah.id, body)}
              onCancel={() => setEditingId(null)}
              idPrefix={`baris-${barisDiubah.id}`}
            />
          ) : penuh ? (
            <p className="form-hint mt-0">Satu event maksimal {MAKS_BARIS} baris rekap.</p>
          ) : (
            <BarisForm kategori={kategori} submitLabel="Tambah" busy={busy} onSubmit={handleTambah} idPrefix="baris-baru" />
          )}
        </fieldset>
      )}

      <fieldset className="config-section">
        <legend>
          <h3>Jurnal</h3>
        </legend>
        {terkunci ? (
          <>
            <p className="mt-0">
              <span className="badge badge-sukses">{teksDiposting(data.posting)}</span>
            </p>
            {aktif ? (
              <TabelJurnal jurnal={aktif} />
            ) : (
              <p className="registration-muted">Rincian jurnal posting tidak ditemukan.</p>
            )}
            {bisaKelolaKeuangan && (
              <div className="event-actions">
                <button type="button" className="tombol-bahaya" onClick={handleBatalPosting} disabled={busy}>
                  Batalkan posting
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            <p className="form-hint mt-0">
              {bisaKelolaKeuangan
                ? "Posting mencatat setiap kategori sebagai jurnal: pemasukan didebit ke Kas, pengeluaran dikredit dari Kas."
                : "Rekap event ini belum diposting."}
            </p>
            {bisaKelolaKeuangan && (
              <div className="event-actions">
                <button
                  type="button"
                  className="primary-action"
                  onClick={handlePosting}
                  disabled={busy || Boolean(alasan)}
                  aria-describedby={alasan ? "alasan-posting" : undefined}
                >
                  Posting jurnal
                </button>
              </div>
            )}
            {bisaKelolaKeuangan && alasan && (
              <p id="alasan-posting" className="form-hint">
                Belum bisa diposting: {alasan}
              </p>
            )}
          </>
        )}
      </fieldset>

      <fieldset className="config-section">
        <legend>
          <h3>Riwayat jurnal</h3>
        </legend>
        {riwayat.length === 0 ? (
          <p className="registration-muted mt-0">Belum ada jurnal.</p>
        ) : (
          <ul className="keuangan-riwayat">
            {riwayat.map((j) => (
              <li key={j.id} className="keuangan-riwayat-item">
                <div className="badge-row">
                  <span className={`badge ${j.jenis === "pembalikan" ? "badge-peringatan" : "badge-info"}`}>
                    {labelJenisJurnal(j.jenis)}
                  </span>
                  <span className="badge">Jurnal #{j.id}</span>
                  {j.membalikJurnalId && <span className="badge">Membalik #{j.membalikJurnalId}</span>}
                  {aktif?.id === j.id && <span className="badge badge-sukses">Aktif</span>}
                </div>
                <p className="form-hint mt-0">
                  {j.keterangan ? `${j.keterangan} \u00b7 ` : ""}
                  Dicatat {formatTanggalWaktuWib(j.dibuatPada)}
                  {j.dibuatOleh?.username ? ` oleh ${j.dibuatOleh.username}` : ""}
                </p>
                <TabelJurnal jurnal={j} />
              </li>
            ))}
          </ul>
        )}
      </fieldset>
    </div>
  );
}

export default EventKeuanganPage;
