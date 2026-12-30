import { useState } from "react";
import { MIN_PASSWORD, changeOwnPassword } from "./api";
import { propMemuat } from "./sedangMemuat";

const emptyForm = { currentPassword: "", newPassword: "", confirmPassword: "" };

/**
 * Form ganti password sendiri (password lama, baru, konfirmasi).
 * Dipakai di ProfilePage dan ChangePasswordPage (mode wajib).
 * Token + user baru disimpan oleh changeOwnPassword(); error 400 ditampilkan
 * tanpa logout.
 */
function ChangePasswordForm({ onSuccess, submitLabel = "Simpan Password" }) {
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const update = (field) => (e) => {
    setForm({ ...form, [field]: e.target.value });
    setError("");
    setMessage("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");
    if (!form.currentPassword) {
      setError("Password lama wajib diisi.");
      return;
    }
    if (form.newPassword.length < MIN_PASSWORD) {
      setError(`Password baru minimal ${MIN_PASSWORD} karakter.`);
      return;
    }
    if (form.newPassword !== form.confirmPassword) {
      setError("Konfirmasi password tidak sama dengan password baru.");
      return;
    }
    if (form.newPassword === form.currentPassword) {
      setError("Password baru harus berbeda dari password lama.");
      return;
    }
    setSaving(true);
    try {
      const user = await changeOwnPassword(form.currentPassword, form.newPassword);
      setForm(emptyForm);
      setMessage("Password berhasil diganti.");
      setSaving(false);
      if (onSuccess) onSuccess(user);
    } catch (err) {
      setError(err.message || "Gagal mengganti password.");
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="form-ganti-password">
      <div className="form-group">
        <label>Password lama *</label>
        <input
          type="password"
          value={form.currentPassword}
          autoComplete="current-password"
          onChange={update("currentPassword")}
          required
        />
      </div>
      <div className="form-group">
        <label>Password baru * (min. {MIN_PASSWORD} karakter)</label>
        <input
          type="password"
          value={form.newPassword}
          autoComplete="new-password"
          minLength={MIN_PASSWORD}
          onChange={update("newPassword")}
          required
        />
      </div>
      <div className="form-group">
        <label>Konfirmasi password baru *</label>
        <input
          type="password"
          value={form.confirmPassword}
          autoComplete="new-password"
          minLength={MIN_PASSWORD}
          onChange={update("confirmPassword")}
          required
        />
      </div>
      {error && <p className="login-error">{error}</p>}
      {message && <p className="teks-sukses">{message}</p>}
      <div className="actions">
        <button type="submit" {...propMemuat(saving, "primary-action")} disabled={saving}>
          {saving ? "Menyimpan..." : submitLabel}
        </button>
      </div>
    </form>
  );
}

export default ChangePasswordForm;
