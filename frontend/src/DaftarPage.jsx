import { useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { cekNoHpDaftar, daftarMember, isNetworkError, klaimAkunPemain } from "./api";
import KepalaKomunitas from "./KepalaKomunitas";
import {
  LABEL_POSISI_DAFTAR,
  MAKS_INPUT_NO_HP,
  MAKS_NAMA_DAFTAR,
  MIN_PASSWORD_DAFTAR,
  POSISI_DAFTAR,
  cekIsianDaftar,
  cekNoHp,
  cekPasswordDaftar,
  normalisasiNoHp,
  teksCobaLagi,
} from "./daftar";
import { MAKS_EMAIL, cekEmail, normalisasiEmail } from "./email";
import { propMemuat } from "./sedangMemuat";

/**
 * Daftar member mandiri (/daftar, publik; rencana 2026-12-19).
 * Langkah "nohp": cek nomor HP. Langkah "data": nama, email (opsional), posisi, password.
 * Langkah "terdaftar": nomor sudah dikenal (punya akun dan/atau data pemain): layar gabungan
 * Masuk / Lupa password, tanpa memberi tahu mana yang ada (rencana 2026-12-28, K8).
 * Langkah "klaim": pemain ada tanpa akun, buat akun dengan password saja; data pemain tidak
 * ditampilkan (K1). Langkah "klaimSelesai": akun klaim dibuat, belum bisa login sampai disetujui (K3).
 * Langkah "selesai": akun dibuat (status Unverified): bisa langsung login, tetapi daftar event
 * dan PO menunggu verifikasi admin (rencana 2026-12-20).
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
      const { terdaftar, bisaKlaim } = await cekNoHpDaftar(normalisasiNoHp(noHp));
      setLangkah(!terdaftar ? "data" : bisaKlaim ? "klaim" : "terdaftar");
    });
  };

  const handleKlaim = (e) => {
    e.preventDefault();
    const galat = cekPasswordDaftar({ password, ulangiPassword: ulangi });
    if (galat) {
      setError(galat);
      return;
    }
    kirim(async () => {
      try {
        const data = await klaimAkunPemain({ noHp: normalisasiNoHp(noHp), password });
        setHasil(data);
        setLangkah("klaimSelesai");
      } catch (err) {
        // 409: nomor tidak bisa diklaim lagi (mis. baru saja dibuatkan akun): tampilkan layar
        // Masuk / Lupa password beserta pesan server.
        if (err?.status !== 409) throw err;
        setLangkah("terdaftar");
        setError(err.message);
      } finally {
        setPassword("");
        setUlangi("");
      }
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

  const nomorKanonik = normalisasiNoHp(noHp) || noHp.trim();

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
  } else if (langkah === "klaimSelesai") {
    isi = (
      <div className="daftar-selesai" role="status">
        <p className="daftar-sukses">
          Akun dibuat dan menunggu persetujuan admin. Anda bisa masuk setelah disetujui.
        </p>
        <p>
          Username: <strong className="daftar-username">{hasil?.username || nomorKanonik}</strong>
        </p>
        <Link to="/login" replace className="tombol-utama daftar-tombol-tautan">
          Ke halaman login
        </Link>
      </div>
    );
  } else if (langkah === "terdaftar") {
    isi = (
      <div className="daftar-selesai">
        <p className="daftar-peringatan">
          Nomor <span className="daftar-username">{nomorKanonik}</span> sudah terdaftar.
        </p>
        {galatEl}
        <Link
          to="/login"
          state={{ username: nomorKanonik }}
          className="tombol-utama daftar-tombol-tautan"
        >
          Sudah punya akun? Masuk
        </Link>
        <Link
          to="/lupa-password"
          state={{ noHp: nomorKanonik }}
          className="tombol-sekunder daftar-tombol-tautan"
        >
          Lupa password?
        </Link>
        <p className="daftar-petunjuk">
          Akun yang dibuatkan admin bisa memakai username selain nomor HP. Bila tidak bisa masuk dengan nomor
          ini, gunakan Lupa password.
        </p>
        <button type="button" className="tombol-teks" onClick={ubahNomor}>
          Ubah nomor
        </button>
      </div>
    );
  } else if (langkah === "klaim") {
    isi = (
      <form onSubmit={handleKlaim} noValidate className="daftar-form">
        <div className="daftar-nohp-terkunci">
          <span>
            Nomor HP (username): <strong>{nomorKanonik}</strong>
          </span>
          <button type="button" className="tombol-teks" onClick={ubahNomor} disabled={mengirim}>
            Ubah nomor
          </button>
        </div>
        <p className="daftar-petunjuk">
          Nomor ini sudah tercatat sebagai pemain, tetapi belum punya akun. Buat password untuk akun Anda.
          Akun baru bisa dipakai masuk setelah disetujui admin.
        </p>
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
            autoFocus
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
        <button type="submit" {...propMemuat(mengirim, "primary-action")} disabled={mengirim}>
          {mengirim ? "Memproses..." : "Buat akun"}
        </button>
      </form>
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
        <button type="submit" {...propMemuat(mengirim, "primary-action")} disabled={mengirim}>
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
        <button type="submit" {...propMemuat(mengirim, "primary-action")} disabled={mengirim}>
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
        {langkah === "klaim" && <h3 className="daftar-judul">Buat akun untuk nomor ini</h3>}
        {isi}
        {(langkah === "nohp" || langkah === "data" || langkah === "klaim") && (
          <p className="login-tautan-daftar">
            Sudah punya akun? <Link to="/login">Masuk</Link>
          </p>
        )}
      </div>
    </div>
  );
}

export default DaftarPage;
