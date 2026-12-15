import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Routes,
  Route,
  NavLink,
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
import EventDetailPage from "./EventDetailPage";
import EventTeamsPage from "./EventTeamsPage";
import EventMatchesPage from "./EventMatchesPage";
import EventDocsPage from "./EventDocsPage";
import UserManagementPage from "./UserManagementPage";
import ProfilePage from "./ProfilePage";
import LeaderboardPage from "./LeaderboardPage";
import ChangePasswordPage from "./ChangePasswordPage";
import MerchandisePage from "./MerchandisePage";
import PesananSayaPage from "./PesananSayaPage";
import MerchandiseOrdersPage from "./MerchandiseOrdersPage";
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

// --- Sidebar ---
const SIDEBAR_HIDDEN_KEY = "sidebarHidden";
const MOBILE_QUERY = "(max-width: 768px)";

// Baca preferensi sidebar desktop dari localStorage dengan aman.
function readSidebarHidden() {
  try {
    return window.localStorage.getItem(SIDEBAR_HIDDEN_KEY) === "1";
  } catch {
    return false;
  }
}

function writeSidebarHidden(hidden) {
  try {
    window.localStorage.setItem(SIDEBAR_HIDDEN_KEY, hidden ? "1" : "0");
  } catch {
    // localStorage tidak tersedia (mis. mode privat): abaikan.
  }
}

function subscribeMobile(callback) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mql = window.matchMedia(MOBILE_QUERY);
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function getIsMobile() {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia(MOBILE_QUERY).matches;
}

// true bila lebar layar <= 768px.
function useIsMobile() {
  return useSyncExternalStore(subscribeMobile, getIsMobile, () => false);
}

const navClass = ({ isActive }) =>
  isActive ? "sidebar-link active" : "sidebar-link";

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

  const isMobile = useIsMobile();
  // Desktop: preferensi tersimpan di localStorage.
  const [desktopHidden, setDesktopHidden] = useState(readSidebarHidden);
  // Mobile: overlay sidebar, selalu mulai tertutup.
  const [mobileOpen, setMobileOpen] = useState(false);
  const toggleRef = useRef(null);
  const navRef = useRef(null);

  // Tutup overlay saat pathname berubah atau saat beralih mobile <-> desktop.
  // Pola "reset state saat render" (tanpa useEffect) agar tidak ada render kedip.
  const [prevPathname, setPrevPathname] = useState(location.pathname);
  const [prevIsMobile, setPrevIsMobile] = useState(isMobile);
  if (prevPathname !== location.pathname || prevIsMobile !== isMobile) {
    setPrevPathname(location.pathname);
    setPrevIsMobile(isMobile);
    setMobileOpen(false);
  }

  const sidebarVisible = isMobile ? mobileOpen : !desktopHidden;

  const closeMobileSidebar = useCallback(() => setMobileOpen(false), []);

  const toggleSidebar = () => {
    if (isMobile) {
      setMobileOpen((open) => !open);
    } else {
      const next = !desktopHidden;
      setDesktopHidden(next);
      writeSidebarHidden(next);
    }
  };

  // Overlay mobile dibuka: fokus ke link menu pertama (atau tombol Logout).
  useEffect(() => {
    if (!isMobile || !mobileOpen) return;
    const first =
      navRef.current?.querySelector("a") ??
      navRef.current?.parentElement?.querySelector(".logout-button");
    first?.focus();
  }, [isMobile, mobileOpen]);

  // Tutup sidebar mobile dengan Escape, lalu kembalikan fokus ke tombol menu.
  useEffect(() => {
    if (!isMobile || !mobileOpen) return;
    const onKey = (e) => {
      if (e.key === "Escape") {
        closeMobileSidebar();
        toggleRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isMobile, mobileOpen, closeMobileSidebar]);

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
    const onLogout = () => {
      setMobileOpen(false);
      navigate("/login", { replace: true });
    };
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
    setMobileOpen(false);
    navigate("/login", { replace: true });
  };

  const roleLabel = isAdmin ? "Admin" : "Member";
  // Di mobile, memilih menu langsung menutup sidebar (termasuk menu yang sedang aktif).
  const onNavClick = isMobile ? closeMobileSidebar : undefined;

  const routes = (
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
        path="/events/:id"
        element={
          <ProtectedRoute>
            <EventDetailPage />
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
        path="/events/:id/pertandingan"
        element={
          <ProtectedRoute>
            <EventMatchesPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/events/:id/dokumentasi"
        element={
          <ProtectedRoute>
            <EventDocsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/results"
        element={
          <ProtectedRoute adminOnly>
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
        path="/merchandise"
        element={
          <ProtectedRoute>
            <MerchandisePage />
          </ProtectedRoute>
        }
      />
      {/* Sebelum rute ber-parameter /merchandise/:id/... (halaman pesanan admin, T5). */}
      <Route
        path="/merchandise/pesanan-saya"
        element={
          <ProtectedRoute>
            <PesananSayaPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/merchandise/:id/pesanan"
        element={
          <ProtectedRoute adminOnly>
            <MerchandiseOrdersPage />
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
  );

  if (isLoginPage) {
    return <main className="app-main app-main-login">{routes}</main>;
  }

  const layoutClass = [
    "app-layout",
    isMobile ? "is-mobile" : "is-desktop",
    sidebarVisible ? "sidebar-open" : "sidebar-closed",
  ].join(" ");

  return (
    <div className={layoutClass}>
      <aside
        id="app-sidebar"
        className="sidebar"
        aria-label="Menu utama"
        aria-hidden={!sidebarVisible}
      >
        <div className="sidebar-brand">
          <img
            src="/Logo sixam.png"
            alt="6AM Fun Football"
            className="sidebar-logo"
          />
          <span className="sidebar-title">6 AM Fun Football</span>
        </div>
        <nav className="sidebar-nav" ref={navRef}>
          {/* Selama wajib ganti password, menu lain disembunyikan. */}
          {!mustChangePassword && (
            <>
              {isAdmin && (
                <NavLink to="/" end className={navClass} onClick={onNavClick}>
                  Configuration
                </NavLink>
              )}
              <NavLink to="/players" className={navClass} onClick={onNavClick}>
                Players
              </NavLink>
              <NavLink to="/events" className={navClass} onClick={onNavClick}>
                Events
              </NavLink>
              {/* Results hanya berisi pengacakan generik (admin); hasil event ada di /events/:id/tim. */}
              {isAdmin && (
                <NavLink to="/results" className={navClass} onClick={onNavClick}>
                  Results
                </NavLink>
              )}
              <NavLink to="/leaderboard" className={navClass} onClick={onNavClick}>
                Leaderboard
              </NavLink>
              <NavLink to="/merchandise" className={navClass} onClick={onNavClick}>
                Merchandise
              </NavLink>
              {isAdmin && (
                <NavLink to="/users" className={navClass} onClick={onNavClick}>
                  Kelola User
                </NavLink>
              )}
              {user && (
                <NavLink to="/profile" className={navClass} onClick={onNavClick}>
                  Profil Saya
                </NavLink>
              )}
            </>
          )}
        </nav>
        <div className="sidebar-footer">
          {user && (
            <div className="sidebar-user" title={`Peran: ${roleLabel}`}>
              <span className="sidebar-username">{user.username}</span>
              <span className="sidebar-role">{roleLabel}</span>
            </div>
          )}
          <button onClick={handleLogout} className="logout-button">
            Logout
          </button>
        </div>
      </aside>
      {isMobile && sidebarVisible && (
        <div
          className="sidebar-backdrop"
          onClick={closeMobileSidebar}
          aria-hidden="true"
        />
      )}
      <div className="app-content">
        <div className="topbar">
          <button
            type="button"
            className="sidebar-toggle"
            ref={toggleRef}
            onClick={toggleSidebar}
            aria-label={sidebarVisible ? "Tutup menu" : "Buka menu"}
            aria-expanded={sidebarVisible}
            aria-controls="app-sidebar"
          >
            ☰
          </button>
        </div>
        <main className="app-main">{routes}</main>
      </div>
    </div>
  );
}

export default App;
