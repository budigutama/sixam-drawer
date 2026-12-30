import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ambilJurnalKeuangan, ambilRingkasanKeuangan } from "./api";
import {
  MAKS_HALAMAN_EKSPOR,
  PRESET_PERIODE,
  UKURAN_HALAMAN_EKSPOR,
  UKURAN_HALAMAN_JURNAL,
  csvBukuJurnal,
  formatRupiahKeuangan,
  formatTanggalKalender,
  formatTanggalWib,
  gabungHalamanEkspor,
  infoSelisih,
  jumlahHalaman,
  labelJenisJurnal,
  labelPeriode,
  labelTipeAkun,
  namaFileBukuJurnal,
  rentangPeriode,
  tanpaMutasiAkun,
  totalJurnal,
} from "./keuangan";
import { propMemuat } from "./sedangMemuat";

const TAB = [
  { kunci: "ringkasan", label: "Ringkasan" },
  { kunci: "jurnal", label: "Buku Jurnal" },
];

/** Filter periode: preset + rentang tanggal. Memanggil onTerapkan({ dari?, sampai? }). */
function FilterPeriode({ disabled, onTerapkan }) {
  const [preset, setPreset] = useState("bulan_ini");
  const [dari, setDari] = useState("");
  const [sampai, setSampai] = useState("");
  const [galat, setGalat] = useState("");

  const terapkan = (kode, d = dari, s = sampai) => {
    const hasil = rentangPeriode(kode, { dari: d, sampai: s });
    if (hasil.error) {
      setGalat(hasil.error);
      return;
    }
    setGalat("");
    onTerapkan(hasil);
  };

  const gantiPreset = (kode) => {
    setPreset(kode);
    setGalat("");
    if (kode !== "rentang") terapkan(kode);
  };

  return (
    <div className="merch-orders-toolbar keuangan-filter">
      <div className="form-group">
        <label htmlFor="keuangan-periode">Periode</label>
        <select
          id="keuangan-periode"
          value={preset}
          onChange={(e) => gantiPreset(e.target.value)}
          disabled={disabled}
        >
          {PRESET_PERIODE.map((p) => (
            <option key={p.kode} value={p.kode}>
              {p.label}
            </option>
          ))}
        </select>
      </div>
      {preset === "rentang" && (
        <>
          <div className="form-group">
            <label htmlFor="keuangan-dari">Dari</label>
            <input
              id="keuangan-dari"
              type="date"
              value={dari}
              onChange={(e) => setDari(e.target.value)}
              disabled={disabled}
            />
          </div>
          <div className="form-group">
            <label htmlFor="keuangan-sampai">Sampai</label>
            <input
              id="keuangan-sampai"
              type="date"
              value={sampai}
              onChange={(e) => setSampai(e.target.value)}
              disabled={disabled}
            />
          </div>
          <button type="button" className="primary-action" onClick={() => terapkan("rentang")} disabled={disabled}>
            Terapkan
          </button>
        </>
      )}
      {galat && (
        <p className="login-error keuangan-filter-galat" role="alert">
          {galat}
        </p>
      )}
    </div>
  );
}

function TabRingkasan({ periode }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const urutRef = useRef(0);

  const load = useCallback(async () => {
    const urut = ++urutRef.current;
    setLoading(true);
    setError("");
    try {
      const hasil = await ambilRingkasanKeuangan(periode);
      if (urut === urutRef.current) setData(hasil);
    } catch (err) {
      if (urut === urutRef.current) setError(err?.message || "Terjadi kesalahan.");
    } finally {
      if (urut === urutRef.current) setLoading(false);
    }
  }, [periode]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !data) return <p role="status">Memuat ringkasan...</p>;
  if (error && !data) {
    return (
      <div>
        <p className="login-error" role="alert">
          Gagal memuat ringkasan: {error}
        </p>
        <button type="button" onClick={load}>
          Coba lagi
        </button>
      </div>
    );
  }
  if (!data) return null;

  const selisih = infoSelisih(data.selisih);
  const perAkun = Array.isArray(data.perAkun) ? data.perAkun : [];
  const perEvent = Array.isArray(data.perEvent) ? data.perEvent : [];
  const belum = Array.isArray(data.belumDiposting) ? data.belumDiposting : [];
  const sampai = data.periode?.sampai || periode.sampai;

  return (
    <div>
      <div className="merch-orders-toolbar">
        <button type="button" onClick={load} {...propMemuat(loading)} disabled={loading}>
          {loading ? "Memuat..." : "Muat ulang"}
        </button>
        <span className="form-hint">Periode: {labelPeriode(data.periode || periode)}</span>
      </div>
      {error && (
        <p className="login-error" role="alert">
          {error}
        </p>
      )}

      <div className="stat-grid keuangan-stat">
        <div className="stat-item">
          <span className="stat-item-value">{formatRupiahKeuangan(data.saldoKas)}</span>
          <span className="stat-item-label">Saldo kas{sampai ? ` (s.d. ${formatTanggalKalender(sampai)})` : ""}</span>
        </div>
        <div className="stat-item">
          <span className="stat-item-value">{formatRupiahKeuangan(data.totalPemasukan)}</span>
          <span className="stat-item-label">Total pemasukan</span>
        </div>
        <div className="stat-item">
          <span className="stat-item-value">{formatRupiahKeuangan(data.totalPengeluaran)}</span>
          <span className="stat-item-label">Total pengeluaran</span>
        </div>
        <div className="stat-item">
          <span className={`stat-item-value ${selisih.kelas}`}>{formatRupiahKeuangan(data.selisih)}</span>
          <span className="stat-item-label">{selisih.label === "Impas" ? "Surplus/Defisit" : selisih.label}</span>
        </div>
      </div>

      {belum.length > 0 && (
        <section className="keuangan-belum" aria-labelledby="judul-belum-diposting">
          <h3 id="judul-belum-diposting">Belum diposting ({belum.length})</h3>
          <p className="form-hint mt-0">Event selesai yang rekapnya belum diposting (semua periode).</p>
          <ul className="keuangan-daftar-belum">
            {belum.map((e) => (
              <li key={e.eventId}>
                <Link to={`/events/${e.eventId}/keuangan`}>{e.judul || `Event #${e.eventId}`}</Link>{" "}
                <span className="form-hint">{formatTanggalWib(e.tglEvent)}</span>{" "}
                <span className="badge badge-peringatan">Belum diposting</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <h3>Per akun</h3>
      <div className="table-wrapper">
        <table className="data-table keuangan-tabel">
          <thead>
            <tr>
              <th>Kode</th>
              <th>Akun</th>
              <th>Tipe</th>
              <th className="num">Debit</th>
              <th className="num">Kredit</th>
              <th className="num">Saldo</th>
            </tr>
          </thead>
          <tbody>
            {tanpaMutasiAkun(perAkun) ? (
              <tr>
                <td colSpan={6} className="registration-muted">
                  Belum ada jurnal di periode ini.
                </td>
              </tr>
            ) : (
              perAkun.map((a) => (
                <tr key={a.kode}>
                  <td>{a.kode}</td>
                  <td>{a.nama}</td>
                  <td>{labelTipeAkun(a.tipe)}</td>
                  <td className="num">{formatRupiahKeuangan(a.debit)}</td>
                  <td className="num">{formatRupiahKeuangan(a.kredit)}</td>
                  <td className="num">{formatRupiahKeuangan(a.saldo)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <h3>Per event</h3>
      <div className="table-wrapper">
        <table className="data-table keuangan-tabel">
          <thead>
            <tr>
              <th>Tanggal</th>
              <th>Event</th>
              <th className="num">Pemasukan</th>
              <th className="num">Pengeluaran</th>
              <th className="num">Selisih</th>
            </tr>
          </thead>
          <tbody>
            {perEvent.length === 0 ? (
              <tr>
                <td colSpan={5} className="registration-muted">
                  Belum ada event yang diposting di periode ini.
                </td>
              </tr>
            ) : (
              perEvent.map((e) => (
                <tr key={e.eventId}>
                  <td>{formatTanggalWib(e.tglEvent)}</td>
                  <td>
                    <Link to={`/events/${e.eventId}/keuangan`}>{e.judul || `Event #${e.eventId}`}</Link>
                  </td>
                  <td className="num">{formatRupiahKeuangan(e.pemasukan)}</td>
                  <td className="num">{formatRupiahKeuangan(e.pengeluaran)}</td>
                  <td className={`num ${infoSelisih(e.selisih).kelas}`}>{formatRupiahKeuangan(e.selisih)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Buku jurnal; di-mount ulang (key) saat periode berubah sehingga halaman kembali ke 1. */
function TabJurnal({ periode }) {
  const [halaman, setHalaman] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [mengekspor, setMengekspor] = useState(false);
  const [message, setMessage] = useState("");
  const urutRef = useRef(0);

  const load = useCallback(async () => {
    const urut = ++urutRef.current;
    setLoading(true);
    setError("");
    try {
      const hasil = await ambilJurnalKeuangan({ ...periode, page: halaman, pageSize: UKURAN_HALAMAN_JURNAL });
      if (urut === urutRef.current) setData(hasil);
    } catch (err) {
      if (urut === urutRef.current) setError(err?.message || "Terjadi kesalahan.");
    } finally {
      if (urut === urutRef.current) setLoading(false);
    }
  }, [periode, halaman]);

  useEffect(() => {
    load();
  }, [load]);

  /** Unduh CSV semua jurnal periode ini (semua halaman, 100 per permintaan). */
  const unduhCsv = async () => {
    if (mengekspor) return;
    setMengekspor(true);
    setMessage("");
    setError("");
    try {
      // Dipatok ke jurnal yang ada saat halaman pertama dimuat; duplikat karena geseran offset dibuang.
      let semua = [];
      let batasId = null;
      for (let page = 1; page <= MAKS_HALAMAN_EKSPOR; page += 1) {
        const hasil = await ambilJurnalKeuangan({ ...periode, page, pageSize: UKURAN_HALAMAN_EKSPOR });
        ({ items: semua, batasId } = gabungHalamanEkspor(semua, hasil.items, batasId));
        if (hasil.items.length < UKURAN_HALAMAN_EKSPOR) break;
      }
      const isi = `\ufeff${csvBukuJurnal(semua, periode, Date.now())}`;
      const blob = new Blob([isi], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = namaFileBukuJurnal(periode);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(`File CSV diunduh (${semua.length} jurnal).`);
    } catch (err) {
      setError(`Gagal membuat file CSV: ${err?.message || "terjadi kesalahan"}`);
    } finally {
      setMengekspor(false);
    }
  };

  const items = data?.items || [];
  const totalHalaman = jumlahHalaman(data?.total, data?.pageSize || UKURAN_HALAMAN_JURNAL);

  return (
    <div>
      <div className="merch-orders-toolbar">
        <button type="button" onClick={load} {...propMemuat(loading)} disabled={loading || mengekspor}>
          {loading ? "Memuat..." : "Muat ulang"}
        </button>
        <button type="button" onClick={unduhCsv} {...propMemuat(mengekspor)} disabled={mengekspor || loading || !data?.total}>
          {mengekspor ? "Menyiapkan CSV..." : "Unduh CSV"}
        </button>
        <span className="form-hint">
          Periode: {labelPeriode(periode)}
          {data ? ` \u00b7 ${data.total} jurnal` : ""}
        </span>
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

      {loading && !data ? (
        <p role="status">Memuat buku jurnal...</p>
      ) : items.length === 0 ? (
        <p className="registration-muted">Belum ada jurnal di periode ini.</p>
      ) : (
        <div className="table-wrapper">
          <table className="data-table keuangan-tabel keuangan-buku-jurnal">
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Jurnal</th>
                <th>Akun</th>
                <th className="num">Debit</th>
                <th className="num">Kredit</th>
              </tr>
            </thead>
            {items.map((j) => {
              const baris = Array.isArray(j.baris) && j.baris.length ? j.baris : [null];
              const total = totalJurnal(j);
              return (
                <tbody key={j.id} className="keuangan-jurnal-grup">
                  {baris.map((b, i) => (
                    <tr key={i}>
                      {i === 0 && (
                        <>
                          <td rowSpan={baris.length + 1}>{formatTanggalWib(j.tanggal)}</td>
                          <td rowSpan={baris.length + 1} className="keuangan-jurnal-info">
                            <span className={`badge ${j.jenis === "pembalikan" ? "badge-peringatan" : "badge-info"}`}>
                              {labelJenisJurnal(j.jenis)} #{j.id}
                            </span>
                            {j.event ? (
                              <Link to={`/events/${j.event.id}/keuangan`}>{j.event.judul || `Event #${j.event.id}`}</Link>
                            ) : null}
                            {j.keterangan && <span className="form-hint">{j.keterangan}</span>}
                          </td>
                        </>
                      )}
                      <td className={b && Number(b.kredit) > 0 ? "keuangan-akun-kredit" : undefined}>
                        {b ? (
                          <>
                            <span className="keuangan-kode-akun">{b.akun?.kode}</span> {b.akun?.nama || "-"}
                          </>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td className="num">{b && Number(b.debit) > 0 ? formatRupiahKeuangan(b.debit) : ""}</td>
                      <td className="num">{b && Number(b.kredit) > 0 ? formatRupiahKeuangan(b.kredit) : ""}</td>
                    </tr>
                  ))}
                  <tr className="keuangan-total">
                    <td>Total</td>
                    <td className="num">{formatRupiahKeuangan(total.debit)}</td>
                    <td className="num">{formatRupiahKeuangan(total.kredit)}</td>
                  </tr>
                </tbody>
              );
            })}
          </table>
        </div>
      )}

      {data && data.total > 0 && (
        <nav className="paginasi-event" aria-label="Halaman buku jurnal">
          <button type="button" onClick={() => setHalaman((h) => h - 1)} disabled={loading || halaman <= 1}>
            Sebelumnya
          </button>
          <span className="paginasi-info">
            Halaman {halaman} dari {totalHalaman}
          </span>
          <button
            type="button"
            onClick={() => setHalaman((h) => h + 1)}
            disabled={loading || halaman >= totalHalaman}
          >
            Berikutnya
          </button>
        </nav>
      )}
    </div>
  );
}

function KeuanganPage() {
  const [tab, setTab] = useState("ringkasan");
  // Bawaan: bulan ini (sama dengan pilihan awal FilterPeriode).
  const [periode, setPeriode] = useState(() => rentangPeriode("bulan_ini"));

  const pindahTab = (e, i) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const berikut = TAB[(i + (e.key === "ArrowRight" ? 1 : TAB.length - 1)) % TAB.length];
    setTab(berikut.kunci);
    document.getElementById(`tab-${berikut.kunci}`)?.focus();
  };

  return (
    <div className="merch-orders-page keuangan-page">
      <div className="page-header">
        <h2>Keuangan</h2>
      </div>
      <p className="form-hint mt-0">
        Dihitung dari jurnal yang sudah diposting. Rekap per event diisi di halaman keuangan masing-masing event.
      </p>

      <FilterPeriode onTerapkan={setPeriode} />

      <div className="merch-tabs" role="tablist" aria-label="Ringkasan dan buku jurnal">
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
        {tab === "ringkasan" ? <TabRingkasan periode={periode} /> : <TabJurnal key={labelPeriode(periode)} periode={periode} />}
      </div>
    </div>
  );
}

export default KeuanganPage;
