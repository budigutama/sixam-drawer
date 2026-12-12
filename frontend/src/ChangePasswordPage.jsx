import { Navigate, useNavigate } from "react-router-dom";
import ChangePasswordForm from "./ChangePasswordForm";
import { homeFor, useCurrentUser } from "./api";

/**
 * Halaman ganti password wajib (user.mustChangePassword = true).
 * Selama flag aktif, ProtectedRoute mengarahkan semua halaman lain ke sini dan
 * menu navigasi disembunyikan. Bila tidak (lagi) wajib, diarahkan ke halaman
 * awal sesuai peran; form ganti password biasa ada di /profile.
 */
function ChangePasswordPage() {
  const user = useCurrentUser();
  const navigate = useNavigate();

  if (!user?.mustChangePassword) {
    return <Navigate to={homeFor(user)} replace />;
  }

  return (
    <div style={{ maxWidth: "480px", margin: "0 auto" }}>
      <h2>Ganti Password</h2>
      <fieldset className="config-section">
        <legend>
          <h3>Wajib ganti password</h3>
        </legend>
        <p style={{ color: "#c8d4e0" }}>
          Halo <strong>{user.username}</strong>, Anda wajib mengganti password awal sebelum
          bisa memakai aplikasi. Gunakan password lama yang diberikan admin, lalu buat
          password baru minimal 8 karakter.
        </p>
        <ChangePasswordForm
          submitLabel="Ganti Password & Lanjutkan"
          onSuccess={(updated) => navigate(homeFor(updated), { replace: true })}
        />
      </fieldset>
    </div>
  );
}

export default ChangePasswordPage;
