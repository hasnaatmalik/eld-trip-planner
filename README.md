# ELD Trip Planner

An interactive web application designed for commercial truck drivers and dispatchers to plan routes while automatically generating FMCSA-compliant Hours of Service (HOS) daily log sheets. 

Enter your current location, pickup and dropoff points, and your current cycle usage to see a complete route breakdown, rest/fuel stops, per-shift compliance checks, and daily log grids instantly.

---

## Features

- **Automated Routing & Stop Allocation**: Computes the optimal driving path from your starting location, through pickup, to dropoff.
- **HOS Compliance Simulation**: The engine simulates your entire trip under FMCSA §395.3 property-carrying rules, dynamically scheduling:
  - 10-hour mandatory rest breaks (or §395.1(g) split-sleeper pairs).
  - 30-minute breaks after 8 hours of cumulative driving.
  - 30-minute fuel stops every 1,000 miles.
  - Automatic 34-hour restarts if 70-hour / 8-day cycle limits are reached.
- **Split Sleeper Berth §395.1(g) Support**: Automatically utilizes 7-hour sleeper berth + 3-hour off-duty paired rest periods when appropriate to optimize driving schedules.
- **Per-Shift HOS Compliance Summary**: Audits driving hours shift-by-shift with clear visual indicators, ensuring strict adherence to the 11-hour driving limit per shift.
- **Multi-Shift Day Recognition**: Differentiates between calendar days and HOS shifts. Clearly flags calendar days spanning multiple shifts (where aggregate daily driving may exceed 11 hrs across two separate compliant shifts) with `2 SHIFTS` badges and explanatory notices.
- **Interactive Map Overlay**: Plots route lines with distinct map markers representing your starting point, pickup and dropoff locations, rest stops, and fueling points.
- **FMCSA-Style Daily Log Sheets**: Automatically draws daily ELD log grids (Off Duty, Sleeper Berth, Driving, On Duty) with 15-minute resolution, exact hour totals, and timestamped remarks.
- **Modern Monospace Design**: Styled with a dark-mode theme, tabular numerals for digit alignment, and high-readability JetBrains Mono typography.

---

## How It Works (HOS Rules Applied)

The system automatically schedules your trip segments based on the following property-carrying driver rules:

- **11-Hour Driving Limit**: Drivers are restricted to a maximum of 11 hours of driving time per shift (between 10-hour rest periods).
- **14-Hour On-Duty Window**: Driving is prohibited once 14 consecutive hours have elapsed since coming on duty after a 10-hour rest.
- **30-Minute Rest Break**: A 30-minute break (off-duty) is mandatory before driving beyond 8 cumulative hours without at least a 30-minute interruption.
- **10 Consecutive Hours Off-Duty / Sleeper Berth**: Resets both 11-hour driving and 14-hour on-duty clocks between shifts.
- **Split Sleeper Berth (§395.1(g))**: A paired period of at least 7 consecutive hours in the sleeper berth and a separate 3 consecutive hours off-duty (or sleeper berth) satisfies the 10-hour off-duty requirement. Neither period counts against the 14-hour window when paired.
- **70-Hour / 8-Day Limit**: Tracks driving and on-duty hours against a rolling 70-hour cycle starting from `current_cycle_used`. If exceeded, a 34-hour restart period in the sleeper berth is automatically scheduled.
- **Stops & Administrative Tasks**: Allocates 1 hour of on-duty time for pickup, 1 hour for dropoff, and 30-minute fuel stops every 1,000 miles.

> [!NOTE]
> **Shift-Based vs. Calendar-Day Accounting**: FMCSA 11-hour driving limits are enforced **per shift** (between rest breaks), not per calendar day. When a calendar day (00:00 to 24:00) contains parts of two separate valid shifts, the total driving hours on that day's log grid may exceed 11 hours. The app explicitly flags these multi-shift days and displays per-shift compliance summaries for total clarity.

---

## Getting Started

### Local Installation

Clone this repository and follow the instructions below to run the application locally.

#### Prerequisites
- Python 3.9+ installed.
- Node.js and npm installed.

#### 1. Start the Backend API
```bash
cd backend
pip3 install -r requirements.txt
python3 manage.py migrate
python3 manage.py runserver 8000
```
The backend API service will start on `http://localhost:8000`.

#### 2. Start the Frontend App
```bash
cd frontend
npm install
npm run dev
```
The frontend interface will open on `http://localhost:5173`.

---

## Technical Architecture

The application is structured into two main components:

### Backend (Django REST Framework)
- **Geocoding Service**: Resolves location coordinates via OpenStreetMap Nominatim.
- **Routing Service**: Retrieves route paths and leg statistics via the open OSRM API.
- **HOS Simulation Engine (`hos_engine.py`)**: Walks chronologically through the trip, managing shift state (`SimState`), enforcing FMCSA §395 rules, and generating flat HOS segment logs.
- **Log Sheet Builder (`log_builder.py`)**: Converts raw HOS segments into per-day structured objects (00:00–24:00 clipping), computes shift summaries (`build_shift_summaries`), and tags multi-shift calendar days.

### Frontend (React + Vite)
- **Interactive Maps**: Uses `react-leaflet` to display OSM maps, routes, fuel stops, and rest locations.
- **SVG Log Renderers**: Renders precise grid lines, 15-min sub-ticks, stepped status paths, vertical transition lines, and remarks lists.
- **HOS Compliance Panel**: Renders real-time shift-by-shift compliance status and multi-shift day notices.

---

## Deployment Configs

Deployment configuration files are included for quick hosting:
- **Render (`render.yaml`)**: Out-of-the-box configuration for hosting the Django API.
- **Vercel (`vercel.json`)**: Configured for static hosting of the Vite/React frontend.

