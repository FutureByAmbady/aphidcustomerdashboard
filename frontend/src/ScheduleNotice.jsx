import { useState } from "react";

function FogWeatherIcon() {
  return (
    <svg
      className="schedule-notice-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5.5 14.5h13a3.5 3.5 0 0 0 .4-6.98 5 5 0 0 0-9.62-1.45A3.75 3.75 0 0 0 5.5 14.5Z" />
      <line x1="4" y1="18" x2="17" y2="18" />
      <line x1="7" y1="21" x2="20" y2="21" />
    </svg>
  );
}

export default function ScheduleNotice() {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  return (
    <section
      className="schedule-notice"
      role="region"
      aria-label="Capture Schedule Updated"
    >
      <div className="schedule-notice-badge" aria-hidden="true">
        <FogWeatherIcon />
      </div>

      <div className="schedule-notice-body">
        <div className="schedule-notice-header">
          <div className="schedule-notice-title-row">
            <h3 className="schedule-notice-title">Capture Schedule Updated</h3>
            <span className="schedule-notice-date">5 December 2026</span>
          </div>
        </div>

        <p className="schedule-notice-message">
          Due to morning fog conditions affecting image quality, the daily image
          capture schedule has been shifted from 2:00 AM to after 12:00 PM. This
          change helps improve image clarity and insect detection accuracy.
        </p>

        <div className="schedule-notice-schedules" aria-label="Schedule change details">
          <div className="schedule-chip previous">
            <span className="schedule-chip-label">Previous schedule</span>
            <strong>2:00 AM</strong>
          </div>
          <span className="schedule-arrow" aria-hidden="true">→</span>
          <div className="schedule-chip updated">
            <span className="schedule-chip-label">Updated schedule</span>
            <strong>After 12:00 PM</strong>
          </div>
        </div>
      </div>

      <button
        type="button"
        className="schedule-notice-dismiss"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss capture schedule notification"
        title="Dismiss notification"
      >
        <svg
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <line x1="5" y1="5" x2="15" y2="15" />
          <line x1="15" y1="5" x2="5" y2="15" />
        </svg>
      </button>
    </section>
  );
}
