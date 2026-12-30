import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  getMerchandise,
  getPesananMerchandiseAdmin,
  getRekapMerchandise,
  ubahPesananMerchandise,
  ubahStatusPesananMassal,
  useBisa,
} from "./api";
import { KAP } from "./peran";
import {
  LABEL_STATUS_PESANAN,
  URUTAN_STATUS_PESANAN,
  formatRupiah,
  formatTanggalWaktuWib,
  labelStatusPesanan,
} from "./format";
import { adalahJersey, labelJersey } from "./merchJersey";
import { MODE_VENDOR, csvRekap, jumlahVendor, labelUkuran, teksVendor, totalHargaVendor } from "./rekapMerch";
import { propMemuat } from "./sedangMemuat";

// Sama dengan server (pesananMerchandiseService).
const MAKS_CATATAN_ADMIN = 200;
const MAKS_ID_MASSAL = 500;
const STATUS_DIBATALKAN = "dibatalkan";
// S4: admin hanya boleh membatalkan dari status ini.
const BOLEH_DIBATALKAN = ["dipesan", "dibayar"];
const SEMUA_STATUS = [...URUTAN_STATUS_PESANAN, STATUS_DIBATALKAN];

// Catatan admin: satu baris teks biasa (server menolak karakter kontrol / tak terlihat).
// eslint-disable-next-line no-control-regex
const KARAKTER_TERLARANG = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff]/;
const SURROGATE_TUNGGAL = /\p{Cs}/u;

/** Pesan galat yang ramah dari ApiError / error jaringan. */
function pesanGalat(err) {
  const status = typeof err?.status === "number" ? err.status : 0;
  if (status === 0) return "Tidak dapat terhubung ke server. Periksa koneksi internet Anda.";
  return err?.message || "Terjadi kesalahan.";
}

/** Rupiah untuk total (0 -> "Rp 0", bukan "Gratis"). */
function rupiahTotal(n) {
  return Number(n) === 0 ? "Rp 0" : formatRupiah(n);
}

function statusBerikut(status) {
  const i = URUTAN_STATUS_PESANAN.indexOf(status);
  return i >= 0 && i < URUTAN_STATUS_PESANAN.length - 1 ? URUTAN_STATUS_PESANAN[i + 1] : null;
}

function statusSebelum(status) {
  const i = URUTAN_STATUS_PESANAN.indexOf(status);
  return i > 0 ? URUTAN_STATUS_PESANAN[i - 1] : null;
}

/** Transisi sah dari satu status (S3, S4), urutan: maju, mundur, batal. */
function transisiSah(dari) {
  const hasil = [];
  const maju = statusBerikut(dari);
  const mundur = statusSebelum(dari);
  if (maju) hasil.push(maju);
  if (mundur) hasil.push(mundur);
  if (BOLEH_DIBATALKAN.includes(dari)) hasil.push(STATUS_DIBATALKAN);
  return hasil;
}

function StatusPesananBadge({ status }) {
  const kelas = /^[a-z_]+$/.test(status || "") ? ` badge-pesanan-${status}` : "";
  return <span className={`badge${kelas}`}>{labelStatusPesanan(status)}</span>;
}

/** Tanggal hari ini dalam WIB, "YYYY-MM-DD". */
function tanggalWibHariIni() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
}

/** Nama barang aman untuk nama file: huruf kecil, a-z0-9 dan "-". */
function namaFileAman(nama) {
  const slug = String(nama || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
  return slug || "merchandise";
}

// ---------------------------------------------------------------------------
// Catatan admin per baris
// ---------------------------------------------------------------------------

function CatatanAdminInput({ pesanan, disabled, onSimpan }) {
  const tersimpan = pesanan.catatanAdmin || "";
  const [nilai, setNilai] = useState(tersimpan);
  const [galat, setGalat] = useState("");
  const [menyimpan, setMenyimpan] = useState(false);
  const busy = useRef(false);

  const berubah = nilai.trim() !== tersimpan;

  const simpan = async () => {
    if (busy.current || !berubah) return;
    const teks = nilai.trim();
    if (KARAKTER_TERLARANG.test(teks) || SURROGATE_TUNGGAL.test(teks)) {
      setGalat("Catatan hanya boleh berisi teks biasa satu baris.");
      return;
    }
    if (Array.from(teks).length > MAKS_CATATAN_ADMIN) {
      setGalat(`Catatan maksimal ${MAKS_CATATAN_ADMIN} karakter.`);
      return;
    }
    busy.current = true;
    setMenyimpan(true);
    setGalat("");
    try {
      const ok = await onSimpan(pesanan, teks === "" ? null : teks);
      if (!ok) setGalat("Catatan belum tersimpan.");
    } finally {
      busy.current = false;
      setMenyimpan(false);
    }
  };

  const nama = pesanan.pemain?.nama || "pemesan";

  return (
    <div className="merch-catatan">
      <div className="merch-catatan-baris">
        <input
          type="text"
          value={nilai}
          maxLength={MAKS_CATATAN_ADMIN * 2}
          placeholder="Catatan admin"
          aria-label={`Catatan admin untuk pesanan ${nama}`}
          onChange={(e) => {
            setNilai(e.target.value.replace(/[\r\n]+/g, " "));
            setGalat("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              simpan();
            } else if (e.key === "Escape") {
              setNilai(tersimpan);
              setGalat("");
            }
          }}
          disabled={disabled || menyimpan}
        />
        <button type="button" onClick={simpan} {...propMemuat(menyimpan)} disabled={disabled || menyimpan || !berubah}>
          {menyimpan ? "Menyimpan..." : "Simpan"}
        </button>
      </div>
      {galat && (
        <span className="merch-catatan-galat" role="alert">
          {galat}
        </span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tab Pesanan
// ---------------------------------------------------------------------------

/**
 * Daftar pesanan satu barang. `kelola` (kelolaMerchandise: admin, EO): centang, aksi massal, ubah status,
 * catatan admin. Tanpa `kelola` (pengurus): hanya-baca. `lihatNoHp`: kolom No. HP (server melucuti
 * `noHp` untuk yang lain, jadi kolomnya tidak ditampilkan kosong).
 */
function TabPesanan({ merchandiseId, jersey, kelola, lihatNoHp }) {
  const [filter, setFilter] = useState("");
  const [pesanan, setPesanan] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [dipilih, setDipilih] = useState(() => new Set());
  const [mengirim, setMengirim] = useState(false);
  // Aksi yang sedang berjalan (hanya untuk spinner): true = "Terapkan" massal, false = satu baris.
  const [massal, setMassal] = useState(false);
  const [keMassal, setKeMassal] = useState("");
  const runningRef = useRef(false);
  const requestRef = useRef(0);
  // Id pesanan yang catatannya sedang disimpan; aksi status baris itu dinonaktifkan.
  const catatanBerjalanRef = useRef(new Set());
  const [catatanBerjalan, setCatatanBerjalan] = useState(() => new Set());

  const load = useCallback(async () => {
    const nomor = ++requestRef.current;
    setLoading(true);
    setLoadError("");
    try {
      const data = await getPesananMerchandiseAdmin(merchandiseId, filter || undefined);
      if (nomor !== requestRef.current) return;
      setPesanan(data);
    } catch (err) {
      if (nomor !== requestRef.current) return;
      setLoadError(pesanGalat(err));
    } finally {
      if (nomor === requestRef.current) setLoading(false);
    }
  }, [merchandiseId, filter]);

  useEffect(() => {
    setDipilih(new Set());
    load();
  }, [load]);

  const daftar = useMemo(() => pesanan || [], [pesanan]);
  // Kolom nomor & nama set: barang jersey, atau bila ada pesanan yang membawanya.
  const tampilJersey = jersey || daftar.some((p) => labelJersey(p) !== "");

  const terpilih = useMemo(() => daftar.filter((p) => dipilih.has(p.id)), [daftar, dipilih]);
  const statusTerpilih = useMemo(() => [...new Set(terpilih.map((p) => p.status))], [terpilih]);
  const dariMassal = statusTerpilih.length === 1 ? statusTerpilih[0] : null;
  const pilihanKe = useMemo(() => (dariMassal ? transisiSah(dariMassal) : []), [dariMassal]);
  const keMassalEfektif = pilihanKe.includes(keMassal) ? keMassal : pilihanKe[0] || "";

  const semuaTerpilih = daftar.length > 0 && daftar.every((p) => dipilih.has(p.id));
  const sebagianTerpilih = !semuaTerpilih && daftar.some((p) => dipilih.has(p.id));
  const pilihSemuaRef = useRef(null);
  useEffect(() => {
    if (pilihSemuaRef.current) pilihSemuaRef.current.indeterminate = sebagianTerpilih;
  }, [sebagianTerpilih]);

  const togglePilih = (id) => {
    setDipilih((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const togglePilihSemua = () => {
    setDipilih(semuaTerpilih ? new Set() : new Set(daftar.map((p) => p.id)));
  };

  /** Jalankan satu aksi status; sukses atau 409 -> muat ulang + kosongkan centang. */
  const jalankan = async (fn, pesanSukses) => {
    if (runningRef.current) return;
    runningRef.current = true;
    setMengirim(true);
    setMessage("");
    setError("");
    let muatUlang = false;
    try {
      const hasil = await fn();
      setMessage(typeof pesanSukses === "function" ? pesanSukses(hasil) : pesanSukses);
      muatUlang = true;
    } catch (err) {
      setError(pesanGalat(err));
      if (err?.status === 409) muatUlang = true;
    } finally {
      runningRef.current = false;
      setMengirim(false);
    }
    if (muatUlang) {
      setDipilih(new Set());
      load();
    }
  };

  const ubahStatus = (p, ke, { konfirmasi = false } = {}) => {
    if (catatanBerjalanRef.current.has(p.id)) return;
    const nama = p.pemain?.nama || "pemesan";
    const ukuran = p.ukuran ? ` ukuran ${p.ukuran}` : "";
    const kaos = labelJersey(p) ? ` ${labelJersey(p)}` : "";
    const ringkas = `pesanan ${nama}${ukuran}${kaos} (${p.jumlah})`;
    if (konfirmasi) {
      const teks =
        ke === STATUS_DIBATALKAN
          ? `Batalkan ${ringkas}? Pesanan yang dibatalkan tidak bisa dikembalikan.`
          : `Kembalikan status ${ringkas} dari ${labelStatusPesanan(p.status)} ke ${labelStatusPesanan(ke)}?`;
      if (!window.confirm(teks)) return;
    }
    setMassal(false);
    jalankan(
      () => ubahPesananMerchandise(merchandiseId, p.id, { status: ke, dari: p.status }),
      `Status ${ringkas} diubah ke ${labelStatusPesanan(ke)}.`,
    );
  };

  const simpanCatatan = async (p, catatanAdmin) => {
    setMessage("");
    setError("");
    // Nomor load saat catatan mulai dikirim: bila respons tiba setelah ada load() yang lebih
    // baru (mis. dari perubahan status), jangan timpa baris dengan data lama.
    const nomorLoad = requestRef.current;
    catatanBerjalanRef.current.add(p.id);
    setCatatanBerjalan(new Set(catatanBerjalanRef.current));
    try {
      const baru = await ubahPesananMerchandise(merchandiseId, p.id, { catatanAdmin });
      if (nomorLoad !== requestRef.current) {
        // load() lain sudah berjalan dan mungkin membaca sebelum catatan tersimpan: muat ulang.
        load();
      } else if (baru) {
        setPesanan((prev) => (prev || []).map((x) => (x.id === baru.id ? baru : x)));
      }
      setMessage(catatanAdmin ? "Catatan admin disimpan." : "Catatan admin dihapus.");
      return true;
    } catch (err) {
      setError(`Gagal menyimpan catatan: ${pesanGalat(err)}`);
      if (err?.status === 404) load();
      return false;
    } finally {
      catatanBerjalanRef.current.delete(p.id);
      setCatatanBerjalan(new Set(catatanBerjalanRef.current));
    }
  };

  const terapkanMassal = () => {
    if (!dariMassal || !keMassalEfektif || terpilih.length === 0) return;
    if (terpilih.length > MAKS_ID_MASSAL) return;
    if (terpilih.some((p) => catatanBerjalanRef.current.has(p.id))) return;
    const n = terpilih.length;
    const teks =
      `Ubah ${n} pesanan dari ${labelStatusPesanan(dariMassal)} ke ${labelStatusPesanan(keMassalEfektif)}?` +
      (keMassalEfektif === STATUS_DIBATALKAN ? " Pesanan yang dibatalkan tidak bisa dikembalikan." : "");
    if (!window.confirm(teks)) return;
    const ids = terpilih.map((p) => p.id);
    const ke = keMassalEfektif;
    setMassal(true);
    jalankan(
      () => ubahStatusPesananMassal(merchandiseId, { pesananIds: ids, dari: dariMassal, ke }),
      (hasil) => `${hasil?.diubah ?? n} pesanan diubah ke ${labelStatusPesanan(ke)}.`,
    );
  };

  let alasanMassalNonaktif = "";
  if (terpilih.length === 0) alasanMassalNonaktif = "Centang pesanan untuk aksi massal.";
  else if (!dariMassal) alasanMassalNonaktif = "Aksi massal hanya bisa untuk pesanan dengan status yang sama.";
  else if (pilihanKe.length === 0)
    alasanMassalNonaktif = `Pesanan berstatus ${labelStatusPesanan(dariMassal)} tidak bisa diubah lagi.`;
  else if (terpilih.length > MAKS_ID_MASSAL)
    alasanMassalNonaktif = `Maksimal ${MAKS_ID_MASSAL} pesanan sekali ubah.`;
  else if (terpilih.some((p) => catatanBerjalan.has(p.id)))
    alasanMassalNonaktif = "Tunggu sampai catatan admin selesai disimpan.";
  const massalAktif = alasanMassalNonaktif === "" && !mengirim;

  return (
    <div className="merch-orders-tab">
      <div className="merch-orders-toolbar">
        <div className="form-group">
          <label htmlFor="filter-status-pesanan">Status</label>
          <select
            id="filter-status-pesanan"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            disabled={mengirim}
          >
            <option value="">Semua</option>
            {SEMUA_STATUS.map((s) => (
              <option key={s} value={s}>
                {LABEL_STATUS_PESANAN[s]}
              </option>
            ))}
          </select>
        </div>
        <button type="button" onClick={load} {...propMemuat(loading)} disabled={loading || mengirim}>
          {loading ? "Memuat..." : "Muat ulang"}
        </button>
      </div>

      <div aria-live="polite">
        {message && (
          <p className="registration-info" role="status">
            {message}
          </p>
        )}
      </div>
      {error && (
        <p className="login-error" role="alert">
          {error}
        </p>
      )}

      {loading && !pesanan && <p role="status">Memuat pesanan...</p>}
      {loadError && (
        <div>
          <p className="login-error" role="alert">
            Gagal memuat pesanan: {loadError}
          </p>
          <button type="button" onClick={load}>
            Coba lagi
          </button>
        </div>
      )}

      {pesanan && !loadError && (
        daftar.length === 0 ? (
          <p className="registration-muted">
            {filter ? `Tidak ada pesanan berstatus ${labelStatusPesanan(filter)}.` : "Belum ada pesanan untuk barang ini."}
          </p>
        ) : (
          <>
            {kelola && (
              <div className="merch-massal" role="group" aria-label="Aksi massal">
                <span>
                  {terpilih.length} dari {daftar.length} pesanan dicentang
                  {dariMassal ? ` (status ${labelStatusPesanan(dariMassal)})` : ""}
                </span>
                <label htmlFor="massal-ke" className="merch-sr-only">
                  Ubah status ke
                </label>
                <select
                  id="massal-ke"
                  value={keMassalEfektif}
                  onChange={(e) => setKeMassal(e.target.value)}
                  disabled={!massalAktif}
                >
                  {pilihanKe.length === 0 && <option value="">Ubah status ke...</option>}
                  {pilihanKe.map((s) => (
                    <option key={s} value={s}>
                      {s === STATUS_DIBATALKAN ? "Batalkan" : `Tandai ${labelStatusPesanan(s)}`}
                    </option>
                  ))}
                </select>
                <button type="button" onClick={terapkanMassal} {...propMemuat(mengirim && massal)} disabled={!massalAktif}>
                  {mengirim ? "Mengirim..." : "Terapkan"}
                </button>
                {alasanMassalNonaktif && <span className="form-hint">{alasanMassalNonaktif}</span>}
              </div>
            )}

            <div className="table-wrapper">
              <table className="data-table merch-orders-table">
                <thead>
                  <tr>
                    {kelola && (
                      <th>
                        <input
                          ref={pilihSemuaRef}
                          type="checkbox"
                          checked={semuaTerpilih}
                          onChange={togglePilihSemua}
                          disabled={mengirim}
                          aria-label="Pilih semua pesanan yang terlihat"
                        />
                      </th>
                    )}
                    <th>Nama</th>
                    {lihatNoHp && <th>No. HP</th>}
                    <th>Ukuran</th>
                    {tampilJersey && <th>Nomor &amp; nama set</th>}
                    <th>Jumlah</th>
                    <th>Total</th>
                    <th>Keterangan</th>
                    <th>Status</th>
                    <th>Tanggal pesan</th>
                    {kelola && <th>Aksi</th>}
                    {kelola && <th>Catatan admin</th>}
                  </tr>
                </thead>
                <tbody>
                  {daftar.map((p) => {
                    const maju = statusBerikut(p.status);
                    const mundur = statusSebelum(p.status);
                    const bisaBatal = BOLEH_DIBATALKAN.includes(p.status);
                    const nama = p.pemain?.nama || "-";
                    const aksiNonaktif = mengirim || catatanBerjalan.has(p.id);
                    return (
                      <tr key={p.id} className={dipilih.has(p.id) ? "merch-baris-dipilih" : undefined}>
                        {kelola && (
                          <td>
                            <input
                              type="checkbox"
                              checked={dipilih.has(p.id)}
                              onChange={() => togglePilih(p.id)}
                              disabled={mengirim}
                              aria-label={`Pilih pesanan ${nama}`}
                            />
                          </td>
                        )}
                        <td>{nama}</td>
                        {lihatNoHp && <td>{p.pemain?.noHp || "-"}</td>}
                        <td>{labelUkuran(p.ukuran)}</td>
                        {tampilJersey && <td className="merch-jersey-label">{labelJersey(p) || "-"}</td>}
                        <td>{p.jumlah}</td>
                        <td>
                          {rupiahTotal(p.totalHarga)}
                          {p.jumlah > 1 && <span className="form-hint">@ {formatRupiah(p.hargaSatuan)}</span>}
                        </td>
                        <td className="pesanan-keterangan">{p.keterangan || "-"}</td>
                        <td>
                          <StatusPesananBadge status={p.status} />
                        </td>
                        <td>{formatTanggalWaktuWib(p.createdAt)}</td>
                        {kelola && (
                          <td>
                            <div className="merch-aksi-baris">
                              {maju && (
                                <button type="button" onClick={() => ubahStatus(p, maju)} disabled={aksiNonaktif}>
                                  Tandai {labelStatusPesanan(maju)}
                                </button>
                              )}
                              {mundur && (
                                <button
                                  type="button"
                                  onClick={() => ubahStatus(p, mundur, { konfirmasi: true })}
                                  disabled={aksiNonaktif}
                                  title={`Kembalikan ke ${labelStatusPesanan(mundur)}`}
                                >
                                  Kembali ke {labelStatusPesanan(mundur)}
                                </button>
                              )}
                              {bisaBatal && (
                                <button
                                  type="button"
                                  className="merch-hapus"
                                  onClick={() => ubahStatus(p, STATUS_DIBATALKAN, { konfirmasi: true })}
                                  disabled={aksiNonaktif}
                                >
                                  Batalkan
                                </button>
                              )}
                              {!maju && !mundur && !bisaBatal && <span className="registration-muted">-</span>}
                            </div>
                          </td>
                        )}
                        {kelola && (
                          <td>
                            <CatatanAdminInput
                              key={`${p.id}:${p.catatanAdmin || ""}`}
                              pesanan={p}
                              disabled={mengirim}
                              onSimpan={simpanCatatan}
                            />
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="form-hint">
              {kelola
                ? "Status hanya bisa maju atau mundur satu langkah. Pembatalan hanya dari Dipesan atau Dibayar dan bersifat final. Catatan admin tidak terlihat oleh member; kosongkan lalu Simpan untuk menghapus."
                : "Hanya-baca: status pesanan diubah oleh EO atau admin."}
            </p>
          </>
        )
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tab Rekap
// ---------------------------------------------------------------------------

function TabRekap({ merchandiseId, namaBarang, lihatNoHp }) {
  const [rekap, setRekap] = useState(null);
  const [waktu, setWaktu] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [mode, setMode] = useState("sudahBayar");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [teksManual, setTeksManual] = useState("");
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const nomor = ++requestRef.current;
    setLoading(true);
    setLoadError("");
    try {
      const data = await getRekapMerchandise(merchandiseId);
      if (nomor !== requestRef.current) return;
      if (!data || !Array.isArray(data.perUkuran) || !data.total) throw new Error("Respons rekap tidak lengkap.");
      setRekap({ ...data, daftarPemesan: Array.isArray(data.daftarPemesan) ? data.daftarPemesan : [] });
      setWaktu(new Date());
    } catch (err) {
      if (nomor !== requestRef.current) return;
      setLoadError(pesanGalat(err));
    } finally {
      if (nomor === requestRef.current) setLoading(false);
    }
  }, [merchandiseId]);

  useEffect(() => {
    load();
  }, [load]);

  const salin = async () => {
    if (!rekap) return;
    const teks = teksVendor(rekap, mode, waktu);
    setMessage("");
    setError("");
    setTeksManual("");
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard tidak tersedia");
      await navigator.clipboard.writeText(teks);
      setMessage("Ringkasan vendor disalin ke clipboard.");
    } catch {
      setError("Browser tidak mengizinkan salin otomatis. Salin teks di bawah secara manual.");
      setTeksManual(teks);
    }
  };

  const unduhCsv = () => {
    if (!rekap) return;
    setMessage("");
    setError("");
    try {
      const isi = `\ufeff${csvRekap(rekap, mode, waktu, { denganNoHp: lihatNoHp })}`;
      const blob = new Blob([isi], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `rekap-${namaFileAman(rekap.merchandise?.nama || namaBarang)}-${tanggalWibHariIni()}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage("File CSV diunduh.");
    } catch {
      setError("Gagal membuat file CSV.");
    }
  };

  if (loading && !rekap) return <p role="status">Memuat rekap...</p>;
  if (loadError) {
    return (
      <div>
        <p className="login-error" role="alert">
          Gagal memuat rekap: {loadError}
        </p>
        <button type="button" onClick={load}>
          Coba lagi
        </button>
      </div>
    );
  }
  if (!rekap) return null;

  const { perUkuran, total, daftarPemesan } = rekap;
  const jersey = adalahJersey(rekap.merchandise);
  const adaBatal = (total.dibatalkan?.jumlahPesanan ?? 0) > 0;

  return (
    <div className="merch-orders-tab">
      <div className="merch-orders-toolbar">
        <button type="button" onClick={load} {...propMemuat(loading)} disabled={loading}>
          {loading ? "Memuat..." : "Muat ulang"}
        </button>
        <span className="form-hint">Data per {formatTanggalWaktuWib(waktu)}</span>
      </div>

      <h3>Jumlah per ukuran dan status (unit)</h3>
      <div className="table-wrapper">
        <table className="data-table merch-rekap-table">
          <thead>
            <tr>
              <th>Ukuran</th>
              {URUTAN_STATUS_PESANAN.map((s) => (
                <th key={s}>{labelStatusPesanan(s)}</th>
              ))}
              <th>Total jumlah</th>
              <th>Total rupiah</th>
            </tr>
          </thead>
          <tbody>
            {perUkuran.map((b) => (
              <tr key={b.ukuran ?? "__tanpa__"}>
                <td>{labelUkuran(b.ukuran)}</td>
                {URUTAN_STATUS_PESANAN.map((s) => (
                  <td key={s}>{b.perStatus?.[s] ?? 0}</td>
                ))}
                <td>{b.jumlah}</td>
                <td>{rupiahTotal(b.totalHarga)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="merch-rekap-total">
              <td>Total</td>
              {URUTAN_STATUS_PESANAN.map((s) => (
                <td key={s}>{total.perStatus?.[s] ?? 0}</td>
              ))}
              <td>{total.jumlah}</td>
              <td>{rupiahTotal(total.totalHarga)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="form-hint">Total tidak menghitung pesanan yang dibatalkan.</p>

      <h3>Dibatalkan</h3>
      {adaBatal ? (
        <div className="table-wrapper">
          <table className="data-table merch-rekap-table merch-rekap-batal">
            <thead>
              <tr>
                <th>Ukuran</th>
                <th>Jumlah (unit)</th>
                <th>Pesanan</th>
                <th>Nilai</th>
              </tr>
            </thead>
            <tbody>
              {perUkuran
                .filter((b) => (b.dibatalkan?.jumlahPesanan ?? 0) > 0)
                .map((b) => (
                  <tr key={b.ukuran ?? "__tanpa__"}>
                    <td>{labelUkuran(b.ukuran)}</td>
                    <td>{b.dibatalkan.jumlah}</td>
                    <td>{b.dibatalkan.jumlahPesanan}</td>
                    <td>{rupiahTotal(b.dibatalkan.totalHarga)}</td>
                  </tr>
                ))}
            </tbody>
            <tfoot>
              <tr className="merch-rekap-total">
                <td>Total</td>
                <td>{total.dibatalkan.jumlah}</td>
                <td>{total.dibatalkan.jumlahPesanan}</td>
                <td>{rupiahTotal(total.dibatalkan.totalHarga)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <p className="registration-muted">Tidak ada pesanan yang dibatalkan.</p>
      )}

      <h3>Ringkasan untuk vendor</h3>
      <fieldset className="merch-vendor-mode">
        <legend className="merch-sr-only">Pesanan yang dihitung</legend>
        {Object.entries(MODE_VENDOR).map(([kunci, label]) => (
          <label key={kunci}>
            <input
              type="radio"
              name="mode-vendor"
              value={kunci}
              checked={mode === kunci}
              onChange={() => setMode(kunci)}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <div className="table-wrapper">
        <table className="data-table merch-rekap-table">
          <thead>
            <tr>
              <th>Ukuran</th>
              <th>Jumlah</th>
              <th>Total rupiah</th>
            </tr>
          </thead>
          <tbody>
            {perUkuran.map((b) => (
              <tr key={b.ukuran ?? "__tanpa__"}>
                <td>{labelUkuran(b.ukuran)}</td>
                <td>{jumlahVendor(b, mode)}</td>
                <td>{rupiahTotal(totalHargaVendor(b, mode))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="merch-rekap-total">
              <td>Total</td>
              <td>{jumlahVendor(total, mode)}</td>
              <td>{rupiahTotal(totalHargaVendor(total, mode))}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="merch-orders-toolbar merch-rekap-aksi">
        <button type="button" onClick={salin}>
          Salin
        </button>
        <button type="button" onClick={unduhCsv}>
          Unduh CSV
        </button>
      </div>
      <div aria-live="polite">
        {message && (
          <p className="registration-info" role="status">
            {message}
          </p>
        )}
      </div>
      {error && (
        <p className="login-error" role="alert">
          {error}
        </p>
      )}
      {teksManual && (
        <textarea
          className="merch-teks-manual"
          readOnly
          rows={Math.min(12, teksManual.split("\n").length + 1)}
          value={teksManual}
          aria-label="Teks ringkasan vendor"
          onFocus={(e) => e.target.select()}
        />
      )}

      <h3>Daftar pemesan</h3>
      {daftarPemesan.length === 0 ? (
        <p className="registration-muted">Belum ada pesanan aktif.</p>
      ) : (
        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>Nama</th>
                {lihatNoHp && <th>No. HP</th>}
                <th>Ukuran</th>
                {jersey && <th>Nomor &amp; nama set</th>}
                <th>Jumlah</th>
                <th>Keterangan</th>
                <th>Status</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {daftarPemesan.map((d) => (
                <tr key={d.pesananId}>
                  <td>{d.pemain?.nama || "-"}</td>
                  {lihatNoHp && <td>{d.pemain?.noHp || "-"}</td>}
                  <td>{labelUkuran(d.ukuran)}</td>
                  {jersey && <td className="merch-jersey-label">{labelJersey(d) || "-"}</td>}
                  <td>{d.jumlah}</td>
                  <td className="pesanan-keterangan">{d.keterangan || "-"}</td>
                  <td>
                    <StatusPesananBadge status={d.status} />
                  </td>
                  <td>{rupiahTotal(d.totalHarga)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="form-hint">
        Daftar pemesan tidak memuat pesanan yang dibatalkan.
        {lihatNoHp && " No. HP hanya untuk pengelola; jaga kerahasiaannya saat membagikan file."}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Halaman
// ---------------------------------------------------------------------------

const TAB = [
  { kunci: "pesanan", label: "Pesanan" },
  { kunci: "rekap", label: "Rekap" },
];

/**
 * Pesanan & rekap satu barang, route /merchandise/:id/pesanan (lihatLaporanPO: admin, EO, pengurus).
 * Ubah status/catatan hanya kelolaMerchandise; rekap, salin, dan CSV untuk semua yang boleh melihat.
 */
function MerchandiseOrdersPage() {
  const { id } = useParams();
  const bisaKelola = useBisa(KAP.KELOLA_MERCHANDISE);
  const bisaLihatNoHp = useBisa(KAP.LIHAT_NO_HP);
  const [barang, setBarang] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState("pesanan");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const data = await getMerchandise(id);
      if (!data) throw new Error("Barang merchandise tidak ditemukan.");
      setBarang(data);
    } catch (err) {
      setLoadError(pesanGalat(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const header = (
    <p className="mt-0">
      <Link to="/merchandise">&larr; Kembali ke katalog merchandise</Link>
    </p>
  );

  if (loading && !barang) {
    return (
      <div className="merch-orders-page">
        {header}
        <p role="status">Memuat barang...</p>
      </div>
    );
  }

  if (loadError || !barang) {
    return (
      <div className="merch-orders-page">
        {header}
        <p className="login-error" role="alert">
          Gagal memuat barang: {loadError || "Barang merchandise tidak ditemukan."}
        </p>
        <button type="button" onClick={load}>
          Coba lagi
        </button>
      </div>
    );
  }

  const pindahTab = (e, index) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next = TAB[(index + (e.key === "ArrowRight" ? 1 : TAB.length - 1)) % TAB.length];
    setTab(next.kunci);
    document.getElementById(`tab-${next.kunci}`)?.focus();
  };

  return (
    <div className="merch-orders-page">
      {header}
      <div className="page-header">
        <h2>
          Pesanan: {barang.nama}
          {adalahJersey(barang) && <span className="badge badge-info merch-badge-jersey">Jersey</span>}
        </h2>
        <div className="header-actions">
          <span className="form-hint">
            Harga {formatRupiah(barang.harga)} &middot; batas pesan {formatTanggalWaktuWib(barang.batasPesan)}
            {barang.aktif === false ? " \u00b7 nonaktif" : ""}
          </span>
        </div>
      </div>

      <div className="merch-tabs" role="tablist" aria-label="Pesanan dan rekap">
        {TAB.map((t, i) => (
          <button
            key={t.kunci}
            id={`tab-${t.kunci}`}
            type="button"
            role="tab"
            aria-selected={tab === t.kunci}
            aria-controls={tab === t.kunci ? `panel-${t.kunci}` : undefined}
            tabIndex={tab === t.kunci ? 0 : -1}
            className={tab === t.kunci ? "merch-tab aktif" : "merch-tab"}
            onClick={() => setTab(t.kunci)}
            onKeyDown={(e) => pindahTab(e, i)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === "pesanan" ? (
          <TabPesanan merchandiseId={id} jersey={adalahJersey(barang)} kelola={bisaKelola} lihatNoHp={bisaLihatNoHp} />
        ) : (
          <TabRekap merchandiseId={id} namaBarang={barang.nama} lihatNoHp={bisaLihatNoHp} />
        )}
      </div>
    </div>
  );
}

export default MerchandiseOrdersPage;
