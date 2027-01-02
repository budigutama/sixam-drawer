import { useState, useEffect, useCallback, useMemo } from "react";
import { labelWarna } from "./format";
import { Link, useParams } from "react-router-dom";
import {
  addKejadian,
  apiJson,
  createPertandingan,
  createRoundRobin,
  deleteKejadian,
  deletePertandingan,
  getEventPertandingan,
  getTeamColors,
  setEventMotm,
  updatePertandingan,
  useBisa,
} from "./api";
import { KAP } from "./peran";
import KlasemenPanel from "./KlasemenPanel";
import MotmVoting from "./MotmVoting";
import { propMemuat } from "./sedangMemuat";

const STATUS_LABEL = {
  draft: "Draft",
  open: "Dibuka",
  closed: "Ditutup",
  completed: "Selesai",
};
const STATUS_PERTANDINGAN_LABEL = {
  terjadwal: "Terjadwal",
  selesai: "Selesai",
};
const JENIS_KEJADIAN = [
  { value: "gol", label: "Gol" },
  { value: "kartu_kuning", label: "Kartu kuning" },
  { value: "kartu_merah", label: "Kartu merah" },
];
// Jadwal hanya untuk event berstatus ini (A1); batas sama dengan server (A12).
const STATUS_JADWAL = ["closed", "completed"];
const MAX_PERTANDINGAN = 50;
const MAX_MENIT = 200;
const WARNA_NETRAL = "#8a9bb5";

// --- Waktu: input dan tampilan selalu WIB (UTC+7), tidak bergantung zona waktu browser ---
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/** ISO dari server -> nilai input datetime-local dalam WIB ("YYYY-MM-DDTHH:mm"). */
const isoToWibInput = (iso) => {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  return new Date(t + WIB_OFFSET_MS).toISOString().slice(0, 16);
};

/** Nilai datetime-local (dibaca sebagai WIB) -> ISO 8601 lengkap dengan offset +07:00, atau null. */
const wibInputToIso = (value) => {
  if (!value) return null;
  const v = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? `${value}:00` : value;
  return `${v}+07:00`;
};

const formatWib = (iso) => {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })} WIB`;
};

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

const namaTim = (nomor, warna) => `Tim ${nomor}${warna ? ` (${labelWarna(warna)})` : ""}`;

function TeamLabel({ nomor, warna, colorMap }) {
  return (
    <span className="match-team-label">
      <span className="profile-color-dot" style={{ backgroundColor: resolveColor(warna, colorMap) }} />
      <span>{namaTim(nomor, warna)}</span>
    </span>
  );
}

/** Opsi pemain satu tim untuk <select>. */
function PemainOptions({ pemain, kecuali }) {
  return pemain
    .filter((p) => p.id !== kecuali)
    .map((p) => (
      <option key={p.id} value={p.id}>
        {p.nama || `Pemain #${p.id}`}
      </option>
    ));
}

/** Satu baris gol/kartu. */
function KejadianText({ k }) {
  const nama = (p) => p?.nama || (p ? `Pemain #${p.id}` : null);
  const menit = k.menit != null ? <strong className="kejadian-menit">{k.menit}&apos;</strong> : null;
  if (k.jenis === "gol") {
    return (
      <span>
        {menit}
        <span className="kejadian-jenis">{k.bunuhDiri ? "Gol bunuh diri" : "Gol"}</span>
        {nama(k.pemain) || <em className="registration-muted">pencetak tidak tercatat</em>}
        {k.assist && <span className="registration-muted"> (assist: {nama(k.assist)})</span>}
      </span>
    );
  }
  const merah = k.jenis === "kartu_merah";
  return (
    <span>
      {menit}
      <span className={`card-icon ${merah ? "card-merah" : "card-kuning"}`} aria-hidden="true" />
      <span className="kejadian-jenis">{merah ? "Kartu merah" : "Kartu kuning"}</span>
      {nama(k.pemain) || "-"}
    </span>
  );
}

/** Form tambah gol/kartu (admin). */
function KejadianForm({ match, pemainPerTim, colorMap, busy, memuat, onSubmit, onCancel }) {
  const [jenis, setJenis] = useState("gol");
  const [tim, setTim] = useState(match.timA);
  const [bunuhDiri, setBunuhDiri] = useState(false);
  const [playerId, setPlayerId] = useState("");
  const [assistPlayerId, setAssistPlayerId] = useState("");
  const [menit, setMenit] = useState("");
  const [formError, setFormError] = useState("");

  const isGol = jenis === "gol";
  const ownGoal = isGol && bunuhDiri;
  const lawan = tim === match.timA ? match.timB : match.timA;
  // Gol bunuh diri: pemain dari tim lawan; selain itu dari tim yang dipilih.
  const timPemain = ownGoal ? lawan : tim;
  const pemainOpsi = pemainPerTim.get(timPemain) || [];
  const pemainAssist = pemainPerTim.get(tim) || [];
  const wajibPemain = !isGol || ownGoal;

  const resetPemain = () => {
    setPlayerId("");
    setAssistPlayerId("");
  };

  const submit = async (e) => {
    e.preventDefault();
    setFormError("");
    if (wajibPemain && !playerId) {
      setFormError(ownGoal ? "Pilih pemain yang mencetak gol bunuh diri." : "Pilih pemain penerima kartu.");
      return;
    }
    let menitNum = null;
    if (menit !== "") {
      menitNum = Number(menit);
      if (!Number.isInteger(menitNum) || menitNum < 0 || menitNum > MAX_MENIT) {
        setFormError(`Menit harus bilangan bulat 0 sampai ${MAX_MENIT}, atau dikosongkan.`);
        return;
      }
    }
    const body = {
      jenis,
      tim,
      playerId: playerId ? Number(playerId) : null,
      menit: menitNum,
    };
    if (isGol) {
      body.bunuhDiri = bunuhDiri;
      body.assistPlayerId = !bunuhDiri && playerId && assistPlayerId ? Number(assistPlayerId) : null;
    }
    const ok = await onSubmit(body);
    if (ok) {
      resetPemain();
      setMenit("");
      setBunuhDiri(false);
    }
  };

  const warnaTim = (n) => (n === match.timA ? match.warnaA : match.warnaB);

  return (
    <form className="match-subform" onSubmit={submit}>
      <h4>Tambah gol / kartu</h4>
      <div className="form-row">
        <div className="form-group">
          <label htmlFor={`jenis-${match.id}`}>Jenis</label>
          <select
            id={`jenis-${match.id}`}
            value={jenis}
            onChange={(e) => {
              setJenis(e.target.value);
              setBunuhDiri(false);
              resetPemain();
            }}
          >
            {JENIS_KEJADIAN.map((j) => (
              <option key={j.value} value={j.value}>
                {j.label}
              </option>
            ))}
          </select>
        </div>
        <div className="form-group">
          <label htmlFor={`tim-${match.id}`}>{isGol ? "Gol untuk tim" : "Tim pemain"}</label>
          <select
            id={`tim-${match.id}`}
            value={tim}
            onChange={(e) => {
              setTim(Number(e.target.value));
              resetPemain();
            }}
          >
            {[match.timA, match.timB].map((n) => (
              <option key={n} value={n}>
                {namaTim(n, warnaTim(n))}
              </option>
            ))}
          </select>
        </div>
      </div>
      {isGol && (
        <label className="match-checkbox">
          <input
            type="checkbox"
            checked={bunuhDiri}
            onChange={(e) => {
              setBunuhDiri(e.target.checked);
              resetPemain();
            }}
          />
          Gol bunuh diri (pemain dari tim lawan, tanpa assist)
        </label>
      )}
      <div className="form-row">
        <div className="form-group">
          <label htmlFor={`pemain-${match.id}`}>
            {isGol ? (ownGoal ? "Pemain (tim lawan)" : "Pencetak gol") : "Pemain"}
          </label>
          <select
            id={`pemain-${match.id}`}
            value={playerId}
            onChange={(e) => {
              setPlayerId(e.target.value);
              setAssistPlayerId("");
            }}
          >
            <option value="">{wajibPemain ? "-- Pilih pemain --" : "Tidak tercatat"}</option>
            <PemainOptions pemain={pemainOpsi} />
          </select>
          <span className="form-hint">
            <TeamLabel nomor={timPemain} warna={warnaTim(timPemain)} colorMap={colorMap} />
          </span>
        </div>
        {isGol && !ownGoal && (
          <div className="form-group">
            <label htmlFor={`assist-${match.id}`}>Assist (opsional)</label>
            <select
              id={`assist-${match.id}`}
              value={assistPlayerId}
              onChange={(e) => setAssistPlayerId(e.target.value)}
              disabled={!playerId}
              title={!playerId ? "Pilih pencetak gol dulu" : undefined}
            >
              <option value="">Tanpa assist</option>
              <PemainOptions pemain={pemainAssist} kecuali={Number(playerId)} />
            </select>
          </div>
        )}
        <div className="form-group match-menit">
          <label htmlFor={`menit-${match.id}`}>Menit (opsional)</label>
          <input
            id={`menit-${match.id}`}
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_MENIT}
            step={1}
            value={menit}
            onChange={(e) => setMenit(e.target.value)}
          />
        </div>
      </div>
      {formError && <p className="login-error">{formError}</p>}
      <div className="event-actions">
        <button type="button" onClick={onCancel} disabled={busy}>
          Tutup
        </button>
        <button type="submit" {...propMemuat(memuat, "primary-action")} disabled={busy}>
          {busy ? "Menyimpan..." : "Simpan"}
        </button>
      </div>
    </form>
  );
}

/** Form ubah tim / waktu mulai (admin). Tim terkunci bila pertandingan sudah punya gol/kartu (A3). */
function EditMatchForm({ match, tim, busy, memuat, onSubmit, onCancel }) {
  const [timA, setTimA] = useState(match.timA);
  const [timB, setTimB] = useState(match.timB);
  // Nilai awal input disimpan agar hanya field yang benar-benar diubah yang dikirim
  // (isoToWibInput memotong detik; mengirim ulang nilai yang sama akan mereset detik ke :00).
  const [waktuAwal] = useState(() => isoToWibInput(match.waktuMulai));
  const [waktu, setWaktu] = useState(waktuAwal);
  const [formError, setFormError] = useState("");
  const timTerkunci = match.kejadian.length > 0;

  const submit = async (e) => {
    e.preventDefault();
    setFormError("");
    if (timA === timB) {
      setFormError("Tim A dan Tim B harus berbeda.");
      return;
    }
    const changes = {};
    if (waktu !== waktuAwal) changes.waktuMulai = wibInputToIso(waktu);
    if (!timTerkunci) {
      if (timA !== match.timA) changes.timA = timA;
      if (timB !== match.timB) changes.timB = timB;
    }
    if (Object.keys(changes).length === 0) {
      onCancel();
      return;
    }
    const ok = await onSubmit(changes);
    if (ok) onCancel();
  };

  return (
    <form className="match-subform" onSubmit={submit}>
      <h4>Ubah pertandingan</h4>
      <div className="form-row">
        <div className="form-group">
          <label htmlFor={`edit-a-${match.id}`}>Tim A</label>
          <select
            id={`edit-a-${match.id}`}
            value={timA}
            onChange={(e) => setTimA(Number(e.target.value))}
            disabled={timTerkunci}
          >
            {tim.map((t) => (
              <option key={t.teamNumber} value={t.teamNumber}>
                {namaTim(t.teamNumber, t.teamColor)}
              </option>
            ))}
          </select>
        </div>
        <div className="form-group">
          <label htmlFor={`edit-b-${match.id}`}>Tim B</label>
          <select
            id={`edit-b-${match.id}`}
            value={timB}
            onChange={(e) => setTimB(Number(e.target.value))}
            disabled={timTerkunci}
          >
            {tim.map((t) => (
              <option key={t.teamNumber} value={t.teamNumber}>
                {namaTim(t.teamNumber, t.teamColor)}
              </option>
            ))}
          </select>
        </div>
        <div className="form-group">
          <label htmlFor={`edit-waktu-${match.id}`}>Waktu mulai (WIB)</label>
          <input
            id={`edit-waktu-${match.id}`}
            type="datetime-local"
            value={waktu}
            onChange={(e) => setWaktu(e.target.value)}
          />
          <span className="form-hint">Kosongkan untuk menghapus waktu mulai.</span>
        </div>
      </div>
      {timTerkunci && (
        <p className="form-hint">Tim tidak bisa diganti karena pertandingan ini sudah punya gol atau kartu.</p>
      )}
      {formError && <p className="login-error">{formError}</p>}
      <div className="event-actions">
        <button type="button" onClick={onCancel} disabled={busy}>
          Batal
        </button>
        <button type="submit" {...propMemuat(memuat, "primary-action")} disabled={busy}>
          {busy ? "Menyimpan..." : "Simpan perubahan"}
        </button>
      </div>
    </form>
  );
}

/** Kartu satu pertandingan: skor, gol/kartu, dan aksi admin. */
function MatchCard({ match, data, bisaKelolaEvent, colorMap, pemainPerTim, busyKey, run, eventId }) {
  const [mode, setMode] = useState(null); // null | "edit" | "kejadian"
  const busy = busyKey !== null;
  const waktu = formatWib(match.waktuMulai);
  const selesai = match.status === "selesai";
  const punyaKejadian = match.kejadian.length > 0;
  const warnaTim = (n) => (n === match.timA ? match.warnaA : match.warnaB);

  const handleStatus = () =>
    run(
      `status-${match.id}`,
      () => updatePertandingan(eventId, match.id, { status: selesai ? "terjadwal" : "selesai" }),
      selesai
        ? `Pertandingan ${match.urutan} dikembalikan ke Terjadwal.`
        : `Pertandingan ${match.urutan} ditandai selesai.`
    );

  const handleDelete = () => {
    if (!window.confirm(`Hapus pertandingan ${match.urutan}?`)) return;
    run(`hapus-${match.id}`, () => deletePertandingan(eventId, match.id), `Pertandingan ${match.urutan} dihapus.`);
  };

  const handleDeleteKejadian = (k) => {
    if (!window.confirm("Hapus gol/kartu ini?")) return;
    run(`hapus-k-${k.id}`, () => deleteKejadian(eventId, match.id, k.id), "Gol/kartu dihapus.");
  };

  return (
    <div className="match-card">
      <div className="match-card-header">
        <strong>Pertandingan {match.urutan}</strong>
        <span className={`badge ${selesai ? "badge-status-completed" : "badge-status-closed"}`}>
          {STATUS_PERTANDINGAN_LABEL[match.status] || match.status}
        </span>
      </div>
      <p className="match-waktu">{waktu || "Waktu belum ditentukan"}</p>

      <div className="match-score">
        <div className="match-team">
          <TeamLabel nomor={match.timA} warna={match.warnaA} colorMap={colorMap} />
        </div>
        <div className="match-score-value" aria-label={`Skor ${match.skorA} - ${match.skorB}`}>
          {match.skorA} - {match.skorB}
        </div>
        <div className="match-team match-team-b">
          <TeamLabel nomor={match.timB} warna={match.warnaB} colorMap={colorMap} />
        </div>
      </div>

      {punyaKejadian ? (
        <ul className="kejadian-list">
          {match.kejadian.map((k) => (
            <li key={k.id}>
              <span className="kejadian-isi">
                <span
                  className="profile-color-dot"
                  style={{ backgroundColor: resolveColor(warnaTim(k.tim), colorMap) }}
                  title={namaTim(k.tim, warnaTim(k.tim))}
                />
                <KejadianText k={k} />
              </span>
              {bisaKelolaEvent && (
                <button
                  type="button"
                  onClick={() => handleDeleteKejadian(k)}
                  disabled={busy}
                  {...propMemuat(busyKey === `hapus-k-${k.id}`, "tombol-bahaya")}
                  aria-label="Hapus gol/kartu ini"
                >
                  {busyKey === `hapus-k-${k.id}` ? "..." : "Hapus"}
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="registration-muted">Belum ada gol atau kartu.</p>
      )}

      {bisaKelolaEvent && (
        <>
          <div className="event-actions">
            <button
              type="button"
              onClick={() => setMode(mode === "kejadian" ? null : "kejadian")}
              disabled={busy || !data.bolehDicatat}
              title={!data.bolehDicatat ? "Gol dan kartu baru bisa dicatat pada atau setelah tanggal event." : undefined}
            >
              + Gol / kartu
            </button>
            <button type="button" onClick={() => setMode(mode === "edit" ? null : "edit")} disabled={busy}>
              Ubah
            </button>
            <button
              type="button"
              onClick={handleStatus}
              {...propMemuat(busyKey === `status-${match.id}`)}
              disabled={busy || (!selesai && !data.bolehDicatat)}
              title={
                !selesai && !data.bolehDicatat
                  ? "Pertandingan baru bisa ditandai selesai pada atau setelah tanggal event."
                  : undefined
              }
            >
              {busyKey === `status-${match.id}` ? "Menyimpan..." : selesai ? "Tandai terjadwal" : "Tandai selesai"}
            </button>
            <button
              type="button"
              onClick={handleDelete}
              disabled={busy || punyaKejadian}
              title={punyaKejadian ? "Hapus dulu semua gol dan kartu pertandingan ini." : undefined}
              {...propMemuat(busyKey === `hapus-${match.id}`, "tombol-bahaya")}
            >
              {busyKey === `hapus-${match.id}` ? "Menghapus..." : "Hapus"}
            </button>
          </div>
          {mode === "kejadian" && (
            <KejadianForm
              key={`${match.timA}-${match.timB}`}
              match={match}
              pemainPerTim={pemainPerTim}
              colorMap={colorMap}
              busy={busy}
              memuat={busyKey === `kejadian-${match.id}`}
              onCancel={() => setMode(null)}
              onSubmit={(body) =>
                run(`kejadian-${match.id}`, () => addKejadian(eventId, match.id, body), "Gol/kartu dicatat.")
              }
            />
          )}
          {mode === "edit" && (
            <EditMatchForm
              match={match}
              tim={data.tim}
              busy={busy}
              memuat={busyKey === `edit-${match.id}`}
              onCancel={() => setMode(null)}
              onSubmit={(changes) =>
                run(
                  `edit-${match.id}`,
                  () => updatePertandingan(eventId, match.id, changes),
                  `Pertandingan ${match.urutan} diperbarui.`
                )
              }
            />
          )}
        </>
      )}
    </div>
  );
}

/** Panel buat jadwal (admin): round robin dan manual. */
function SchedulePanel({ data, busyKey, run, eventId }) {
  const tim = data.tim;
  const [putaran, setPutaran] = useState(1);
  const [pilihanA, setTimA] = useState(tim[0]?.teamNumber ?? "");
  const [pilihanB, setTimB] = useState(tim[1]?.teamNumber ?? "");
  // Sinkron dengan data.tim terbaru: bila tim terpilih tidak ada lagi setelah data dimuat ulang,
  // kembali ke default (tim pertama / kedua) agar pilihan tidak basi.
  const adaTim = (n) => n !== "" && tim.some((t) => t.teamNumber === Number(n));
  const timA = adaTim(pilihanA) ? pilihanA : (tim[0]?.teamNumber ?? "");
  const timB = adaTim(pilihanB) ? pilihanB : (tim[1]?.teamNumber ?? "");
  const [waktu, setWaktu] = useState("");
  const [formError, setFormError] = useState("");
  const busy = busyKey !== null;

  const jumlahAda = data.pertandingan.length;
  const jumlahRoundRobin = ((tim.length * (tim.length - 1)) / 2) * putaran;
  const roundRobinTerlaluBanyak = jumlahRoundRobin > MAX_PERTANDINGAN;
  const penuh = jumlahAda >= MAX_PERTANDINGAN;

  const handleRoundRobin = () => {
    if (!window.confirm(`Buat ${jumlahRoundRobin} pertandingan round robin (${putaran} putaran)?`)) return;
    run(
      "round-robin",
      () => createRoundRobin(eventId, putaran),
      `Jadwal round robin dibuat (${jumlahRoundRobin} pertandingan). Atur waktu mulai lewat tombol "Ubah".`
    );
  };

  const handleManual = async (e) => {
    e.preventDefault();
    setFormError("");
    if (!timA || !timB || Number(timA) === Number(timB)) {
      setFormError("Pilih dua tim yang berbeda.");
      return;
    }
    const ok = await run(
      "manual",
      () =>
        createPertandingan(eventId, {
          timA: Number(timA),
          timB: Number(timB),
          waktuMulai: wibInputToIso(waktu),
        }),
      "Pertandingan ditambahkan."
    );
    if (ok) setWaktu("");
  };

  return (
    <fieldset className="config-section">
      <legend>
        <h3>Buat jadwal</h3>
      </legend>

      {jumlahAda === 0 ? (
        <div className="match-subform mt-0">
          <h4>Round robin</h4>
          <p className="form-hint mt-0">
            Setiap tim bertemu semua tim lain. {tim.length} tim, {putaran} putaran = {jumlahRoundRobin} pertandingan.
          </p>
          <div className="registration-actions">
            <select
              value={putaran}
              onChange={(e) => setPutaran(Number(e.target.value))}
              aria-label="Jumlah putaran"
              disabled={busy}
            >
              <option value={1}>1 putaran</option>
              <option value={2}>2 putaran (kandang-tandang)</option>
            </select>
            <button
              type="button"
              {...propMemuat(busyKey === "round-robin", "primary-action")}
              onClick={handleRoundRobin}
              disabled={busy || roundRobinTerlaluBanyak}
            >
              {busyKey === "round-robin" ? "Membuat..." : "Buat round robin"}
            </button>
          </div>
          {roundRobinTerlaluBanyak && (
            <p className="login-error">Maksimal {MAX_PERTANDINGAN} pertandingan per event; pilih 1 putaran.</p>
          )}
        </div>
      ) : (
        <p className="form-hint mt-0">
          Round robin hanya bisa dibuat saat event belum punya pertandingan. Tambahkan pertandingan satu per satu di
          bawah ini.
        </p>
      )}

      <form className="match-subform" onSubmit={handleManual}>
        <h4>Tambah pertandingan manual</h4>
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="manual-tim-a">Tim A</label>
            <select id="manual-tim-a" value={timA} onChange={(e) => setTimA(Number(e.target.value))}>
              {tim.map((t) => (
                <option key={t.teamNumber} value={t.teamNumber}>
                  {namaTim(t.teamNumber, t.teamColor)}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="manual-tim-b">Tim B</label>
            <select id="manual-tim-b" value={timB} onChange={(e) => setTimB(Number(e.target.value))}>
              {tim.map((t) => (
                <option key={t.teamNumber} value={t.teamNumber}>
                  {namaTim(t.teamNumber, t.teamColor)}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="manual-waktu">Waktu mulai (WIB, opsional)</label>
            <input id="manual-waktu" type="datetime-local" value={waktu} onChange={(e) => setWaktu(e.target.value)} />
          </div>
        </div>
        {formError && <p className="login-error">{formError}</p>}
        {penuh && <p className="login-error">Event ini sudah punya {MAX_PERTANDINGAN} pertandingan (batas maksimal).</p>}
        <div className="event-actions">
          <button type="submit" {...propMemuat(busyKey === "manual", "primary-action")} disabled={busy || penuh}>
            {busyKey === "manual" ? "Menambahkan..." : "Tambah pertandingan"}
          </button>
        </div>
      </form>
    </fieldset>
  );
}

/**
 * MOTM event: tampil untuk semua, dipilih lewat voting peserta (MotmVoting).
 * Admin menutup voting, atau menetapkan / menghapus MOTM secara manual (hapus = voting dibuka lagi).
 */
function MotmPanel({ data, bisaKelolaEvent, colorMap, pemainPerTim, busyKey, run, eventId, onReload }) {
  const [pilihan, setPilihan] = useState("");
  const busy = busyKey !== null;
  const motm = data.motm;
  const timMotm = motm ? data.rekapPemain.find((r) => r.playerId === motm.id)?.teamNumber : null;
  const warnaMotm = data.tim.find((t) => t.teamNumber === timMotm)?.teamColor;

  const handleSet = async () => {
    if (!pilihan) return;
    const ok = await run("motm", () => setEventMotm(eventId, Number(pilihan)), "MOTM disimpan.");
    if (ok) setPilihan("");
  };

  const handleRemove = () => {
    if (!window.confirm("Hapus MOTM event ini?")) return;
    // Hapus MOTM = playerId null (bukan string kosong).
    run("motm-hapus", () => setEventMotm(eventId, null), "MOTM dihapus.");
  };

  return (
    <fieldset className="config-section">
      <legend>
        <h3>Man of the Match (MOTM)</h3>
      </legend>
      {motm ? (
        <p className="match-motm">
          <strong>{motm.nama || `Pemain #${motm.id}`}</strong>
          {timMotm != null && (
            <>
              {" "}
              <TeamLabel nomor={timMotm} warna={warnaMotm} colorMap={colorMap} />
            </>
          )}
        </p>
      ) : (
        <p className="registration-muted">Belum ditetapkan.</p>
      )}
      <MotmVoting eventId={eventId} kelola={bisaKelolaEvent} versi={motm?.id ?? 0} onDitutup={onReload} />
      {bisaKelolaEvent && (
        <>
          <h4>Tetapkan manual</h4>
          <p className="form-hint mt-0">Untuk kasus khusus, misalnya tidak ada yang memilih. Menetapkan MOTM menutup voting.</p>
          <div className="registration-actions">
            <select
              value={pilihan}
              onChange={(e) => setPilihan(e.target.value)}
              aria-label="Pilih pemain MOTM"
              disabled={busy || !data.bolehDicatat}
            >
              <option value="">-- Pilih pemain --</option>
              {data.tim.map((t) => (
                <optgroup key={t.teamNumber} label={namaTim(t.teamNumber, t.teamColor)}>
                  <PemainOptions pemain={pemainPerTim.get(t.teamNumber) || []} />
                </optgroup>
              ))}
            </select>
            <button
              type="button"
              {...propMemuat(busyKey === "motm", "primary-action")}
              onClick={handleSet}
              disabled={busy || !pilihan || !data.bolehDicatat}
            >
              {busyKey === "motm" ? "Menyimpan..." : motm ? "Ganti MOTM" : "Tetapkan MOTM"}
            </button>
            {motm && (
              <button type="button" onClick={handleRemove} {...propMemuat(busyKey === "motm-hapus")} disabled={busy}>
                {busyKey === "motm-hapus" ? "Menghapus..." : "Hapus MOTM"}
              </button>
            )}
          </div>
          {!data.bolehDicatat && (
            <p className="form-hint">MOTM baru bisa ditetapkan pada atau setelah tanggal event.</p>
          )}
        </>
      )}
    </fieldset>
  );
}

const punyaStatistik = (r) => r.gol + r.assist + r.golBunuhDiri + r.kartuKuning + r.kartuMerah > 0;

/** Rekap statistik pemain event (hanya pemain yang punya catatan). */
function RekapPanel({ data, colorMap }) {
  const warna = new Map(data.tim.map((t) => [t.teamNumber, t.teamColor]));
  const rows = data.rekapPemain
    .filter(punyaStatistik)
    .sort((a, b) => b.gol - a.gol || b.assist - a.assist || String(a.nama).localeCompare(String(b.nama)));
  return (
    <fieldset className="config-section">
      <legend>
        <h3>Statistik pemain</h3>
      </legend>
      {rows.length === 0 ? (
        <p className="registration-muted">Belum ada gol, assist, atau kartu yang tercatat.</p>
      ) : (
        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>Pemain</th>
                <th>Tim</th>
                <th className="num">Gol</th>
                <th className="num">Assist</th>
                <th className="num" title="Gol bunuh diri">GBD</th>
                <th className="num" title="Kartu kuning">KK</th>
                <th className="num" title="Kartu merah">KM</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.playerId}>
                  <td>
                    {r.nama || `Pemain #${r.playerId}`}
                    {data.motm?.id === r.playerId && <span className="badge-warning">MOTM</span>}
                  </td>
                  <td>
                    {r.teamNumber != null ? (
                      <TeamLabel nomor={r.teamNumber} warna={warna.get(r.teamNumber)} colorMap={colorMap} />
                    ) : (
                      "-"
                    )}
                  </td>
                  <td className="num">{r.gol}</td>
                  <td className="num">{r.assist}</td>
                  <td className="num">{r.golBunuhDiri}</td>
                  <td className="num">{r.kartuKuning}</td>
                  <td className="num">{r.kartuMerah}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="form-hint">GBD = gol bunuh diri, KK = kartu kuning, KM = kartu merah.</p>
        </div>
      )}
    </fieldset>
  );
}

/**
 * Jadwal pertandingan, skor, statistik, dan MOTM per event (F5b), route /events/:id/pertandingan.
 * - kelolaEvent (admin, EO): buat jadwal (manual / round robin), ubah, hapus, catat gol/kartu, tetapkan MOTM.
 * - Member: baca saja.
 */
function EventMatchesPage() {
  const { id } = useParams();
  const bisaKelolaEvent = useBisa(KAP.KELOLA_EVENT);

  const [event, setEvent] = useState(null);
  const [data, setData] = useState(null);
  const [colorMap, setColorMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [busyKey, setBusyKey] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    setNotFound(false);
    try {
      const [eventRes, ringkasan] = await Promise.all([apiJson(`/events/${id}`), getEventPertandingan(id)]);
      setEvent(eventRes?.data || null);
      setData(ringkasan);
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

  /** Jalankan aksi admin; ringkasan dari server menggantikan data. Mengembalikan true bila berhasil. */
  const run = useCallback(async (key, fn, successMessage) => {
    setBusyKey(key);
    setError("");
    setMessage("");
    try {
      const ringkasan = await fn();
      if (ringkasan) setData(ringkasan);
      setMessage(successMessage);
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusyKey(null);
    }
  }, []);

  // Pemain per tim (dari hasil drawing), urut nama.
  const pemainPerTim = useMemo(() => {
    const map = new Map();
    for (const r of data?.rekapPemain || []) {
      if (r.teamNumber == null) continue;
      if (!map.has(r.teamNumber)) map.set(r.teamNumber, []);
      map.get(r.teamNumber).push({ id: r.playerId, nama: r.nama });
    }
    for (const list of map.values()) list.sort((a, b) => String(a.nama).localeCompare(String(b.nama)));
    return map;
  }, [data]);

  const header = (
    <p className="match-nav mt-0">
      <Link to="/events">&larr; Kembali ke daftar event</Link>
      <Link to={`/events/${id}`}>Ringkasan event</Link>
      <Link to={`/events/${id}/tim`}>Lihat tim</Link>
      <Link to={`/events/${id}/dokumentasi`}>Dokumentasi</Link>
    </p>
  );

  if (loading && !data) {
    return (
      <div>
        {header}
        <p>Memuat...</p>
      </div>
    );
  }

  if (notFound) {
    return (
      <div>
        {header}
        <div className="centered-message">
          <h2>Event tidak ditemukan.</h2>
        </div>
      </div>
    );
  }

  if (loadError || !data) {
    return (
      <div>
        {header}
        <p className="login-error">Gagal memuat data pertandingan: {loadError || "data kosong"}</p>
        <button type="button" onClick={load}>
          Coba lagi
        </button>
      </div>
    );
  }

  const football = isFootball(event || data);
  const punyaTim = data.tim.length > 0;
  const bolehJadwal = bisaKelolaEvent && football && STATUS_JADWAL.includes(data.status) && data.tim.length >= 2;

  return (
    <div className="matches-page">
      {header}
      <div className="page-header">
        <h2>Pertandingan - {event?.judul}</h2>
        <div className="header-actions">
          <button type="button" onClick={load} {...propMemuat(loading)} disabled={loading || busyKey !== null}>
            {loading ? "Memuat..." : "Muat ulang"}
          </button>
        </div>
      </div>

      {event && (
        <div className="badge-row">
          <span className={`badge badge-status-${event.status}`}>{STATUS_LABEL[event.status] || event.status}</span>
          <span className="badge">{formatDateTime(event.tglEvent)}</span>
          {punyaTim && <span className="badge">{data.tim.length} tim</span>}
          <span className="badge">{data.pertandingan.length} pertandingan</span>
        </div>
      )}

      {message && <p className="registration-info">{message}</p>}
      {error && <p className="login-error">{error}</p>}

      {!football ? (
        <p className="registration-muted">Pertandingan hanya tersedia untuk event fun football.</p>
      ) : !punyaTim ? (
        <p className="registration-muted">
          {bisaKelolaEvent ? (
            <>
              Tim belum disimpan. Lakukan <Link to={`/events/${id}/tim`}>drawing tim</Link> dan simpan hasilnya
              sebelum membuat jadwal.
            </>
          ) : (
            "Tim belum diumumkan."
          )}
        </p>
      ) : (
        <>
          {bisaKelolaEvent && !STATUS_JADWAL.includes(data.status) && (
            <p className="form-hint">Jadwal hanya bisa dibuat untuk event berstatus Ditutup atau Selesai.</p>
          )}
          {bisaKelolaEvent && data.tim.length < 2 && (
            <p className="form-hint">Minimal harus ada 2 tim untuk membuat jadwal.</p>
          )}
          {bisaKelolaEvent && STATUS_JADWAL.includes(data.status) && !data.bolehDicatat && (
            <p className="form-hint">
              Jadwal sudah bisa dibuat. Gol, kartu, status selesai, dan MOTM baru bisa dicatat pada atau setelah
              tanggal event.
            </p>
          )}

          {bolehJadwal && <SchedulePanel data={data} busyKey={busyKey} run={run} eventId={id} />}

          <fieldset className="config-section">
            <legend>
              <h3>Jadwal & skor</h3>
            </legend>
            {data.pertandingan.length === 0 ? (
              <p className="registration-muted">Belum ada jadwal pertandingan.</p>
            ) : (
              <div className="match-list">
                {data.pertandingan.map((m) => (
                  <MatchCard
                    key={m.id}
                    match={m}
                    data={data}
                    bisaKelolaEvent={bisaKelolaEvent}
                    colorMap={colorMap}
                    pemainPerTim={pemainPerTim}
                    busyKey={busyKey}
                    run={run}
                    eventId={id}
                  />
                ))}
              </div>
            )}
          </fieldset>

          <KlasemenPanel
            data={data}
            labelTim={(r) => <TeamLabel nomor={r.teamNumber} warna={r.teamColor} colorMap={colorMap} />}
          />

          <MotmPanel
            data={data}
            bisaKelolaEvent={bisaKelolaEvent}
            colorMap={colorMap}
            pemainPerTim={pemainPerTim}
            busyKey={busyKey}
            run={run}
            eventId={id}
            onReload={load}
          />

          <RekapPanel data={data} colorMap={colorMap} />
        </>
      )}
    </div>
  );
}

export default EventMatchesPage;
