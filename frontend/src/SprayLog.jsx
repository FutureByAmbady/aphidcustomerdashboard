import { useEffect, useState } from "react";

function formatShortDate(dateStr) {
  const [y, m, d] = String(dateStr || "").split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function SprayLogButton({ deviceId, apiBase = "" }) {
  const [open, setOpen] = useState(false);
  const [logs, setLogs] = useState([]);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [savedMsg, setSavedMsg] = useState(false);
  const [confirmId, setConfirmId] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${apiBase}/api/spray-logs`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("Unavailable"))))
      .then((payload) => {
        if (!controller.signal.aborted && Array.isArray(payload?.logs)) {
          setLogs(payload.logs);
          setError("");
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [apiBase, deviceId]);

  async function handleSave(e) {
    e.preventDefault();
    if (!date) return;
    setError("");
    try {
      const res = await fetch(`${apiBase}/api/spray-logs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sprayed_date: date }),
      });
      if (!res.ok) throw new Error("Save failed");
      const payload = await res.json();
      const created = payload?.log || { id: Date.now(), sprayed_date: date };
      setLogs((prev) =>
        [created, ...prev].sort((a, b) =>
          String(b.sprayed_date).localeCompare(String(a.sprayed_date))
        )
      );
      setSavedMsg(true);
      setTimeout(() => setSavedMsg(false), 1800);
    } catch {
      setError("Could not save to server");
    }
  }

  async function handleRemove(id) {
    setError("");
    try {
      const res = await fetch(`${apiBase}/api/spray-logs?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Delete failed");
      setLogs((prev) => prev.filter((item) => item.id !== id));
      setConfirmId(null);
    } catch {
      setError("Could not delete from server");
    }
  }

  return (
    <div className="notif-wrap">
      <button
        type="button"
        className="spray-top-btn"
        aria-label="Pesticide spray logs"
        onClick={() => setOpen((v) => !v)}
      >
        <span>Logs</span>
        {logs.length > 0 && <span className="spray-count-badge">{logs.length}</span>}
      </button>

      {open && (
        <div className="notif-popover spray-popover" role="dialog" aria-label="Pesticide Logs">
          <div className="notif-popover-head">
            <strong>Pesticide Spray Logs</strong>
            <button type="button" className="notif-close" onClick={() => setOpen(false)}>Close</button>
          </div>

          <form className="spray-mini-form" onSubmit={handleSave}>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" required />
            <button type="submit" className="spray-add-btn">Save</button>
          </form>
          {savedMsg && <div className="spray-saved-msg">Saved</div>}
          {error && <div className="spray-saved-msg" style={{ color: "#b91c1c" }}>{error}</div>}

          {logs.length === 0 ? (
            <p className="notif-empty">No saved dates yet.</p>
          ) : (
            <div className="notif-list">
              {logs.map((item) => (
                <div className="spray-pop-item" key={item.id}>
                  <div className="spray-pop-left">
                    <span className="spray-tag spray">Pesticide</span>
                    <strong>{formatShortDate(item.sprayed_date)}</strong>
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
