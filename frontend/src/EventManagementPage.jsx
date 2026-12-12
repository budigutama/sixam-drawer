import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";

import { API_URL, apiFetch, useIsAdmin } from "./api";

const COLOR_OPTIONS = [
  { value: "", label: "Pilih Warna" },
  { value: "red", label: "Red" },
  { value: "blue", label: "Blue" },
  { value: "green", label: "Green" },
  { value: "yellow", label: "Yellow" },
  { value: "orange", label: "Orange" },
  { value: "purple", label: "Purple" },
  { value: "pink", label: "Pink" },
  { value: "white", label: "White" },
  { value: "black", label: "Black" },
  { value: "grey", label: "Grey" },
];

const adjustArrayToSize = (arr, size) => {
  if (!arr) return Array(size).fill("");
  if (arr.length < size) return [...arr, ...Array(size - arr.length).fill("")];
  return arr.slice(0, size);
};

const adjustPotsToTeamCount = (pots, teamCount) => {
  if (!pots) return [];
  return pots.map((pot) => ({
    ...pot,
    players: Object.fromEntries(
      Object.entries(pot.players).map(([role, players]) => [
        role,
        adjustArrayToSize(players, teamCount),
      ])
    ),
  }));
};

const deepCopy = (obj) => JSON.parse(JSON.stringify(obj));

function EventFormPage({ editingEvent, onSaved, onCancel }) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const [eventData, setEventData] = useState({
    judul: editingEvent?.judul || "",
    tglEvent: editingEvent
      ? new Date(editingEvent.tglEvent).toISOString().slice(0, 16)
      : new Date().toISOString().slice(0, 16),
    notes: editingEvent?.notes || "",
  });

  const [config, setConfig] = useState(null);

  useEffect(() => {
    apiFetch(`${API_URL}/config`)
      .then((res) => res.json())
      .then((data) => {
        if (data) {
          const teamCount = data.jumlah_tim || 2;
          data.clr = adjustArrayToSize(data.clr, teamCount);
          data.gk = adjustArrayToSize(data.gk, teamCount);
          data.pots = adjustPotsToTeamCount(data.pots, teamCount);
        }
        setConfig(data);
      })
      .catch(() => setMessage("Error: Gagal memuat konfigurasi."));
  }, []);

  const handleJumlahTimChange = (e) => {
    const newConfig = deepCopy(config);
    const newSize = parseInt(e.target.value, 10) || 0;
    newConfig.jumlah_tim = newSize;
    newConfig.clr = adjustArrayToSize(newConfig.clr, newSize);
    newConfig.gk = adjustArrayToSize(newConfig.gk, newSize);
    newConfig.pots = adjustPotsToTeamCount(newConfig.pots, newSize);
    setConfig(newConfig);
  };

  const handleClrChange = (index, value) => {
    const newConfig = deepCopy(config);
    newConfig.clr[index] = value;
    setConfig(newConfig);
  };

  const handleGkChange = (index, value) => {
    const newConfig = deepCopy(config);
    newConfig.gk[index] = value;
    setConfig(newConfig);
  };

  const handlePlayerChange = (potIndex, role, playerIndex, value) => {
    const newConfig = deepCopy(config);
    newConfig.pots[potIndex].players[role][playerIndex] = value;
    setConfig(newConfig);
  };

  const handleSaveAndRandomize = async () => {
    if (!eventData.judul.trim()) {
      setMessage("Judul event wajib diisi.");
      return;
    }
    setLoading(true);
    setMessage("");
    try {
      // 1. Save config to DB
      const configRes = await apiFetch(`${API_URL}/config`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      if (!configRes.ok) throw new Error("Gagal menyimpan konfigurasi");

      // 2. Create or update event
      const eventPayload = {
        judul: eventData.judul,
        tglEvent: eventData.tglEvent,
        jumlahTim: config.jumlah_tim,
        formasi: "4-4-2",
        notes: eventData.notes,
      };
      const eventUrl = editingEvent
        ? `${API_URL}/events/${editingEvent.id}`
        : `${API_URL}/events`;
      const eventRes = await apiFetch(eventUrl, {
        method: editingEvent ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(eventPayload),
      });
      if (!eventRes.ok) {
        const d = await eventRes.json();
        throw new Error(d.error || "Gagal menyimpan event");
      }

      // 3. Randomize
      setMessage("Merandomisasi tim...");
      const randRes = await apiFetch(`${API_URL}/randomize`, { method: "POST" });
      const randData = await randRes.json();
      if (!randRes.ok) throw new Error(randData.error || "Gagal randomisasi");

      navigate("/results", { state: { teams: randData } });
    } catch (err) {
      setMessage(`Error: ${err.message}`);
    }
    setLoading(false);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!eventData.judul.trim()) {
      setMessage("Judul event wajib diisi.");
      return;
    }
    setLoading(true);
    setMessage("");
    try {
      // Save config
      const configRes = await apiFetch(`${API_URL}/config`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      if (!configRes.ok) throw new Error("Gagal menyimpan konfigurasi");

      // Save event
      const eventPayload = {
        judul: eventData.judul,
        tglEvent: eventData.tglEvent,
        jumlahTim: config.jumlah_tim,
        formasi: "4-4-2",
        notes: eventData.notes,
      };
      const eventUrl = editingEvent
        ? `${API_URL}/events/${editingEvent.id}`
        : `${API_URL}/events`;
      const eventRes = await apiFetch(eventUrl, {
        method: editingEvent ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(eventPayload),
      });
      if (!eventRes.ok) {
        const d = await eventRes.json();
        throw new Error(d.error || "Gagal menyimpan event");
      }

      onSaved();
    } catch (err) {
      setMessage(`Error: ${err.message}`);
    }
    setLoading(false);
  };

  if (!config) return <div>Memuat konfigurasi...</div>;

  return (
    <div>
      <h2>{editingEvent ? "Edit Event" : "Buat Event Baru"}</h2>

      {/* Event Details */}
      <fieldset className="config-section">
        <legend>
          <h3>Detail Event</h3>
        </legend>
        <div className="form-group">
          <label>Judul Event *</label>
          <input
            type="text"
            value={eventData.judul}
            placeholder="Contoh: Futsal 6AM Week 12"
            onChange={(e) => setEventData({ ...eventData, judul: e.target.value })}
            required
          />
        </div>
        <div className="form-group">
          <label>Tanggal Event *</label>
          <input
            type="datetime-local"
            value={eventData.tglEvent}
            onChange={(e) => setEventData({ ...eventData, tglEvent: e.target.value })}
            required
          />
        </div>
        <div className="form-group">
          <label>Notes</label>
          <textarea
            rows="2"
            value={eventData.notes}
            placeholder="Catatan tambahan (opsional)"
            onChange={(e) => setEventData({ ...eventData, notes: e.target.value })}
          />
        </div>
      </fieldset>

      {/* Team Settings */}
      <fieldset className="config-section">
        <legend>
          <h3>Team Settings</h3>
        </legend>
        <div>
          <label>Number of Teams: </label>
          <input
            type="number"
            value={config.jumlah_tim}
            min="1"
            onChange={handleJumlahTimChange}
          />
        </div>
        <div style={{ display: "flex", gap: "2rem", marginTop: "1rem" }}>
          <div style={{ flex: 1 }}>
            <h4>#CLR (Warna)</h4>
            {config.clr.map((color, index) => (
              <div
                key={`clr-${index}`}
                style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.5rem" }}
              >
                <select
                  value={color}
                  onChange={(e) => handleClrChange(index, e.target.value)}
                  style={{ flex: 1, padding: "0.5rem", boxSizing: "border-box" }}
                >
                  {COLOR_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <span
                  style={{
                    width: "24px",
                    height: "24px",
                    backgroundColor: color || "#333",
                    borderRadius: "4px",
                    border: "1px solid #555",
                  }}
                />
              </div>
            ))}
          </div>
          <div style={{ flex: 1 }}>
            <h4>#GK (Kiper)</h4>
            {config.gk.map((goalkeeper, index) => (
              <input
                key={`gk-${index}`}
                type="text"
                value={goalkeeper}
                placeholder={`Kiper Tim ${index + 1}`}
                onChange={(e) => handleGkChange(index, e.target.value)}
                style={{
                  display: "block",
                  width: "100%",
                  boxSizing: "border-box",
                  marginBottom: "0.5rem",
                  padding: "0.5rem",
                  height: "33px",
                }}
              />
            ))}
          </div>
        </div>
      </fieldset>

      {/* Player Pots */}
      <fieldset className="config-section">
        <legend>
          <h3>Player Pots</h3>
        </legend>
        <div className="pots-container">
          {config.pots.map((pot, potIndex) => (
            <div key={potIndex} className="pot-card">
              <h3>{pot.name}</h3>
              <div>
                {Object.entries(pot.players)
                  .filter(([role]) => role !== "#CLR" && role !== "#GK")
                  .map(([role, players]) => (
                    <div key={role} className="role-section">
                      <h4>{role}</h4>
                      {players.map((player, playerIndex) => (
                        <input
                          key={playerIndex}
                          type="text"
                          value={player}
                          placeholder={`${role} ${playerIndex + 1}`}
                          onChange={(e) =>
                            handlePlayerChange(potIndex, role, playerIndex, e.target.value)
                          }
                        />
                      ))}
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </div>
      </fieldset>

      {message && (
        <p style={{ color: message.startsWith("Error") ? "#f66" : "#646cff", fontStyle: "italic" }}>
          {message}
        </p>
      )}

      <div className="actions">
        <button type="button" onClick={onCancel} style={{ marginRight: "1rem" }}>
          Batal
        </button>
        <button onClick={handleSave} disabled={loading} style={{ marginRight: "1rem" }}>
          {loading ? "Menyimpan..." : "Simpan"}
        </button>
        <button onClick={handleSaveAndRandomize} className="primary-action" disabled={loading}>
          {loading ? "Memproses..." : "Simpan & Randomize"}
        </button>
      </div>
    </div>
  );
}

function EventManagementPage() {
  const navigate = useNavigate();
  const isAdmin = useIsAdmin();
  const [view, setView] = useState("list");
  const [events, setEvents] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [editingEvent, setEditingEvent] = useState(null);
  const [showParticipantsModal, setShowParticipantsModal] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [availablePlayers, setAvailablePlayers] = useState([]);
  const [participants, setParticipants] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [participantFormData, setParticipantFormData] = useState({
    playerId: "",
    posisiUntukEvent: "DEF",
  });

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.append("status", statusFilter);
      const res = await apiFetch(`${API_URL}/events?${params}`);
      const data = await res.json();
      setEvents(data.events || []);
    } catch (err) {
      setMessage("Error loading events");
    }
    setLoading(false);
  }, [statusFilter]);

  const fetchPlayers = useCallback(async () => {
    try {
      const res = await apiFetch(`${API_URL}/players?isActive=true`);
      const data = await res.json();
      setAvailablePlayers(data.data || []);
    } catch (err) {
      console.error("Failed to fetch players:", err);
    }
  }, []);

  useEffect(() => {
    fetchEvents();
    fetchPlayers();
  }, [fetchEvents, fetchPlayers]);

  const handleFormSaved = () => {
    setView("list");
    setEditingEvent(null);
    setMessage(editingEvent ? "Event berhasil diupdate" : "Event berhasil dibuat");
    fetchEvents();
  };

  const handleFormCancel = () => {
    setView("list");
    setEditingEvent(null);
  };

  const handleDeleteEvent = async (id) => {
    if (!confirm("Yakin ingin menghapus event ini?")) return;
    setLoading(true);
    try {
      const res = await apiFetch(`${API_URL}/events/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete event");
      setMessage("Event berhasil dihapus");
      fetchEvents();
    } catch (err) {
      setMessage(`Error: ${err.message}`);
    }
    setLoading(false);
  };

  const handleManageParticipants = async (event) => {
    setSelectedEvent(event);
    setLoading(true);
    try {
      const res = await apiFetch(`${API_URL}/events/${event.id}/participants`);
      const data = await res.json();
      setParticipants(data.data || []);
      setShowParticipantsModal(true);
    } catch (err) {
      setMessage("Error loading participants");
    }
    setLoading(false);
  };

  const handleAddParticipant = async (e) => {
    e.preventDefault();
    if (!participantFormData.playerId) {
      setMessage("Pilih player terlebih dahulu");
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch(`${API_URL}/events/${selectedEvent.id}/participants`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(participantFormData),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add participant");
      setParticipantFormData({ playerId: "", posisiUntukEvent: "DEF" });
      const res2 = await apiFetch(`${API_URL}/events/${selectedEvent.id}/participants`);
      const data2 = await res2.json();
      setParticipants(data2.data || []);
    } catch (err) {
      setMessage(`Error: ${err.message}`);
    }
    setLoading(false);
  };

  const handleRemoveParticipant = async (participantId) => {
    if (!confirm("Hapus participant ini?")) return;
    setLoading(true);
    try {
      const res = await apiFetch(
        `${API_URL}/events/${selectedEvent.id}/participants/${participantId}`,
        { method: "DELETE" }
      );
      if (!res.ok) throw new Error("Failed to remove participant");
      const res2 = await apiFetch(`${API_URL}/events/${selectedEvent.id}/participants`);
      const data = await res2.json();
      setParticipants(data.data || []);
    } catch (err) {
      setMessage(`Error: ${err.message}`);
    }
    setLoading(false);
  };

  const handleRandomizeTeams = async (eventId) => {
    setLoading(true);
    try {
      const res = await apiFetch(`${API_URL}/events/${eventId}/randomize`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to randomize teams");
      navigate("/results", { state: { teams: data.data.teams, fromEvent: true } });
    } catch (err) {
      setMessage(`Error: ${err.message}`);
    }
    setLoading(false);
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleString("id-ID", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const getParticipantCountsByPosition = () => {
    const counts = { GK: 0, DEF: 0, MID: 0, FW: 0 };
    participants.forEach((p) => {
      if (counts[p.posisiUntukEvent] !== undefined) counts[p.posisiUntukEvent]++;
    });
    return counts;
  };

  if (view === "form") {
    return (
      <EventFormPage
        editingEvent={editingEvent}
        onSaved={handleFormSaved}
        onCancel={handleFormCancel}
      />
    );
  }

  return (
    <div>
      <h2>Event Management</h2>

      <fieldset className="config-section">
        <legend>
          <h3>Filter</h3>
        </legend>
        <div>
          <label>Status: </label>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">Semua</option>
            <option value="draft">Draft</option>
            <option value="completed">Completed</option>
          </select>
        </div>
      </fieldset>

      <div style={{ marginTop: "1rem", marginBottom: "1rem" }}>
        {isAdmin && <button onClick={() => { setEditingEvent(null); setView("form"); }} className="primary-action">
          + Buat Event Baru
        </button>}
      </div>

      {message && <p style={{ color: "#646cff", fontStyle: "italic" }}>{message}</p>}
      {loading && <p>Loading...</p>}

      <div className="events-grid">
        {events.map((event) => (
          <div key={event.id} className="event-card">
            <h3>{event.judul}</h3>
            <p><strong>Tanggal:</strong> {formatDate(event.tglEvent)}</p>
            <p><strong>Tim:</strong> {event.jumlahTim} | <strong>Formasi:</strong> {event.formasi}</p>
            <p><strong>Status:</strong> <span style={{ textTransform: "capitalize" }}>{event.status}</span></p>
            <p><strong>Peserta:</strong> {event._count?.participants || 0}</p>
            {event.notes && <p><em>{event.notes}</em></p>}
            <div className="event-actions">
              {isAdmin && <button onClick={() => { setEditingEvent(event); setView("form"); }}>Edit</button>}
              <button onClick={() => handleManageParticipants(event)}>Peserta</button>
              {isAdmin && <>
              <button
                onClick={() => handleRandomizeTeams(event.id)}
                className="primary-action"
                disabled={(event._count?.participants || 0) === 0}
              >
                Randomize
              </button>
              <button onClick={() => handleDeleteEvent(event.id)} style={{ backgroundColor: "#555" }}>
                Hapus
              </button>
              </>}
            </div>
          </div>
        ))}
      </div>

      {events.length === 0 && !loading && (
        <p style={{ textAlign: "center", color: "#aaa", marginTop: "2rem" }}>
          Belum ada event. Klik "Buat Event Baru" untuk membuat event.
        </p>
      )}

      {/* Manage Participants Modal */}
      {showParticipantsModal && selectedEvent && (
        <div className="modal-overlay" onClick={() => setShowParticipantsModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "800px" }}>
            <h3>Kelola Peserta - {selectedEvent.judul}</h3>

            {isAdmin && <fieldset className="config-section" style={{ marginBottom: "1rem" }}>
              <legend><h4>Tambah Peserta</h4></legend>
              <form onSubmit={handleAddParticipant}>
                <div style={{ display: "flex", gap: "1rem", alignItems: "flex-end" }}>
                  <div className="form-group" style={{ flex: 2, marginBottom: 0 }}>
                    <label>Player</label>
                    <select
                      value={participantFormData.playerId}
                      onChange={(e) =>
                        setParticipantFormData({ ...participantFormData, playerId: e.target.value })
                      }
                    >
                      <option value="">Pilih Player</option>
                      {availablePlayers.map((player) => (
                        <option key={player.id} value={player.id}>
                          {player.nama} ({player.posisiDefault} - Pot {player.skillPot})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                    <label>Posisi</label>
                    <select
                      value={participantFormData.posisiUntukEvent}
                      onChange={(e) =>
                        setParticipantFormData({ ...participantFormData, posisiUntukEvent: e.target.value })
                      }
                    >
                      <option value="GK">GK</option>
                      <option value="DEF">DEF</option>
                      <option value="MID">MID</option>
                      <option value="FW">FW</option>
                    </select>
                  </div>
                  <button type="submit" className="primary-action" disabled={loading}>
                    Tambah
                  </button>
                </div>
              </form>
            </fieldset>}

            {selectedEvent && (
              <div style={{
                backgroundColor: "#2a2a2a",
                padding: "0.75rem",
                borderRadius: "6px",
                marginBottom: "1rem",
              }}>
                <strong>Kebutuhan:</strong>{" "}
                GK: {getParticipantCountsByPosition().GK}/{selectedEvent.jumlahGk * selectedEvent.jumlahTim} |{" "}
                DEF: {getParticipantCountsByPosition().DEF}/{selectedEvent.jumlahDef * selectedEvent.jumlahTim} |{" "}
                MID: {getParticipantCountsByPosition().MID}/{selectedEvent.jumlahMid * selectedEvent.jumlahTim} |{" "}
                FW: {getParticipantCountsByPosition().FW}/{selectedEvent.jumlahFw * selectedEvent.jumlahTim}
              </div>
            )}

            <div>
              <h4>Peserta ({participants.length})</h4>
              <div style={{ maxHeight: "300px", overflowY: "auto" }}>
                {participants.map((p) => (
                  <div
                    key={p.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      backgroundColor: "#333",
                      padding: "0.5rem 1rem",
                      borderRadius: "4px",
                      marginBottom: "0.5rem",
                    }}
                  >
                    <div>
                      <strong>{p.player.nama}</strong>
                      <span style={{ marginLeft: "1rem", color: "#aaa" }}>
                        Posisi: {p.posisiUntukEvent} | Pot: {p.player.skillPot}
                      </span>
                    </div>
                    {isAdmin && <button
                      onClick={() => handleRemoveParticipant(p.id)}
                      style={{ backgroundColor: "#555", padding: "0.3rem 0.6rem" }}
                    >
                      Hapus
                    </button>}
                  </div>
                ))}
              </div>
              {participants.length === 0 && (
                <p style={{ textAlign: "center", color: "#aaa", padding: "2rem" }}>
                  Belum ada peserta. Tambahkan player di atas.
                </p>
              )}
            </div>

            <div className="modal-actions">
              <button onClick={() => setShowParticipantsModal(false)}>Tutup</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default EventManagementPage;
