import { useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { cekNoHpDaftar, daftarMember, isNetworkError } from "./api";
import KepalaKomunitas from "./KepalaKomunitas";
import {
  LABEL_POSISI_DAFTAR,
  MAKS_INPUT_NO_HP,
  MAKS_NAMA_DAFTAR,
  MIN_PASSWORD_DAFTAR,
  POSISI_DAFTAR,
  cekIsianDaftar,
  cekNoHp,
  normalisasiNoHp,
  teksCobaLagi,
} from "./daftar";
import { MAKS_EMAIL, cekEmail, normalisasiEmail } from "./email";

/**
 * Daftar member mandiri (/daftar, publik; rencana 2026-12-19).
 * Langkah "nohp": cek nomor HP. Langkah "data": nama, email (opsional), posisi, password.
 * Langkah "terdaftar": nomor sudah dipakai. Langkah "selesai": akun dibuat (status Unverified):
 * bisa langsung login, tetapi daftar event dan PO menunggu verifikasi admin (rencana 2026-12-20).
 */

/** Pesan galat dari ApiError: 429 -> perkiraan menit, jaringan -> pesan koneksi. */
function pesanGalat(err) {
  if (err?.status === 429) return teksCobaLagi(err.retryAfter);
  if (isNetworkError(err)) return err.message;
  return err?.message || "Gagal menghubungi server.";
}

function DaftarPage() {
  const [langkah, setLangkah] = useState("nohp");
  const [noHp, setNoHp] = useState("");
  const [nama, setNama] = useState("");
  const [email, setEmail] = useState("");
  const [posisi, setPosisi] = useState("");
  const [password, setPassword] = useState("");
  const [ulangi, setUlangi] = useState("");
  const [error, setError] = useState("");
  const [mengirim, setMengirim] = useState(false);
  const [hasil, setHasil] = useState(null);
  // Penjaga sinkron terhadap klik/Enter ganda.
  const inFlight = useRef(false);
  const idNoHp = useId();
  const idNama = useId();
  const idEmail = useId();
  const idPetunjukEmail = useId();
  const idPassword = useId();
  const idUlangi = useId();
  const idPetunjukPassword = useId();

  const kirim = async (aksi) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setMengirim(true);
    setError("");
    try {
      await aksi();
    } catch (err) {
      console.error("Daftar member gagal:", err);
      setError(pesanGalat(err));
    }
    inFlight.current = false;
    setMengirim(false);
  };

  const handleCekNoHp = (e) => {
    e.preventDefault();
    const galat = cekNoHp(noHp);
    if (galat) {
      setError(galat);
      return;
    }
    kirim(async () => {
      const { terdaftar } = await cekNoHpDaftar(normalisasiNoHp(noHp));
      setLangkah(terdaftar ? "terdaftar" : "data");
    });
  };

  const handleDaftar = (e) => {
    e.preventDefault();
    const galat =
      cekIsianDaftar({ nama, posisiDefault: posisi, password, ulangiPassword: ulangi }) || cekEmail(email);
    if (galat) {
      setError(galat);
      return;
    }
    kirim(async () => {
      const data = await daftarMember({
        noHp: normalisasiNoHp(noHp),
        nama: nama.trim(),
        posisiDefault: posisi,
        password,
        email: normalisasiEmail(email) || undefined,
      });
      setPassword("");
      setUlangi("");
      setHasil(data);
      setLangkah("selesai");
    });
  };

  const ubahNomor = () => {
    setLangkah("nohp");
    setError("");
    setPassword("");
    setUlangi("");
  };

  const galatEl = error ? (
    <p className="login-error" role="alert">
      {error}
    </p>
  ) : null;

  let isi;
  if (langkah === "selesai") {
    isi = (
      <div className="daftar-selesai" role="status">
        <p className="daftar-sukses">
          Akun sudah dibuat dan bisa langsung login dengan username:{" "}
          <strong className="daftar-username">{hasil?.username || normalisasiNoHp(noHp)}</strong>
        </p>
        <p>Untuk ikut event dan PO, tunggu verifikasi admin.</p>
        <Link to="/login" replace className="tombol-utama daftar-tombol-tautan">
          Ke halaman login
        </Link>
      </div>
    );
  } else if (langkah === "terdaftar") {
    isi = (
      <div className="daftar-selesai" role="alert">
        <p className="daftar-peringatan">
          Nomor ini sudah terdaftar. Hubungi admin untuk dibuatkan akun.
        </p>
        <Link to="/login" className="tombol-utama daftar-tombol-tautan">
          Kembali ke login
        </Link>
        <button type="button" className="tombol-teks" onClick={ubahNomor}>
          Ubah nomor
        </button>
      </div>
    );
  } else if (langkah === "data") {
    isi = (
      <form onSubmit={handleDaftar} noValidate className="daftar-form">
        <div className="daftar-nohp-terkunci">
          <span>
            Nomor HP (username): <strong>{normalisasiNoHp(noHp)}</strong>
          </span>
          <button type="button" className="tombol-teks" onClick={ubahNomor} disabled={mengirim}>
            Ubah nomor
          </button>
        </div>
        <div className="daftar-isian">
          <label htmlFor={idNama}>Nama</label>
          <input
            id={idNama}
            type="text"
            value={nama}
            maxLength={MAKS_NAMA_DAFTAR}
            onChange={(e) => {
              setNama(e.target.value);
              setError("");
            }}
            autoComplete="name"
            autoFocus
            required
          />
        </div>
        <div className="daftar-isian">
          <label htmlFor={idEmail}>Email (opsional)</label>
          <input
            id={idEmail}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            maxLength={MAKS_EMAIL}
            onChange={(e) => {
              setEmail(e.target.value);
              setError("");
            }}
            aria-describedby={idPetunjukEmail}
          />
          <p id={idPetunjukEmail} className="daftar-petunjuk">
            Boleh dikosongkan.
          </p>
        </div>
        <fieldset className="daftar-isian daftar-posisi">
          <legend>Posisi favorit</legend>
          <div className="pilih-posisi" role="group" aria-label="Posisi favorit">
            {POSISI_DAFTAR.map((pos) => (
              <button
                key={pos}
                type="button"
                className={`pilih-posisi-tombol${posisi === pos ? " dipilih" : ""}`}
                aria-pressed={posisi === pos}
                disabled={mengirim}
                onClick={() => {
                  setPosisi(pos);
                  setError("");
                }}
              >
                <span className="pilih-posisi-kode">{pos}</span>
                <span className="pilih-posisi-sisa">{LABEL_POSISI_DAFTAR[pos]}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <div className="daftar-isian">
          <label htmlFor={idPassword}>Password</label>
          <input
            id={idPassword}
            type="password"
            value={password}
            minLength={MIN_PASSWORD_DAFTAR}
            onChange={(e) => {
              setPassword(e.target.value);
              setError("");
            }}
            autoComplete="new-password"
            aria-describedby={idPetunjukPassword}
            required
          />
          <p id={idPetunjukPassword} className="daftar-petunjuk">
            Minimal {MIN_PASSWORD_DAFTAR} karakter.
          </p>
        </div>
        <div className="daftar-isian">
          <label htmlFor={idUlangi}>Ulangi password</label>
          <input
            id={idUlangi}
            type="password"
            value={ulangi}
            onChange={(e) => {
              setUlangi(e.target.value);
              setError("");
            }}
            autoComplete="new-password"
            required
          />
        </div>
        {galatEl}
        <button type="submit" className="primary-action" disabled={mengirim}>
          {mengirim ? "Memproses..." : "Daftar"}
        </button>
      </form>
    );
  } else {
    isi = (
      <form onSubmit={handleCekNoHp} noValidate className="daftar-form">
        <div className="daftar-isian">
          <label htmlFor={idNoHp}>Nomor HP</label>
          <input
            id={idNoHp}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="08..."
            value={noHp}
            maxLength={MAKS_INPUT_NO_HP}
            onChange={(e) => {
              setNoHp(e.target.value);
              setError("");
            }}
            autoFocus
            required
          />
        </div>
        {galatEl}
        <button type="submit" className="primary-action" disabled={mengirim}>
          {mengirim ? "Memeriksa..." : "Lanjut"}
        </button>
      </form>
    );
  }

  return (
    <div className="login-container">
      <div className="login-card">
        <KepalaKomunitas />
        <p>
          {langkah === "data"
            ? "Langkah 2 dari 2: isi data diri dan buat password."
            : langkah === "nohp"
              ? "Daftar sebagai member. Langkah 1 dari 2: cek nomor HP."
              : "Daftar sebagai member"}
        </p>
        {isi}
        {langkah !== "selesai" && langkah !== "terdaftar" && (
          <p className="login-tautan-daftar">
            Sudah punya akun? <Link to="/login">Masuk</Link>
          </p>
        )}
      </div>
    </div>
  );
}

export default DaftarPage;
