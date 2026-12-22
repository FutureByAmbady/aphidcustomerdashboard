import { useEffect, useState } from "react";

const display = value => value == null || value === '' ? '—' : value;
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

const COMPASS_DIRS = [
  { dir: "N", angle: 0 },
  { dir: "NE", angle: 45 },
  { dir: "E", angle: 90 },
  { dir: "SE", angle: 135 },
  { dir: "S", angle: 180 },
  { dir: "SW", angle: 225 },
  { dir: "W", angle: 270 },
  { dir: "NW", angle: 315 },
];

function polarPoint(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function wedgePath(cx, cy, r, centerDeg, halfSpan = 18) {
  const [x1, y1] = polarPoint(cx, cy, r, centerDeg - halfSpan);
  const [x2, y2] = polarPoint(cx, cy, r, centerDeg + halfSpan);
  return `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
}

function petalColor(ratio) {
  if (ratio > 0.7) return { fill: "#c85a48", stroke: "#9e3d2e" };
  if (ratio > 0.35) return { fill: "#d4963e", stroke: "#a87022" };
  return { fill: "#6fb392", stroke: "#3b7d5d" };
}

function WindHourlyGraph({ hourlyPoints }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  if (hourlyPoints.length < 2) return null;

  const width = 460;
  const height = 112;
  const pad = { top: 12, right: 14, bottom: 20, left: 30 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const coords = hourlyPoints.map((pt, i) => ({
    ...pt,
    x: pad.left + (i / (hourlyPoints.length - 1)) * plotW,
    y: pad.top + ((360 - Math.max(0, Math.min(360, pt.angle))) / 360) * plotH,
  }));

  const linePath = coords.map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)},${(pad.top + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)},${(pad.top + plotH).toFixed(1)} Z`;
  const active = hoverIdx === null ? null : coords[hoverIdx];

  return (
    <div className="wind-hourly-strip" aria-label="Hourly wind direction graph">
      <div className="wind-hourly-head">
        <span className="wind-hourly-title">Hourly wind graph</span>
        <span className="wind-hourly-hover">
          {active ? `${active.time}: ${active.dir} (${active.angle}°)` : `${coords[0].time} → ${coords[coords.length - 1].time}`}
        </span>
      </div>
      <svg className="wind-hourly-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Hourly wind angle graph">
        <defs>
          <linearGradient id="windHourlyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#226a48" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#226a48" stopOpacity="0.01" />
          </linearGradient>
        </defs>
        {[[360, "N"], [270, "W"], [180, "S"], [90, "E"], [0, "N"]].map(([ang, lbl]) => {
          const y = pad.top + ((360 - ang) / 360) * plotH;
          return (
            <g key={ang}>
              <line x1={pad.left} y1={y} x2={width - pad.right} y2={y} stroke="#e3ece5" strokeDasharray="3 3" />
              <text x={pad.left - 6} y={y + 3} textAnchor="end" className="wind-hourly-axis">{lbl}</text>
            </g>
          );
        })}
        <path d={areaPath} fill="url(#windHourlyGrad)" />
        <path d={linePath} fill="none" stroke="#226a48" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {coords.map((pt, idx) => (
          <g key={`${pt.time}-${idx}`} onMouseEnter={() => setHoverIdx(idx)} onMouseLeave={() => setHoverIdx(null)} style={{ cursor: "pointer" }}>
            <circle cx={pt.x} cy={pt.y} r="9" fill="transparent" />
            <circle cx={pt.x} cy={pt.y} r={hoverIdx === idx ? 4.5 : 3} fill={hoverIdx === idx ? "#17583a" : "#ffffff"} stroke="#226a48" strokeWidth="1.8" />
          </g>
        ))}
        <text x={pad.left} y={height - 5} textAnchor="start" className="wind-hourly-axis">{coords[0].time}</text>
        <text x={width - pad.right} y={height - 5} textAnchor="end" className="wind-hourly-axis">{coords[coords.length - 1].time}</text>
      </svg>
    </div>
  );
}

function WindVariationChart({ apiBase, rows }) {
  const [activeDir, setActiveDir] = useState(null);
  const [windPeriod, setWindPeriod] = useState(7);
  const [allRows, setAllRows] = useState(null);

  const hasAngle = rows.some((row) => row.wind_angle != null);
  useEffect(() => {
    if (!hasAngle) return;
    const controller = new AbortController();
    (async () => {
      const collected = [];
      const cutoff30d = Date.now() - 30 * 86400000;
      for (let page = 0; page < 20; page += 1) {
        if (controller.signal.aborted) return;
        const params = new URLSearchParams({ offset: String(page * 25), limit: "25", customer_view: "true" });
        try {
          const res = await fetch(apiBase + "/api/wind?" + params, { signal: controller.signal });
          if (!res.ok) break;
          const payload = await res.json();
          if (!Array.isArray(payload?.rows) || !payload.rows.length) break;
          collected.push(...payload.rows);
          const lastTs = Date.parse(payload.rows[payload.rows.length - 1]?.created_at || "");
          if (!payload.has_more || (Number.isFinite(lastTs) && lastTs < cutoff30d)) break;
        } catch {
          break;
        }
      }
      if (!controller.signal.aborted && collected.length) {
        setAllRows(collected);
      }
    })();
    return () => controller.abort();
  }, [apiBase, hasAngle]);

  const cutoffMs = Date.now() - windPeriod * 86400000;
  const valid = (allRows || rows).filter((row) => {
    if (row.wind_angle == null) return false;
    const dir = String(row.wind_direction || "").trim().toUpperCase();
    if (dir === "HOME" || dir === "H") return false;
    if (!row.recorded_at) return true;
    const t = Date.parse(row.recorded_at);
    return Number.isFinite(t) && t >= cutoffMs;
  });
  if (!hasAngle) return null;

  const counts = Object.fromEntries(COMPASS_DIRS.map((d) => [d.dir, 0]));
  for (const row of valid) {
    const rawDir = String(row.wind_direction || "").trim().toUpperCase();
    if (rawDir in counts) {
      counts[rawDir] += 1;
    } else {
      const idx = Math.round(((Number(row.wind_angle) % 360) + 360) % 360 / 45) % 8;
      counts[COMPASS_DIRS[idx].dir] += 1;
    }
  }

  const total = valid.length;
  const maxCount = Math.max(1, ...Object.values(counts));
  const dominant = [...COMPASS_DIRS].sort((a, b) => counts[b.dir] - counts[a.dir])[0];
  const latest = valid[0] || rows.find((r) => r.wind_angle != null);
  const latestAngle = latest ? Number(latest.wind_angle) : 0;
  const focusDir = activeDir || dominant.dir;
  const focusCount = counts[focusDir] || 0;
  const focusPct = total > 0 ? Math.round((focusCount / total) * 100) : 0;
  const focusAngle = COMPASS_DIRS.find((d) => d.dir === focusDir)?.angle ?? 0;
  const periodTag = windPeriod === 1 ? "24H" : `${windPeriod}D`;
  const hourlyPoints = [...valid]
    .filter((r) => r.recorded_at)
    .slice(0, 12)
    .reverse()
    .map((r) => ({
      time: new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(r.recorded_at)),
      dir: String(r.wind_direction || "—").trim().toUpperCase(),
      angle: Number(r.wind_angle),
    }));

  const cx = 96;
  const cy = 96;
  const maxR = 66;
  const [lx, ly] = polarPoint(cx, cy, maxR + 4, latestAngle);

  return (
    <div className="wind-rose-card" aria-label="Wind rose summary">
      <svg className="wind-rose-svg" viewBox="0 0 192 192" role="img" aria-label="8-direction wind rose">
        <defs>
          <radialGradient id="rosePetalGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#35a36c" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#17583a" stopOpacity="0.88" />
          </radialGradient>
        </defs>
        {[0.33, 0.66, 1].map((scale) => (
          <circle key={scale} cx={cx} cy={cy} r={maxR * scale} fill="none" stroke="#dce7de" strokeDasharray={scale < 1 ? "2 3" : undefined} />
        ))}
        {COMPASS_DIRS.map(({ dir, angle }) => {
          const [tx, ty] = polarPoint(cx, cy, maxR + 15, angle);
          const [ex, ey] = polarPoint(cx, cy, maxR, angle);
          const count = counts[dir];
          const ratio = count > 0 ? count / maxCount : 0;
          const scale = count > 0 ? Math.max(0.22, ratio) : 0;
          const isFocus = focusDir === dir;
          const colors = petalColor(ratio);
          return (
            <g
              key={dir}
              onMouseEnter={() => setActiveDir(dir)}
              onMouseLeave={() => setActiveDir(null)}
              style={{ cursor: "pointer" }}
            >
              <line x1={cx} y1={cy} x2={ex} y2={ey} stroke="#e3ece5" strokeWidth="1" />
              <path
                d={wedgePath(cx, cy, maxR, angle)}
                fill={colors.fill}
                stroke={colors.stroke}
                strokeWidth={isFocus ? "1.6" : "1"}
                className="wind-rose-petal"
                style={{
                  transformOrigin: `${cx}px ${cy}px`,
                  transform: `scale(${scale.toFixed(3)})`,
                  opacity: count > 0 ? (isFocus ? 0.95 : 0.78) : 0,
                }}
              />
              <text
                x={tx}
                y={ty + 3.5}
                textAnchor="middle"
                className={`wind-rose-label${isFocus ? " active" : ""}`}
              >
                {dir}
              </text>
            </g>
          );
        })}
        <circle cx={lx} cy={ly} r="4" fill="#c8675a" stroke="#ffffff" strokeWidth="1.5" />
        <circle cx={cx} cy={cy} r="4" fill="#ffffff" stroke="#226a48" strokeWidth="2" />
      </svg>
      <div className="wind-rose-info">
        <div className="wind-period-pills" role="group" aria-label="Wind rose period">
          {[[1, "Last day"], [7, "7 days"], [30, "30 days"]].map(([days, label]) => (
            <button
              key={days}
              type="button"
              className={`wind-period-pill${windPeriod === days ? " active" : ""}`}
              onClick={() => setWindPeriod(days)}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="wind-rose-kicker">{activeDir ? `Selected direction (${periodTag})` : `Dominant wind (${periodTag})`}</span>
        <strong className="wind-rose-main" key={`${periodTag}-${focusDir}`}>{total > 0 ? `${focusDir} · ${focusAngle}°` : "No readings"}</strong>
        {total === 0 && <span className="wind-rose-stat">{`No wind readings in the last ${periodTag.toLowerCase()}`}</span>}
        {latest && <span className="wind-rose-latest"><i className="wind-rose-dot" />Latest: {latest.wind_direction || "—"} ({latestAngle}°)</span>}
      </div>
      <WindHourlyGraph hourlyPoints={hourlyPoints} />
    </div>
  );
}

export default function WindHistory({ apiBase, timezone = 'Asia/Kolkata' }) {
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState({ rows: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const limit = 3;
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
      <WindVariationChart apiBase={apiBase} rows={data.rows} />
      <div className="wind-table-wrap"><table className="wind-table wind-operation-table">
        <thead><tr><th>Date / time</th><th>Wind</th><th>Battery</th></tr></thead>
        <tbody>{data.rows.map((row, index) => <tr key={`${row.source || "wind_data"}:${row.device_id}:${row.id ?? index}`}>
          <td><strong>{row.recorded_at ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: timezone }).format(new Date(row.recorded_at)) : '—'}</strong><span className="table-muted" title={row.source === "wind_operation_logs" ? "Operation log; not a confirmed wind measurement" : "Primary wind measurement"}>{row.source_label || "Wind Data"}{row.priority_unverified ? " (provisional)" : ""}</span></td>
          <td>{row.source === "wind_operation_logs" ? "Operation: " : ""}{display(row.wind_direction)}<span className="table-muted">{row.wind_angle == null ? '—' : row.wind_angle + '°'}</span></td>
          <td>{row.battery_percent == null ? '—' : row.battery_percent + '%'}<span className="table-muted">{row.battery_voltage == null ? '—' : row.battery_voltage + ' V'}</span></td>
        </tr>)}</tbody>
      </table></div>
    </>)}
    {(data.has_more || loading) && <div className="history-more wind-pagination"><button className="secondary-button" disabled={loading || !!error} onClick={() => setOffset(value => value + limit)}>{loading ? 'Loading wind readings…' : 'Read more'}</button></div>}

  </section>;
}
