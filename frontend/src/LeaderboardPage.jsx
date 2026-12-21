import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { getLeaderboard, getLeaderboardStatistik, useCurrentUser } from "./api";
import {
  KATEGORI_DEFAULT,
  KATEGORI_LEADERBOARD,
  infoKategori,
  nilaiBaris,
  nilaiSekunder,
  parseKategori,
  teksPeringkatSaya,
} from "./leaderboardKategori";

const PERIODE_OPTIONS = [
  { value: "semua", label: "Semua waktu" },
  { value: "tahun", label: "Per tahun" },
];

// Pilihan tahun: tahun berjalan dan 9 tahun sebelumnya (server menerima 2000-2100).
// Tahun berjalan dihitung dalam WIB (Asia/Jakarta), sama dengan server.
const TAHUN_SEKARANG =
  Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jakarta", year: "numeric" }).format(new Date())) ||
  new Date().getFullYear();
const TAHUN_OPTIONS = Array.from({ length: 10 }, (_, i) => TAHUN_SEKARANG - i).filter((t) => t >= 2000);

/** Ikon kecil di tab (dekoratif). Warna lewat CSS (currentColor / token), tanpa hex. */
function IkonKategori({ ikon }) {
  const kelas = `ikon-lb ikon-lb-${ikon}`;
  if (ikon === "kartu-kuning" || ikon === "kartu-merah") {
    return <span className={kelas} aria-hidden="true" />;
  }
  let isi;
  if (ikon === "bola") {
    isi = (
      <>
        <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <polygon points="8,5 10.6,6.9 9.6,9.9 6.4,9.9 5.4,6.9" fill="currentColor" />
      </>
    );
  } else if (ikon === "sepatu") {
    isi = (
      <path
        d="M3 3h4v5.5l3.2 1.6c2 .9 3.8 1.3 3.8 2.9V13H2V4a1 1 0 0 1 1-1z"
        fill="currentColor"
      />
    );
  } else if (ikon === "bintang") {
    isi = <polygon points="8,1.2 10,6 15,6.3 11.1,9.5 12.4,14.5 8,11.7 3.6,14.5 4.9,9.5 1,6.3 6,6" fill="currentColor" />;
  } else {
    // Poin: koin.
    isi = (
      <>
        <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="8" cy="8" r="3" fill="currentColor" />
      </>
    );
  }
  return (
    <svg className={kelas} viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      {isi}
    </svg>
  );
}

/** Leaderboard member: poin (F4) dan statistik pertandingan (gol, assist, MOTM, kartu). */
function LeaderboardPage() {
  const user = useCurrentUser();
  const myPlayerId = user?.playerId ?? null;
  const [searchParams, setSearchParams] = useSearchParams();
  const kategori = parseKategori(searchParams.get("kategori"));
  const info = infoKategori(kategori);
  const [periode, setPeriode] = useState("semua");
  const [tahun, setTahun] = useState(TAHUN_SEKARANG);
  // Hasil disimpan bersama kunci permintaannya, agar data tab lama tidak tampil dengan label tab baru.
  const [hasil, setHasil] = useState(null);
  const [error, setError] = useState("");
  const kunci = `${kategori}|${periode}|${periode === "tahun" ? tahun : ""}`;

  useEffect(() => {
    let cancelled = false;
    setError("");
    const tahunParam = periode === "tahun" ? tahun : undefined;
    const permintaan =
      kategori === KATEGORI_DEFAULT
        ? getLeaderboard(periode, tahunParam)
        : getLeaderboardStatistik(kategori, periode, tahunParam);
    permintaan
      .then((res) => {
        if (!cancelled) setHasil({ kunci, data: res });
      })
      .catch((err) => {
        if (!cancelled) {
          setHasil({ kunci, data: null });
          setError(`Gagal memuat leaderboard: ${err.message}`);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [kategori, periode, tahun, kunci]);

  const loading = hasil?.kunci !== kunci;
  const data = loading ? null : hasil.data;
  const peringkat = data?.peringkat || [];
  const myRow = myPlayerId !== null ? peringkat.find((r) => r.playerId === myPlayerId) : null;
  const judulPeriode = periode === "tahun" ? `Tahun ${data?.tahun ?? tahun}` : "Semua waktu";

  const pilihKategori = (kode) => {
    const next = new URLSearchParams(searchParams);
    if (kode === KATEGORI_DEFAULT) next.delete("kategori");
    else next.set("kategori", kode);
    setSearchParams(next, { replace: true });
  };

  const pindahTab = (e, i) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const n = KATEGORI_LEADERBOARD.length;
    const berikut = KATEGORI_LEADERBOARD[(i + (e.key === "ArrowRight" ? 1 : n - 1)) % n];
    pilihKategori(berikut.kode);
    document.getElementById(`lb-tab-${berikut.kode}`)?.focus();
  };

  return (
    <div>
      <h2>Leaderboard</h2>

      <div className="leaderboard-tabs" role="tablist" aria-label="Kategori leaderboard">
        {KATEGORI_LEADERBOARD.map((k, i) => {
          const aktif = k.kode === kategori;
          return (
            <button
              key={k.kode}
              id={`lb-tab-${k.kode}`}
              type="button"
              role="tab"
              aria-selected={aktif}
              aria-controls={aktif ? "lb-panel" : undefined}
              tabIndex={aktif ? 0 : -1}
              className={aktif ? "leaderboard-tab aktif" : "leaderboard-tab"}
              onClick={() => pilihKategori(k.kode)}
              onKeyDown={(e) => pindahTab(e, i)}
            >
              <IkonKategori ikon={k.ikon} />
              {k.label}
            </button>
          );
        })}
      </div>

      <fieldset className="config-section">
        <legend>
          <h3>Periode</h3>
        </legend>
        <div className="leaderboard-filter">
          <div>
            <label htmlFor="lb-periode">Periode: </label>
            <select id="lb-periode" value={periode} onChange={(e) => setPeriode(e.target.value)}>
              {PERIODE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          {periode === "tahun" && (
            <div>
              <label htmlFor="lb-tahun">Tahun: </label>
              <select id="lb-tahun" value={tahun} onChange={(e) => setTahun(Number(e.target.value))}>
                {TAHUN_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        <small className="form-hint">
          {kategori === KATEGORI_DEFAULT
            ? "Poin dihitung dari event yang kehadirannya sudah dikonfirmasi admin. Per tahun mengikuti tanggal event."
            : "Dihitung dari statistik pertandingan event yang sudah dipublikasikan. Per tahun mengikuti tanggal event."}
        </small>
      </fieldset>

      <fieldset id="lb-panel" role="tabpanel" aria-labelledby={`lb-tab-${kategori}`} className="config-section">
        <legend>
          <h3>
            {info.label} - {judulPeriode}
          </h3>
        </legend>
        {myPlayerId !== null && !loading && !error && (
          <p className="registration-muted">{teksPeringkatSaya(kategori, myRow)}</p>
        )}
        {loading && <p>Memuat...</p>}
        {!loading && error && <p className="login-error">{error}</p>}
        {!loading && !error && peringkat.length === 0 && <p className="teks-lemah">{info.kosong}</p>}
        {!loading && !error && peringkat.length > 0 && (
          <div className="table-wrapper">
            <table className="data-table tabel-leaderboard">
              <thead>
                <tr>
                  <th className="num">Rank</th>
                  <th>Nama</th>
                  <th className="num">{info.kolom}</th>
                  {/* Kolom opsional disembunyikan di layar sempit (peringkat, nama, nilai saja). */}
                  <th className="num kolom-opsional">{info.kolomSekunder}</th>
                </tr>
              </thead>
              <tbody>
                {peringkat.map((row) => {
                  const me = myPlayerId !== null && row.playerId === myPlayerId;
                  return (
                    <tr key={row.playerId} className={me ? "leaderboard-me" : undefined}>
                      <td className="num">{row.rank}</td>
                      <td>
                        {row.nama}
                        {me && <span className="badge-success ml-2">Anda</span>}
                      </td>
                      <td className="num">{nilaiBaris(kategori, row)}</td>
                      <td className="num kolom-opsional">{nilaiSekunder(kategori, row)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </fieldset>
    </div>
  );
}

export default LeaderboardPage;
