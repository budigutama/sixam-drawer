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
import "./animasi.css";
import "./gaya-sixam.css";
import BerandaPage from "./BerandaPage";
import DrawingTimPage from "./DrawingTimPage";
import LoginPage from "./LoginPage";
import DaftarPage from "./DaftarPage";
import LupaPasswordPage from "./LupaPasswordPage";
import PlayerManagementPage from "./PlayerManagementPage";
import EventManagementPage from "./EventManagementPage";
import EventDetailPage from "./EventDetailPage";
import EventTeamsPage from "./EventTeamsPage";
import KelolaPesertaPage from "./KelolaPesertaPage";
import EventMatchesPage from "./EventMatchesPage";
import EventDocsPage from "./EventDocsPage";
import EventKeuanganPage from "./EventKeuanganPage";
import KeuanganPage from "./KeuanganPage";
import UserManagementPage from "./UserManagementPage";
import ProfilePage from "./ProfilePage";
import LeaderboardPage from "./LeaderboardPage";
import ChangePasswordPage from "./ChangePasswordPage";
import PembaruanAplikasi from "./PembaruanAplikasi";
import NavigasiBawah from "./NavigasiBawah";
import { IkonNav } from "./ikonNav";
import MerchandisePage from "./MerchandisePage";
import PesananSayaPage from "./PesananSayaPage";
import MerchandiseOrdersPage from "./MerchandiseOrdersPage";
import { TombolTema } from "./PilihTema";
import {
  KAP,
  LOGOUT_EVENT,
  MUST_CHANGE_PASSWORD_EVENT,
  bisa,
  getToken,
  homeFor,
  isStaf,
  labelRole,
  logout,
  segarkanSesi,
  useCurrentUser,
} from "./api";

const CHANGE_PASSWORD_PATH = "/change-password";

// --- Sidebar ---
const SIDEBAR_HIDDEN_KEY = "sidebarHidden";
const MOBILE_QUERY = "(max-width: 768px)";
// Aplikasi terpasang (PWA) dibuka dari layar utama.
const STANDALONE_QUERY = "(display-mode: standalone)";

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

function subscribeQuery(query, callback) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mql = window.matchMedia(query);
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function matchesQuery(query) {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia(query).matches;
}

const subscribeMobile = (callback) => subscribeQuery(MOBILE_QUERY, callback);
const getIsMobile = () => matchesQuery(MOBILE_QUERY);
const subscribeStandalone = (callback) => subscribeQuery(STANDALONE_QUERY, callback);
// iOS lama (Layar Utama) memakai navigator.standalone, bukan display-mode.
const getIsStandalone = () =>
  matchesQuery(STANDALONE_QUERY) ||
  (typeof window !== "undefined" && window.navigator?.standalone === true);

// true bila lebar layar <= 768px.
function useIsMobile() {
  return useSyncExternalStore(subscribeMobile, getIsMobile, () => false);
}

// true bila berjalan sebagai aplikasi terpasang (display-mode: standalone).
function useIsStandalone() {
  return useSyncExternalStore(subscribeStandalone, getIsStandalone, () => false);
}

const navClass = ({ isActive }) =>
  isActive ? "sidebar-link active" : "sidebar-link";

// Setelah login: ke halaman ganti password bila wajib, selain itu Beranda (homeFor -> "/").
const landingFor = (user) =>
  user?.mustChangePassword ? CHANGE_PASSWORD_PATH : homeFor(user);

/**
 * Rute yang butuh login. Selama user wajib ganti password, semua rute
 * (kecuali allowMustChange) diarahkan ke /change-password.
 * - adminOnly: hanya role admin (Kelola User).
 * - perlu: nama kapabilitas (KAP.*, rencana 2026-12-27); tanpa kapabilitas itu diarahkan ke Beranda.
 * Server tetap memeriksa setiap request; ini hanya mencegah halaman kosong/galat.
 */
function ProtectedRoute({ children, adminOnly = false, perlu = null, allowMustChange = false }) {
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
  if (perlu && !bisa(user, perlu)) {
    return <Navigate to={homeFor(user)} replace />;
  }
  return children;
}

function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const user = useCurrentUser();
  const isAdmin = user?.role === "admin";
  // Staf (admin, EO, keuangan, pengurus) = punya minimal satu kapabilitas; member tidak punya.
  const staf = isStaf(user);
  const bisaDrawing = bisa(user, KAP.DRAWING_GENERIK);
  const bisaLaporanKeuangan = bisa(user, KAP.LIHAT_LAPORAN_KEUANGAN);
  // Halaman publik (login, daftar member, lupa password): tanpa sidebar/navigasi.
  const isLoginPage =
    location.pathname === "/login" || location.pathname === "/daftar" || location.pathname === "/lupa-password";
  const mustChangePassword = Boolean(user?.mustChangePassword);

  const isMobile = useIsMobile();
  const isStandalone = useIsStandalone();
  // Navigasi bawah: hanya member (akun tanpa kapabilitas staf), di HP atau aplikasi terpasang,
  // dan tidak selama wajib ganti password (halaman login di-return lebih awal, jadi tidak ada di sana).
  // Saat tampil, sidebar dan tombol menu tidak dirender; staf tetap memakai sidebar.
  const navBawah = Boolean(user) && !staf && !mustChangePassword && (isMobile || isStandalone);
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

  const sidebarVisible = !navBawah && (isMobile ? mobileOpen : !desktopHidden);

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

  // Validasi token tersimpan saat aplikasi dimuat, lalu segarkan lagi saat aplikasi
  // kembali dibuka (mis. PWA dari latar belakang), paling sering sekali per menit.
  // Dengan begitu verifikasi akun oleh admin (terverifikasi) terlihat tanpa login ulang.
  useEffect(() => {
    let terakhir = 0;
    const segarkan = () => {
      if (!getToken()) return;
      terakhir = Date.now();
      segarkanSesi().catch((err) => {
        // 401 sudah ditangani apiFetch (logout + event). Error jaringan: biarkan sesi.
        console.error("Gagal memvalidasi sesi:", err);
      });
    };
    const onTerlihat = () => {
      if (document.visibilityState === "visible" && Date.now() - terakhir > 60 * 1000) segarkan();
    };
    segarkan();
    document.addEventListener("visibilitychange", onTerlihat);
    return () => document.removeEventListener("visibilitychange", onTerlihat);
  }, []);

  // Logout otomatis bila server membalas 401.
  useEffect(() => {
    const onLogout = (e) => {
      setMobileOpen(false);
      // Pesan khusus (mis. akun klaim menunggu persetujuan admin) dibawa lewat state, bukan URL.
      const pesan = typeof e?.detail?.pesan === "string" ? e.detail.pesan : "";
      navigate("/login", pesan ? { replace: true, state: { pesan } } : { replace: true });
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

  const roleLabel = labelRole(user?.role);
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
      {/* Daftar member mandiri (publik). User yang sudah login diarahkan ke halaman awalnya. */}
      <Route
        path="/daftar"
        element={
          user && getToken() ? (
            <Navigate to={landingFor(user)} replace />
          ) : (
            <DaftarPage />
          )
        }
      />
      {/* Lupa password (publik, rencana 2026-12-23). User yang sudah login diarahkan ke halaman awalnya. */}
      <Route
        path="/lupa-password"
        element={
          user && getToken() ? (
            <Navigate to={landingFor(user)} replace />
          ) : (
            <LupaPasswordPage />
          )
        }
      />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <BerandaPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/drawing"
        element={
          <ProtectedRoute perlu={KAP.DRAWING_GENERIK}>
            <DrawingTimPage />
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
        path="/events/:id/peserta"
        element={
          <ProtectedRoute>
            <KelolaPesertaPage />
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
      {/* Keuangan event: lihatLaporanKeuangan (admin, keuangan, pengurus); server juga memeriksa. */}
      <Route
        path="/events/:id/keuangan"
        element={
          <ProtectedRoute perlu={KAP.LIHAT_LAPORAN_KEUANGAN}>
            <EventKeuanganPage />
          </ProtectedRoute>
        }
      />
      {/* Bookmark lama: Results kini bagian dari Drawing Tim. */}
      <Route path="/results" element={<Navigate to="/drawing" replace />} />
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
          <ProtectedRoute perlu={KAP.LIHAT_LAPORAN_PO}>
            <MerchandiseOrdersPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/keuangan"
        element={
          <ProtectedRoute perlu={KAP.LIHAT_LAPORAN_KEUANGAN}>
            <KeuanganPage />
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
    return (
      <>
        <main className="app-main app-main-login">{routes}</main>
        <PembaruanAplikasi />
      </>
    );
  }

  const layoutClass = [
    "app-layout",
    isMobile ? "is-mobile" : "is-desktop",
    sidebarVisible ? "sidebar-open" : "sidebar-closed",
    navBawah && "has-nav-bawah",
  ]
    .filter(Boolean)
    .join(" ");

  if (navBawah) {
    return (
      <div className={layoutClass}>
        <div className="app-content">
          <header className="topbar topbar-member">
            <img src="/icons/icon-192.png" alt="" className="topbar-logo" />
            <span className="topbar-title">6AM Football Community</span>
          </header>
          <main className="app-main">{routes}</main>
        </div>
        <NavigasiBawah />
        <PembaruanAplikasi />
      </div>
    );
  }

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
            src="/icons/icon-192.png"
            alt="6AM Football Community"
            className="sidebar-logo"
          />
          <span className="sidebar-title">6AM Football Community</span>
        </div>
        <nav className="sidebar-nav" ref={navRef}>
          {/* Selama wajib ganti password, menu lain disembunyikan. */}
          {!mustChangePassword && (
            <>
              <NavLink to="/" end className={navClass} onClick={onNavClick}>
                <IkonNav nama="beranda" />
                Beranda
              </NavLink>
              {/* Drawing Tim tanpa event (drawingGenerik); drawing tim per event ada di /events/:id/tim. */}
              {bisaDrawing && (
                <NavLink to="/drawing" className={navClass} onClick={onNavClick}>
                  <IkonNav nama="drawing" />
                  Drawing Tim
                </NavLink>
              )}
              <NavLink to="/players" className={navClass} onClick={onNavClick}>
                <IkonNav nama="pemain" />
                Pemain
              </NavLink>
              <NavLink to="/events" className={navClass} onClick={onNavClick}>
                <IkonNav nama="event" />
                Event
              </NavLink>
              <NavLink to="/leaderboard" className={navClass} onClick={onNavClick}>
                <IkonNav nama="leaderboard" />
                Leaderboard
              </NavLink>
              <NavLink to="/merchandise" className={navClass} onClick={onNavClick}>
                <IkonNav nama="po" />
                Merchandise
              </NavLink>
              {bisaLaporanKeuangan && (
                <NavLink to="/keuangan" className={navClass} onClick={onNavClick}>
                  <IkonNav nama="keuangan" />
                  Keuangan
                </NavLink>
              )}
              {/* Kelola User tetap khusus admin (rute adminOnly). */}
              {isAdmin && (
                <NavLink to="/users" className={navClass} onClick={onNavClick}>
                  <IkonNav nama="user" />
                  Kelola User
                </NavLink>
              )}
              {user && (
                <NavLink to="/profile" className={navClass} onClick={onNavClick}>
                  <IkonNav nama="profil" />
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
          <TombolTema />
          <button onClick={handleLogout} className="logout-button">
            Keluar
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
      <PembaruanAplikasi />
    </div>
  );
}

export default App;
