import { useState } from "react";

function loadSprayLogs(deviceId) {
  try {
    const raw = localStorage.getItem(`aphid_spray_logs:${deviceId || "PI5-001"}`);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore storage errors
  }
  return [];
}

function saveSprayLogs(deviceId, logs) {
  try {
    localStorage.setItem(`aphid_spray_logs:${deviceId || "PI5-001"}`, JSON.stringify(logs));
  } catch {
    // ignore storage errors
  }
}

function formatShortDate(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function SprayLogButton({ deviceId }) {
  const [open, setOpen] = useState(false);
  const [logs, setLogs] = useState(() => loadSprayLogs(deviceId));
  const [type, setType] = useState("spray");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [savedMsg, setSavedMsg] = useState(false);
  const [confirmId, setConfirmId] = useState(null);

  function handleSave(e) {
    e.preventDefault();
    if (!date) return;
    const next = [{ id: `${Date.now()}`, type, date }, ...logs].sort((a, b) =>
      b.date.localeCompare(a.date)
    );
    setLogs(next);
    saveSprayLogs(deviceId, next);
    setSavedMsg(true);
    setTimeout(() => setSavedMsg(false), 1800);
  }

  function handleRemove(id) {
    const next = logs.filter((item) => item.id !== id);
    setLogs(next);
    saveSprayLogs(deviceId, next);
    setConfirmId(null);
  }

  return (
    <div className="notif-wrap">
      <button
        type="button"
        className="spray-top-btn"
        aria-label="Spray and fertilizer logs"
        onClick={() => setOpen((v) => !v)}
      >
        <span>Logs</span>
        {logs.length > 0 && <span className="spray-count-badge">{logs.length}</span>}
      </button>

      {open && (
        <div className="notif-popover spray-popover" role="dialog" aria-label="Spray & Fertilizer Logs">
          <div className="notif-popover-head">
            <strong>Spray &amp; Fertilizer Logs</strong>
            <button type="button" className="notif-close" onClick={() => setOpen(false)}>Close</button>
          </div>

          <form className="spray-mini-form" onSubmit={handleSave}>
            <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Type">
              <option value="spray">Sprayed</option>
              <option value="fertilizer">Fertilizer</option>
            </select>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" required />
            <button type="submit" className="spray-add-btn">Save</button>
          </form>
          {savedMsg && <div className="spray-saved-msg">Saved</div>}

          {logs.length === 0 ? (
            <p className="notif-empty">No saved dates yet.</p>
          ) : (
            <div className="notif-list">
              {logs.map((item) => (
                <div className="spray-pop-item" key={item.id}>
                  <div className="spray-pop-left">
                    <span className={`spray-tag ${item.type}`}>
                      {item.type === "spray" ? "Sprayed" : "Fertilizer"}
                    </span>
                    <strong>{formatShortDate(item.date)}</strong>
                  </div>
                  {confirmId === item.id ? (
                    <div className="spray-confirm">
                      <span>Delete?</span>
                      <button type="button" className="spray-confirm-yes" onClick={() => handleRemove(item.id)}>Yes</button>
                      <button type="button" className="spray-confirm-no" onClick={() => setConfirmId(null)}>No</button>
                    </div>
                  ) : (
                    <button type="button" className="spray-del-btn" onClick={() => setConfirmId(item.id)} title="Remove">×</button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
