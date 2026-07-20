# ELD Trip Planner

FMCSA-compliant ELD daily log sheet generator for truck drivers. Enter trip details → get an interactive route map + auto-generated HOS log sheets.

Built for the Spotter AI take-home assessment.

---

## Stack

| Layer | Technology |
|---|---|
| Backend | Django 4.2 + Django REST Framework |
| Frontend | React 19 + Vite |
| Map | Leaflet + OpenStreetMap (CartoDB dark tiles) |
| Routing | OSRM public API (free, no key) |
| Geocoding | Nominatim / OpenStreetMap (free, no key) |
| Font | JetBrains Mono |
| DB | SQLite (stateless, no persistence needed) |

---

## Local Setup

### Backend

```bash
cd backend
pip3 install -r requirements.txt
python3 manage.py migrate
python3 manage.py runserver 8000
```

Backend runs at `http://localhost:8000`.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Frontend runs at `http://localhost:5173`.

---

## API

### `POST /api/plan-trip/`

**Request:**
```json
{
  "current_location": "Dallas, TX",
  "pickup_location": "Fort Worth, TX",
  "dropoff_location": "Oklahoma City, OK",
  "current_cycle_used": 12.5
}
```

**Response:**
```json
{
  "route": {
    "polyline": [[lat, lng], ...],
    "stops": [{"type": "current|pickup|dropoff", "lat": ..., "lng": ..., "label": "..."}],
    "total_miles": 232.14,
    "legs": [{"distance_miles": 32.3, "duration_hours": 0.68}, ...]
  },
  "logs": [
    {
      "date": "2026-07-20",
      "segments": [{"status": "on_duty", "start": "00:00", "end": "01:00", "miles": 0, "location": "Fort Worth, TX"}, ...],
      "totals": {"off_duty": 17.82, "sleeper_berth": 0, "driving": 4.18, "on_duty": 2.0},
      "total_miles": 232.13
    }
  ]
}
```

---

## HOS Rules Implemented (§395.3)

- **11-hour driving limit** per shift
- **14-hour on-duty window** (starts at first on-duty event, non-extendable)
- **30-minute break** after 8 cumulative driving hours
- **10-hour off-duty rest** between shifts (resets 11/14-hr clocks)
- **70-hour / 8-day cycle** rolling limit (uses `current_cycle_used` as starting balance)
- **34-hour restart** auto-inserted if 70-hr cycle would be exceeded
- **Fuel stop every 1,000 miles** (30 min, on-duty not driving)
- **1-hour pickup** and **1-hour dropoff** (on-duty not driving)

Out of scope (per PRD): sleeper berth split, 60/7 toggle, adverse driving, short-haul.

---

## Project Structure

```
truck-trip-planner/
├── backend/
│   ├── config/           # Django project settings & URLs
│   ├── eld/
│   │   ├── services/
│   │   │   ├── geocode.py      # Nominatim geocoding
│   │   │   ├── routing.py      # OSRM route + polyline decode
│   │   │   ├── hos_engine.py   # HOS simulation (the core logic)
│   │   │   └── log_builder.py  # Per-day FMCSA Day objects
│   │   ├── serializers.py
│   │   ├── views.py
│   │   └── urls.py
│   └── requirements.txt
└── frontend/
    └── src/
        ├── api/
        │   └── planTrip.js         # fetch wrapper
        ├── components/
        │   ├── TripForm.jsx         # 4-field input form
        │   ├── RouteMap.jsx         # Leaflet map + markers
        │   ├── LogSheet.jsx         # SVG ELD grid renderer
        │   └── LogSheetList.jsx     # Tab navigation for multi-day
        ├── App.jsx
        └── index.css               # Design system (JetBrains Mono, dark mode, amber)
```

---

## Deploy

### Backend (Render)

1. Create a new **Web Service** on [render.com](https://render.com)
2. Connect your GitHub repo, set root directory to `backend/`
3. Build command: `pip install -r requirements.txt`
4. Start command: `gunicorn config.wsgi:application`
5. Add env var: `PYTHON_VERSION=3.11`

### Frontend (Vercel)

1. Import your repo on [vercel.com](https://vercel.com)
2. Set root directory to `frontend/`
3. Add env var: `VITE_API_URL=https://your-render-backend.onrender.com/api`
4. Deploy — Vercel auto-detects Vite

---

## Deliverables

- [x] GitHub repo (backend + frontend, this README)
- [ ] Hosted frontend (Vercel) pointing to hosted backend
- [ ] 3–5 min Loom walkthrough
- [x] Log sheets sum to 24 hrs/day and match FMCSA grid format
