import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  apiFetch,
  getRetryAfterSeconds,
  homeFor,
  setSession,
  TOO_MANY_REQUESTS_MESSAGE,
  translateError,
} from "./api";

/** Pesan 429: "sekitar N menit" bila detik tunggu diketahui, selain itu pesan umum. */
function tooManyAttemptsMessage(data, headers) {
  const seconds = getRetryAfterSeconds(data, headers);
  if (!seconds) return translateError(data?.error) || TOO_MANY_REQUESTS_MESSAGE;
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return `Terlalu banyak percobaan login. Silakan coba lagi dalam sekitar ${minutes} menit.`;
}

function LoginPage() {
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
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
      const res = await apiFetch("/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      let data = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }

      if (res.ok && data?.success && data.token && data.user) {
        setSession(data.token, data.user);
        // Akun baru / password di-reset admin: wajib ganti password dulu.
        navigate(data.user.mustChangePassword ? "/change-password" : homeFor(data.user), {
          replace: true,
        });
        return;
      }
      // 429 dicek sebelum cabang "password salah".
      if (res.status === 429) {
        setError(tooManyAttemptsMessage(data, res.headers));
      } else if (res.status >= 500) {
        setError(translateError(data?.error) || "Terjadi kesalahan pada server.");
      } else {
        setError("Username atau password salah!");
      }
    } catch (err) {
      console.error("Login error:", err);
      setError("Gagal menghubungi server.");
    }
    inFlight.current = false;
    setSubmitting(false);
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <h2>Team Drawer</h2>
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
            autoFocus
          />
          <input
            type="password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setError("");
            }}
            placeholder="Password"
          />
          {error && <p className="login-error">{error}</p>}
          <button type="submit" className="primary-action" disabled={submitting}>
            {submitting ? "Memproses..." : "Masuk"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default LoginPage;
