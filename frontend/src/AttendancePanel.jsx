import { useState, useEffect, useCallback } from "react";
import {
  confirmEventAttendance,
  getEventAttendance,
  saveEventAttendance,
  translateError,
} from "./api";

const formatDateTime = (value) =>
  value
    ? new Date(value).toLocaleString("id-ID", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "-";

const hadirLabel = (hadir) =>
  hadir === true ? "Hadir" : hadir === false ? "Tidak hadir" : "Belum ditandai";

/**
 * Modal kehadiran per event (admin, F4).
 * - Pilihan hadir/tidak hadir disimpan dengan PUT /events/:id/attendance.
 * - "Konfirmasi & beri poin" (POST .../confirm) memberi poin; tidak bisa dibatalkan.
 *   Setelah dikonfirmasi, setiap simpan langsung menyesuaikan poin.
 */
function AttendancePanel({ event, onClose, onChanged }) {
  const [data, setData] = useState(null);
  // Pilihan yang belum disimpan: participantId -> true/false.
  const [draft, setDraft] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [showConfirm, setShowConfirm] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await getEventAttendance(event.id));
      setDraft({});
    } catch (err) {
      setError(err.message);
    }
    setLoading(false);
  }, [event.id]);

  useEffect(() => {
    load();
  }, [load]);

  const peserta = data?.peserta || [];
  const nilaiHadir = (p) => (p.participantId in draft ? draft[p.participantId] : p.hadir);
  const perubahan = peserta
    .filter((p) => p.participantId in draft && draft[p.participantId] !== p.hadir)
    .map((p) => ({ participantId: p.participantId, hadir: draft[p.participantId] }));
  const bisa = Boolean(data?.bisaDitandai);
  const dikonfirmasi = Boolean(data?.kehadiranDikonfirmasi);
  const busy = loading || saving;

  // Ringkasan sesuai pilihan di layar (termasuk yang belum disimpan).
  const hitung = (val) => peserta.filter((p) => nilaiHadir(p) === val).length;
  const ringkasan = {
    total: peserta.length,
    hadir: hitung(true),
    tidakHadir: hitung(false),
    belumDitandai: hitung(null),
  };

  const setHadir = (participantId, hadir) => {
    setInfo("");
    setDraft((prev) => ({ ...prev, [participantId]: hadir }));
  };

  const tandaiSemua = (hadir) => {
    setInfo("");
    setDraft(Object.fromEntries(peserta.map((p) => [p.participantId, hadir])));
  };

  const terapkanHasil = (hasil) => {
    setData(hasil);
    setDraft({});
    onChanged?.();
  };

  const pesanPoin = (hasil) =>
    hasil?.kehadiranDikonfirmasi && hasil.transaksiBaru > 0
      ? ` Poin disesuaikan untuk ${hasil.transaksiBaru} peserta.`
      : "";

  const handleSave = async () => {
    if (perubahan.length === 0) return;
    setSaving(true);
    setError("");
    setInfo("");
    try {
      const hasil = await saveEventAttendance(event.id, perubahan);
      terapkanHasil(hasil);
      setInfo(`Kehadiran disimpan.${pesanPoin(hasil)}`);
    } catch (err) {
      setError(err.message);
    }
    setSaving(false);
  };

  const handleConfirm = async () => {
    // Cegah klik ganda: dialog tetap terbuka (tombol nonaktif) sampai selesai.
    if (saving) return;
    setSaving(true);
    setError("");
    setInfo("");
    try {
      // Pilihan yang belum disimpan ikut disimpan dulu.
      if (perubahan.length > 0) {
        terapkanHasil(await saveEventAttendance(event.id, perubahan));
      }
      const hasil = await confirmEventAttendance(event.id);
      terapkanHasil(hasil);
      setInfo(`Kehadiran dikonfirmasi.${pesanPoin(hasil)}`);
    } catch (err) {
      setError(err.message);
    }
    setSaving(false);
    setShowConfirm(false);
  };

  const handleClose = () => {
    if (saving) return;
    if (perubahan.length > 0 && !confirm("Ada perubahan kehadiran yang belum disimpan. Tutup tanpa menyimpan?")) {
      return;
    }
    onClose();
  };

  const football = (data?.jenis || event.jenis || "football") === "football";

  return (
    <div className="modal-overlay" onClick={handleClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "860px" }}>
        <h3>Kehadiran - {event.judul}</h3>

        {loading && !data && <p>Memuat kehadiran...</p>}

        {data && (
          <>
            <div className="participant-summary attendance-status">
              <p>
                <strong>Status kehadiran:</strong>{" "}
                {dikonfirmasi ? (
                  <span className="badge-success">Kehadiran dikonfirmasi</span>
                ) : (
                  <span className="badge-warning" style={{ marginLeft: 0 }}>
                    Belum dikonfirmasi - poin belum diberikan
                  </span>
                )}
              </p>
              {dikonfirmasi && (
                <p className="registration-muted">
                  Dikonfirmasi {formatDateTime(data.kehadiranDikonfirmasiPada)}. Perubahan kehadiran
                  setelah ini langsung menyesuaikan poin peserta.
                </p>
              )}
              <p>
                <strong>Nilai poin:</strong> {data.nilaiPoin} poin per peserta yang hadir
              </p>
              <p className="form-hint">
                Status event &quot;Selesai&quot; hanya berarti event sudah ditutup/drawing tim sudah
                disimpan; itu belum memberi poin. Poin baru masuk setelah admin menandai kehadiran
                lalu menekan &quot;Konfirmasi &amp; beri poin&quot;.
              </p>
            </div>

            {!bisa && data.alasanTidakBisa && (
              <p className="login-error">
                Kehadiran belum bisa ditandai: {translateError(data.alasanTidakBisa)}
              </p>
            )}

            <div className="quota-grid" style={{ marginBottom: "0.75rem" }}>
              <span className="quota-chip">Total: {ringkasan.total}</span>
              <span className="quota-chip attendance-chip-hadir">Hadir: {ringkasan.hadir}</span>
              <span className="quota-chip attendance-chip-absen">Tidak hadir: {ringkasan.tidakHadir}</span>
              <span className="quota-chip">Belum ditandai: {ringkasan.belumDitandai}</span>
              {perubahan.length > 0 && (
                <span className="badge-warning" style={{ marginLeft: 0 }}>
                  {perubahan.length} perubahan belum disimpan
                </span>
              )}
            </div>

            {bisa && peserta.length > 0 && (
              <div className="attendance-bulk">
                <button type="button" onClick={() => tandaiSemua(true)} disabled={busy}>
                  Tandai semua hadir
                </button>
                <button type="button" onClick={() => tandaiSemua(false)} disabled={busy}>
                  Tandai semua tidak hadir
                </button>
              </div>
            )}

            {peserta.length > 0 ? (
              <div className="table-wrapper" style={{ maxHeight: "45vh", overflowY: "auto" }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Nama</th>
                      {football && <th>Posisi</th>}
                      <th>Kehadiran</th>
                      <th>Poin</th>
                    </tr>
                  </thead>
                  <tbody>
                    {peserta.map((p) => {
                      const nilai = nilaiHadir(p);
                      const name = `hadir-${p.participantId}`;
                      return (
                        <tr key={p.participantId}>
                          <td>
                            {p.nama || "-"}
                            {p.playerAktif === false && <span className="badge-warning">nonaktif</span>}
                          </td>
                          {football && <td>{p.posisiUntukEvent || "-"}</td>}
                          <td>
                            {bisa ? (
                              <div className="attendance-choice" role="radiogroup" aria-label={`Kehadiran ${p.nama}`}>
                                <label>
                                  <input
                                    type="radio"
                                    name={name}
                                    checked={nilai === true}
                                    onChange={() => setHadir(p.participantId, true)}
                                    disabled={busy}
                                  />
                                  Hadir
                                </label>
                                <label>
                                  <input
                                    type="radio"
                                    name={name}
                                    checked={nilai === false}
                                    onChange={() => setHadir(p.participantId, false)}
                                    disabled={busy}
                                  />
                                  Tidak hadir
                                </label>
                                {nilai === null && <span className="registration-muted">(belum ditandai)</span>}
                              </div>
                            ) : (
                              hadirLabel(nilai)
                            )}
                          </td>
                          <td>{p.poin}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p style={{ textAlign: "center", color: "#aaa", padding: "1.5rem" }}>Event ini belum punya peserta.</p>
            )}
          </>
        )}

        {error && <p className="login-error">{error}</p>}
        {info && <p className="registration-info">{info}</p>}

        <div className="modal-actions">
          <button type="button" onClick={handleClose} disabled={saving}>
            Tutup
          </button>
          {data && bisa && (
            <button type="button" onClick={handleSave} disabled={busy || perubahan.length === 0}>
              {saving ? "Menyimpan..." : "Simpan kehadiran"}
            </button>
          )}
          {data && bisa && !dikonfirmasi && (
            <button
              type="button"
              className="primary-action"
              onClick={() => setShowConfirm(true)}
              disabled={busy || peserta.length === 0}
            >
              Konfirmasi &amp; beri poin
            </button>
          )}
        </div>
      </div>

      {showConfirm && data && (
        <div className="modal-overlay modal-overlay-top" onClick={(e) => {
            e.stopPropagation();
            if (!saving) setShowConfirm(false);
          }}
        >
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "480px" }}>
            <h3>Konfirmasi kehadiran?</h3>
            <p>
              <strong>{ringkasan.hadir}</strong> peserta hadir akan mendapat{" "}
              <strong>{data.nilaiPoin} poin</strong> masing-masing.
            </p>
            {ringkasan.belumDitandai > 0 && (
              <p className="login-error">
                {ringkasan.belumDitandai} peserta belum ditandai dan akan dianggap TIDAK HADIR (tidak mendapat poin).
              </p>
            )}
            {perubahan.length > 0 && (
              <p className="registration-muted">
                {perubahan.length} perubahan yang belum disimpan akan disimpan dulu.
              </p>
            )}
            <p>
              Konfirmasi <strong>tidak bisa dibatalkan</strong>. Kehadiran masih bisa dikoreksi setelahnya, dan
              poin akan langsung disesuaikan.
            </p>
            <div className="modal-actions">
              <button type="button" onClick={() => setShowConfirm(false)} disabled={saving}>
                Batal
              </button>
              <button type="button" className="primary-action" onClick={handleConfirm} disabled={busy}>
                {saving ? "Memproses..." : "Ya, konfirmasi & beri poin"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AttendancePanel;
