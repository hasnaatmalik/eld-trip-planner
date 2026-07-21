/**
 * components/LogSheetList.jsx
 * Renders one LogSheet per day with tab navigation for multi-day trips.
 * Shows skeleton loaders while waiting for data.
 * Multi-shift days get a ⚑ badge on the tab to explain >11 hr daily driving totals.
 */
import { useState } from "react";
import LogSheet from "./LogSheet";

export default function LogSheetList({ loading, logs, shiftSummaries }) {
  const [activeDay, setActiveDay] = useState(0);

  if (loading) {
    return (
      <div className="log-sheets-area">
        <div className="skeleton skeleton--logsheet" />
        <div className="skeleton skeleton--logsheet" style={{ opacity: 0.5 }} />
      </div>
    );
  }

  if (!logs || logs.length === 0) return null;

  return (
    <>
      {logs.length > 1 && (
        <div className="tabs" role="tablist">
          {logs.map((day, i) => (
            <button
              key={day.date}
              id={`tab-day-${i + 1}`}
              role="tab"
              aria-selected={activeDay === i}
              className={`tab ${activeDay === i ? "tab--active" : ""}`}
              onClick={() => setActiveDay(i)}
              title={day.multi_shift ? "This day spans two HOS shifts — daily driving total may exceed 11 hr, but each shift is individually compliant." : undefined}
            >
              Day {i + 1} — {day.date}
              {day.multi_shift && (
                <span style={{
                  marginLeft: 6,
                  fontSize: "9px",
                  background: "rgba(96,165,250,0.18)",
                  color: "#60A5FA",
                  borderRadius: 3,
                  padding: "1px 5px",
                  fontWeight: 700,
                  letterSpacing: "0.04em",
                  verticalAlign: "middle",
                }}>
                  2 SHIFTS
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      <div className="log-sheets-area">
        <LogSheet day={logs[activeDay]} shiftSummaries={shiftSummaries} />
      </div>
    </>
  );
}
