import { useEffect, useRef, useState } from "react";
import { acakTimDrawing, isNetworkError, NETWORK_ERROR_MESSAGE } from "./api";
import { labelWarna } from "./format";
import { propMemuat } from "./sedangMemuat";

const positionDisplayNames = {
  "#CLR": "WARNA",
  "#GK": "KIPER",
  "#DEF": "Bek",
  "#MID": "Gelandang",
  "#FW": "Penyerang",
};
const positionOrder = ["#GK", "#DEF", "#MID", "#FW"];

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Hasil Drawing Tim tanpa event (dulu halaman Results). "Acak Ulang" memanggil POST /randomize
 * beberapa kali untuk efek animasi (perilaku lama), memakai pengaturan yang TERAKHIR DISIMPAN.
 *
 * Props:
 * - teams: hasil [{ teamId, players: { "#CLR", "#GK", "#DEF", "#MID", "#FW" } }] atau null.
 * - onTeamsChange(teams): hasil baru (termasuk langkah animasi); mengembalikan false bila
 *   respons tidak dikenali (hasil yang tampil tidak diganti, animasi dihentikan).
 * - sibuk / onSibukChange(bool): dibagi dengan PengaturanDrawing.
 * - adaPerubahanBelumDisimpan: tampilkan peringatan bahwa Acak Ulang memakai pengaturan tersimpan.
 */
function HasilDrawing({ teams, onTeamsChange, sibuk, onSibukChange, adaPerubahanBelumDisimpan = false }) {
  const [status, setStatus] = useState("");
  const [isRandomizing, setIsRandomizing] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleRandomizeAgain = async () => {
    setIsRandomizing(true);
    onSibukChange(true);
    setStatus("Mengacak...");

    try {
      // 5 kali pengacakan cepat untuk efek animasi.
      for (let i = 0; i < 5; i++) {
        const data = await acakTimDrawing();
        if (!mountedRef.current) return;
        if (onTeamsChange(data) === false) {
          setStatus("Gagal mengacak ulang: respons server tidak dikenali. Hasil sebelumnya tetap ditampilkan.");
          return;
        }
        // Jeda antar langkah (cepat di awal, makin lambat di akhir), sama dengan versi lama.
        await delay(300 + i * 200);
        if (!mountedRef.current) return;
      }
      setStatus("");
    } catch (err) {
      console.error("Gagal mengacak ulang:", err);
      if (mountedRef.current) {
        setStatus(`Gagal mengacak ulang: ${isNetworkError(err) ? NETWORK_ERROR_MESSAGE : err.message}`);
      }
    } finally {
      if (mountedRef.current) {
        setIsRandomizing(false);
        onSibukChange(false);
      }
    }
  };

  if (!teams || teams.length === 0) {
    return (
      <p className="registration-muted">
        Belum ada hasil. Atur pengaturan di atas lalu klik &quot;Acak Tim&quot;.
      </p>
    );
  }

  return (
    <div>
      <div className="page-header drawing-hasil-header">
        {adaPerubahanBelumDisimpan ? (
          <p className="badge-warning badge-blok">
            Ada perubahan pengaturan yang belum disimpan. &quot;Acak Ulang&quot; tetap memakai pengaturan yang
            terakhir disimpan; klik &quot;Simpan&quot; atau &quot;Acak Tim&quot; untuk memakai pengaturan baru.
          </p>
        ) : (
          <p className="form-hint m-0">
            &quot;Acak Ulang&quot; memakai pengaturan yang terakhir disimpan.
          </p>
        )}
        <div className="header-actions">
          {status && (
            <i className="status-message" role="status">
              {status}
            </i>
          )}
          <button
            type="button"
            onClick={handleRandomizeAgain}
            {...propMemuat(isRandomizing, "primary-action")}
            disabled={isRandomizing || sibuk}
          >
            {isRandomizing ? "Mengacak..." : "Acak Ulang"}
          </button>
        </div>
      </div>

      <div className="teams-grid" aria-busy={isRandomizing}>
        {teams.map((team, idx) => {
          const teamColor = team.players["#CLR"]?.[0] || "grey";
          return (
            <div
              key={team.teamId ?? idx}
              className="team-card"
              style={{ borderTop: `5px solid ${teamColor}` }}
            >
              <h3>
                Tim {team.teamId ?? idx + 1}
                <span className="team-color-badge" style={{ backgroundColor: teamColor }}>
                  {labelWarna(teamColor)}
                </span>
              </h3>

              <div className="player-list">
                {positionOrder.map((pos) => {
                  const players = team.players[pos];
                  if (!players || players.length === 0) return null;
                  return (
                    <div key={pos} className="role-section">
                      <h4>{positionDisplayNames[pos]}</h4>
                      <ul>
                        {players.map((player, index) => (
                          <li key={index}>{player}</li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default HasilDrawing;
