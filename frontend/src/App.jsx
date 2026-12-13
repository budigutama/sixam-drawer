import { useEffect } from "react";
import {
  Routes,
  Route,
  Link,
  Navigate,
  useLocation,
  useNavigate,
} from "react-router-dom";
import "./App.css";
import ConfigPage from "./ConfigPage";
import ResultsPage from "./ResultsPage";
import LoginPage from "./LoginPage";
import PlayerManagementPage from "./PlayerManagementPage";
import EventManagementPage from "./EventManagementPage";
import EventTeamsPage from "./EventTeamsPage";
import UserManagementPage from "./UserManagementPage";
import ProfilePage from "./ProfilePage";
import LeaderboardPage from "./LeaderboardPage";
import ChangePasswordPage from "./ChangePasswordPage";
import {
  LOGOUT_EVENT,
  MUST_CHANGE_PASSWORD_EVENT,
  apiJson,
  getToken,
  homeFor,
  logout,
  setSession,
  useCurrentUser,
} from "./api";

const CHANGE_PASSWORD_PATH = "/change-password";

// Setelah login: ke halaman ganti password bila wajib, selain itu halaman awal per peran.
const landingFor = (user) =>
  user?.mustChangePassword ? CHANGE_PASSWORD_PATH : homeFor(user);

/**
 * Rute yang butuh login. Selama user wajib ganti password, semua rute
 * (kecuali allowMustChange) diarahkan ke /change-password.
 */
function ProtectedRoute({ children, adminOnly = false, allowMustChange = false }) {
  const user = useCurrentUser();
  if (!user || !getToken()) {
    return <Navigate to="/login" replace />;
  }
  if (user.mustChangePassword && !allowMustChange) {
    return <Navigate to={CHANGE_PASSWORD_PATH} replace />;
  }
  if (adminOnly && user.role !== "admin") {
    return <Navigate to={homeFor(user)} replace />;
  }
  return children;
}

function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const user = useCurrentUser();
  const isAdmin = user?.role === "admin";
  const isLoginPage = location.pathname === "/login";
  const mustChangePassword = Boolean(user?.mustChangePassword);

  // Validasi token tersimpan saat aplikasi dimuat.
  useEffect(() => {
    if (!getToken()) return;
    apiJson("/me")
      .then((data) => {
        if (data?.user) setSession(null, data.user);
      })
      .catch((err) => {
        // 401 sudah ditangani apiFetch (logout + event). Error jaringan: biarkan sesi.
        console.error("Gagal memvalidasi sesi:", err);
      });
  }, []);

  // Logout otomatis bila server membalas 401.
  useEffect(() => {
    const onLogout = () => navigate("/login", { replace: true });
    window.addEventListener(LOGOUT_EVENT, onLogout);
    return () => window.removeEventListener(LOGOUT_EVENT, onLogout);
  }, [navigate]);

  // Server membalas 403 MUST_CHANGE_PASSWORD: arahkan ke halaman ganti password.
  useEffect(() => {
    const onMustChange = () => navigate(CHANGE_PASSWORD_PATH, { replace: true });
    window.addEventListener(MUST_CHANGE_PASSWORD_EVENT, onMustChange);
    return () => window.removeEventListener(MUST_CHANGE_PASSWORD_EVENT, onMustChange);
  }, [navigate]);

  const handleLogout = async () => {
    // Cabut sesi di server (error diabaikan), lalu hapus sesi lokal.
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <>
      {!isLoginPage && (
        <header>
          <div className="header-brand">
            <img
              src="/Logo sixam.png"
              alt="6AM Fun Football"
              className="header-logo"
            />
            <h1>6 AM Fun Football</h1>
          </div>
          <nav>
            {/* Selama wajib ganti password, menu lain disembunyikan. */}
            {!mustChangePassword && (
              <>
                {isAdmin && <Link to="/">Configuration</Link>}
                <Link to="/players">Players</Link>
                <Link to="/events">Events</Link>
                <Link to="/results">Results</Link>
                <Link to="/leaderboard">Leaderboard</Link>
                {isAdmin && <Link to="/users">Kelola User</Link>}
                {user && <Link to="/profile">Profil Saya</Link>}
              </>
            )}
            {user && (
              <span className="nav-user" title={`Peran: ${isAdmin ? "Admin" : "Member"}`}>
                {user.username} ({isAdmin ? "Admin" : "Member"})
              </span>
            )}
            <button onClick={handleLogout} className="logout-button">
              Logout
            </button>
          </nav>
        </header>
      )}
      <main>
        <Routes>
          <Route
            path="/login"
            element={
              user && getToken() ? (
                <Navigate to={landingFor(user)} replace />
              ) : (
                <LoginPage />
              )
            }
          />
          <Route
            path="/"
            element={
              <ProtectedRoute adminOnly>
                <ConfigPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/players"
            element={
              <ProtectedRoute>
                <PlayerManagementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/events"
            element={
              <ProtectedRoute>
                <EventManagementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/events/:id/tim"
            element={
              <ProtectedRoute>
                <EventTeamsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/results"
            element={
              <ProtectedRoute>
                <ResultsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/leaderboard"
            element={
              <ProtectedRoute>
                <LeaderboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path={CHANGE_PASSWORD_PATH}
            element={
              <ProtectedRoute allowMustChange>
                <ChangePasswordPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/users"
            element={
              <ProtectedRoute adminOnly>
                <UserManagementPage />
              </ProtectedRoute>
            }
          />
        </Routes>
      </main>
    </>
  );
}

export default App;
