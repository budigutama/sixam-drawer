import { useCallback, useEffect, useState } from "react";
import { getMotmVoting, pilihMotm, tutupMotmVoting } from "./api";
import { propMemuat } from "./sedangMemuat";

/**
 * Voting MOTM oleh peserta event (GET/POST /events/:id/motm/...).
 * - Semua: status voting, daftar kandidat, dan pilihan sendiri (bila akun punya pemain).
 * - `kelola` (admin dan EO; halaman pertandingan, atau Detail event Selesai yang belum punya MOTM):
 *   perolehan suara, daftar pemilih, dan tombol tutup voting.
 *   Jumlah suara hanya dikirim server ke admin dan EO; member hanya melihat pemenang setelah ditutup.
 * `versi` berubah -> data dimuat ulang (mis. MOTM dihapus admin sehingga voting dibuka lagi).
 * `onDitutup()` dipanggil setelah voting ditutup agar ringkasan pertandingan ikut diperbarui.
 */

const ALASAN_LABEL = {
  BELUM_DIBUKA: "Voting dibuka pada tanggal event setelah tim disimpan.",
  DITUTUP: "Voting sudah ditutup.",
  BUKAN_PESERTA: "Hanya pemain yang masuk tim di event ini yang bisa memilih.",
  TIDAK_HADIR: "Kamu ditandai tidak hadir di event ini sehingga tidak bisa memilih.",
};

const STATUS_LABEL = {
  belum_dibuka: "Belum dibuka",
  dibuka: "Dibuka",
  ditutup: "Ditutup",
};

const namaPemain = (p) => (p ? p.nama || `Pemain #${p.id}` : "-");

function MotmVoting({ eventId, kelola = false, versi = 0, onDitutup }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  // Galat memuat dipisah dari galat aksi, agar muat ulang tidak menghapus pesan aksi yang gagal.
  const [galatMuat, setGalatMuat] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pilihan, setPilihan] = useState("");
  const [pilihanSeri, setPilihanSeri] = useState("");
  const [busy, setBusy] = useState(false);
  // Aksi yang sedang berjalan (hanya untuk spinner): true = "Tutup voting", false = kirim suara.
  const [menutup, setMenutup] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setGalatMuat("");
    try {
      setData(await getMotmVoting(eventId));
    } catch (err) {
      setGalatMuat(err.message);
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    load();
  }, [load, versi]);

  // MOTM dihapus (versi kembali 0) = voting terbuka lagi: pesan aksi lama tidak berlaku. Saat versi berubah
  // dari 0 ke id MOTM pesan dibiarkan, agar hasil atau galat "Tutup voting" tetap terbaca.
  useEffect(() => {
    if (versi !== 0) return;
    setError("");
    setMessage("");
  }, [versi]);

  const jalankan = async (fn, pesan) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const hasil = await fn();
      if (hasil) setData(hasil);
      setMessage(pesan);
      return hasil;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const kirimSuara = async (e) => {
    e.preventDefault();
    if (!pilihan) return;
    setMenutup(false);
    const ok = await jalankan(() => pilihMotm(eventId, Number(pilihan)), "Suara kamu tersimpan.");
    if (ok) setPilihan("");
  };

  const tutup = async (playerId = null) => {
    if (!window.confirm("Tutup voting dan tetapkan MOTM dari suara terbanyak?")) return;
    const ok = await jalankan(() => tutupMotmVoting(eventId, playerId), "Voting ditutup. MOTM ditetapkan.");
    setPilihanSeri("");
    if (ok) {
      onDitutup?.();
      return;
    }
    // Gagal (mis. suara baru membuat seri, atau voting sudah ditutup orang lain): ambil keadaan terbaru,
    // pesan galat tetap tampil.
    try {
      const terbaru = await getMotmVoting(eventId);
      setData(terbaru);
      if (terbaru?.status === "ditutup") onDitutup?.();
    } catch {
      // Data lama tetap dipakai; pesan galat aksi sudah tampil.
    }
  };

  if (loading && !data) return <p className="registration-muted">Memuat voting MOTM...</p>;
  if (!data) {
    return (
      <p className="login-error">
        Gagal memuat voting MOTM: {galatMuat || "data kosong"}{" "}
        <button type="button" onClick={load}>
          Coba lagi
        </button>
      </p>
    );
  }

  const saya = data.saya;
  const kandidatLain = data.kandidat.filter((k) => !saya || k.id !== saya.playerId);
  const tampilAdmin = kelola && Array.isArray(data.perolehan);
  const seri = tampilAdmin && data.teratas.length > 1;

  return (
    <div className="motm-voting">
      <h4 className="mt-0">
        Voting peserta{" "}
        <span className={data.status === "dibuka" ? "badge-success" : "badge-warning"}>
          {STATUS_LABEL[data.status] || data.status}
        </span>
      </h4>
      <p className="form-hint mt-0">
        MOTM dipilih lewat voting oleh pemain yang masuk tim di event ini. Tidak bisa memilih diri sendiri; suara bisa
        diubah selama voting dibuka.
      </p>

      {saya && (
        <div className="motm-voting-saya">
          {saya.pilihan && (
            <p className="mt-0">
              Pilihan kamu: <strong>{namaPemain(saya.pilihan)}</strong>
            </p>
          )}
          {saya.bolehMemilih ? (
            <form className="registration-actions" onSubmit={kirimSuara}>
              <select
                value={pilihan}
                onChange={(e) => setPilihan(e.target.value)}
                aria-label="Pilih pemain untuk MOTM"
                disabled={busy}
              >
                <option value="">-- Pilih pemain --</option>
                {kandidatLain.map((k) => (
                  <option key={k.id} value={k.id}>
                    {namaPemain(k)}
                    {k.teamNumber != null ? ` (Tim ${k.teamNumber})` : ""}
                  </option>
                ))}
              </select>
              <button type="submit" {...propMemuat(busy && !menutup, "primary-action")} disabled={busy || !pilihan}>
                {busy ? "Menyimpan..." : saya.pilihan ? "Ubah suara" : "Kirim suara"}
              </button>
            </form>
          ) : (
            saya.alasan !== "DITUTUP" && <p className="registration-muted">{ALASAN_LABEL[saya.alasan] || ""}</p>
          )}
        </div>
      )}

      {tampilAdmin && (
        <div className="motm-voting-admin">
          <p>
            Suara sah: <strong>{data.jumlahSuara}</strong> dari {data.jumlahPemilihLayak} pemilih.
          </p>
          {data.perolehan.length > 0 && (
            <div className="table-wrapper">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Pemain</th>
                    <th className="num">Tim</th>
                    <th className="num">Suara</th>
                  </tr>
                </thead>
                <tbody>
                  {data.perolehan.map((p) => (
                    <tr key={p.id}>
                      <td>
                        {namaPemain(p)}
                        {data.teratas.includes(p.id) && <span className="badge-warning">Teratas</span>}
                      </td>
                      <td className="num">{p.teamNumber ?? "-"}</td>
                      <td className="num">{p.suara}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data.suara.length > 0 && (
            <details>
              <summary>Daftar pemilih ({data.suara.length})</summary>
              <ul className="motm-voting-daftar">
                {data.suara.map((s) => (
                  <li key={s.pemilih?.id}>
                    {namaPemain(s.pemilih)} &rarr; {namaPemain(s.pilihan)}
                    {!s.dihitung && <span className="registration-muted"> (tidak dihitung)</span>}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {data.status === "dibuka" && (
            <div className="registration-actions">
              {seri ? (
                <>
                  <select
                    value={pilihanSeri}
                    onChange={(e) => setPilihanSeri(e.target.value)}
                    aria-label="Pilih MOTM dari pemain dengan suara seri"
                    disabled={busy}
                  >
                    <option value="">-- Suara seri, pilih MOTM --</option>
                    {data.perolehan
                      .filter((p) => data.teratas.includes(p.id))
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {namaPemain(p)}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    {...propMemuat(busy && menutup, "primary-action")}
                    onClick={() => {
                      setMenutup(true);
                      tutup(Number(pilihanSeri));
                    }}
                    disabled={busy || !pilihanSeri}
                  >
                    Tutup voting
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  {...propMemuat(busy && menutup, "primary-action")}
                  onClick={() => {
                    setMenutup(true);
                    tutup();
                  }}
                  disabled={busy || data.jumlahSuara === 0}
                >
                  Tutup voting
                </button>
              )}
            </div>
          )}
          {/* versi > 0 = MOTM sudah tampil di atas panel ini. */}
          {data.status === "ditutup" && versi > 0 && (
            <p className="form-hint">Hapus MOTM di atas untuk membuka voting lagi.</p>
          )}
        </div>
      )}

      {galatMuat && <p className="login-error">Gagal memuat voting MOTM: {galatMuat}</p>}
      {error && <p className="login-error">{error}</p>}
      {message && <p className="registration-info">{message}</p>}
    </div>
  );
}

export default MotmVoting;
