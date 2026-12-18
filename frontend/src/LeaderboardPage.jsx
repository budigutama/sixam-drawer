import { useState, useEffect } from "react";
import { getLeaderboard, useCurrentUser } from "./api";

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

/** Leaderboard poin member (F4): dilihat semua member dan admin. */
function LeaderboardPage() {
  const user = useCurrentUser();
  const myPlayerId = user?.playerId ?? null;
  const [periode, setPeriode] = useState("semua");
  const [tahun, setTahun] = useState(TAHUN_SEKARANG);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    getLeaderboard(periode, periode === "tahun" ? tahun : undefined)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setData(null);
          setError(`Gagal memuat leaderboard: ${err.message}`);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [periode, tahun]);

  const peringkat = data?.peringkat || [];
  const myRow = myPlayerId !== null ? peringkat.find((r) => r.playerId === myPlayerId) : null;
  const judulPeriode = periode === "tahun" ? `Tahun ${data?.tahun ?? tahun}` : "Semua waktu";

  return (
    <div>
      <h2>Leaderboard Poin</h2>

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
          Poin dihitung dari event yang kehadirannya sudah dikonfirmasi admin. Per tahun mengikuti tanggal event.
        </small>
      </fieldset>

      <fieldset className="config-section">
        <legend>
          <h3>Peringkat - {judulPeriode}</h3>
        </legend>
        {myPlayerId !== null && !loading && !error && (
          <p className="registration-muted">
            {myRow
              ? `Peringkat Anda: #${myRow.rank} dengan ${myRow.totalPoin} poin.`
              : "Anda belum punya poin pada periode ini."}
          </p>
        )}
        {loading && <p>Memuat...</p>}
        {error && <p className="login-error">{error}</p>}
        {!loading && !error && peringkat.length === 0 && (
          <p style={{ color: "#8a9bb5" }}>Belum ada poin pada periode ini.</p>
        )}
        {!loading && !error && peringkat.length > 0 && (
          <div className="table-wrapper">
            <table className="data-table tabel-leaderboard">
              <thead>
                <tr>
                  <th className="num">Rank</th>
                  <th>Nama</th>
                  <th className="num">Total Poin</th>
                  {/* Kolom opsional disembunyikan di layar sempit (peringkat, nama, poin saja). */}
                  <th className="num kolom-opsional">Jumlah Hadir</th>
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
                        {me && <span className="badge-success" style={{ marginLeft: "0.5rem" }}>Anda</span>}
                      </td>
                      <td className="num">{row.totalPoin}</td>
                      <td className="num kolom-opsional">{row.jumlahHadir}</td>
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
