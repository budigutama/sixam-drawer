import { useId, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { isNetworkError, ajukanLupaPassword } from "./api";
import KepalaKomunitas from "./KepalaKomunitas";
import { MAKS_INPUT_NO_HP, cekNoHp, normalisasiNoHp } from "./daftar";
import { PESAN_PERMINTAAN_TERKIRIM, PESAN_TERLALU_BANYAK_PERMINTAAN } from "./lupaPassword";
import { propMemuat } from "./sedangMemuat";

/**
 * Lupa password (/lupa-password, publik; rencana 2026-12-23).
 * Member mengisi nomor HP; server mencatat permintaan dan admin yang menyetujui lalu mengirim
 * password sementara lewat WhatsApp. Jawaban sukses selalu sama, apa pun nomornya.
 */

function pesanGalat(err) {
  if (err?.status === 429) return PESAN_TERLALU_BANYAK_PERMINTAAN;
  if (isNetworkError(err)) return err.message;
  return err?.message || "Gagal menghubungi server.";
}

function LupaPasswordPage() {
  const location = useLocation();
  // Nomor awal dari halaman Daftar lewat `location.state` (tidak pernah dari URL).
  const [noHp, setNoHp] = useState(() =>
    typeof location.state?.noHp === "string" ? location.state.noHp : "",
  );
  const [error, setError] = useState("");
  const [mengirim, setMengirim] = useState(false);
  const [terkirim, setTerkirim] = useState("");
  // Penjaga sinkron terhadap klik/Enter ganda.
  const inFlight = useRef(false);
  const idNoHp = useId();
  const idPetunjuk = useId();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (inFlight.current) return;
    const galat = cekNoHp(noHp);
    if (galat) {
      setError(galat);
      return;
    }
    inFlight.current = true;
    setMengirim(true);
    setError("");
    try {
      const { pesan } = await ajukanLupaPassword(normalisasiNoHp(noHp));
      setTerkirim(pesan || PESAN_PERMINTAAN_TERKIRIM);
    } catch (err) {
      console.error("Permintaan lupa password gagal:", err);
      setError(pesanGalat(err));
    }
    inFlight.current = false;
    setMengirim(false);
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <KepalaKomunitas />
        <h3 className="lupa-password-judul">Lupa password</h3>
        {terkirim ? (
          <div className="daftar-selesai" role="status">
            <p className="daftar-sukses">{terkirim}</p>
            <p>Password lama tetap berlaku sampai admin mengirim password baru.</p>
            <Link to="/login" replace className="tombol-utama daftar-tombol-tautan">
              Kembali ke login
            </Link>
          </div>
        ) : (
          <>
            <p id={idPetunjuk}>
              Masukkan nomor HP yang terdaftar. Admin akan memeriksa permintaan Anda lalu mengirim password
              sementara lewat WhatsApp.
            </p>
            <form onSubmit={handleSubmit} noValidate className="daftar-form">
              <div className="daftar-isian">
                <label htmlFor={idNoHp}>Nomor HP</label>
                <input
                  id={idNoHp}
                  type="tel"
                  inputMode="tel"
                  value={noHp}
                  maxLength={MAKS_INPUT_NO_HP}
                  onChange={(e) => {
                    setNoHp(e.target.value);
                    setError("");
                  }}
                  placeholder="08xxxxxxxxxx"
                  autoComplete="tel"
                  aria-describedby={idPetunjuk}
                  aria-invalid={error ? true : undefined}
                  autoFocus
                />
              </div>
              {error && (
                <p className="login-error" role="alert">
                  {error}
                </p>
              )}
              <button type="submit" {...propMemuat(mengirim, "primary-action")} disabled={mengirim}>
                {mengirim ? "Mengirim..." : "Kirim permintaan"}
              </button>
            </form>
            <p className="login-tautan-daftar">
              <Link to="/login">Kembali ke login</Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}

export default LupaPasswordPage;
