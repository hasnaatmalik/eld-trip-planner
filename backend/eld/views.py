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
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status

from .serializers import PlanTripRequestSerializer
from .services.geocode import geocode
from .services.routing import get_route
from .services.hos_engine import simulate
from .services.log_builder import build_logs


def _build_stops(geocoded: list[dict], route: dict) -> list[dict]:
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
    return stops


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

            # 6. Build stop markers (include fuel/rest from simulation)
            stops = _build_stops(
                [geo_current, geo_pickup, geo_dropoff],
                route,
            )

            # Add fuel and rest stops from simulation output
            for seg in segments:
                if seg["status"] == "on_duty" and seg.get("location"):
                    # fuel stops
                    pass  # location is text-only; no lat/lng for intermediate stops

            response_data = {
                "route": {
                    "polyline": route["full_polyline"],
                    "stops": stops,
                    "total_miles": route["total_miles"],
                    "legs": legs,
                },
                "logs": logs,
            }
            return Response(response_data, status=status.HTTP_200_OK)

        except ValueError as e:
            return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as e:
            return Response(
                {"error": f"Internal error: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
