"""
eld/views.py

Single endpoint: POST /api/plan-trip/

Pipeline:
  1. Validate request
  2. Geocode 3 locations
  3. Get route via OSRM
  4. Run HOS simulation
  5. Build per-day log sheets
  6. Return structured JSON
"""
import math
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status

from .serializers import PlanTripRequestSerializer
from .services.geocode import geocode
from .services.routing import get_route
from .services.hos_engine import simulate
from .services.log_builder import build_logs, build_shift_summaries, _mark_multi_shift_days


def _haversine_distance(coord1, coord2):
    """Calculate the great-circle distance between two points in miles."""
    lat1, lon1 = math.radians(coord1[0]), math.radians(coord1[1])
    lat2, lon2 = math.radians(coord2[0]), math.radians(coord2[1])
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    a = math.sin(dlat/2)**2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon/2)**2
    c = 2 * math.asin(math.sqrt(a))
    r = 3958.8  # Radius of Earth in miles
    return c * r


def _interpolate_coordinate(polyline, target_miles, route_total_miles):
    """Linearly interpolate a [lat, lng] along polyline at target_miles."""
    if not polyline:
        return None
    if target_miles <= 0:
        return {"lat": polyline[0][0], "lng": polyline[0][1]}

    # 1. Compute total haversine distance of the polyline
    poly_dist = 0.0
    distances = []
    for i in range(len(polyline) - 1):
        d = _haversine_distance(polyline[i], polyline[i+1])
        poly_dist += d
        distances.append(d)

    # 2. Scale the target_miles proportional to the polyline's haversine length
    if route_total_miles > 0:
        scale = poly_dist / route_total_miles
        target_miles = target_miles * scale

    if target_miles <= 0:
        return {"lat": polyline[0][0], "lng": polyline[0][1]}
    if target_miles >= poly_dist:
        return {"lat": polyline[-1][0], "lng": polyline[-1][1]}

    current_dist = 0.0
    for i in range(len(polyline) - 1):
        d = distances[i]
        if current_dist + d >= target_miles:
            ratio = (target_miles - current_dist) / d if d > 0 else 0
            lat = polyline[i][0] + ratio * (polyline[i+1][0] - polyline[i][0])
            lng = polyline[i][1] + ratio * (polyline[i+1][1] - polyline[i][1])
            return {"lat": lat, "lng": lng}
        current_dist += d
    return {"lat": polyline[-1][0], "lng": polyline[-1][1]}


def _build_stops(geocoded: list[dict], route: dict, segments: list[dict]) -> list[dict]:
    """
    Build the stop markers for the map overlay.
    Includes current, pickup, dropoff from geocoded points,
    plus fuel and rest stops interpolated along the polyline.
    """
    stops = [
        {
            "type": "current",
            "lat": geocoded[0]["lat"],
            "lng": geocoded[0]["lng"],
            "label": geocoded[0]["display_name"],
        },
        {
            "type": "pickup",
            "lat": geocoded[1]["lat"],
            "lng": geocoded[1]["lng"],
            "label": geocoded[1]["display_name"],
        },
        {
            "type": "dropoff",
            "lat": geocoded[2]["lat"],
            "lng": geocoded[2]["lng"],
            "label": geocoded[2]["display_name"],
        },
    ]

    # Interpolate fuel and rest stop coordinates along the polyline
    for seg in segments:
        remark = seg.get("remark") or ""
        cumulative_miles = seg.get("cumulative_miles", 0.0)

        if "Fuel stop" in remark:
            coord = _interpolate_coordinate(route["full_polyline"], cumulative_miles, route["total_miles"])
            if coord:
                stops.append({
                    "type": "fuel",
                    "lat": coord["lat"],
                    "lng": coord["lng"],
                    "label": remark,
                })
        elif "rest" in remark or "break" in remark:
            coord = _interpolate_coordinate(route["full_polyline"], cumulative_miles, route["total_miles"])
            if coord:
                stops.append({
                    "type": "rest",
                    "lat": coord["lat"],
                    "lng": coord["lng"],
                    "label": remark,
                })

    return stops


def _build_route_instructions(
    segments: list[dict],
    current_location: str,
    pickup_location: str,
    dropoff_location: str,
    leg1: dict,
    leg2: dict,
) -> list[dict]:
    """
    Convert raw HOS simulation segments into human-readable, ordered
    route instructions. Consecutive driving segments toward the same
    destination are merged into a single step.
    """
    def _short(loc: str) -> str:
        return loc.split(",")[0].strip() if loc else loc

    def _hhmm(h: float) -> str:
        total_min = round(h * 60)
        return f"{total_min // 60:02d}:{total_min % 60:02d}"

    instructions = []
    i = 0
    n = len(segments)

    while i < n:
        seg = segments[i]
        status = seg["status"]
        remark = seg.get("remark") or ""

        if status == "driving":
            # Merge consecutive driving segments toward the same destination
            merged_miles = seg["miles"]
            merged_hours = seg["end"] - seg["start"]
            start_clock = seg["start"]
            start_loc = seg.get("location", "")
            j = i + 1
            while j < n and segments[j]["status"] == "driving":
                merged_miles += segments[j]["miles"]
                merged_hours += segments[j]["end"] - segments[j]["start"]
                j += 1

            # Determine end location from the next non-driving segment
            end_loc = ""
            if j < n:
                nxt_remark = segments[j].get("remark") or ""
                if "Pickup at" in nxt_remark:
                    end_loc = _short(pickup_location)
                elif "Dropoff at" in nxt_remark:
                    end_loc = _short(dropoff_location)
                else:
                    end_loc = _short(segments[j].get("location", ""))

            step_text = f"Drive {merged_miles:.1f} mi ({merged_hours:.1f} hr)"
            if _short(start_loc) and end_loc:
                step_text += f" \u2014 {_short(start_loc)} \u2192 {end_loc}"

            instructions.append({
                "type": "drive",
                "time": _hhmm(start_clock),
                "text": step_text,
                "miles": round(merged_miles, 1),
                "hours": round(merged_hours, 2),
            })
            i = j
            continue

        elif status == "on_duty":
            step_type = "stop"
            if "Pickup" in remark:
                step_type = "pickup"
            elif "Dropoff" in remark:
                step_type = "dropoff"
            elif "Fuel" in remark:
                step_type = "fuel"

            duration = seg["end"] - seg["start"]
            instructions.append({
                "type": step_type,
                "time": _hhmm(seg["start"]),
                "text": remark or "On duty (not driving)",
                "hours": round(duration, 2),
            })

        elif status == "off_duty":
            duration = seg["end"] - seg["start"]
            if duration >= 10:
                step_type = "rest"
                text = f"Mandatory rest \u2014 {duration:.0f} hr off duty"
            elif duration >= 0.5:
                step_type = "break"
                text = f"30-min break ({duration * 60:.0f} min off duty)"
            else:
                i += 1
                continue  # skip tiny slivers
            instructions.append({
                "type": step_type,
                "time": _hhmm(seg["start"]),
                "text": text,
                "hours": round(duration, 2),
            })

        i += 1

    return instructions


class PlanTripView(APIView):

    def post(self, request):
        serializer = PlanTripRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        data = serializer.validated_data
        current_loc = data["current_location"]
        pickup_loc = data["pickup_location"]
        dropoff_loc = data["dropoff_location"]
        cycle_used = data["current_cycle_used"]

        try:
            # 1. Geocode
            geo_current = geocode(current_loc)
            geo_pickup = geocode(pickup_loc)
            geo_dropoff = geocode(dropoff_loc)

            # 2. Route: current → pickup → dropoff
            waypoints = [
                {"lat": geo_current["lat"], "lng": geo_current["lng"]},
                {"lat": geo_pickup["lat"], "lng": geo_pickup["lng"]},
                {"lat": geo_dropoff["lat"], "lng": geo_dropoff["lng"]},
            ]
            route = get_route(waypoints)

            # 3. Extract legs
            legs = route["legs"]
            leg1 = legs[0] if len(legs) > 0 else {"distance_miles": 0, "duration_hours": 0}
            leg2 = legs[1] if len(legs) > 1 else {"distance_miles": 0, "duration_hours": 0}

            # 4. HOS Simulation
            segments = simulate(
                current_location=geo_current["display_name"],
                pickup_location=geo_pickup["display_name"],
                dropoff_location=geo_dropoff["display_name"],
                current_cycle_used=cycle_used,
                leg1=leg1,
                leg2=leg2,
            )

            # 5. Build daily logs
            logs = build_logs(segments)

            # 5b. Build per-shift compliance summaries and tag multi-shift days
            shift_summaries = build_shift_summaries(segments)
            _mark_multi_shift_days(logs, shift_summaries)

            # 6. Build stop markers (include fuel/rest from simulation)
            stops = _build_stops(
                [geo_current, geo_pickup, geo_dropoff],
                route,
                segments,
            )

            # 7. Build chronological route instructions from HOS segments
            route_instructions = _build_route_instructions(
                segments,
                geo_current["display_name"],
                geo_pickup["display_name"],
                geo_dropoff["display_name"],
                leg1, leg2,
            )

            response_data = {
                "route": {
                    "polyline": route["full_polyline"],
                    "stops": stops,
                    "total_miles": route["total_miles"],
                    "legs": legs,
                    "instructions": route_instructions,
                },
                "logs": logs,
                "shift_summaries": shift_summaries,
            }
            return Response(response_data, status=status.HTTP_200_OK)

        except ValueError as e:
            return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as e:
            return Response(
                {"error": f"Internal error: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
