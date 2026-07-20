# ELD Trip Planner

An interactive web application designed for commercial truck drivers and dispatchers to plan routes while automatically generating FMCSA-compliant Hours of Service (HOS) daily log sheets. 

Enter your current location, pickup and dropoff points, and your current cycle usage to see a complete route breakdown, rest/fuel stops, and daily log grids instantly.

---

## Features

- **Automated Routing & Stop Allocation**: Computes the optimal driving path from your starting location, through pickup, to dropoff.
- **HOS Compliance Simulation**: The engine simulates your entire shift under FMCSA §395.3 rules, dynamically calculating where and when you need:
  - 10-hour mandatory rest breaks.
  - 30-minute breaks after 8 hours of driving.
  - 30-minute fuel stops every 1,000 miles.
  - Automatic 34-hour restarts if cycle limits are reached.
- **Interactive Map Overlay**: Plots route lines with distinct map markers representing your starting point, pickup and dropoff locations, rest stops, and fueling points.
- **FMCSA-Style Daily Log Sheets**: Automatically draws daily ELD log grids (Off Duty, Sleeper Berth, Driving, On Duty) with 15-minute resolution, exact hour totals, and timestamped remarks.
- **Modern Monospace Design**: Styled with a dark-mode theme, tabular numerals for digit alignment, and high-readability JetBrains Mono typography.

---

## How It Works (HOS Rules Applied)

The system automatically schedules your trip segments based on the following property-carrying driver rules:
- **11-Hour Driving Limit**: Drivers are restricted to a maximum of 11 hours of driving time per shift.
- **14-Hour On-Duty Window**: Driving is prohibited once 14 consecutive hours have passed since coming on duty.
- **30-Minute Rest Break**: A 30-minute break is scheduled if more than 8 hours have elapsed since the driver's last off-duty period of at least 30 minutes.
- **10 Consecutive Hours Off-Duty**: Required to reset the 11/14-hour clocks between shifts.
- **70-Hour / 8-Day Limit**: Tracks driving/on-duty hours against a rolling 70-hour cycle. If the cycle is exhausted, a 34-hour restart period is automatically scheduled.
- **Stops & Administrative Tasks**: Allocates 1 hour of on-duty time for pickup and another 1 hour for dropoff.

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
- **HOS Simulation Engine**: Walks through the chronological steps of the trip, enforcing FMCSA rules and outputting status segments.
- **Log Sheet Builder**: Organizes absolute time segments into per-day structures, ensuring all hours sum to exactly 24:00.

### Frontend (React + Vite)
- **Interactive Maps**: Uses `react-leaflet` to display OSM maps, routes, and points of interest.
- **SVG Log Renderers**: Renders precise grid lines, labels, trace paths, and vertical transition lines.

---

## Deployment Configs

Deployment configuration files are included for quick hosting:
- **Render (`render.yaml`)**: Out-of-the-box configuration for hosting the Django API.
- **Vercel (`vercel.json`)**: Configured for static hosting of the Vite/React frontend.
