# ELD Trip Planner — PRD & CLAUDE.md

## 1. Overview

Full-stack web app for truck drivers. Driver enters trip details, app returns a route map and auto-generated, auto-drawn FMCSA-compliant ELD daily log sheets.

Built for a take-home assessment (Spotter AI). Budget: 16 work hours, 4 days. Deliverables: hosted app link, GitHub repo, 3-5 min Loom walkthrough. UI/UX quality matters and can offset minor logic inaccuracies, so don't gut the frontend to save time on backend.

## 2. Stack

- **Backend**: Django + Django REST Framework
- **Frontend**: React (Vite)
- **Font**: JetBrains Mono (`@fontsource/jetbrains-mono`) — see section 6 for full design system
- **Map**: Leaflet + OpenStreetMap tiles, routing via OSRM public API or OpenRouteService (both free, no card required)
- **Backend host**: Render or Railway (free tier)
- **Frontend host**: Vercel
- **DB**: SQLite is fine (no persistent user data required, stateless calculation tool)

## 3. Inputs (from user)

- Current location (text, geocode to lat/lng)
- Pickup location (text, geocode to lat/lng)
- Dropoff location (text, geocode to lat/lng)
- Current Cycle Used (Hrs) — hours already on-duty in the current 8-day cycle

## 4. Outputs

1. **Map**: route from current → pickup → dropoff, with markers for rest breaks, fuel stops, and pickup/dropoff
2. **Daily Log Sheets**: one rendered ELD grid per day of the trip, auto-filled and auto-drawn (see section 6), matching the FMCSA "Driver's Daily Log" format

## 5. Rules Engine (the core logic)

Assumptions given by the assessment (do not deviate):
- Property-carrying driver, **70-hour/8-day** cycle
- No adverse driving conditions
- Fuel stop at least every 1,000 miles
- 1 hour each for pickup and dropoff (log as On Duty, Not Driving)

HOS rules to implement (from FMCSA guide, `§395.3`):
- **11-hour driving limit**: max 11 hours driving within the 14-hour window
- **14-hour on-duty window**: driving not allowed once 14 consecutive hours have passed since coming on duty; window starts at first on-duty event, does not pause
- **30-minute break**: required after 8 cumulative hours of driving; can be logged as off-duty, on-duty-not-driving, or sleeper berth
- **10 consecutive hours off-duty** required between shifts to reset the 11/14-hour clocks
- **70-hour/8-day limit**: rolling window: sum on-duty hours (driving + on-duty-not-driving) over the trailing 8 days including `Current Cycle Used` as the starting balance; stop driving once at 70
- **34-hour restart**: not required for MVP, skip unless time allows

Skip for MVP (explicitly out of scope per assumptions / time budget):
- Sleeper berth split provision (7+3, 7+2 pairing)
- 60/7 day schedule toggle
- Adverse driving conditions exception
- Short-haul exceptions

### Simulation algorithm (leg-by-leg)
1. Geocode all 3 locations, get route legs (distance + duration) current→pickup, pickup→dropoff
2. Start a virtual clock at hour 0 of Day 1, `on_duty_total = Current Cycle Used`
3. Walk through the trip in order: On Duty (pickup, 1 hr) → Driving (leg 1) → On Duty (dropoff, 1 hr) → Driving (leg 2), inserting:
   - A 30-min break after every 8 cumulative driving hours
   - A fuel stop (30 min, On Duty Not Driving) every 1,000 miles
   - A 10-hour Off Duty period whenever the 11-hour driving cap or 14-hour window would be exceeded
   - Stop entirely (flag violation / require restart) if 70-hour cycle would be exceeded — for MVP, just insert a 34-hour restart automatically if this happens
4. Every time midnight is crossed, split into a new day / new log sheet
5. Output: array of `Day` objects, each with a list of `{status, start_time, end_time, location}` segments totaling 24 hours

## 6. Design System (read before writing any frontend code)

Goal: looks like a premium developer tool (Linear, Vercel dashboard, Stripe docs), not a generic AI-generated app. No purple-to-blue gradients, no glassmorphism, no default shadcn look, no emoji-as-icons, no centered-hero-with-gradient-blob.

**Typography**
- `JetBrains Mono` for everything — headings, body, labels, numbers. Load via `@fontsource/jetbrains-mono` or Google Fonts. This is a logistics/data tool, monospace reinforces precision and fits the log-sheet grid aesthetic.
- Tight, deliberate type scale (e.g. 13/15/18/24/32px), not the default Tailwind jump
- Slightly tighter letter-spacing on headings (`-0.02em`), tabular numbers (`font-variant-numeric: tabular-nums`) anywhere hours/miles/times are shown so digits align in columns

**Color**
- One neutral base (near-black `#0A0A0A` / near-white `#FAFAFA`, pick a dark-mode-first palette), one accent color used sparingly (not blue-purple default — consider an amber, deep green, or muted red to match the "log sheet" paper feel)
- No gradients on buttons, backgrounds, or cards. Flat fills only.
- Status colors for the 4 duty states (Off Duty / Sleeper Berth / Driving / On Duty) should be distinct, desaturated, and consistent between the map, the log grid, and any legend — pick these once and reuse via CSS variables

**Layout**
- Dense, information-forward layout, not padded-out marketing spacing. Real dashboards use tighter spacing than landing pages.
- Grid-based structure: form on one side or top, map + logs as the main focus
- Subtle 1px borders (not shadows) to separate panels, consistent with the "grid" theme of the product itself
- Avoid rounded-everything; sharp or barely-rounded (2-4px) corners feel more precise/technical than the default 12-16px bubbly radius

**Details that read as "premium" instead of "AI slop"**
- Real empty/loading states (skeleton for the map and log sheets, not a spinner)
- Micro-interactions kept minimal and fast (150-200ms), no bouncy easing
- The log sheet SVG should look like an actual instrument, thin precise gridlines, monospace labels, not a cutesy illustrated card
- No stock icon-in-a-circle-with-gradient treatment; use a single consistent icon set (Lucide) at one weight
- Favicon, page title, and a real (not placeholder) empty state copy — these small details are what separate a finished product from a take-home demo

## 7. Log Sheet Rendering Spec

Match the FMCSA grid (see reference image / PDF page 16-19):
- 4 rows: Off Duty, Sleeper Berth, Driving, On Duty (Not Driving)
- X-axis: midnight to midnight, 24 one-hour columns, each with 4 sub-ticks (15-min resolution)
- Draw a stepped line across rows matching the day's status segments (see "Completed Grid" example, PDF page 18)
- Header fields to auto-fill: date, total miles driving today, truck/carrier placeholder text, total hours per row (must sum to 24)
- Remarks row: city/state at each duty-status change (use geocoded location names from the route)
- Render as SVG or `<canvas>` in React, generated from the `Day` object — don't hand-draw per trip, generate programmatically

## 8. API Contract (draft)

`POST /api/plan-trip/`
```json
// Request
{
  "current_location": "Dallas, TX",
  "pickup_location": "Fort Worth, TX",
  "dropoff_location": "Oklahoma City, OK",
  "current_cycle_used": 12.5
}

// Response
{
  "route": {
    "polyline": [...],
    "stops": [
      {"type": "pickup", "lat": ..., "lng": ..., "label": "Fort Worth, TX"},
      {"type": "fuel", "lat": ..., "lng": ..., "label": "..."},
      {"type": "rest", "lat": ..., "lng": ..., "label": "..."},
      {"type": "dropoff", "lat": ..., "lng": ..., "label": "..."}
    ],
    "total_miles": 210.4
  },
  "logs": [
    {
      "date": "2026-07-20",
      "segments": [
        {"status": "off_duty", "start": "00:00", "end": "06:00", "location": null},
        {"status": "on_duty", "start": "06:00", "end": "07:00", "location": "Fort Worth, TX"},
        {"status": "driving", "start": "07:00", "end": "10:30", "location": null}
      ],
      "totals": {"off_duty": 6, "sleeper": 0, "driving": 3.5, "on_duty": 1}
    }
  ]
}
```

## 9. Django App Structure

```
backend/
  eld/
    models.py        # optional: Trip model if you want to persist/share results, not required
    services/
      geocode.py      # wraps geocoding API call
      routing.py      # wraps OSRM/ORS call, returns legs
      hos_engine.py    # the simulation algorithm from section 5
      log_builder.py   # turns simulation output into per-day Day objects
    serializers.py
    views.py          # single PlanTripView (APIView or generic CreateAPIView)
    urls.py
```

## 10. React App Structure

```
frontend/
  src/
    components/
      TripForm.jsx
      RouteMap.jsx       # Leaflet map, plots route + stop markers
      LogSheet.jsx        # draws one day's grid (SVG)
      LogSheetList.jsx     # renders LogSheet per day, tabs or stacked
    api/
      planTrip.js         # fetch wrapper to backend
    App.jsx
```

## 11. Build Order (fits ~16 hrs)

1. Django project + single endpoint returning hardcoded mock JSON (0.5 hr) — unblocks frontend immediately
2. Geocoding + routing integration, real distances/durations (2 hr)
3. HOS simulation engine (4 hr) — the hardest part, test with 2-3 manual trip scenarios against the PDF's worked examples
4. Log builder → Day objects (1.5 hr)
5. React: TripForm + API wiring (1 hr)
6. React: RouteMap with Leaflet (1.5 hr)
7. React: LogSheet SVG renderer (3 hr) — budget the most polish here, this is the visible "wow" deliverable
8. Styling pass, responsive check (1 hr)
9. Deploy both, smoke test end-to-end (1 hr)
10. Record Loom, write README (0.5 hr)

## 12. Validation

Before recording the Loom, sanity-check the engine against the PDF's own worked example (page 8-11: the Day 1/Day 2 sleeper berth example) and the John Doe completed log (page 18-19) to confirm your rendered grid visually matches the reference format.

## 13. Deliverables Checklist

- [ ] GitHub repo (backend + frontend, clear README with setup steps)
- [ ] Hosted frontend (Vercel) pointing to hosted backend
- [ ] 3-5 min Loom: demo a trip end-to-end, then walk through `hos_engine.py` and `LogSheet.jsx`
- [ ] Confirm output log sheets sum to 24 hrs/day and match FMCSA grid format