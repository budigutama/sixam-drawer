/**
 * Ringkasan pertandingan event (baca saja): jadwal & skor, klasemen, MOTM, dan statistik pemain.
 * Data dari GET /events/:id/pertandingan (bentuk sama untuk admin dan member; pemain hanya {id, nama}).
 * Ubah data tetap di halaman /events/:id/pertandingan (EventMatchesPage).
 */
import KlasemenPanel from "./KlasemenPanel";
import { labelWarna } from "./format";
import MotmVoting from "./MotmVoting";

const STATUS_PERTANDINGAN_LABEL = {
  terjadwal: "Terjadwal",
  selesai: "Selesai",
};
const WARNA_NETRAL = "#8a9bb5";

/** Nama warna jersey -> warna CSS: hexCode dari /config/colors, nama CSS valid, atau netral. */
function resolveColor(name, colorMap) {
  if (!name) return WARNA_NETRAL;
  const hex = colorMap?.[String(name).toLowerCase()];
  if (hex) return hex;
  if (typeof CSS !== "undefined" && CSS.supports?.("color", name)) return name;
  return WARNA_NETRAL;
}

const namaTim = (nomor, warna) => `Tim ${nomor}${warna ? ` (${labelWarna(warna)})` : ""}`;
const namaPemain = (p) => p?.nama || (p ? `Pemain #${p.id}` : null);

/** Waktu mulai pertandingan dalam WIB (sama dengan halaman Pertandingan). */
function formatWib(iso) {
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
}

function TeamLabel({ nomor, warna, colorMap }) {
  return (
    <span className="match-team-label">
      <span className="profile-color-dot" style={{ backgroundColor: resolveColor(warna, colorMap) }} />
      <span>{namaTim(nomor, warna)}</span>
    </span>
  );
}

/** Satu baris gol/kartu. */
function KejadianText({ k }) {
  const menit = k.menit != null ? <strong className="kejadian-menit">{k.menit}&apos;</strong> : null;
  if (k.jenis === "gol") {
    return (
      <span>
        {menit}
        <span className="kejadian-jenis">{k.bunuhDiri ? "Gol bunuh diri" : "Gol"}</span>
        {namaPemain(k.pemain) || <em className="registration-muted">pencetak tidak tercatat</em>}
        {k.assist && <span className="registration-muted"> (assist: {namaPemain(k.assist)})</span>}
      </span>
    );
  }
  const merah = k.jenis === "kartu_merah";
  return (
    <span>
      {menit}
      <span className={`card-icon ${merah ? "card-merah" : "card-kuning"}`} aria-hidden="true" />
      <span className="kejadian-jenis">{merah ? "Kartu merah" : "Kartu kuning"}</span>
      {namaPemain(k.pemain) || "-"}
    </span>
  );
}

function MatchCardBaca({ match, colorMap }) {
  const selesai = match.status === "selesai";
  const kejadian = Array.isArray(match.kejadian) ? match.kejadian : [];
  const warnaTim = (n) => (n === match.timA ? match.warnaA : match.warnaB);
  return (
    <div className="match-card">
      <div className="match-card-header">
        <strong>Pertandingan {match.urutan}</strong>
        <span className={`badge ${selesai ? "badge-status-completed" : "badge-status-closed"}`}>
          {STATUS_PERTANDINGAN_LABEL[match.status] || match.status}
        </span>
      </div>
      <p className="match-waktu">{formatWib(match.waktuMulai) || "Waktu belum ditentukan"}</p>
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
      {kejadian.length > 0 ? (
        <ul className="kejadian-list">
          {kejadian.map((k) => (
            <li key={k.id}>
              <span className="kejadian-isi">
                <span
                  className="profile-color-dot"
                  style={{ backgroundColor: resolveColor(warnaTim(k.tim), colorMap) }}
                  title={namaTim(k.tim, warnaTim(k.tim))}
                />
                <KejadianText k={k} />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="registration-muted">Belum ada gol atau kartu.</p>
      )}
    </div>
  );
}

const angka = (n) => (Number.isFinite(n) ? n : 0);
const punyaStatistik = (r) =>
  angka(r.gol) + angka(r.assist) + angka(r.golBunuhDiri) + angka(r.kartuKuning) + angka(r.kartuMerah) > 0;

/**
 * @param {{ data: object, colorMap: Record<string,string>, kelolaVoting?: boolean, onDitutup?: () => void }} props
 *   data: ringkasan dari getEventPertandingan (tim, pertandingan, rekapPemain, motm).
 *   kelolaVoting: tampilkan perolehan suara dan tombol "Tutup voting" (Detail event Selesai).
 *   onDitutup: dipanggil setelah voting ditutup, untuk memuat ulang data.
 */
function RingkasanPertandingan({ data, colorMap, kelolaVoting = false, onDitutup }) {
  const tim = Array.isArray(data?.tim) ? data.tim : [];
  const pertandingan = Array.isArray(data?.pertandingan) ? data.pertandingan : [];
  const rekap = Array.isArray(data?.rekapPemain) ? data.rekapPemain : [];
  const motm = data?.motm || null;
  const warna = new Map(tim.map((t) => [t.teamNumber, t.teamColor]));
  const timMotm = motm ? rekap.find((r) => r.playerId === motm.id)?.teamNumber : null;
  const rows = rekap
    .filter(punyaStatistik)
    .sort(
      (a, b) =>
        angka(b.gol) - angka(a.gol) ||
        angka(b.assist) - angka(a.assist) ||
        String(a.nama ?? "").localeCompare(String(b.nama ?? ""))
    );

  return (
    <>
      <fieldset className="config-section">
        <legend>
          <h3>Jadwal &amp; skor</h3>
        </legend>
        {pertandingan.length === 0 ? (
          <p className="registration-muted">Belum ada jadwal pertandingan.</p>
        ) : (
          <div className="match-list">
            {pertandingan.map((m) => (
              <MatchCardBaca key={m.id} match={m} colorMap={colorMap} />
            ))}
          </div>
        )}
      </fieldset>

      <KlasemenPanel
        data={{ ...data, pertandingan }}
        labelTim={(r) => <TeamLabel nomor={r.teamNumber} warna={r.teamColor} colorMap={colorMap} />}
      />

      <fieldset className="config-section">
        <legend>
          <h3>Man of the Match (MOTM)</h3>
        </legend>
        {motm ? (
          <p className="match-motm">
            <strong>{namaPemain(motm)}</strong>
            {timMotm != null && (
              <>
                {" "}
                <TeamLabel nomor={timMotm} warna={warna.get(timMotm)} colorMap={colorMap} />
              </>
            )}
          </p>
        ) : (
          <p className="registration-muted">Belum ditetapkan.</p>
        )}
        {data?.eventId != null && (
          <MotmVoting
            eventId={data.eventId}
            kelola={kelolaVoting}
            versi={motm?.id ?? 0}
            onDitutup={onDitutup}
          />
        )}
      </fieldset>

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
                      {motm?.id === r.playerId && <span className="badge-warning">MOTM</span>}
                    </td>
                    <td>
                      {r.teamNumber != null ? (
                        <TeamLabel nomor={r.teamNumber} warna={warna.get(r.teamNumber)} colorMap={colorMap} />
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className="num">{angka(r.gol)}</td>
                    <td className="num">{angka(r.assist)}</td>
                    <td className="num">{angka(r.golBunuhDiri)}</td>
                    <td className="num">{angka(r.kartuKuning)}</td>
                    <td className="num">{angka(r.kartuMerah)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="form-hint">GBD = gol bunuh diri, KK = kartu kuning, KM = kartu merah.</p>
          </div>
        )}
      </fieldset>
    </>
  );
}

export default RingkasanPertandingan;
