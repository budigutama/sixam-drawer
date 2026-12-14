import { useState, useEffect, useCallback } from "react";
import { Link, useParams } from "react-router-dom";
import {
  apiJson,
  getEventPertandingan,
  getEventTeams,
  getTeamColors,
  randomizeEventTeams,
  saveEventTeams,
  useIsAdmin,
} from "./api";

const POSISI_LIST = ["GK", "DEF", "MID", "FW"];
const POSISI_LABEL = {
  GK: "Kiper (GK)",
  DEF: "Bek (DEF)",
  MID: "Gelandang (MID)",
  FW: "Penyerang (FW)",
};
const STATUS_LABEL = {
  draft: "Draft",
  open: "Dibuka",
  closed: "Ditutup",
  completed: "Selesai",
};
// Setelah hasil drawing disimpan, event berstatus ini otomatis menjadi "closed".
const STATUS_DITUTUP_SAAT_SIMPAN = ["draft", "open"];
const WARNA_NETRAL = "#8a9bb5";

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

const isFootball = (event) => (event?.jenis || "football") === "football";

/** Nama warna jersey -> warna CSS: hexCode dari /config/colors, nama CSS valid, atau netral. */
function resolveColor(name, colorMap) {
  if (!name) return WARNA_NETRAL;
  const hex = colorMap[String(name).toLowerCase()];
  if (hex) return hex;
  if (typeof CSS !== "undefined" && CSS.supports?.("color", name)) return name;
  return WARNA_NETRAL;
}

/** Posisi yang dirender: GK/DEF/MID/FW dulu, lalu posisi lain di data (mis. data lama) apa adanya. */
const posisiTim = (team) => {
  const lain = Object.keys(team.players || {}).filter((pos) => !POSISI_LIST.includes(pos));
  return [...POSISI_LIST, ...lain.sort()];
};

const jumlahPemain = (team) =>
  posisiTim(team).reduce((total, pos) => total + (team.players?.[pos]?.length || 0), 0);

// Server memberi nama "Tim N" bila warna jersey aktif kurang dari jumlah tim.
const POLA_WARNA_PENGGANTI = /^Tim \d+$/;

/** Satu kartu tim. team: {teamId|teamNumber, teamColor, players:{GK:[...],...}}. */
function TeamCard({ team, colorMap, showPot }) {
  const nomor = team.teamNumber ?? team.teamId;
  const warna = resolveColor(team.teamColor, colorMap);
  return (
    <div className="team-card" style={{ borderTop: `5px solid ${warna}` }}>
      <h3>
        Tim {nomor}
        <span className="badge" style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
          <span className="profile-color-dot" style={{ backgroundColor: warna }} />
          {team.teamColor || "-"}
        </span>
      </h3>
      <div className="player-list">
        {posisiTim(team).map((pos) => {
          const players = Array.isArray(team.players?.[pos]) ? team.players[pos] : [];
          if (players.length === 0) return null;
          return (
            <div key={pos} className="role-section">
              <h4>{POSISI_LABEL[pos] || pos}</h4>
              <ul>
                {players.map((p) => (
                  <li key={p.id}>
                    {p.nama}
                    {showPot && p.skillPot != null && (
                      <span style={{ color: WARNA_NETRAL, fontSize: "0.85em" }}> (Pot {p.skillPot})</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {jumlahPemain(team) === 0 && <p className="registration-muted">Belum ada pemain.</p>}
      </div>
    </div>
  );
}

const alasanCadangan = (p) =>
  p.posisiUntukEvent ? `kuota posisi ${p.posisiUntukEvent} penuh` : "belum memilih posisi";

/**
 * Drawing dan hasil tim per event (F5a), route /events/:id/tim.
 * - Admin: acak (pratinjau, belum disimpan), lihat cadangan, simpan hasil.
 * - Member: hanya hasil tersimpan, read-only.
 */
function EventTeamsPage() {
  const { id } = useParams();
  const isAdmin = useIsAdmin();

  const [event, setEvent] = useState(null);
  const [saved, setSaved] = useState([]);
  const [colorMap, setColorMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [notFound, setNotFound] = useState(false);
  // Jumlah pertandingan (F5b); null bila belum diketahui. Bila > 0, tim tidak bisa diacak/disimpan ulang (A15).
  const [jumlahPertandingan, setJumlahPertandingan] = useState(null);

  const [preview, setPreview] = useState(null); // {teams, cadangan}
  const [randomizing, setRandomizing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const adaPertandingan = (jumlahPertandingan ?? 0) > 0;
  const busy = loading || randomizing || saving;

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    setNotFound(false);
    try {
      const [eventRes, teams, ringkasan] = await Promise.all([
        apiJson(`/events/${id}`),
        getEventTeams(id),
        // Gagal memuat pertandingan tidak menggagalkan halaman tim; server tetap menolak simpan (409).
        getEventPertandingan(id).catch(() => null),
      ]);
      setEvent(eventRes?.data || null);
      setSaved(teams);
      setJumlahPertandingan(Array.isArray(ringkasan?.pertandingan) ? ringkasan.pertandingan.length : null);
    } catch (err) {
      if (err.status === 404) setNotFound(true);
      else setLoadError(err.message);
    }
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    getTeamColors()
      .then((colors) => {
        if (cancelled) return;
        setColorMap(
          Object.fromEntries(
            colors
              .filter((c) => c?.colorName && c?.hexCode)
              .map((c) => [String(c.colorName).toLowerCase(), c.hexCode])
          )
        );
      })
      .catch(() => {
        // Swatch memakai warna netral bila daftar warna gagal dimuat.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleRandomize = async () => {
    setRandomizing(true);
    setError("");
    setMessage("");
    try {
      setPreview(await randomizeEventTeams(id));
    } catch (err) {
      setError(err.message);
    }
    setRandomizing(false);
  };

  const doSave = async () => {
    if (!preview) return;
    setSaving(true);
    setError("");
    setMessage("");
    const statusSebelum = event?.status;
    try {
      const hasil = await saveEventTeams(id, preview.teams);
      setSaved(hasil);
      setPreview(null);
      setShowConfirm(false);
      let info = "Hasil tim berhasil disimpan.";
      if (STATUS_DITUTUP_SAAT_SIMPAN.includes(statusSebelum)) {
        info += ' Status event berubah menjadi "Ditutup"; pendaftaran tidak bisa lagi diubah.';
      }
      setMessage(info);
      // Muat ulang data event agar status terbaru tampil.
      try {
        const eventRes = await apiJson(`/events/${id}`);
        if (eventRes?.data) setEvent(eventRes.data);
      } catch {
        if (STATUS_DITUTUP_SAAT_SIMPAN.includes(statusSebelum)) {
          setEvent((ev) => (ev ? { ...ev, status: "closed" } : ev));
        }
      }
    } catch (err) {
      setError(err.message);
      setShowConfirm(false);
    }
    setSaving(false);
  };

  const sudahDikonfirmasi = Boolean(event?.kehadiranDikonfirmasiPada);
  const akanDitutup = STATUS_DITUTUP_SAAT_SIMPAN.includes(event?.status);
  const perluKonfirmasi = saved.length > 0 || sudahDikonfirmasi || akanDitutup;

  const handleSave = () => {
    if (perluKonfirmasi) setShowConfirm(true);
    else doSave();
  };

  const header = (
    <p style={{ marginTop: 0 }} className="match-nav">
      <Link to="/events">&larr; Kembali ke daftar event</Link>
      {isFootball(event) && saved.length > 0 && (
        <Link to={`/events/${id}/pertandingan`}>Jadwal &amp; skor pertandingan</Link>
      )}
    </p>
  );

  if (loading && !event) {
    return (
      <div>
        {header}
        <p>Memuat...</p>
      </div>
    );
  }

  if (notFound || (!isAdmin && !event && !loadError)) {
    return (
      <div>
        {header}
        <div className="centered-message">
          <h2>{isAdmin ? "Event tidak ditemukan." : "Tim belum diumumkan"}</h2>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div>
        {header}
        <p className="login-error">Gagal memuat data tim: {loadError}</p>
        <button type="button" onClick={load}>
          Coba lagi
        </button>
      </div>
    );
  }

  const football = isFootball(event);
  const previewKosong = preview ? preview.teams.every((t) => jumlahPemain(t) === 0) : true;
  const warnaKurang = Boolean(
    preview?.teams.some((t) => POLA_WARNA_PENGGANTI.test(String(t.teamColor || "")))
  );

  // Peserta event yang tidak ada di hasil tersimpan (admin saja).
  const idTersimpan = new Set(
    saved.flatMap((team) =>
      posisiTim(team).flatMap((pos) =>
        (Array.isArray(team.players?.[pos]) ? team.players[pos] : []).map((p) => p.id)
      )
    )
  );
  const pesertaTanpaTim =
    isAdmin && football && saved.length > 0 && Array.isArray(event?.participants)
      ? event.participants.filter((ep) => !idTersimpan.has(ep.playerId ?? ep.player?.id))
      : [];

  return (
    <div>
      {header}
      <div className="page-header">
        <h2>Tim - {event?.judul}</h2>
        {isAdmin && football && (
          <div className="header-actions">
            <button
              type="button"
              onClick={handleRandomize}
              disabled={busy || adaPertandingan}
              title={adaPertandingan ? "Event ini sudah punya pertandingan" : undefined}
            >
              {randomizing ? "Mengacak..." : preview ? "Acak ulang" : "Acak"}
            </button>
            {preview && (
              <button
                type="button"
                className="primary-action"
                onClick={handleSave}
                disabled={busy || previewKosong || adaPertandingan}
                title={
                  adaPertandingan
                    ? "Event ini sudah punya pertandingan"
                    : previewKosong
                      ? "Belum ada pemain di tim"
                      : undefined
                }
              >
                {saving ? "Menyimpan..." : "Simpan hasil"}
              </button>
            )}
          </div>
        )}
      </div>

      {event && (
        <div className="badge-row">
          <span className={`badge badge-status-${event.status}`}>
            {STATUS_LABEL[event.status] || event.status}
          </span>
          {isAdmin && sudahDikonfirmasi && (
            <span className="badge badge-status-open">Kehadiran dikonfirmasi</span>
          )}
          <span className="badge">{formatDateTime(event.tglEvent)}</span>
          {football && event.formasi && (
            <span className="badge">
              {event.jumlahTim} tim | Formasi {event.formasi}
            </span>
          )}
        </div>
      )}

      {isAdmin && football && adaPertandingan && (
        <p className="form-hint">
          Event ini sudah punya {jumlahPertandingan} pertandingan, jadi tim tidak bisa diacak ulang atau disimpan
          ulang (nomor tim dipakai di jadwal dan statistik). Untuk mengubah tim, hapus dulu semua pertandingan di
          halaman <Link to={`/events/${id}/pertandingan`}>Pertandingan</Link>.
        </p>
      )}
      {message && <p className="registration-info">{message}</p>}
      {error && <p className="login-error">{error}</p>}

      {!football && (
        <p className="registration-muted">Drawing tim hanya tersedia untuk event fun football.</p>
      )}

      {isAdmin && preview && (
        <fieldset className="config-section">
          <legend>
            <h3>
              Pratinjau <span className="badge-warning">Belum disimpan</span>
            </h3>
          </legend>
          <p className="form-hint" style={{ marginTop: 0 }}>
            Hasil ini belum disimpan. Klik "Simpan hasil" untuk mengumumkan tim ke member, atau "Acak ulang"
            untuk mengacak lagi.
            {STATUS_DITUTUP_SAAT_SIMPAN.includes(event?.status) &&
              ' Setelah disimpan, status event menjadi "Ditutup".'}
          </p>
          {warnaKurang && (
            <p className="badge-warning" style={{ marginLeft: 0, marginTop: 0, borderRadius: "7px", padding: "0.4rem 0.75rem" }}>
              Warna jersey aktif kurang dari jumlah tim; tambah warna di Configuration.
            </p>
          )}
          <div className="teams-grid">
            {preview.teams.map((team) => (
              <TeamCard key={team.teamId} team={team} colorMap={colorMap} showPot />
            ))}
          </div>
          {preview.teams.length === 0 && <p className="registration-muted">Tidak ada tim.</p>}

          <h4>Cadangan ({preview.cadangan.length})</h4>
          {preview.cadangan.length === 0 ? (
            <p className="registration-muted">Tidak ada cadangan.</p>
          ) : (
            <>
              <p className="form-hint" style={{ marginTop: 0 }}>
                Cadangan tidak dimasukkan ke tim dan tidak ikut disimpan.
              </p>
              <ul>
                {preview.cadangan.map((p) => (
                  <li key={p.id}>
                    <strong>{p.nama}</strong>
                    <span style={{ color: WARNA_NETRAL }}>
                      {" "}
                      (Pot {p.skillPot}) - {alasanCadangan(p)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </fieldset>
      )}

      {football && (
        <fieldset className="config-section">
          <legend>
            <h3>{isAdmin ? "Hasil tersimpan" : "Tim"}</h3>
          </legend>
          {saved.length > 0 ? (
            <div className="teams-grid">
              {saved.map((team) => (
                <TeamCard key={team.teamNumber} team={team} colorMap={colorMap} showPot={isAdmin} />
              ))}
            </div>
          ) : (
            <p className="registration-muted">
              {isAdmin
                ? 'Belum ada hasil tersimpan. Klik "Acak" lalu "Simpan hasil".'
                : "Tim belum diumumkan"}
            </p>
          )}
          {pesertaTanpaTim.length > 0 && (
            <>
              <h4>Peserta tanpa tim ({pesertaTanpaTim.length})</h4>
              <p className="form-hint" style={{ marginTop: 0 }}>
                Peserta ini terdaftar di event tetapi tidak ada di hasil tersimpan. Acak ulang dan simpan untuk
                memasukkan mereka.
              </p>
              <ul>
                {pesertaTanpaTim.map((ep) => (
                  <li key={ep.id ?? ep.playerId}>
                    <strong>{ep.player?.nama || `Pemain #${ep.playerId}`}</strong>
                    {ep.posisiUntukEvent && (
                      <span style={{ color: WARNA_NETRAL }}> ({ep.posisiUntukEvent})</span>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </fieldset>
      )}

      {showConfirm && (
        <div
          className="modal-overlay"
          onClick={() => {
            if (!saving) setShowConfirm(false);
          }}
        >
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "480px" }}>
            <h3>Simpan hasil tim?</h3>
            {akanDitutup && (
              <p>
                Status event akan berubah menjadi <strong>Ditutup</strong>: pendaftaran ditutup dan member tidak
                bisa lagi mendaftar atau membatalkan.
              </p>
            )}
            {event?.status === "draft" && (
              <p>
                Event ini masih <strong>Draft</strong>. Setelah disimpan, event beserta timnya akan{" "}
                <strong>terlihat oleh semua member</strong>.
              </p>
            )}
            {saved.length > 0 && (
              <p>Hasil tim yang sudah tersimpan akan <strong>ditimpa</strong> dengan pratinjau ini.</p>
            )}
            {sudahDikonfirmasi && (
              <p className="login-error">
                Kehadiran event ini sudah dikonfirmasi. Mengubah tim tidak mengubah kehadiran atau poin.
              </p>
            )}
            <div className="modal-actions">
              <button type="button" onClick={() => setShowConfirm(false)} disabled={saving}>
                Batal
              </button>
              <button type="button" className="primary-action" onClick={doSave} disabled={saving}>
                {saving ? "Menyimpan..." : "Ya, simpan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default EventTeamsPage;
