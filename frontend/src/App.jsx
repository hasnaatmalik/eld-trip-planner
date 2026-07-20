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

const STEP_STYLES = {
  drive:   { color: "var(--status-driving)",  label: "DRIVE"   },
  pickup:  { color: "var(--status-on)",       label: "PICKUP"  },
  dropoff: { color: "var(--status-on)",       label: "DROPOFF" },
  fuel:    { color: "#60A5FA",                label: "FUEL"    },
  rest:    { color: "#C084FC",                label: "REST"    },
  break:   { color: "var(--status-off)",      label: "BREAK"   },
  stop:    { color: "var(--text-secondary)",  label: "STOP"    },
};

function RouteInstructions({ route }) {
  if (!route) return null;
  const { total_miles, instructions, legs } = route;

  const total_hours = legs?.reduce((s, l) => s + l.duration_hours, 0) ?? 0;

  return (
    <div className="trip-summary">
      <div style={{
        fontSize: "var(--text-xs)",
        fontWeight: 600,
        color: "var(--text-secondary)",
        letterSpacing: "0.08em",
        textTransform: "uppercase",
        marginBottom: "var(--s3)",
      }}>
        Trip Summary
      </div>

      {/* Totals row */}
      <div style={{ display: "flex", gap: "var(--s4)", marginBottom: "var(--s4)" }}>
        <div>
          <div style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", marginBottom: 2 }}>DISTANCE</div>
          <div style={{ fontSize: "var(--text-base)", fontWeight: 700, color: "var(--accent)" }}>
            {total_miles.toFixed(1)} mi
          </div>
        </div>
        <div>
          <div style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", marginBottom: 2 }}>DRIVE TIME</div>
          <div style={{ fontSize: "var(--text-base)", fontWeight: 700, color: "var(--text-primary)" }}>
            {total_hours.toFixed(1)} hr
          </div>
        </div>
        <div>
          <div style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", marginBottom: 2 }}>STOPS</div>
          <div style={{ fontSize: "var(--text-base)", fontWeight: 700, color: "var(--text-primary)" }}>
            {instructions?.filter(s => s.type !== "drive").length ?? 0}
          </div>
        </div>
      </div>

      {/* Step-by-step instructions */}
      {instructions?.length > 0 && (
        <>
          <div style={{
            fontSize: "var(--text-xs)",
            fontWeight: 600,
            color: "var(--text-secondary)",
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            marginBottom: "var(--s3)",
            borderTop: "1px solid var(--border)",
            paddingTop: "var(--s3)",
          }}>
            Route Instructions
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--s2)" }}>
            {instructions.map((step, i) => {
              const style = STEP_STYLES[step.type] ?? STEP_STYLES.stop;
              return (
                <div key={i} style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: "var(--s3)",
                  padding: "var(--s2) var(--s3)",
                  background: "var(--surface-2)",
                  borderLeft: `2px solid ${style.color}`,
                }}>
                  <div style={{ display: "flex", flexDirection: "column", minWidth: 32, flexShrink: 0 }}>
                    <span style={{ fontSize: "9px", color: style.color, fontWeight: 700, letterSpacing: "0.06em" }}>
                      {style.label}
                    </span>
                    <span style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                      {step.time}
                    </span>
                  </div>
                  <span style={{ fontSize: "var(--text-xs)", color: "var(--text-primary)", lineHeight: 1.4 }}>
                    {step.text}
                  </span>
                </div>
              );
            })}
          </div>
        </>
      )}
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

          {hasResult && <RouteInstructions route={result.route} />}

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
