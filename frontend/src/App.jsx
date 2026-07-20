/**
 * App.jsx
 * Two-panel layout: sidebar (form + trip summary) | main (map + log sheets)
 */
import { useState } from "react";
import "./index.css";
import { planTrip } from "./api/planTrip";
import TripForm from "./components/TripForm";
import RouteMap from "./components/RouteMap";
import LogSheetList from "./components/LogSheetList";
import { Truck, Route, FileText, AlertCircle } from "lucide-react";

function EmptyState() {
  return (
    <div className="empty-state" style={{ flex: 1 }}>
      <div className="empty-state__icon">
        <Route size={40} strokeWidth={1} />
      </div>
      <div className="empty-state__title">No trip planned yet</div>
      <div className="empty-state__body">
        Enter your current location, pickup, and dropoff to generate a route
        map and FMCSA-compliant ELD daily log sheets.
      </div>
    </div>
  );
}

function TripSummary({ route }) {
  if (!route) return null;
  const { total_miles, legs } = route;
  return (
    <div className="trip-summary">
      <div
        style={{
          fontSize: "var(--text-xs)",
          fontWeight: 600,
          color: "var(--text-secondary)",
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          marginBottom: "var(--s3)",
        }}
      >
        Trip Summary
      </div>
      <div className="trip-stat">
        <span className="trip-stat__label">Total Distance</span>
        <span className="trip-stat__value">{total_miles.toFixed(1)} mi</span>
      </div>
      {legs?.map((leg, i) => (
        <div className="trip-stat" key={i}>
          <span className="trip-stat__label">Leg {i + 1}</span>
          <span className="trip-stat__value">
            {leg.distance_miles.toFixed(1)} mi /{" "}
            {leg.duration_hours.toFixed(1)} hr
          </span>
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  async function handleSubmit(params) {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const data = await planTrip(params);
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const hasResult = !loading && result;

  return (
    <>
      <header className="app-header">
        <Truck size={16} color="var(--accent)" strokeWidth={2} />
        <span className="app-header__wordmark">ELD Trip Planner</span>
        <span className="app-header__tag">FMCSA §395.3</span>
      </header>

      <div className="app-body">
        {/* ── Sidebar ──────────────────────────────────────────────────── */}
        <aside className="sidebar">
          <TripForm onSubmit={handleSubmit} loading={loading} />

          {error && (
            <div className="error-banner">
              <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <AlertCircle size={13} />
                {error}
              </span>
            </div>
          )}

          {hasResult && <TripSummary route={result.route} />}

          {/* Status Legend */}
          {(hasResult || loading) && (
            <div className="legend">
              {[
                { key: "off_duty",      label: "Off Duty",        color: "var(--status-off)"     },
                { key: "sleeper_berth", label: "Sleeper",         color: "var(--status-sleeper)" },
                { key: "driving",       label: "Driving",         color: "var(--status-driving)" },
                { key: "on_duty",       label: "On Duty (ND)",    color: "var(--status-on)"      },
              ].map(({ key, label, color }) => (
                <div className="legend__item" key={key}>
                  <div className="legend__dot" style={{ background: color }} />
                  <span>{label}</span>
                </div>
              ))}
            </div>
          )}
        </aside>

        {/* ── Main Panel ───────────────────────────────────────────────── */}
        <main className="main-panel">
          <RouteMap loading={loading} result={result} />

          {!loading && !result && !error && <EmptyState />}

          {(loading || hasResult) && (
            <LogSheetList loading={loading} logs={result?.logs} />
          )}
        </main>
      </div>
    </>
  );
}
