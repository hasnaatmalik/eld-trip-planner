/**
 * components/LogSheet.jsx
 * SVG-rendered FMCSA ELD daily log grid.
 *
 * Layout (matches FMCSA Driver's Daily Log format):
 *  - 4 rows: Off Duty | Sleeper Berth | Driving | On Duty (Not Driving)
 *  - X-axis: 00:00 → 24:00, 24 one-hour columns, 4 sub-ticks each (15-min)
 *  - Stepped status line traced across rows
 *  - Header: date, total miles, carrier placeholder, per-row totals
 *  - Remarks row below grid with location names at duty changes
 */

const STATUS_ORDER = ["off_duty", "sleeper_berth", "driving", "on_duty"];
const STATUS_LABELS = {
  off_duty:     "OFF DUTY",
  sleeper_berth:"SLEEPER BERTH",
  driving:      "DRIVING",
  on_duty:      "ON DUTY (NOT DRIVING)",
};
const STATUS_COLORS = {
  off_duty:     "var(--status-off)",
  sleeper_berth:"var(--status-sleeper)",
  driving:      "var(--status-driving)",
  on_duty:      "var(--status-on)",
};
const STATUS_TEXT_COLORS = {
  off_duty:     "var(--status-off-text)",
  sleeper_berth:"var(--status-sleeper-text)",
  driving:      "var(--status-driving-text)",
  on_duty:      "var(--status-on-text)",
};

// ── SVG dimensions ───────────────────────────────────────────────────────────
const SVG_WIDTH   = 900;
const LABEL_W     = 150;      // left label column width
const TOTALS_W    = 52;       // right totals column
const GRID_W      = SVG_WIDTH - LABEL_W - TOTALS_W;
const ROW_H       = 44;
const HEADER_H    = 48;
const REMARKS_H   = 28;
const HOUR_W      = GRID_W / 24;

const ROW_Y = (rowIdx) => HEADER_H + rowIdx * ROW_H;

// Convert "HH:MM" to 0–24 float
function hhmm(str) {
  const [h, m] = str.split(":").map(Number);
  return h + m / 60;
}

// X coordinate for a time (0–24)
function tx(time) {
  return LABEL_W + (time / 24) * GRID_W;
}

function fmt(h) {
  return `${h.toFixed(1)}h`;
}

export default function LogSheet({ day, shiftSummaries }) {
  const { date, segments, totals, total_miles, multi_shift } = day;

  const svgH = HEADER_H + ROW_H * 4 + REMARKS_H + 2;

  // ── Build stepped polyline path for each status row ──────────────────────
  // path is a series of M/L/H commands tracing a horizontal line in the row
  // when the status matches, then dropping a vertical to the next row on change.

  // We collect all (time, statusRow) events sorted by time
  const events = segments.map((seg) => ({
    start: hhmm(seg.start),
    end:   seg.end === "24:00" ? 24 : hhmm(seg.end),
    status: seg.status,
  }));

  // For each status row, build a path
  const rowPaths = STATUS_ORDER.map((rowStatus, rowIdx) => {
    const y = ROW_Y(rowIdx) + ROW_H / 2;
    let path = "";
    let inRow = false;

    events.forEach((ev) => {
      const x1 = tx(ev.start);
      const x2 = tx(ev.end);
      if (ev.status === rowStatus) {
        if (!inRow) {
          path += `M ${x1} ${y} `;
          inRow = true;
        }
        path += `H ${x2} `;
      } else {
        inRow = false;
      }
    });
    return { status: rowStatus, path, rowIdx };
  });

  // ── Vertical connectors between row transitions ───────────────────────────
  // When status changes, draw a vertical drop from old row to new row at that time
  const connectors = [];
  for (let i = 0; i < events.length - 1; i++) {
    const cur = events[i];
    const nxt = events[i + 1];
    if (cur.status !== nxt.status) {
      const x = tx(cur.end);
      const y1 = ROW_Y(STATUS_ORDER.indexOf(cur.status)) + ROW_H / 2;
      const y2 = ROW_Y(STATUS_ORDER.indexOf(nxt.status)) + ROW_H / 2;
      connectors.push(`M ${x} ${y1} V ${y2}`);
    }
  }

  // ── Remarks ───────────────────────────────────────────────────────────────
  // Collect segments that have a remark (status changes with meaningful text)
  const remarkItems = segments
    .filter((s) => s.remark)
    .map((s) => ({ time: s.start, remark: s.remark, status: s.status }));

  // Deduplicate by (time + remark) in case of floating-point collisions
  const seenKeys = new Set();
  const remarks = remarkItems.filter((r) => {
    const key = `${r.time}|${r.remark}`;
    if (seenKeys.has(key)) return false;
    seenKeys.add(key);
    return true;
  });

  // Keep the tick-mark positions for the SVG grid
  const tickTimes = remarks.map((r) => hhmm(r.time));

  return (
    <div className="logsheet-wrapper">
      {/* Header */}
      <div className="logsheet-header">
        <div className="logsheet-header__field">
          <span className="logsheet-header__label">Date</span>
          <span className="logsheet-header__value">{date}</span>
        </div>
        <div className="logsheet-header__field">
          <span className="logsheet-header__label">Total Miles Today</span>
          <span className="logsheet-header__value">{total_miles.toFixed(1)}</span>
        </div>
        <div className="logsheet-header__field">
          <span className="logsheet-header__label">Carrier</span>
          <span className="logsheet-header__value" style={{ color: "var(--text-secondary)" }}>
            ELD Trip Planner
          </span>
        </div>
      </div>

      {/* SVG Grid */}
      <div className="logsheet-svg-wrap">
        <svg
          width={SVG_WIDTH}
          height={svgH}
          viewBox={`0 0 ${SVG_WIDTH} ${svgH}`}
          style={{ fontFamily: "'JetBrains Mono', monospace", display: "block" }}
        >
          {/* ── Background ──────────────────────────────────────────────── */}
          <rect width={SVG_WIDTH} height={svgH} fill="var(--surface)" />

          {/* ── Hour column fills (alternating subtle bands) ─────────────── */}
          {Array.from({ length: 24 }, (_, h) => (
            <rect
              key={h}
              x={LABEL_W + h * HOUR_W}
              y={HEADER_H}
              width={HOUR_W}
              height={ROW_H * 4}
              fill={h % 2 === 0 ? "rgba(255,255,255,0.012)" : "transparent"}
            />
          ))}

          {/* ── Hour labels header ────────────────────────────────────────── */}
          <rect
            x={LABEL_W}
            y={0}
            width={GRID_W}
            height={HEADER_H}
            fill="var(--surface-2)"
          />

          {/* Midnight / Noon labels */}
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24].map((h) => (
            <g key={h}>
              <line
                x1={LABEL_W + (h / 24) * GRID_W}
                y1={HEADER_H - 12}
                x2={LABEL_W + (h / 24) * GRID_W}
                y2={HEADER_H + ROW_H * 4}
                stroke="var(--border)"
                strokeWidth={h === 0 || h === 24 ? 1.5 : 0.75}
              />
              {h % 2 === 0 && (
                <text
                  x={LABEL_W + (h / 24) * GRID_W}
                  y={HEADER_H - 16}
                  textAnchor="middle"
                  fontSize="10"
                  fill="var(--text-secondary)"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {h === 0 ? "MID" : h === 12 ? "NOON" : h === 24 ? "MID" : `${h}`}
                </text>
              )}
            </g>
          ))}

          {/* Sub-ticks (15-min) */}
          {Array.from({ length: 24 }, (_, h) =>
            [1, 2, 3].map((q) => (
              <line
                key={`${h}-${q}`}
                x1={LABEL_W + ((h + q / 4) / 24) * GRID_W}
                y1={HEADER_H}
                x2={LABEL_W + ((h + q / 4) / 24) * GRID_W}
                y2={HEADER_H + ROW_H * 4}
                stroke="var(--border)"
                strokeWidth={0.35}
                strokeDasharray={q === 2 ? "3 2" : ""}
              />
            ))
          )}

          {/* ── Row labels + dividers ─────────────────────────────────────── */}
          {STATUS_ORDER.map((status, rowIdx) => (
            <g key={status}>
              {/* Row background */}
              <rect
                x={0}
                y={ROW_Y(rowIdx)}
                width={LABEL_W}
                height={ROW_H}
                fill="var(--surface-2)"
              />
              {/* Status color swatch */}
              <rect
                x={4}
                y={ROW_Y(rowIdx) + 8}
                width={6}
                height={ROW_H - 16}
                rx={1}
                fill={STATUS_COLORS[status]}
              />
              {/* Row label */}
              <text
                x={18}
                y={ROW_Y(rowIdx) + ROW_H / 2}
                dominantBaseline="middle"
                fontSize="9.5"
                fontWeight="600"
                fill={STATUS_TEXT_COLORS[status]}
                fontFamily="JetBrains Mono, monospace"
                letterSpacing="0.04em"
              >
                {STATUS_LABELS[status]}
              </text>

              {/* Totals column background */}
              <rect
                x={LABEL_W + GRID_W}
                y={ROW_Y(rowIdx)}
                width={TOTALS_W}
                height={ROW_H}
                fill="var(--surface-2)"
              />
              <text
                x={LABEL_W + GRID_W + TOTALS_W / 2}
                y={ROW_Y(rowIdx) + ROW_H / 2}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize="11"
                fontWeight="600"
                fill="var(--text-secondary)"
                fontFamily="JetBrains Mono, monospace"
              >
                {fmt(totals[status] || 0)}
              </text>

              {/* Row bottom border */}
              <line
                x1={0}
                y1={ROW_Y(rowIdx) + ROW_H}
                x2={SVG_WIDTH}
                y2={ROW_Y(rowIdx) + ROW_H}
                stroke="var(--border)"
                strokeWidth={0.75}
              />
            </g>
          ))}

          {/* ── Status trace lines ────────────────────────────────────────── */}
          {rowPaths.map(({ status, path }) =>
            path ? (
              <path
                key={status}
                d={path}
                stroke={STATUS_COLORS[status]}
                strokeWidth={3.5}
                fill="none"
                strokeLinecap="square"
                strokeLinejoin="miter"
              />
            ) : null
          )}

          {/* Vertical connectors at status transitions */}
          {connectors.map((d, i) => (
            <path
              key={i}
              d={d}
              stroke="var(--text-secondary)"
              strokeWidth={1.5}
              fill="none"
              strokeDasharray="3 2"
            />
          ))}

          {/* ── Outer border ─────────────────────────────────────────────── */}
          <rect
            x={LABEL_W}
            y={HEADER_H}
            width={GRID_W}
            height={ROW_H * 4}
            fill="none"
            stroke="var(--border-light)"
            strokeWidth={1}
          />

          {/* ── Totals column header ─────────────────────────────────────── */}
          <rect
            x={LABEL_W + GRID_W}
            y={0}
            width={TOTALS_W}
            height={HEADER_H}
            fill="var(--surface-2)"
          />
          <text
            x={LABEL_W + GRID_W + TOTALS_W / 2}
            y={HEADER_H / 2}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize="8.5"
            fontWeight="600"
            fill="var(--text-secondary)"
            fontFamily="JetBrains Mono, monospace"
            letterSpacing="0.05em"
          >
            TOTAL
          </text>

          {tickTimes.map((t, i) => (
            <line
              key={i}
              x1={tx(t)}
              y1={HEADER_H + ROW_H * 4}
              x2={tx(t)}
              y2={HEADER_H + ROW_H * 4 + REMARKS_H}
              stroke="var(--accent)"
              strokeWidth={0.85}
              opacity={0.6}
            />
          ))}

          {/* REMARKS label inside SVG band */}
          <rect
            x={0}
            y={HEADER_H + ROW_H * 4}
            width={SVG_WIDTH}
            height={REMARKS_H}
            fill="var(--surface-2)"
          />
          <text
            x={8}
            y={HEADER_H + ROW_H * 4 + REMARKS_H / 2}
            dominantBaseline="middle"
            fontSize="8.5"
            fontWeight="600"
            fill="var(--text-secondary)"
            fontFamily="JetBrains Mono, monospace"
            letterSpacing="0.05em"
          >
            REMARKS
          </text>

          {tickTimes.map((t, i) => (
            <line
              key={i}
              x1={tx(t)}
              y1={HEADER_H + ROW_H * 4}
              x2={tx(t)}
              y2={HEADER_H + ROW_H * 4 + REMARKS_H}
              stroke="var(--accent)"
              strokeWidth={0.85}
              opacity={0.5}
            />
          ))}
        </svg>
      </div>

      {/* ── Remarks list (HTML, below SVG) ───────────────────────────── */}
      {remarks.length > 0 && (
        <div style={{
          marginTop: "var(--s3)",
          paddingTop: "var(--s3)",
          borderTop: "1px solid var(--border)",
        }}>
          <div style={{
            fontSize: "var(--text-xs)",
            fontWeight: 600,
            color: "var(--text-secondary)",
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            marginBottom: "var(--s3)",
          }}>
            Remarks
          </div>
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
            gap: "var(--s2) var(--s6)",
          }}>
            {remarks.map((r, i) => (
              <div
                key={i}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "var(--s3)",
                  borderLeft: "2px solid var(--accent)",
                  paddingLeft: "var(--s3)",
                }}
              >
                <span style={{
                  fontSize: "var(--text-xs)",
                  color: "var(--accent)",
                  fontWeight: 600,
                  minWidth: 36,
                  flexShrink: 0,
                }}>
                  {r.time}
                </span>
                <span style={{
                  fontSize: "var(--text-sm)",
                  color: "var(--text-primary)",
                }}>
                  {r.remark}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Multi-shift info banner */}
      {multi_shift && (
        <div style={{
          marginTop: "var(--s3)",
          padding: "var(--s3) var(--s4)",
          background: "rgba(96,165,250,0.07)",
          border: "1px solid rgba(96,165,250,0.25)",
          borderRadius: 4,
          fontSize: "var(--text-xs)",
          color: "#60A5FA",
          lineHeight: 1.6,
          display: "flex",
          gap: "var(--s3)",
          alignItems: "flex-start",
        }}>
          <span style={{ fontSize: 14, flexShrink: 0 }}>ℹ</span>
          <span>
            <strong>Daily total may exceed 11 hr — this is not a violation.</strong>{" "}
            This calendar day spans two separate HOS shifts, each individually capped at
            the 11-hour driving limit. The totals below reflect the full calendar day.
            See the <em>HOS Compliance</em> panel in the sidebar for per-shift details.
          </span>
        </div>
      )}

      {/* Totals summary bar */}
      <div className="totals-bar" style={{ marginTop: "var(--s4)" }}>
        {STATUS_ORDER.map((s) => (
          <div className="totals-bar__item" key={s}>
            <span
              className="totals-bar__label"
              style={{ color: STATUS_TEXT_COLORS[s] }}
            >
              {STATUS_LABELS[s].replace(" (NOT DRIVING)", "")}
            </span>
            <span className="totals-bar__value">{(totals[s] || 0).toFixed(2)} hrs</span>
          </div>
        ))}
      </div>
    </div>
  );
}
