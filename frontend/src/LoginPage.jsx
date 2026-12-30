import { useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  getRetryAfterSeconds,
  homeFor,
  isNetworkError,
  login,
  TOO_MANY_REQUESTS_MESSAGE,
  translateError,
} from "./api";
import KepalaKomunitas from "./KepalaKomunitas";
import { KODE_KLAIM_MENUNGGU_PERSETUJUAN, PESAN_KLAIM_MENUNGGU_PERSETUJUAN } from "./statusAkun";
import { propMemuat } from "./sedangMemuat";

/** Pesan 429: "sekitar N menit" bila detik tunggu diketahui, selain itu pesan umum. */
function tooManyAttemptsMessage(data, headers) {
  const seconds = getRetryAfterSeconds(data, headers);
  if (!seconds) return translateError(data?.error) || TOO_MANY_REQUESTS_MESSAGE;
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return `Terlalu banyak percobaan login. Silakan coba lagi dalam sekitar ${minutes} menit.`;
}

/** true bila berjalan sebagai aplikasi terpasang (PWA standalone / iOS Layar Utama). */
function isStandaloneApp() {
  try {
    if (window.matchMedia?.("(display-mode: standalone)").matches) return true;
  } catch {
    // matchMedia tidak tersedia: anggap browser biasa.
  }
  return window.navigator?.standalone === true;
}

/** Isian awal dari `location.state` (dari halaman Daftar atau logout otomatis), bukan dari URL. */
function teksState(state, kunci) {
  const nilai = state && typeof state === "object" ? state[kunci] : undefined;
  return typeof nilai === "string" ? nilai : "";
}

function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const usernameAwal = teksState(location.state, "username");
  const [username, setUsername] = useState(usernameAwal);
  const [password, setPassword] = useState("");
  // "Ingat saya": default tercentang di aplikasi terpasang, tidak di browser biasa (Q4).
  const [rememberMe, setRememberMe] = useState(isStandaloneApp);
  const [error, setError] = useState(() => teksState(location.state, "pesan"));
  const [submitting, setSubmitting] = useState(false);
  // Penjaga sinkron: state belum ter-update bila tombol/Enter ditekan dua kali sangat cepat.
  const inFlight = useRef(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setError("");

    try {
      const { ok, status, data, headers } = await login(username, password, {
        persist: rememberMe,
      });

      if (ok) {
        // Akun baru / password di-reset admin: wajib ganti password dulu.
        navigate(data.user.mustChangePassword ? "/change-password" : homeFor(data.user), {
          replace: true,
        });
        return;
      }
      // Akun klaim pemain (password benar) yang belum disetujui admin; 429 dicek sebelum
      // cabang "password salah".
      if (data?.code === KODE_KLAIM_MENUNGGU_PERSETUJUAN) {
        setError(PESAN_KLAIM_MENUNGGU_PERSETUJUAN);
      } else if (status === 429) {
        setError(tooManyAttemptsMessage(data, headers));
      } else if (status === 401 && data?.error) {
        // Password sementara (lupa password) sudah lewat 48 jam: pesan dari server.
        setError(data.error);
      } else if (status >= 500) {
        setError(translateError(data?.error) || "Terjadi kesalahan pada server.");
      } else {
        setError("Username atau password salah!");
      }
    } catch (err) {
      console.error("Login error:", err);
      setError(isNetworkError(err) ? err.message : "Gagal menghubungi server.");
    }
    inFlight.current = false;
    setSubmitting(false);
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <KepalaKomunitas />
        <p>Masukkan username dan password untuk melanjutkan</p>
        <form onSubmit={handleSubmit}>
          <input
            type="text"
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              setError("");
            }}
            placeholder="Username"
            aria-label="Username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus={!usernameAwal}
          />
          <input
            type="password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setError("");
            }}
            placeholder="Password"
            aria-label="Password"
            autoComplete="current-password"
            autoFocus={Boolean(usernameAwal)}
          />
          <div className="login-remember">
            <label className="login-remember-label">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                aria-describedby="login-remember-help"
              />
              Ingat saya di perangkat ini
            </label>
            <p id="login-remember-help" className="login-remember-help">
              Jangan centang di HP yang dipakai bersama.
            </p>
          </div>
          {error && (
            <p className="login-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" {...propMemuat(submitting, "primary-action")} disabled={submitting}>
            {submitting ? "Memproses..." : "Masuk"}
          </button>
        </form>
        <p className="login-tautan-daftar login-tautan-lupa">
          <Link to="/lupa-password">Lupa password?</Link>
        </p>
        <p className="login-petunjuk">Username member = nomor HP (untuk akun yang didaftarkan sendiri).</p>
        <p className="login-tautan-daftar">
          Belum punya akun? <Link to="/daftar">Daftar sebagai member</Link>
        </p>
      </div>
    </div>
  );
}

export default LoginPage;
