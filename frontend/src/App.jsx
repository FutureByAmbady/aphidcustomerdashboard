import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import StickySheet from "./StickySheet.jsx";
import SprayLogButton from "./SprayLog.jsx";
import WindHistory from "./WindHistory.jsx";
import { ImageFrame, ImageLinks } from "./ImagePreview.jsx";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || window.location.origin).replace(/\/$/, "");

function formatDate(value, timezone, withTime = true) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    ...(withTime ? { timeStyle: "short" } : {}),
    timeZone: timezone || "Asia/Kolkata",
  }).format(date);
}

function relativeTime(value) {
  if (!value) return "No detections yet";
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return "No detections yet";
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

const DIRECTION_LABELS = {
  N: "North", NE: "Northeast", E: "East", SE: "Southeast",
  S: "South", SW: "Southwest", W: "West", NW: "Northwest",
};

function normalizeTelemetryCode(value) {
  return String(value ?? "").trim().toUpperCase().replace(/[\s–—-]+/g, "_");
}

function telemetryDisplay(statusValue, directionValue) {
  const status = normalizeTelemetryCode(statusValue);
  const direction = normalizeTelemetryCode(directionValue);
  const statusAliases = {
    POWER_FAIL_HOME: { label: "Power Failure — Home Position", tone: "warning" },
    DAILY_HOME: { label: "Daily Home Position", tone: "home" },
    H: { label: "Home Position", tone: "home" },
    SUCCESS: { label: "Normal", tone: "normal" },
  };
  if (statusAliases[status] && status !== "SUCCESS") return { ...statusAliases[status], secondary: "" };
  if (DIRECTION_LABELS[direction]) {
    return { label: DIRECTION_LABELS[direction], tone: "direction", secondary: status === "SUCCESS" ? "Hourly" : "" };
  }
  if (statusAliases[status]) return { ...statusAliases[status], secondary: "" };
  if (DIRECTION_LABELS[status]) return { label: DIRECTION_LABELS[status], tone: "direction", secondary: "" };
  return { label: directionValue || statusValue || "—", tone: "neutral", secondary: "" };
}

function App() {
  const [period, setPeriod] = useState(7);
  const [data, setData] = useState(null);
  const [state, setState] = useState("loading");
  const [error, setError] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const imageRequest = useRef(0);
  const imageDates = useRef({});
  const imageBusy = useRef(false);
  const imageOffset = useRef(0);
  const [imageError, setImageError] = useState("");

  const loadDashboard = useCallback(async (signal) => {
    setState("loading");
    setError("");
    try {
      if (!API_BASE_URL) {
        throw new Error("Monitoring service is not configured. Set VITE_API_BASE_URL and rebuild the frontend.");
      }
      const response = await fetch(`${API_BASE_URL}/api/dashboard?period=${period}&include_wind_history=false&history_limit=6`, { signal });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.detail || "Unable to load monitoring data.");
      if (signal?.aborted) return;
      imageOffset.current = (payload.history_offset || 0) + (payload.recent_detections?.length || 0);
      setData(payload);
      setState("ready");
    } catch (requestError) {
      if (requestError.name === "AbortError") return;
      setState("error");
      setError(requestError.message || "Unable to load monitoring data. Please try again.");
    }
  }, [period]);

  const loadImagePage = useCallback(async (dates, reset = false) => {
    if (imageBusy.current && !reset) return;
    const requestId = ++imageRequest.current;
    imageBusy.current = true;
    setLoadingMore(true);
    setImageError("");
    try {
      const offset = reset ? 0 : imageOffset.current;
      const params = new URLSearchParams({ period: '7', offset: String(offset), limit: '4', ...dates });
      const response = await fetch(`${API_BASE_URL}/api/images?${params}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.detail || 'Unable to load image history.');
      if (requestId !== imageRequest.current) return;
      imageDates.current = dates;
      imageOffset.current = payload.offset + payload.rows.length;
      setData(current => {
        const previous = reset ? [] : current?.recent_detections || [];
        const unique = new Map([...previous, ...payload.rows].map(row => [row.id ?? row.device_id + ':' + row.captured_at, row]));
        const rows = [...unique.values()];
        return { ...current, recent_detections: rows, image_records: rows, history_has_more: payload.has_more,
          image_records_truncated: payload.has_more, image_warning: null };
      });
      setImageError('');
    } catch (requestError) { if (requestId === imageRequest.current) setImageError(requestError.message || 'Unable to load image history.'); }
    finally { if (requestId === imageRequest.current) { setLoadingMore(false); imageBusy.current = false; } }
  }, []);
  const loadMoreHistory = () => loadImagePage(imageDates.current);

  useEffect(() => {
    imageRequest.current += 1; imageBusy.current = false; imageDates.current = {}; imageOffset.current = 0;
    setLoadingMore(false); setImageError("");
    const controller = new AbortController();
    loadDashboard(controller.signal);
    // Historical captures do not need 15-second polling. Refresh on a five-minute
    // cadence only while visible; do not discard filtered/expanded history.
    const timer = setInterval(() => {
      if (document.visibilityState !== 'hidden' && !imageBusy.current &&
          imageOffset.current <= 4 && !Object.keys(imageDates.current).length) loadDashboard(controller.signal);
    }, 300000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [loadDashboard]);

  const todayLabel = useMemo(() => new Intl.DateTimeFormat("en-IN", { dateStyle: "full" }).format(new Date()), []);



  return (
    <div className="app-shell">
      <Header data={data} todayLabel={todayLabel} />
      <main className="page-content">
        {state === "loading" && !data && <div className="empty-state" role="status">Loading monitoring data… Wind history loads independently below.</div>}
        {state === "error" && (
          <div className="alert error-alert" role="alert">
            <span>{error}</span>
            <button className="text-button" onClick={() => loadDashboard()}>Try again</button>
          </div>
        )}
        {!data && <WindHistory apiBase={API_BASE_URL} timezone="Asia/Kolkata" />}
        {imageError && <div className="alert error-alert" role="alert">{imageError}</div>}
        {data && <Dashboard data={data} period={period} setPeriod={setPeriod} onLoadMore={loadMoreHistory} loadingMore={loadingMore} />}
      </main>
      <footer className="footer">Sickle Innovations Pvt Ltd · Smart Aphid Monitoring · Customer monitoring view</footer>
    </div>
  );
}

function Header({ data, todayLabel }) {
  const status = data?.health?.status;
  const statusLabel = status === "online" ? "Online" : status === "offline" ? "Offline" : null;
  return (
    <header className="topbar">
      <div className="brand-block">
        <img className="brand-logo" src="/brand/sickle-innovations-logo.png" alt="Sickle Innovations Pvt Ltd logo" />
        <div>
          <p className="eyebrow">Sickle Innovations Pvt Ltd</p>
          <h1>Smart Aphid Monitoring</h1>
        </div>
      </div>
      <div className="header-meta">
        <div className="date-label">{todayLabel}</div>
        {statusLabel && (
          <div className={`status-pill status-${status}`}>
            <span className="status-dot" />
            {statusLabel}
          </div>
        )}
        <div className="trap-label">{data?.trap_name || "AMD 001"}</div>
        <SprayLogButton deviceId={data?.device_id} apiBase={API_BASE_URL} />
        <NotificationBell />
      </div>
    </header>
  );
}

const SHEET_AREA_SQ_IN = (300.0 / 25.4) * (266.5 / 25.4);
const APHID_DENSITY_THRESHOLD = 3;

function Dashboard({ data, period, setPeriod, onLoadMore, loadingMore }) {
  const kpis = data.kpis || {};
  const activity = kpis.activity || {};
  const latest = data.latest_detection;
  const previewParam = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("preview_aphids") : null;
  const effectiveCount = previewParam !== null && Number.isFinite(Number(previewParam)) ? Number(previewParam) : (latest ? latest.insect_count : null);
  const aphidsPerSqIn = effectiveCount !== null ? effectiveCount / SHEET_AREA_SQ_IN : null;
  const highInfestation = aphidsPerSqIn !== null && aphidsPerSqIn >= APHID_DENSITY_THRESHOLD;
  return (
    <>
      <section className="intro-row">
        <div>
          <p className="eyebrow">Monitoring overview</p>
          <h2>Trap activity at a glance</h2>
          <p className="muted">Available detection records and historical wind operations.</p>
        </div>
        <div className="refresh-note">Updated {formatDate(data.generated_at, data.timezone)}</div>
      </section>

      {data.summary_truncated && <p role="status" className="muted">The summary record limit was reached. Chart and statistics cover only the returned summary records.</p>}
      {data.image_warning && <div className="alert error-alert" role="alert">{data.image_warning}</div>}
      {highInfestation && (
        <div className="infestation-alert" role="alert">
          <span className="infestation-badge">⚠ HIGH INFESTATION WARNING</span>
          <span>
            <strong>{aphidsPerSqIn.toFixed(2)} aphids/in²</strong> detected ({effectiveCount} aphids across {SHEET_AREA_SQ_IN.toFixed(0)} in² — exceeds the <strong>3 aphids/in²</strong> action threshold). Immediate field inspection and intervention recommended.
          </span>
        </div>
      )}
      <section className="kpi-grid" aria-label="Monitoring summary">
        <KpiCard
          label="Aphids detected today"
          value={effectiveCount !== null ? effectiveCount : kpis.aphids_today}
          note={aphidsPerSqIn !== null ? `${aphidsPerSqIn.toFixed(2)} aphids/in² · ${latest ? formatDate(latest.captured_at, data.timezone) : "Latest"}` : "Today’s total from processed detections"}
          icon="count"
          badge={highInfestation ? { label: "High (≥3/in²)", tone: "up" } : latest ? (latest.insect_count >= 30 ? { label: "Elevated", tone: "up" } : latest.insect_count >= 15 ? { label: "Moderate", tone: "warn" } : { label: "Low", tone: "down" }) : null}
        />
        <KpiCard
          label="Aphid activity"
          value={activity.label || "Not enough data"}
          note={activity.percentage === null ? "Not enough historical data" : `${Math.abs(activity.percentage)}% vs previous ${period === 1 ? "day" : `${period} days`}`}
          tone={activity.direction}
          icon="trend"
        />
        <KpiCard label="Last detection" value={data.image_warning ? "Unavailable" : relativeTime(latest?.captured_at)} note={latest ? formatDate(latest.captured_at, data.timezone) : "No detections yet"} icon="clock" compact />
      </section>

      <section className="panel trend-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">Detection history</p>
            <h3>Aphid activity</h3>
          </div>
          <div className="period-switcher" role="group" aria-label="Trend period">
            {[1, 7, 30].map((option) => (
              <button key={option} className={period === option ? "selected" : ""} onClick={() => setPeriod(option)}>{option === 1 ? "Last day" : `${option} days`}</button>
            ))}
          </div>
        </div>
        <ActivityChart key={period} points={data.trend || []} timezone={data.timezone} />
      </section>

      <section className="content-grid">
        <LatestDetection detection={latest} timezone={data.timezone} />
        <SystemHealth health={data.health} timezone={data.timezone} />
      </section>

      <section className="history-grid">
        <div className="history-left-stack">
          <RecentDetections unavailable={data.image_warning} rows={data.recent_detections || []} timezone={data.timezone} hasMore={data.history_has_more} onLoadMore={onLoadMore} loadingMore={loadingMore} />
          <StickySheet
            key={data.device_id}
            deviceId={data.device_id}
            apiBase={API_BASE_URL}
            timezone={data.timezone}
            latestDetectionAt={latest?.captured_at}
          />
        </div>
        <WindHistory apiBase={API_BASE_URL} timezone={data.timezone} />
      </section>
    </>
  );
}

function KpiIcon({ kind }) {
  if (kind === "count") {
    return (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="10" cy="10" r="6.5" />
        <circle cx="10" cy="10" r="2.2" />
        <path d="M10 1.8v2M10 16.2v2M1.8 10h2M16.2 10h2" />
      </svg>
    );
  }
  if (kind === "trend") {
    return (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2.5 14l5-5 3.5 3.5 6.5-6.5" />
        <path d="M13 6h4.5v4.5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="10" cy="10" r="7.2" />
      <path d="M10 6v4.3l2.8 1.7" />
    </svg>
  );
}

function KpiCard({ label, value, note, tone = "", compact = false, icon = null, badge = null }) {
  return (
    <article className={`kpi-card ${tone}`}>
      <div className="kpi-head">
        <p className="kpi-label">{label}</p>
        {icon && <span className={`kpi-icon ${tone}`}><KpiIcon kind={icon} /></span>}
      </div>
      <div className="kpi-value-row">
        <div className={`kpi-value ${compact ? "compact-value" : ""}`}>{value ?? "—"}</div>
        {badge && <span className={`kpi-badge ${badge.tone}`}>{badge.label}</span>}
      </div>
      <p className="kpi-note">{note}</p>
    </article>
  );
}

function normalizeAphidCount(value) {
  if (value == null || value === "") return 0;
  if (typeof value !== "number" && typeof value !== "string") return 0;
  const count = Number(value);
  return Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : 0;
}

const APHID_COUNT_THRESHOLD = 15;

function calculateAphidYAxis(maxCount) {
  const targetStep = Math.max(1, maxCount / 6);
  const magnitude = 10 ** Math.floor(Math.log10(targetStep));
  const normalizedStep = targetStep / magnitude;
  const stepFactor = normalizedStep <= 1 ? 1 : normalizedStep <= 2 ? 2 : normalizedStep <= 5 ? 5 : 10;
  const tickInterval = Math.max(1, stepFactor * magnitude);
  const maximum = Math.max(tickInterval, Math.ceil(maxCount / tickInterval) * tickInterval);
  const tickCount = Math.round(maximum / tickInterval);
  return {
    maximum,
    tickInterval,
    ticks: Array.from({ length: tickCount + 1 }, (_, index) => index * tickInterval),
  };
}

function createSmoothPath(points) {
  if (!points.length) return "";
  if (points.length === 1) return `M ${points[0].x},${points[0].y}`;

  const slopes = points.slice(1).map((point, index) =>
    (point.y - points[index].y) / (point.x - points[index].x));
  const tangents = Array(points.length);
  tangents[0] = slopes[0];
  tangents[tangents.length - 1] = slopes[slopes.length - 1];
  for (let index = 1; index < points.length - 1; index += 1) {
    const previousSlope = slopes[index - 1];
    const nextSlope = slopes[index];
    tangents[index] = previousSlope * nextSlope <= 0
      ? 0
      : (2 * previousSlope * nextSlope) / (previousSlope + nextSlope);
  }

  for (let index = 0; index < slopes.length; index += 1) {
    const slope = slopes[index];
    if (slope === 0) {
      tangents[index] = 0;
      tangents[index + 1] = 0;
      continue;
    }
    const alpha = tangents[index] / slope;
    const beta = tangents[index + 1] / slope;
    const magnitude = alpha ** 2 + beta ** 2;
    if (magnitude > 9) {
      const factor = 3 / Math.sqrt(magnitude);
      tangents[index] = factor * alpha * slope;
      tangents[index + 1] = factor * beta * slope;
    }
  }

  return points.slice(1).reduce((path, point, index) => {
    const previous = points[index];
    const width = point.x - previous.x;
    return `${path} C ${previous.x + width / 3},${previous.y + tangents[index] * width / 3} ${point.x - width / 3},${point.y - tangents[index + 1] * width / 3} ${point.x},${point.y}`;
  }, `M ${points[0].x},${points[0].y}`);
}

export function ActivityChart({ points, timezone }) {
  const chartPoints = (Array.isArray(points) ? points : []).map((point, index) => ({
    date: typeof point?.date === "string" ? point.date : "",
    count: normalizeAphidCount(point?.count),
    key: `${point?.date || "point"}-${index}`,
  }));
  const [activePointIndex, setActivePointIndex] = useState(null);
  if (!chartPoints.length) return <EmptyState message="No detection data available yet." />;
  const width = 1180;
  const padding = { top: 24, right: 24, bottom: 52, left: 52 };
  const maxCount = Math.max(...chartPoints.map((point) => point.count));
  const yAxis = calculateAphidYAxis(maxCount);
  const height = 230;
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const maxLabelCount = Math.max(2, Math.floor(plotWidth / 64));
  const labelStride = Math.max(1, Math.ceil(chartPoints.length / maxLabelCount));
  const coordinates = chartPoints.map((point, index) => ({
    x: chartPoints.length === 1 ? padding.left + plotWidth / 2 : padding.left + (index / (chartPoints.length - 1)) * plotWidth,
    y: padding.top + plotHeight - (point.count / yAxis.maximum) * plotHeight,
    ...point,
  }));
  const line = createSmoothPath(coordinates);
  const baselineY = padding.top + plotHeight;
  const areaPath = `${line} L ${coordinates[coordinates.length - 1].x},${baselineY} L ${coordinates[0].x},${baselineY} Z`;
  const maxPointY = padding.top + plotHeight - (maxCount / yAxis.maximum) * plotHeight;
  const areaGradientStops = maxCount > APHID_COUNT_THRESHOLD
    ? [
      { count: maxCount, color: "#b31e36" },
      { count: APHID_COUNT_THRESHOLD, color: "#14803c" },
      { count: 0, color: "#14803c" },
    ].map(({ count, color }) => ({
      offset: `${((maxCount - count) / maxCount) * 100}%`,
      color,
    }))
    : [];
  const areaFill = areaGradientStops.length ? "url(#aphid-count-area-gradient)" : "#14803c";
  const activePoint = coordinates[activePointIndex];
  const tooltipX = activePoint ? Math.min(Math.max(activePoint.x, padding.left + 90), width - padding.right - 90) : 0;
  const tooltipY = activePoint
    ? activePoint.y - 74 < padding.top
      ? activePoint.y + 18
      : activePoint.y - 74
    : 0;
  const formatCount = (count) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(count);
  const formatPointDate = (date) => formatDate(`${date}T12:00:00Z`, timezone, false);
  return (
    <div className="chart-wrap">
      <svg className="activity-chart" viewBox={`0 0 ${width} ${height}`} role="group" aria-label="Aphid activity by day">
        {areaGradientStops.length > 0 && (
          <defs>
            <linearGradient
              id="aphid-count-area-gradient"
              gradientUnits="userSpaceOnUse"
              x1="0"
              x2="0"
              y1={maxPointY}
              y2={baselineY}
            >
              {areaGradientStops.map((stop) => (
                <stop key={stop.offset} offset={stop.offset} stopColor={stop.color} />
              ))}
            </linearGradient>
          </defs>
        )}
        {yAxis.ticks.map((tick) => {
          const y = padding.top + plotHeight - (tick / yAxis.maximum) * plotHeight;
          return (
            <g key={tick}>
              <line x1={padding.left} x2={width - padding.right} y1={y} y2={y} className="grid-line" />
              <text x={padding.left - 10} y={y + 4} textAnchor="end" className="axis-label y-axis-label">{formatCount(tick)}</text>
            </g>
          );
        })}
        <path d={areaPath} className="chart-area" fill={areaFill} />
        <path
          d={line}
          pathLength={chartPoints.length > 1 ? 1 : undefined}
          className={`chart-line${chartPoints.length > 1 ? " animated" : ""}`}
        />
        {coordinates.map((point, index) => (
          <g
            key={point.key}
            className={`chart-point-group${activePointIndex === index ? " active" : ""}`}
            data-index={index}
            tabIndex={0}
            role="img"
            aria-label={`${formatCount(point.count)} ${point.count === 1 ? "aphid" : "aphids"}, ${formatPointDate(point.date)}, daily total`}
            onMouseEnter={() => setActivePointIndex(index)}
            onMouseLeave={() => setActivePointIndex(null)}
            onFocus={() => setActivePointIndex(index)}
            onBlur={() => setActivePointIndex(null)}
          >
            <circle cx={point.x} cy={point.y} r="12" className="chart-point-hit-area" />
            {point.count > APHID_COUNT_THRESHOLD && (
              <circle
                cx={point.x}
                cy={point.y}
                r={activePointIndex === index ? 10 : 8}
                className="chart-point-warning-ring"
              />
            )}
            <circle cx={point.x} cy={point.y} r={activePointIndex === index ? 7 : 5} className="chart-point" />
            {(index % labelStride === 0 || index === coordinates.length - 1) && (
              <text x={point.x} y={height - 20} textAnchor="middle" className="axis-label">
                {formatPointDate(point.date)}
              </text>
            )}
          </g>
        ))}
        {activePoint && (
          <g
            className="chart-tooltip"
            role="tooltip"
            transform={`translate(${tooltipX},${tooltipY})`}
            pointerEvents="none"
          >
            <rect x="-88" y="0" width="176" height="56" rx="8" className="chart-tooltip-panel" />
            <text x="0" y="23" textAnchor="middle" className="chart-tooltip-count">
              {formatCount(activePoint.count)} {activePoint.count === 1 ? "aphid" : "aphids"}
            </text>
            <text x="0" y="43" textAnchor="middle" className="chart-tooltip-date">
              {formatPointDate(activePoint.date)} · Daily total
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}

function LatestDetection({ detection, timezone }) {
  const confidenceNum = detection?.average_confidence == null
    ? null
    : Math.max(0, Math.min(100, Math.round(Number(detection.average_confidence) * 100)));
  const confidencePct = confidenceNum == null ? null : `${confidenceNum}%`;
  return (
    <section className="panel latest-panel">
      <div className="panel-heading">
        <div><p className="eyebrow">Most recent record</p><h3>Latest detection</h3></div>
        {detection?.captured_at && <span className="latest-age-pill">{relativeTime(detection.captured_at)}</span>}
      </div>
      {!detection ? <EmptyState message="No detections recorded yet." /> : (
        <div className="latest-content">
          {detection.result_image_url ? (
            <a className="latest-image-link" href={detection.result_image_url} target="_blank" rel="noreferrer" title="Open full result image">
              <ImageFrame detection={detection} large />
            </a>
          ) : (
            <ImageFrame detection={detection} large />
          )}
          <div className="latest-details">
            <div className="count-display">
              <strong>{detection.insect_count}</strong>
              <span>{detection.insect_count === 1 ? "aphid detected" : "aphids detected"}</span>
            </div>
            <div className="latest-meta-list">
              <div className="latest-meta-row">
                <span>Captured (IST)</span>
                <strong>{formatDate(detection.captured_at, timezone)}</strong>
              </div>
              {confidencePct && (
                <div className="latest-meta-row">
                  <span>Avg confidence</span>
                  <div className="meter-value">
                    <span className="micro-bar" aria-hidden="true">
                      <span className="micro-bar-fill" style={{ width: `${confidenceNum}%` }} />
                    </span>
                    <strong>{confidencePct}</strong>
                  </div>
                </div>
              )}
            </div>
            <ImageLinks detection={detection} />
          </div>
        </div>
      )}
    </section>
  );
}

function WindCompass({ angle, direction }) {
  const DIRECTION_DEGREES = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };
  const numeric = angle !== null && angle !== undefined && angle !== "" && Number.isFinite(Number(angle))
    ? Number(angle)
    : DIRECTION_DEGREES[normalizeTelemetryCode(direction)];
  if (!Number.isFinite(numeric)) return null;
  return (
    <div className="wind-compass" title={`Wind heading ${numeric}°`} aria-label={`Wind compass ${numeric} degrees`}>
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="24" cy="24" r="20" fill="none" stroke="#d5e5d7" strokeWidth="1.2" />
        <line x1="24" y1="4" x2="24" y2="6.5" stroke="#8da294" strokeWidth="1" />
        <line x1="24" y1="41.5" x2="24" y2="44" stroke="#8da294" strokeWidth="1" />
        <line x1="4" y1="24" x2="6.5" y2="24" stroke="#8da294" strokeWidth="1" />
        <line x1="41.5" y1="24" x2="44" y2="24" stroke="#8da294" strokeWidth="1" />
        <text x="24" y="10.5" textAnchor="middle" fontSize="5.4" fontWeight="800" fill="#226a48">N</text>
        <text x="39.5" y="25.8" textAnchor="middle" fontSize="5" fontWeight="700" fill="#7c8f83">E</text>
        <text x="24" y="40.5" textAnchor="middle" fontSize="5" fontWeight="700" fill="#7c8f83">S</text>
        <text x="8.5" y="25.8" textAnchor="middle" fontSize="5" fontWeight="700" fill="#7c8f83">W</text>
        <g className="wind-compass-needle" style={{ transform: `rotate(${numeric}deg)` }}>
          <polygon points="24,10 27,24 24,21.5 21,24" fill="#c8372d" />
          <polygon points="24,38 26.4,24 24,26.5 21.6,24" fill="#b7cabd" />
          <circle cx="24" cy="24" r="2.1" fill="#991b1b" />
        </g>
      </svg>
    </div>
  );
}

function BatteryIndicator({ percent }) {
  const pct = Math.max(0, Math.min(100, Number(percent)));
  const tone = pct >= 50 ? "good" : pct >= 20 ? "warn" : "low";
  return (
    <div className="meter-value">
      <span className="micro-bar" aria-hidden="true">
        <span className={`micro-bar-fill ${tone}`} style={{ width: `${pct}%` }} />
      </span>
      <strong>{percent}%</strong>
    </div>
  );
}

function SystemHealth({ health, timezone }) {
  const fields = health?.fields || {};
  const direction = DIRECTION_LABELS[normalizeTelemetryCode(fields.wind_direction)] || fields.wind_direction;
  const entries = [
    ["Battery", fields.battery_percent == null ? null : <BatteryIndicator percent={fields.battery_percent} />],
    ["Voltage", fields.battery_voltage == null ? null : `${fields.battery_voltage} V`],
    ["Wind direction", direction],
    ["Wind angle", fields.wind_angle == null ? null : `${fields.wind_angle}°`],
  ].filter(([label, value]) => label && value != null && value !== "");
  return (
    <section className="panel health-panel">
      <div className="panel-heading">
        <div><p className="eyebrow">Device telemetry</p><h3>System health</h3></div>
        <WindCompass angle={fields.wind_angle} direction={fields.wind_direction} />
      </div>
      <div className="health-list">
        <HealthRow label="Last operation (IST)" value={formatDate(health?.last_operation, timezone)} />
        {health?.available ? entries.map(([label, value]) => <HealthRow key={label} label={label} value={value} />) : <EmptyState message="Historical telemetry unavailable." />}
      </div>
    </section>
  );
}

function HealthRow({ label, value }) { return <div className="health-row"><span>{label}</span><strong>{value}</strong></div>; }

function RecentDetections({ unavailable, rows, timezone, hasMore, onLoadMore, loadingMore }) {
  return (
    <section className="panel recent-panel">
      <div className="panel-heading"><div><p className="eyebrow">History</p><h3>Image History</h3></div></div>
      {unavailable ? <EmptyState message="Image history unavailable. See the data-source notice above." /> : !rows.length ? <EmptyState message="No detections recorded yet." /> : (
        <>
          <div className="recent-list">
            {rows.map((row, index) => (
              <div className="recent-row" key={`${row.captured_at}-${index}`}>
                <ImageFrame detection={row} />
                <div className="recent-time"><strong>{formatDate(row.captured_at, timezone)}</strong><span>{relativeTime(row.captured_at)}</span></div>
                <div className="recent-count"><strong>{row.insect_count}</strong><span>{row.insect_count === 1 ? "aphid" : "aphids"}</span></div>

                <ImageLinks detection={row} compact />
              </div>
            ))}
          </div>
          {hasMore && <div className="history-more"><button className="secondary-button" onClick={onLoadMore} disabled={loadingMore}>{loadingMore ? "Loading…" : "Read more"}</button></div>}
        </>
      )}
    </section>
  );
}

function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [seenKey, setSeenKey] = useState(() => {
    try { return localStorage.getItem("aphid_seen_notification") || ""; } catch { return ""; }
  });

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_BASE_URL}/api/notifications`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("no api"))))
      .catch(() => fetch("/notifications.json", { signal: controller.signal }).then((r) => (r.ok ? r.json() : [])))
      .then((payload) => {
        const list = Array.isArray(payload) ? payload : Array.isArray(payload?.notifications) ? payload.notifications : [];
        if (!controller.signal.aborted) {
          const cutoff = Date.now() - 48 * 60 * 60 * 1000;
          setItems(list.filter((n) => {
            const ts = n?.created_at ? Date.parse(n.created_at) : NaN;
            return Number.isNaN(ts) || ts >= cutoff;
          }));
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const latestKey = items[0] ? `${items[0].id || ""}|${items[0].created_at || ""}|${items[0].message || ""}` : "";
  const hasUnread = Boolean(latestKey && latestKey !== seenKey);

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && latestKey) {
      setSeenKey(latestKey);
      try { localStorage.setItem("aphid_seen_notification", latestKey); } catch {}
    }
  }

  return (
    <div className="notif-wrap">
      <button type="button" className="notif-button" aria-label="Notifications" onClick={toggle}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {hasUnread && <span className="notif-dot" aria-label="Unread notification" />}
      </button>
      {open && (
        <div className="notif-popover" role="dialog" aria-label="Notifications">
          <div className="notif-popover-head">
            <strong>Notifications</strong>
            <button type="button" className="text-button" onClick={() => setOpen(false)}>Close</button>
          </div>
          {!items.length ? (
            <p className="notif-empty">No notifications.</p>
          ) : (
            <div className="notif-list">
              {items.map((item, idx) => (
                <div className="notif-item" key={item.id || idx}>
                  {item.title && <strong>{item.title}</strong>}
                  <p>{item.message}</p>
                  {item.created_at && <span>{formatDate(item.created_at, "Asia/Kolkata")}</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function EmptyState({ message }) { return <div className="empty-state">{message}</div>; }
function LoadingScreen({ todayLabel }) { return <div className="app-shell"><header className="topbar"><div className="brand-block"><img className="brand-logo" src="/brand/sickle-innovations-logo.png" alt="Sickle Innovations Pvt Ltd logo" /><div><p className="eyebrow">Sickle Innovations Pvt Ltd</p><h1>Smart Aphid Monitoring</h1></div></div><div className="header-meta"><div className="date-label">{todayLabel}</div><div className="status-pill status-unknown"><span className="status-dot" />Loading</div><div className="trap-label">AMD 001</div></div></header><main className="page-content"><div className="skeleton skeleton-intro" /><div className="kpi-grid">{[1, 2, 3, 4].map((item) => <div className="skeleton skeleton-card" key={item} />)}</div><div className="skeleton skeleton-chart" /><div className="skeleton skeleton-chart" /></main></div>; }

export default App;
