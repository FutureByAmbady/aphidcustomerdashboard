import { useEffect, useState } from "react";

const display = value => value == null || value === '' ? '—' : value;
function outcomeTone(value) {
  const status = String(value || '').toUpperCase();
  if (/FAIL|ERROR|TIMEOUT|ABORT|STALL|SENSOR_NO_DATA/.test(status)) return 'failure';
  if (/SUCCESS|COMPLETE|OK/.test(status)) return 'normal';
  return 'neutral';
}
function compareIdDescending(left, right) {
  const leftNumber = Number(left), rightNumber = Number(right);
  if (Number.isFinite(leftNumber) && Number.isFinite(rightNumber)) return rightNumber - leftNumber;
  return String(right ?? '').localeCompare(String(left ?? ''));
}
function eventValue(value, uppercase = false) {
  if (value === null || value === undefined || value === '') return null;
  const text = String(value).trim();
  if (!text) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : uppercase ? text.toUpperCase() : text;
}
function eventKey(row) {
  return JSON.stringify([
    Date.parse(row.recorded_at),
    row.device_id,
    eventValue(row.wind_direction, true),
    eventValue(row.wind_angle),
    eventValue(row.battery_percent),
    eventValue(row.battery_voltage),
  ]);
}
function mergeWindRows(current, incoming) {
  const unique = new Map([...current, ...incoming].map(row =>
    [`${row.source || "wind_data"}:${row.device_id}:${row.id ?? row.recorded_at}`, row]));
  const rows = [...unique.values()];
  const operationKeys = new Set(
    rows.filter(row => row.source === 'wind_operation_logs').map(eventKey)
  );
  return rows
    .filter(row => row.source !== 'wind_data' || !operationKeys.has(eventKey(row)))
    .sort((left, right) =>
      Date.parse(right.recorded_at) - Date.parse(left.recorded_at) ||
      (left.source === right.source ? 0 : (left.source || "wind_data") === "wind_data" ? -1 : 1) ||
      String(left.device_id).localeCompare(String(right.device_id)) ||
      compareIdDescending(left.id, right.id));
}

export default function WindHistory({ apiBase, timezone = 'Asia/Kolkata' }) {
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState({ rows: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const limit = 5;
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    const params = new URLSearchParams({ offset: String(offset), limit: String(limit), customer_view: 'true' });
    fetch(apiBase + '/api/wind?' + params, { signal: controller.signal })
      .then(async response => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.detail || 'Unable to load wind operation logs.');
        if (controller.signal.aborted) return;
        setData(current => ({
          ...payload,
          rows: mergeWindRows(offset === 0 ? [] : current.rows, payload.rows),
        }));
      })
      .catch(error => { if (error.name !== 'AbortError' && !controller.signal.aborted) setError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [apiBase, offset, retry]);
  // Refresh only the small first page, not the expanded history or hidden tabs.
  useEffect(() => {
    if (offset !== 0) return;
    const timer = setInterval(() => {
      if (document.visibilityState !== 'hidden') setRetry(value => value + 1);
    }, 300000);
    return () => clearInterval(timer);
  }, [offset]);
  return <section className="panel wind-history-panel" aria-label="Wind operation history">
    <div className="panel-heading"><h3>Wind history</h3></div>
    {error && <div className="alert error-alert" role="alert">{error}<button className="text-button" onClick={() => setRetry(value => value + 1)}>Retry wind history</button></div>}
    {data.warning && <p role="status">{data.warning}</p>}
    {loading && offset === 0 ? <div className="empty-state" role="status">Loading wind operations…</div> : (!data.rows.length ? (!error && <div className="empty-state">No wind readings available.</div>) : <>
      <div className="wind-table-wrap"><table className="wind-table wind-operation-table">
        <thead><tr><th>Date / time</th><th>Wind</th><th>Battery</th><th>Outcome</th></tr></thead>
        <tbody>{data.rows.map((row, index) => <tr key={`${row.source || "wind_data"}:${row.device_id}:${row.id ?? index}`}>
          <td><strong>{row.recorded_at ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: timezone }).format(new Date(row.recorded_at)) : '—'}</strong><span className="table-muted" title={row.source === "wind_operation_logs" ? "Operation log; not a confirmed wind measurement" : "Primary wind measurement"}>{row.source_label || "Wind Data"}{row.priority_unverified ? " (provisional)" : ""}</span></td>
          <td>{row.source === "wind_operation_logs" ? "Operation: " : ""}{display(row.wind_direction)}<span className="table-muted">{row.wind_angle == null ? '—' : row.wind_angle + '°'}</span></td>
          <td>{row.battery_percent == null ? '—' : row.battery_percent + '%'}<span className="table-muted">{row.battery_voltage == null ? '—' : row.battery_voltage + ' V'}</span></td>
          <td><span className={'telemetry-label telemetry-' + outcomeTone(row.status)}>{display(row.status)}</span></td>
        </tr>)}</tbody>
      </table></div>
    </>)}
    {(data.has_more || loading) && <div className="history-more wind-pagination"><button className="secondary-button" disabled={loading || !!error} onClick={() => setOffset(value => value + limit)}>{loading ? 'Loading wind readings…' : 'Read more'}</button></div>}

  </section>;
}
