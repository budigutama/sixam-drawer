import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { batalkanPesananSaya, getPesananSaya, useCurrentUser } from "./api";
import { formatRupiah, formatTanggalWaktuWib, labelStatusPesanan } from "./format";
import { labelJersey } from "./merchJersey";
import { propMemuat } from "./sedangMemuat";

/** Pesan galat yang ramah dari ApiError / error jaringan. */
function pesanGalat(err) {
  const status = typeof err?.status === "number" ? err.status : 0;
  if (status === 0) return "Tidak dapat terhubung ke server. Periksa koneksi internet Anda.";
  return err?.message || "Terjadi kesalahan.";
}

function StatusPesananBadge({ status }) {
  const kelas = /^[a-z_]+$/.test(status || "") ? ` badge-pesanan-${status}` : "";
  return <span className={`badge${kelas}`}>{labelStatusPesanan(status)}</span>;
}

function PesananSayaPage() {
  const user = useCurrentUser();
  const terhubung = user?.playerId !== null && user?.playerId !== undefined;

  const [pesanan, setPesanan] = useState(null);
  const [loading, setLoading] = useState(terhubung);
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [batalId, setBatalId] = useState(null);
  const runningRef = useRef(false);
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    if (!terhubung) return;
    // Penghitung request: hanya respons load() terbaru yang dipakai.
    const nomor = ++requestRef.current;
    setLoading(true);
    setLoadError("");
    try {
      const data = await getPesananSaya();
      if (nomor !== requestRef.current) return;
      setPesanan(data);
    } catch (err) {
      if (nomor !== requestRef.current) return;
      setLoadError(pesanGalat(err));
    } finally {
      if (nomor === requestRef.current) setLoading(false);
    }
  }, [terhubung]);

  useEffect(() => {
    load();
  }, [load]);

  const handleBatal = async (p) => {
    if (runningRef.current) return;
    const nama = p.merchandise?.nama || "barang ini";
    const jersey = labelJersey(p);
    const ukuran = `${p.ukuran ? ` ukuran ${p.ukuran}` : ""}${jersey ? ` (${jersey})` : ""}`;
    if (!window.confirm(`Batalkan pesanan "${nama}"${ukuran} sebanyak ${p.jumlah}?`)) return;
    runningRef.current = true;
    setBatalId(p.id);
    setMessage("");
    setError("");
    try {
      await batalkanPesananSaya(p.id);
      setMessage(`Pesanan "${nama}"${ukuran} dibatalkan.`);
    } catch (err) {
      setError(pesanGalat(err));
    } finally {
      runningRef.current = false;
      setBatalId(null);
      load();
    }
  };

  const header = (
    <p className="mt-0">
      <Link to="/merchandise">&larr; Kembali ke katalog merchandise</Link>
    </p>
  );

  if (!terhubung) {
    return (
      <div>
        {header}
        <h2>Pesanan Saya</h2>
        <p className="registration-muted">
          Akun Anda belum terhubung ke data pemain, jadi belum punya pesanan merchandise. Hubungi admin.
        </p>
      </div>
    );
  }

  return (
    <div className="pesanan-saya-page">
      {header}
      <div className="page-header">
        <h2>Pesanan Saya</h2>
        <div className="header-actions">
          <button type="button" onClick={load} {...propMemuat(loading)} disabled={loading || batalId !== null}>
            {loading ? "Memuat..." : "Muat ulang"}
          </button>
        </div>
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
        pesanan.length === 0 ? (
          <p className="registration-muted">
            Belum ada pesanan. <Link to="/merchandise">Lihat katalog</Link>
          </p>
        ) : (
          <>
            <div className="table-wrapper">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Barang</th>
                    <th>Ukuran</th>
                    <th>Jumlah</th>
                    <th>Total</th>
                    <th>Status</th>
                    <th>Tanggal pesan</th>
                    <th>Keterangan</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {pesanan.map((p) => (
                    <tr key={p.id}>
                      <td>
                        {p.merchandise?.nama || "-"}
                        {labelJersey(p) && <span className="form-hint merch-jersey-label">{labelJersey(p)}</span>}
                      </td>
                      <td>{p.ukuran || "-"}</td>
                      <td>{p.jumlah}</td>
                      <td>
                        {formatRupiah(p.totalHarga)}
                        {p.jumlah > 1 && (
                          <span className="form-hint">@ {formatRupiah(p.hargaSatuan)}</span>
                        )}
                      </td>
                      <td>
                        <StatusPesananBadge status={p.status} />
                      </td>
                      <td>{formatTanggalWaktuWib(p.createdAt)}</td>
                      <td className="pesanan-keterangan">{p.keterangan || "-"}</td>
                      <td>
                        {p.bisaDibatalkan ? (
                          <button
                            type="button"
                            {...propMemuat(batalId === p.id, "merch-hapus")}
                            onClick={() => handleBatal(p)}
                            disabled={batalId !== null}
                          >
                            {batalId === p.id ? "Membatalkan..." : "Batalkan"}
                          </button>
                        ) : (
                          "-"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="form-hint">
              Pesanan hanya bisa dibatalkan selama berstatus Dipesan dan pre-order belum ditutup. Setelah itu
              hubungi admin.
            </p>
          </>
        )
      )}
    </div>
  );
}

export default PesananSayaPage;
