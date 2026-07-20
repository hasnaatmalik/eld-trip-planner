/**
 * components/LogSheetList.jsx
 * Renders one LogSheet per day with tab navigation for multi-day trips.
 * Shows skeleton loaders while waiting for data.
 */
import { useState } from "react";
import LogSheet from "./LogSheet";

export default function LogSheetList({ loading, logs }) {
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
            >
              Day {i + 1} — {day.date}
            </button>
          ))}
        </div>
      )}

      <div className="log-sheets-area">
        <LogSheet day={logs[activeDay]} />
      </div>
    </>
  );
}
