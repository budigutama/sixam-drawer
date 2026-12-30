import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  buatMerchandise,
  getDaftarMerchandise,
  hapusFotoMerchandise,
  hapusMerchandise,
  pesanMerchandise,
  ubahMerchandise,
  unggahFotoMerchandise,
  useBisa,
  useCurrentUser,
} from "./api";
import { KAP } from "./peran";
import FotoMerchandise from "./FotoMerchandise";
import { ACCEPT_FOTO, kecilkanFoto, teksUkuranByte, urlFotoAman } from "./fotoMerch";
import {
  CATATAN_JERSEY_SATU,
  JENIS_JERSEY,
  JENIS_LAINNYA,
  MAKS_JUMLAH,
  MAKS_KETERANGAN,
  MAKS_NAMA_SET,
  MIN_JUMLAH,
  PILIHAN_JENIS,
  adalahJersey,
  angkaJumlah,
  hurufBesarNamaSet,
  labelJersey,
  panjangKarakter,
  susunBodyPesanan,
} from "./merchJersey";
import { formatRupiah, formatTanggalWaktuWib, inputWibKeIso, isoKeInputWib } from "./format";
import { ALASAN_BELUM_TERVERIFIKASI, PESAN_BELUM_TERVERIFIKASI, belumTerverifikasi } from "./statusAkun";
import { propMemuat } from "./sedangMemuat";

// Batas sama dengan server (merchandiseService, pesananMerchandiseService).
const MAKS_NAMA = 100;
const MAKS_DESKRIPSI = 1000;
const MAKS_FOTO_URL = 2048;
const MAKS_HARGA = 10000000;
const MAKS_JUMLAH_UKURAN = 15;
const MAKS_PANJANG_UKURAN = 10;
const POLA_UKURAN = /^[A-Za-z0-9 /-]+$/;

const UKURAN_PRESET = ["S", "M", "L", "XL", "XXL", "3XL"];

const FILTER_STATUS = [
  { value: "", label: "Semua" },
  { value: "buka", label: "Pre-order dibuka" },
  { value: "tutup", label: "Pre-order ditutup" },
];

const angka = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

/** Pesan galat yang ramah dari ApiError / error jaringan. */
function pesanGalat(err) {
  const status = typeof err?.status === "number" ? err.status : 0;
  if (status === 0) return "Tidak dapat terhubung ke server. Periksa koneksi internet Anda.";
  return err?.message || "Terjadi kesalahan.";
}

/** Tutup dengan tombol Escape selama `aktif`. */
function useEscape(aktif, onEscape) {
  useEffect(() => {
    if (!aktif) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") onEscape();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [aktif, onEscape]);
}

/** Pratinjau foto di form admin; key={url} dari induk. */
function PratinjauFoto({ url }) {
  const [status, setStatus] = useState("memuat");
  const src = urlFotoAman(url);
  if (!src) return null;
  return (
    <div className="merch-pratinjau">
      <img
        src={src}
        alt="Pratinjau foto barang"
        referrerPolicy="no-referrer"
        onLoad={() => setStatus("ok")}
        onError={() => setStatus("gagal")}
        style={status === "gagal" ? { display: "none" } : undefined}
      />
      {status === "memuat" && (
        <p className="form-hint" role="status">
          Memuat pratinjau...
        </p>
      )}
      {status === "gagal" && (
        <p className="merch-peringatan" role="alert">
          Foto gagal dimuat dari link ini, jadi tidak akan tampil di katalog. Pakai link langsung ke file gambar
          (biasanya berakhiran .jpg, .png, atau .webp).
        </p>
      )}
    </div>
  );
}

function DaftarUkuran({ ukuran }) {
  if (!ukuran?.length) return <span className="registration-muted">Tanpa pilihan ukuran</span>;
  return (
    <span className="merch-ukuran-list">
      {ukuran.map((u) => (
        <span key={u} className="merch-ukuran-chip">
          {u}
        </span>
      ))}
    </span>
  );
}

function KartuBarang({ item, kelola, lihatLaporan, bisaPesan, belumVerifikasi, busy, onPesan, onEdit, onToggleAktif, onHapus }) {
  return (
    <article className="merch-card">
      <FotoMerchandise item={item} />
      <div className="merch-card-body">
        <h3 className="merch-nama">{item.nama}</h3>
        {adalahJersey(item) && !kelola && (
          <div className="badge-row">
            <span className="badge badge-info">Jersey</span>
          </div>
        )}
        {kelola && (
          <div className="badge-row">
            {adalahJersey(item) && <span className="badge badge-info">Jersey</span>}
            <span className={`badge ${item.aktif ? "merch-badge-aktif" : "merch-badge-nonaktif"}`}>
              {item.aktif ? "Aktif" : "Nonaktif"}
            </span>
            <span className={`badge ${item.dibuka ? "merch-badge-buka" : "merch-badge-tutup"}`}>
              {item.dibuka ? "Buka" : "Tutup"}
            </span>
            <span className="badge">{item.jumlahPesananAktif ?? 0} pesanan aktif</span>
          </div>
        )}
        <p className="merch-harga">{formatRupiah(item.harga)}</p>
        {item.deskripsi && <p className="merch-deskripsi">{item.deskripsi}</p>}
        <p className="merch-baris">
          <span className="merch-label">Ukuran:</span> <DaftarUkuran ukuran={item.ukuran} />
        </p>
        {item.dibuka ? (
          <p className="merch-baris text-open">Pre-order ditutup {formatTanggalWaktuWib(item.batasPesan)}</p>
        ) : (
          <p className="merch-baris">
            <span className="text-closed">Ditutup</span>
            {kelola && (
              <span className="form-hint">Batas pesan {formatTanggalWaktuWib(item.batasPesan)}</span>
            )}
          </p>
        )}

        <div className="event-actions merch-actions">
          {item.dibuka && bisaPesan && (
            <button
              type="button"
              className="merch-pesan"
              onClick={() => onPesan(item)}
              disabled={busy || belumVerifikasi}
              title={belumVerifikasi ? PESAN_BELUM_TERVERIFIKASI : undefined}
            >
              {belumVerifikasi ? ALASAN_BELUM_TERVERIFIKASI : "Pesan"}
            </button>
          )}
          {kelola && (
            <>
              <button type="button" onClick={() => onEdit(item)} disabled={busy}>
                Edit
              </button>
              <button type="button" onClick={() => onToggleAktif(item)} disabled={busy}>
                {item.aktif ? "Nonaktifkan" : "Aktifkan"}
              </button>
              <button type="button" className="merch-hapus" onClick={() => onHapus(item)} disabled={busy}>
                Hapus
              </button>
            </>
          )}
          {lihatLaporan && (
            <Link to={`/merchandise/${item.id}/pesanan`} className="merch-link-pesanan">
              Pesanan &amp; Rekap
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------
// Form pesan (member)
// ---------------------------------------------------------------------------

function PesanModal({ item, onClose, onBerhasil, onPerluMuatUlang }) {
  const jersey = adalahJersey(item);
  const [ukuran, setUkuran] = useState(item.ukuran?.length === 1 ? item.ukuran[0] : "");
  const [jumlah, setJumlah] = useState("1");
  const [keterangan, setKeterangan] = useState("");
  const [nomorPunggung, setNomorPunggung] = useState("");
  const [namaSet, setNamaSet] = useState("");
  const [langkah, setLangkah] = useState("isi"); // "isi" | "konfirmasi"
  const [bodySiap, setBodySiap] = useState(null);
  const [mengirim, setMengirim] = useState(false);
  const [galat, setGalat] = useState("");
  const kirimRef = useRef(false);

  const tutup = useCallback(() => {
    if (!kirimRef.current) onClose();
  }, [onClose]);
  useEscape(true, tutup);

  // Jersey: jumlah selalu 1 (satu nomor + nama set per pesanan).
  const n = jersey ? 1 : angkaJumlah(jumlah);
  const total = Number.isNaN(n) ? null : item.harga * n;
  const punyaUkuran = Boolean(item.ukuran?.length);

  const lanjut = (e) => {
    e.preventDefault();
    const { body, error } = susunBodyPesanan(item, { ukuran, jumlah, keterangan, nomorPunggung, namaSet });
    setGalat(error || "");
    if (error) return;
    setBodySiap(body);
    setLangkah("konfirmasi");
  };

  const kirim = async () => {
    if (kirimRef.current || !bodySiap) return;
    kirimRef.current = true;
    setMengirim(true);
    setGalat("");
    try {
      const pesanan = await pesanMerchandise(item.id, bodySiap);
      kirimRef.current = false;
      onBerhasil(item, pesanan);
    } catch (err) {
      kirimRef.current = false;
      setMengirim(false);
      setLangkah("isi");
      setGalat(pesanGalat(err));
      // Barang hilang/nonaktif (404) atau pre-order ditutup (409): segarkan katalog di belakang.
      if (err?.status === 404 || err?.status === 409) onPerluMuatUlang();
    }
  };

  return (
    <div className="modal-overlay" onClick={tutup}>
      <div
        className="modal modal-sempit"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pesan-judul"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="pesan-judul">Pesan {item.nama}</h3>
        <div className="merch-pesan-foto">
          <FotoMerchandise item={item} />
        </div>
        <p className="merch-baris">
          Harga satuan: <strong>{formatRupiah(item.harga)}</strong>
          {jersey && <span className="badge badge-info">Jersey</span>}
        </p>
        <p className="form-hint mt-0">
          Pre-order ditutup {formatTanggalWaktuWib(item.batasPesan)}
        </p>

        {langkah === "isi" ? (
          <form onSubmit={lanjut} noValidate>
            {punyaUkuran && (
              <div className="form-group">
                <label htmlFor="pesan-ukuran">Ukuran *</label>
                <select id="pesan-ukuran" value={ukuran} onChange={(e) => setUkuran(e.target.value)} required>
                  <option value="">Pilih ukuran</option>
                  {item.ukuran.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {jersey ? (
              <>
                <div className="form-row">
                  <div className="form-group">
                    <label htmlFor="pesan-nomor">Nomor punggung * (0-99)</label>
                    <input
                      id="pesan-nomor"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={2}
                      autoComplete="off"
                      placeholder="mis. 10"
                      value={nomorPunggung}
                      onChange={(e) => setNomorPunggung(e.target.value.replace(/\D/g, "").slice(0, 2))}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="pesan-nama-set">Nama set * (nama di punggung)</label>
                    <input
                      id="pesan-nama-set"
                      type="text"
                      maxLength={MAKS_NAMA_SET}
                      autoComplete="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      placeholder="mis. BUDI"
                      value={namaSet}
                      onChange={(e) => setNamaSet(hurufBesarNamaSet(e.target.value))}
                      required
                    />
                    <span className="form-hint">
                      Maksimal {MAKS_NAMA_SET} karakter: huruf, angka, spasi, titik, atau tanda hubung (
                      {panjangKarakter(namaSet.trim())}/{MAKS_NAMA_SET}).
                    </span>
                  </div>
                </div>
                <div className="form-group">
                  <span className="merch-label">Jumlah</span> 1
                  <span className="form-hint">{CATATAN_JERSEY_SATU}</span>
                </div>
              </>
            ) : (
              <div className="form-group">
                <label htmlFor="pesan-jumlah">
                  Jumlah * ({MIN_JUMLAH}-{MAKS_JUMLAH})
                </label>
                <input
                  id="pesan-jumlah"
                  type="number"
                  inputMode="numeric"
                  min={MIN_JUMLAH}
                  max={MAKS_JUMLAH}
                  step="1"
                  value={jumlah}
                  onChange={(e) => setJumlah(e.target.value)}
                  required
                />
              </div>
            )}
            <div className="form-group">
              <label htmlFor="pesan-keterangan">Keterangan (opsional)</label>
              <input
                id="pesan-keterangan"
                type="text"
                maxLength={MAKS_KETERANGAN}
                placeholder={jersey ? "mis. lengan panjang" : "mis. warna atau catatan lain"}
                value={keterangan}
                onChange={(e) => setKeterangan(e.target.value)}
              />
              <span className="form-hint">
                Maksimal {MAKS_KETERANGAN} karakter ({panjangKarakter(keterangan.trim())}/{MAKS_KETERANGAN}).
              </span>
            </div>
            <p className="merch-total">
              Total: <strong>{total === null ? "-" : formatRupiah(total)}</strong>
            </p>
            {galat && (
              <p className="login-error" role="alert">
                {galat}
              </p>
            )}
            <div className="modal-actions">
              <button type="button" onClick={tutup}>
                Batal
              </button>
              <button type="submit" className="primary-action">
                Lanjut
              </button>
            </div>
          </form>
        ) : (
          <div>
            <p>Periksa pesanan Anda:</p>
            <dl className="merch-ringkasan">
              <dt>Barang</dt>
              <dd>{item.nama}</dd>
              {punyaUkuran && (
                <>
                  <dt>Ukuran</dt>
                  <dd>{bodySiap?.ukuran}</dd>
                </>
              )}
              {jersey && (
                <>
                  <dt>Nomor &amp; nama set</dt>
                  <dd className="merch-jersey-label">{labelJersey(bodySiap)}</dd>
                </>
              )}
              <dt>Jumlah</dt>
              <dd>{bodySiap?.jumlah}</dd>
              {bodySiap?.keterangan && (
                <>
                  <dt>Keterangan</dt>
                  <dd>{bodySiap.keterangan}</dd>
                </>
              )}
              <dt>Total</dt>
              <dd>
                <strong>{formatRupiah(item.harga * (bodySiap?.jumlah || 0))}</strong>
              </dd>
            </dl>
            <p className="form-hint">
              Pembayaran dilakukan di luar aplikasi; admin akan menandai pesanan sebagai Dibayar. Pesanan berstatus
              Dipesan masih bisa dibatalkan sebelum pre-order ditutup.
            </p>
            {mengirim && (
              <p className="form-hint" role="status">
                Mengirim pesanan...
              </p>
            )}
            <div className="modal-actions">
              <button type="button" onClick={() => setLangkah("isi")} disabled={mengirim}>
                Kembali
              </button>
              <button type="button" {...propMemuat(mengirim, "primary-action")} onClick={kirim} disabled={mengirim}>
                {mengirim ? "Mengirim..." : "Ya, pesan"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Form tambah/edit barang (admin)
// ---------------------------------------------------------------------------

const normalisasiUkuran = (s) => s.trim().replace(/ {2,}/g, " ");

/** Pesan galat untuk label ukuran baru, atau "". */
function cekUkuranBaru(label, daftar) {
  if (!label) return "Ukuran tidak boleh kosong.";
  if (label.length > MAKS_PANJANG_UKURAN || !POLA_UKURAN.test(label)) {
    return `Ukuran 1-${MAKS_PANJANG_UKURAN} karakter: huruf, angka, spasi, - atau /.`;
  }
  if (daftar.some((u) => u.toUpperCase() === label.toUpperCase())) return `Ukuran "${label}" sudah ada.`;
  if (daftar.length >= MAKS_JUMLAH_UKURAN) return `Maksimal ${MAKS_JUMLAH_UKURAN} ukuran.`;
  return "";
}

/** Validasi form barang di klien. Mengembalikan { body } atau { error }. */
function susunBodyBarang(form) {
  const nama = form.nama.trim();
  if (!nama) return { error: "Nama barang wajib diisi." };
  if (/[\r\n\t]/.test(form.nama)) return { error: "Nama barang harus satu baris." };
  if (panjangKarakter(nama) > MAKS_NAMA) return { error: `Nama barang maksimal ${MAKS_NAMA} karakter.` };

  const deskripsi = form.deskripsi.trim();
  if (panjangKarakter(deskripsi) > MAKS_DESKRIPSI) {
    return { error: `Deskripsi maksimal ${MAKS_DESKRIPSI} karakter.` };
  }

  const fotoTeks = form.fotoUrl.trim();
  let fotoUrl = null;
  if (fotoTeks) {
    fotoUrl = urlFotoAman(fotoTeks);
    if (!fotoUrl) return { error: "URL foto harus berupa alamat https yang valid (atau dikosongkan)." };
    if (fotoUrl.length > MAKS_FOTO_URL) return { error: `URL foto maksimal ${MAKS_FOTO_URL} karakter.` };
  }

  const hargaTeks = form.harga.trim();
  const harga = /^\d+$/.test(hargaTeks) ? Number(hargaTeks) : NaN;
  if (!Number.isSafeInteger(harga) || harga > MAKS_HARGA) {
    return { error: `Harga harus bilangan bulat 0 sampai ${angka.format(MAKS_HARGA)} rupiah (tanpa titik).` };
  }

  const batasPesan = inputWibKeIso(form.batasPesan);
  if (!batasPesan) return { error: "Batas pesan (tanggal dan jam WIB) wajib diisi." };

  const jenis = form.jenis === JENIS_JERSEY ? JENIS_JERSEY : JENIS_LAINNYA;

  return {
    body: {
      nama,
      deskripsi: deskripsi || null,
      fotoUrl,
      harga,
      ukuran: [...form.ukuran],
      batasPesan,
      aktif: form.aktif === true,
      jenis,
    },
  };
}

/**
 * Normalisasi nilai awal form (tanpa validasi) dengan aturan yang sama seperti susunBodyBarang,
 * agar bisa dibandingkan dengan body yang akan dikirim.
 */
function normalisasiAwal(awal) {
  const fotoTeks = awal.fotoUrl.trim();
  const hargaTeks = awal.harga.trim();
  return {
    nama: awal.nama.trim(),
    deskripsi: awal.deskripsi.trim() || null,
    fotoUrl: fotoTeks ? urlFotoAman(fotoTeks) ?? fotoTeks : null,
    harga: /^\d+$/.test(hargaTeks) ? Number(hargaTeks) : null,
    ukuran: [...awal.ukuran],
    aktif: awal.aktif === true,
    jenis: awal.jenis === JENIS_JERSEY ? JENIS_JERSEY : JENIS_LAINNYA,
  };
}

const samaUkuran = (a, b) => a.length === b.length && a.every((u, i) => u === b[i]);

/**
 * Saat edit: ambil hanya field yang berbeda dari nilai awal form (PUT parsial), agar
 * perubahan admin lain pada field yang tidak disentuh (mis. `aktif`) tidak tertimpa.
 * `batasPesan` dibandingkan sebagai nilai input menit (bukan ISO asli), sehingga detik
 * yang terpotong oleh isoKeInputWib tidak dianggap sebagai perubahan.
 */
function bodyPerubahanBarang(body, form, awal) {
  const n = normalisasiAwal(awal);
  const hasil = {};
  if (body.nama !== n.nama) hasil.nama = body.nama;
  if (body.deskripsi !== n.deskripsi) hasil.deskripsi = body.deskripsi;
  if (body.fotoUrl !== n.fotoUrl) hasil.fotoUrl = body.fotoUrl;
  if (body.harga !== n.harga) hasil.harga = body.harga;
  if (!samaUkuran(body.ukuran, n.ukuran)) hasil.ukuran = body.ukuran;
  if (form.batasPesan.trim() !== awal.batasPesan) hasil.batasPesan = body.batasPesan;
  if (body.aktif !== n.aktif) hasil.aktif = body.aktif;
  if (body.jenis !== n.jenis) hasil.jenis = body.jenis;
  return hasil;
}

function formAwal(item) {
  if (!item) {
    return {
      nama: "",
      deskripsi: "",
      fotoUrl: "",
      harga: "",
      ukuran: [],
      batasPesan: "",
      aktif: false,
      jenis: JENIS_LAINNYA,
    };
  }
  return {
    nama: item.nama || "",
    deskripsi: item.deskripsi || "",
    fotoUrl: item.fotoUrl || "",
    harga: item.harga === null || item.harga === undefined ? "" : String(item.harga),
    ukuran: Array.isArray(item.ukuran) ? [...item.ukuran] : [],
    batasPesan: isoKeInputWib(item.batasPesan),
    aktif: item.aktif === true,
    jenis: item.jenis === JENIS_JERSEY ? JENIS_JERSEY : JENIS_LAINNYA,
  };
}

/**
 * Unggah foto barang (admin): pilih file / kamera HP, dikecilkan di browser (fotoMerch.kecilkanFoto),
 * pratinjau, dan hapus. Perubahan baru dikirim saat form disimpan.
 */
function UnggahFotoBarang({ item, fotoBaru, onFotoBaru, hapusLama, onHapusLama, disabled }) {
  const [memproses, setMemproses] = useState(false);
  const [galat, setGalat] = useState("");
  const inputRef = useRef(null);
  const nomorRef = useRef(0);
  const punyaLama = Boolean(item?.fotoVersi);

  const pilihFile = async (e) => {
    const file = e.target.files?.[0];
    // Kosongkan agar file yang sama bisa dipilih lagi.
    e.target.value = "";
    if (!file) return;
    const nomor = ++nomorRef.current;
    setGalat("");
    setMemproses(true);
    try {
      const hasil = await kecilkanFoto(file);
      if (nomor !== nomorRef.current) return;
      onFotoBaru(hasil);
    } catch (err) {
      if (nomor !== nomorRef.current) return;
      setGalat(err?.message || "Foto tidak bisa diproses.");
    } finally {
      if (nomor === nomorRef.current) setMemproses(false);
    }
  };

  const nonaktif = disabled || memproses;
  let pratinjau = null;
  if (fotoBaru) {
    pratinjau = (
      <>
        <img className="merch-foto" src={fotoBaru.url} alt="Pratinjau foto baru" />
        <span className="form-hint">
          Foto baru {fotoBaru.lebar}x{fotoBaru.tinggi} px, {teksUkuranByte(fotoBaru.blob.size)}. Diunggah saat
          disimpan.
        </span>
      </>
    );
  } else if (punyaLama && !hapusLama) {
    pratinjau = (
      <>
        <FotoMerchandise item={{ id: item.id, nama: item.nama, fotoVersi: item.fotoVersi }} />
        <span className="form-hint">Foto unggahan saat ini.</span>
      </>
    );
  } else if (punyaLama && hapusLama) {
    pratinjau = <p className="merch-peringatan">Foto unggahan akan dihapus saat disimpan.</p>;
  }

  return (
    <fieldset className="merch-unggah-foto" disabled={disabled}>
      <legend>Foto barang (opsional)</legend>
      {pratinjau && <div className="merch-unggah-pratinjau">{pratinjau}</div>}
      <div className="merch-unggah-aksi">
        <input
          ref={inputRef}
          id="barang-foto-file"
          className="merch-sr-only"
          tabIndex={-1}
          type="file"
          accept={ACCEPT_FOTO}
          onChange={pilihFile}
          disabled={nonaktif}
        />
        <button type="button" onClick={() => inputRef.current?.click()} {...propMemuat(memproses)} disabled={nonaktif}>
          {memproses ? "Memproses foto..." : fotoBaru || (punyaLama && !hapusLama) ? "Ganti foto" : "Pilih foto"}
        </button>
        {fotoBaru && (
          <button type="button" onClick={() => onFotoBaru(null)} disabled={nonaktif}>
            Batalkan foto baru
          </button>
        )}
        {!fotoBaru && punyaLama && !hapusLama && (
          <button type="button" className="merch-hapus" onClick={() => onHapusLama(true)} disabled={nonaktif}>
            Hapus foto
          </button>
        )}
        {!fotoBaru && punyaLama && hapusLama && (
          <button type="button" onClick={() => onHapusLama(false)} disabled={nonaktif}>
            Batal hapus
          </button>
        )}
      </div>
      {memproses && (
        <p className="form-hint" role="status">
          Mengecilkan foto...
        </p>
      )}
      {galat && (
        <p className="login-error" role="alert">
          {galat}
        </p>
      )}
      <span className="form-hint">
        Dari galeri atau kamera HP (JPEG, PNG, WebP). Foto otomatis dikecilkan (maks. 1200 px, di bawah 1 MB).
      </span>
    </fieldset>
  );
}

function BarangFormModal({ item, onClose, onSelesai }) {
  const [awal] = useState(() => formAwal(item));
  const [form, setForm] = useState(awal);
  const [ukuranManual, setUkuranManual] = useState("");
  const [galatUkuran, setGalatUkuran] = useState("");
  const [galat, setGalat] = useState("");
  const [menyimpan, setMenyimpan] = useState(false);
  const [langkahSimpan, setLangkahSimpan] = useState("");
  // Foto baru hasil kecilkanFoto + object URL pratinjau; hapusFotoLama = hapus foto unggahan saat simpan.
  const [fotoBaru, setFotoBaruState] = useState(null);
  const [hapusFotoLama, setHapusFotoLama] = useState(false);
  const simpanRef = useRef(false);
  const urlPratinjauRef = useRef(null);
  const jenisTerkunci = Boolean(item) && (item.jumlahPesananAktif ?? 0) > 0;

  const setFotoBaru = (hasil) => {
    if (urlPratinjauRef.current) URL.revokeObjectURL(urlPratinjauRef.current);
    urlPratinjauRef.current = hasil ? URL.createObjectURL(hasil.blob) : null;
    setFotoBaruState(hasil ? { ...hasil, url: urlPratinjauRef.current } : null);
  };

  useEffect(
    () => () => {
      if (urlPratinjauRef.current) URL.revokeObjectURL(urlPratinjauRef.current);
    },
    []
  );

  const tutup = useCallback(() => {
    if (!simpanRef.current) onClose();
  }, [onClose]);
  useEscape(true, tutup);

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const tambahUkuran = (raw) => {
    const label = normalisasiUkuran(raw);
    const pesan = cekUkuranBaru(label, form.ukuran);
    setGalatUkuran(pesan);
    if (pesan) return false;
    set("ukuran", [...form.ukuran, label]);
    return true;
  };

  const hapusUkuran = (label) => {
    setGalatUkuran("");
    set(
      "ukuran",
      form.ukuran.filter((u) => u !== label)
    );
  };

  const geserUkuran = (index, arah) => {
    const target = index + arah;
    if (target < 0 || target >= form.ukuran.length) return;
    const baru = [...form.ukuran];
    [baru[index], baru[target]] = [baru[target], baru[index]];
    set("ukuran", baru);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (simpanRef.current) return;
    const { body: bodyLengkap, error } = susunBodyBarang(form);
    setGalat(error || "");
    if (error) return;
    // Tambah: kirim semua field. Edit: hanya field yang berubah.
    const body = item ? bodyPerubahanBarang(bodyLengkap, form, awal) : bodyLengkap;
    const adaUbahData = !item || Object.keys(body).length > 0;
    const unggah = fotoBaru?.blob || null;
    const hapus = Boolean(item?.fotoVersi) && hapusFotoLama && !unggah;
    if (!adaUbahData && !unggah && !hapus) {
      setGalat("Tidak ada perubahan untuk disimpan.");
      return;
    }
    simpanRef.current = true;
    setMenyimpan(true);

    // 1) Data barang (buat dulu agar id tersedia untuk unggah foto).
    let hasil = item;
    if (adaUbahData) {
      setLangkahSimpan(item ? "Menyimpan perubahan..." : "Menyimpan barang...");
      try {
        hasil = item ? await ubahMerchandise(item.id, body) : await buatMerchandise(body);
      } catch (err) {
        simpanRef.current = false;
        setMenyimpan(false);
        setLangkahSimpan("");
        setGalat(pesanGalat(err));
        return;
      }
    }

    // 2) Foto (terpisah). Gagal di sini: data barang sudah tersimpan.
    const id = hasil?.id ?? item?.id;
    let galatFoto = "";
    if (id !== undefined && id !== null && (unggah || hapus)) {
      setLangkahSimpan(unggah ? "Mengunggah foto..." : "Menghapus foto...");
      try {
        if (unggah) await unggahFotoMerchandise(id, unggah);
        else await hapusFotoMerchandise(id);
      } catch (err) {
        galatFoto = pesanGalat(err);
      }
    }

    if (galatFoto && !adaUbahData) {
      // Hanya foto yang diubah dan gagal: form tetap terbuka agar bisa dicoba lagi.
      simpanRef.current = false;
      setMenyimpan(false);
      setLangkahSimpan("");
      setGalat(`Foto gagal ${unggah ? "diunggah" : "dihapus"}: ${galatFoto}`);
      return;
    }
    simpanRef.current = false;
    onSelesai({
      baru: !item,
      nama: hasil?.nama || body.nama || item?.nama || "",
      aktif: hasil?.aktif ?? body.aktif,
      galatFoto: galatFoto ? `Foto gagal ${unggah ? "diunggah" : "dihapus"}: ${galatFoto}` : "",
    });
  };

  const fotoTeks = form.fotoUrl.trim();
  const presetTersedia = UKURAN_PRESET.filter(
    (p) => !form.ukuran.some((u) => u.toUpperCase() === p.toUpperCase())
  );

  return (
    <div className="modal-overlay" onClick={tutup}>
      <div
        className="modal modal-sedang"
        role="dialog"
        aria-modal="true"
        aria-labelledby="barang-judul"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="barang-judul">{item ? `Edit ${item.nama}` : "Tambah Barang"}</h3>
        <form onSubmit={submit} noValidate>
          <div className="form-group">
            <label htmlFor="barang-nama">Nama barang *</label>
            <input
              id="barang-nama"
              type="text"
              maxLength={MAKS_NAMA}
              value={form.nama}
              onChange={(e) => set("nama", e.target.value)}
              disabled={menyimpan}
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="barang-deskripsi">Deskripsi (opsional)</label>
            <textarea
              id="barang-deskripsi"
              rows={4}
              maxLength={MAKS_DESKRIPSI}
              value={form.deskripsi}
              onChange={(e) => set("deskripsi", e.target.value)}
              disabled={menyimpan}
            />
            <span className="form-hint">
              {panjangKarakter(form.deskripsi.trim())}/{MAKS_DESKRIPSI} karakter. Ditampilkan sebagai teks biasa.
            </span>
          </div>
          <div className="form-group">
            <label htmlFor="barang-jenis">Jenis *</label>
            <select
              id="barang-jenis"
              value={form.jenis}
              onChange={(e) => set("jenis", e.target.value)}
              disabled={menyimpan || jenisTerkunci}
              aria-describedby="barang-jenis-hint"
            >
              {PILIHAN_JENIS.map((j) => (
                <option key={j.value} value={j.value}>
                  {j.label}
                </option>
              ))}
            </select>
            <span id="barang-jenis-hint" className="form-hint">
              {jenisTerkunci
                ? "Jenis tidak bisa diubah karena barang sudah punya pesanan aktif."
                : form.jenis === JENIS_JERSEY
                  ? "Jersey: member wajib mengisi nomor punggung dan nama set; satu jersey per pesanan."
                  : "Barang biasa: member memilih ukuran (bila ada) dan jumlah."}
            </span>
          </div>
          <UnggahFotoBarang
            item={item}
            fotoBaru={fotoBaru}
            onFotoBaru={(hasil) => {
              setFotoBaru(hasil);
              if (hasil) setHapusFotoLama(false);
            }}
            hapusLama={hapusFotoLama}
            onHapusLama={setHapusFotoLama}
            disabled={menyimpan}
          />
          <div className="form-group">
            <label htmlFor="barang-foto">Atau tempel link foto (opsional, https)</label>
            <input
              id="barang-foto"
              type="text"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="https://.../foto.jpg"
              value={form.fotoUrl}
              onChange={(e) => set("fotoUrl", e.target.value)}
              disabled={menyimpan}
            />
            <span className="form-hint">
              Dipakai bila tidak ada foto unggahan. Tempel link langsung ke file gambar; link berbagi Google Drive
              atau Instagram biasanya tidak tampil sebagai gambar.
            </span>
            {fotoTeks && !urlFotoAman(fotoTeks) && (
              <p className="merch-peringatan" role="alert">
                Link harus diawali https:// dan berupa alamat yang valid.
              </p>
            )}
            <PratinjauFoto key={fotoTeks} url={fotoTeks} />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label htmlFor="barang-harga">Harga (rupiah) *</label>
              <input
                id="barang-harga"
                type="text"
                inputMode="numeric"
                placeholder="mis. 150000"
                value={form.harga}
                onChange={(e) => set("harga", e.target.value)}
                disabled={menyimpan}
                required
              />
              <span className="form-hint">
                {/^\d+$/.test(form.harga.trim())
                  ? formatRupiah(Number(form.harga.trim()))
                  : "Angka saja tanpa titik; 0 = Gratis."}
              </span>
            </div>
            <div className="form-group">
              <label htmlFor="barang-batas">Batas pesan (WIB) *</label>
              <input
                id="barang-batas"
                type="datetime-local"
                value={form.batasPesan}
                onChange={(e) => set("batasPesan", e.target.value)}
                disabled={menyimpan}
                required
              />
              <span className="form-hint">Member bisa memesan sampai sebelum waktu ini (WIB).</span>
            </div>
          </div>

          <fieldset className="merch-ukuran-field" disabled={menyimpan}>
            <legend>Pilihan ukuran</legend>
            {form.ukuran.length ? (
              <ul className="merch-ukuran-edit">
                {form.ukuran.map((u, i) => (
                  <li key={u} className="merch-ukuran-chip merch-ukuran-chip-edit">
                    <span>{u}</span>
                    <button
                      type="button"
                      onClick={() => geserUkuran(i, -1)}
                      disabled={i === 0}
                      aria-label={`Geser ${u} ke kiri`}
                      title="Geser ke kiri"
                    >
                      &larr;
                    </button>
                    <button
                      type="button"
                      onClick={() => geserUkuran(i, 1)}
                      disabled={i === form.ukuran.length - 1}
                      aria-label={`Geser ${u} ke kanan`}
                      title="Geser ke kanan"
                    >
                      &rarr;
                    </button>
                    <button type="button" onClick={() => hapusUkuran(u)} aria-label={`Hapus ukuran ${u}`} title="Hapus">
                      &times;
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="form-hint mt-0">
                Belum ada ukuran: barang dipesan tanpa pilihan ukuran.
              </p>
            )}
            {presetTersedia.length > 0 && (
              <div className="merch-preset">
                <span className="form-hint m-0">
                  Preset:
                </span>
                {presetTersedia.map((p) => (
                  <button key={p} type="button" onClick={() => tambahUkuran(p)}>
                    + {p}
                  </button>
                ))}
              </div>
            )}
            <div className="merch-ukuran-manual">
              <label htmlFor="barang-ukuran-manual" className="merch-sr-only">
                Ukuran lain
              </label>
              <input
                id="barang-ukuran-manual"
                type="text"
                maxLength={MAKS_PANJANG_UKURAN}
                placeholder="Ukuran lain, mis. Anak-M"
                value={ukuranManual}
                onChange={(e) => setUkuranManual(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (tambahUkuran(ukuranManual)) setUkuranManual("");
                  }
                }}
              />
              <button
                type="button"
                onClick={() => {
                  if (tambahUkuran(ukuranManual)) setUkuranManual("");
                }}
              >
                Tambah
              </button>
            </div>
            {galatUkuran && (
              <p className="login-error" role="alert">
                {galatUkuran}
              </p>
            )}
            <span className="form-hint">
              Maksimal {MAKS_JUMLAH_UKURAN} ukuran. Ukuran yang masih punya pesanan aktif tidak bisa dihapus.
            </span>
          </fieldset>

          <div className="form-group merch-aktif">
            <label htmlFor="barang-aktif">
              <input
                id="barang-aktif"
                type="checkbox"
                checked={form.aktif}
                onChange={(e) => set("aktif", e.target.checked)}
                disabled={menyimpan}
              />{" "}
              Aktif (terlihat dan bisa dipesan member)
            </label>
            <span className="form-hint">Barang nonaktif tidak terlihat oleh member.</span>
          </div>

          {galat && (
            <p className="login-error" role="alert">
              {galat}
            </p>
          )}
          {menyimpan && (
            <p className="form-hint" role="status">
              {langkahSimpan || "Menyimpan..."}
            </p>
          )}
          <div className="modal-actions">
            <button type="button" onClick={tutup} disabled={menyimpan}>
              Batal
            </button>
            <button type="submit" {...propMemuat(menyimpan, "primary-action")} disabled={menyimpan}>
              {menyimpan ? "Menyimpan..." : item ? "Simpan" : "Tambah"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Halaman
// ---------------------------------------------------------------------------

function MerchandisePage() {
  const user = useCurrentUser();
  // kelolaMerchandise (admin, EO): CRUD barang, foto, barang nonaktif. lihatLaporanPO (admin, EO, pengurus):
  // tautan Pesanan & Rekap per barang.
  const bisaKelola = useBisa(KAP.KELOLA_MERCHANDISE);
  const bisaLaporanPO = useBisa(KAP.LIHAT_LAPORAN_PO);
  const terhubung = user?.playerId !== null && user?.playerId !== undefined;
  // Akun daftar mandiri yang belum diverifikasi admin: tombol Pesan nonaktif (server menolak 403).
  const belumVerifikasi = belumTerverifikasi(user);

  const [filter, setFilter] = useState("");
  const [items, setItems] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pesanItem, setPesanItem] = useState(null);
  // undefined = form tertutup, null = tambah, objek = edit
  const [formItem, setFormItem] = useState(undefined);
  const runningRef = useRef(false);
  const muatRef = useRef(0);

  const load = useCallback(async () => {
    const nomor = ++muatRef.current;
    setLoading(true);
    setLoadError("");
    try {
      const data = await getDaftarMerchandise(filter || undefined);
      if (nomor === muatRef.current) setItems(data);
    } catch (err) {
      if (nomor === muatRef.current) setLoadError(pesanGalat(err));
    } finally {
      if (nomor === muatRef.current) setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  /** Jalankan aksi admin satu per satu; daftar dimuat ulang setelahnya (berhasil atau gagal). */
  const run = async (fn, pesanBerhasil) => {
    if (runningRef.current) return;
    runningRef.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await fn();
      setMessage(pesanBerhasil);
    } catch (err) {
      setError(pesanGalat(err));
    } finally {
      runningRef.current = false;
      setBusy(false);
      load();
    }
  };

  const handleToggleAktif = (item) => {
    if (item.aktif && !window.confirm(`Nonaktifkan "${item.nama}"? Barang tidak akan terlihat oleh member.`)) return;
    run(
      () => ubahMerchandise(item.id, { aktif: !item.aktif }),
      item.aktif ? `"${item.nama}" dinonaktifkan.` : `"${item.nama}" diaktifkan.`
    );
  };

  const handleHapus = (item) => {
    if (!window.confirm(`Hapus "${item.nama}"? Barang yang sudah punya pesanan tidak bisa dihapus.`)) return;
    run(() => hapusMerchandise(item.id), `"${item.nama}" dihapus.`);
  };

  const handleSelesaiForm = ({ baru, nama, aktif, galatFoto }) => {
    setFormItem(undefined);
    setMessage(
      baru
        ? `"${nama}" ditambahkan${aktif ? "" : " (nonaktif, belum terlihat member)"}.`
        : `"${nama}" disimpan.`
    );
    setError(galatFoto ? `${galatFoto} Data barang sudah tersimpan; buka Edit untuk mencoba lagi.` : "");
    load();
  };

  const handlePesanBerhasil = (item, pesanan) => {
    setPesanItem(null);
    setError("");
    const ukuran = pesanan?.ukuran ? `, ukuran ${pesanan.ukuran}` : "";
    const jersey = labelJersey(pesanan) ? `, ${labelJersey(pesanan)}` : "";
    setMessage(
      `Pesanan "${item.nama}"${ukuran}${jersey}, jumlah ${pesanan?.jumlah ?? "-"} (${formatRupiah(pesanan?.totalHarga)}) berhasil dibuat.`
    );
  };

  const tutupPesan = useCallback(() => setPesanItem(null), []);
  const tutupForm = useCallback(() => setFormItem(undefined), []);

  return (
    <div className="merch-page">
      <div className="page-header">
        <h2>Merchandise</h2>
        <div className="header-actions">
          {terhubung && <Link to="/merchandise/pesanan-saya">Pesanan Saya</Link>}
          {bisaKelola && (
            <button
              type="button"
              className="primary-action"
              onClick={() => {
                setMessage("");
                setError("");
                setFormItem(null);
              }}
              disabled={busy}
            >
              Tambah Barang
            </button>
          )}
        </div>
      </div>

      {!terhubung && (
        <p className="registration-muted">
          Akun Anda belum terhubung ke data pemain, jadi belum bisa memesan merchandise. Hubungi admin.
        </p>
      )}
      {terhubung && belumVerifikasi && <p className="teks-peringatan">{PESAN_BELUM_TERVERIFIKASI}</p>}

      <div className="merch-toolbar">
        <div className="form-group">
          <label htmlFor="merch-filter">Tampilkan</label>
          <select id="merch-filter" value={filter} onChange={(e) => setFilter(e.target.value)}>
            {FILTER_STATUS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </div>
        <button type="button" onClick={load} {...propMemuat(loading)} disabled={loading || busy}>
          {loading ? "Memuat..." : "Muat ulang"}
        </button>
      </div>

      <div aria-live="polite">
        {message && (
          <p className="registration-info" role="status">
            {message}
            {terhubung && message.startsWith("Pesanan") && (
              <>
                {" "}
                <Link to="/merchandise/pesanan-saya">Lihat Pesanan Saya</Link>
              </>
            )}
          </p>
        )}
      </div>
      {error && (
        <p className="login-error" role="alert">
          {error}
        </p>
      )}

      {loading && !items && (
        <p role="status">Memuat katalog...</p>
      )}
      {loadError && (
        <div>
          <p className="login-error" role="alert">
            Gagal memuat katalog: {loadError}
          </p>
          <button type="button" onClick={load}>
            Coba lagi
          </button>
        </div>
      )}

      {items && !loadError && (
        items.length === 0 ? (
          <p className="registration-muted">
            {filter
              ? "Tidak ada barang untuk filter ini."
              : bisaKelola
                ? "Belum ada barang. Klik Tambah Barang untuk membuat katalog."
                : "Belum ada merchandise yang dibuka."}
          </p>
        ) : (
          <div className="merch-grid">
            {items.map((item) => (
              <KartuBarang
                key={item.id}
                item={item}
                kelola={bisaKelola}
                lihatLaporan={bisaLaporanPO}
                bisaPesan={terhubung}
                belumVerifikasi={belumVerifikasi}
                busy={busy}
                onPesan={(it) => {
                  setMessage("");
                  setError("");
                  setPesanItem(it);
                }}
                onEdit={(it) => {
                  setMessage("");
                  setError("");
                  setFormItem(it);
                }}
                onToggleAktif={handleToggleAktif}
                onHapus={handleHapus}
              />
            ))}
          </div>
        )
      )}

      {pesanItem && (
        <PesanModal
          key={pesanItem.id}
          item={pesanItem}
          onClose={tutupPesan}
          onBerhasil={handlePesanBerhasil}
          onPerluMuatUlang={load}
        />
      )}

      {bisaKelola && formItem !== undefined && (
        <BarangFormModal
          key={formItem ? formItem.id : "baru"}
          item={formItem}
          onClose={tutupForm}
          onSelesai={handleSelesaiForm}
        />
      )}
    </div>
  );
}

export default MerchandisePage;
