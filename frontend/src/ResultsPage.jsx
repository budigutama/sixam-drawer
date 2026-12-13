import { useState } from "react";
import { useLocation, Link, useNavigate } from "react-router-dom";
import { apiFetch, useIsAdmin } from "./api";

// --- Constants ---
const positionDisplayNames = {
  "#CLR": "WARNA",
  "#GK": "KIPER",
  "#DEF": "Defender",
  "#MID": "Midfield",
  "#FW": "Forward",
};
const positionOrder = ["#GK", "#DEF", "#MID", "#FW"];

/**
 * Halaman ini khusus pengacakan generik (POST /randomize, format "#CLR"/"#GK"...).
 * Hasil tim per event ada di /events/:id/tim; state lain diabaikan.
 */
const genericTeams = (teams) =>
  Array.isArray(teams) &&
  teams.every((t) => t && typeof t.players === "object" && t.players !== null && "#CLR" in t.players)
    ? teams
    : undefined;

// --- Main Component ---
function ResultsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const isAdmin = useIsAdmin();

  const [status, setStatus] = useState("");
  const [teams, setTeams] = useState(() => genericTeams(location.state?.teams));
  const [isRandomizing, setIsRandomizing] = useState(false);

  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const handleRandomizeAgain = async () => {
    setIsRandomizing(true);
    setStatus("Randomizing...");

    try {
      let finalData = null;

      // Run 5 quick randomizations for animation effect
      for (let i = 0; i < 5; i++) {
        const response = await apiFetch("/randomize", {
          method: "POST",
        });
        const data = await response.json();

        if (!response.ok) {
          const errorMessage =
            data?.error || `HTTP error! status: ${response.status}`;
          throw new Error(errorMessage);
        }

        setTeams(data);
        finalData = data;

        // Wait between iterations (faster at start, slower at end)
        if (i < 7) {
          await delay(300 + i * 200);
        }
      }

      setStatus("");
      setIsRandomizing(false);

      // Update location state with final result
      navigate(location.pathname, {
        state: { teams: finalData },
        replace: true,
      });
    } catch (err) {
      console.error("Failed to randomize:", err);
      setStatus(`Error: ${err.message}`);
      setIsRandomizing(false);
    }
  };

  if (!teams || teams.length === 0) {
    return (
      <div className="centered-message">
        <h2>No results to display.</h2>
        {isAdmin ? (
          <p>
            Please go to the <Link to="/">Configuration page</Link> to generate
            teams.
          </p>
        ) : (
          <p>
            Belum ada hasil pengacakan untuk ditampilkan. Lihat daftar{" "}
            <Link to="/events">event</Link>.
          </p>
        )}
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <h2>Team Drawing Results</h2>
        <div className="header-actions">
          {status && <i className="status-message">{status}</i>}
          {isAdmin && (
            <button
              onClick={handleRandomizeAgain}
              className="primary-action"
              disabled={isRandomizing}
            >
              {isRandomizing ? "Randomizing..." : "Randomize Again"}
            </button>
          )}
        </div>
      </div>

      <div className="teams-grid">
        {teams.map((team) => {
          const teamColor = team.players["#CLR"]?.[0] || "grey";
          return (
            <div
              key={team.teamId}
              className="team-card"
              style={{ borderTop: `5px solid ${teamColor}` }}
            >
              <h3>
                Team {team.teamId}
                <span
                  className="team-color-badge"
                  style={{ backgroundColor: teamColor }}
                >
                  {teamColor}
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

export default ResultsPage;
