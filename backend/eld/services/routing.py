"""
eld/services/routing.py

Wraps the OSRM public demo API to get route legs.
Endpoint: http://router.project-osrm.org/route/v1/driving/

Returns legs as a list of:
  {
    "distance_miles": float,
    "duration_hours": float,
    "polyline": [[lat, lng], ...]   # decoded from OSRM geometry
  }
"""
import requests
import struct

OSRM_BASE = "http://router.project-osrm.org/route/v1/driving"
METERS_PER_MILE = 1609.344
SECONDS_PER_HOUR = 3600


def _decode_polyline(encoded: str) -> list[list[float]]:
    """Decode a Google-encoded polyline string into [[lat, lng], ...] pairs."""
    result = []
    index = lat = lng = 0
    while index < len(encoded):
        for is_lng in (False, True):
            shift = result_val = 0
            while True:
                b = ord(encoded[index]) - 63
                index += 1
                result_val |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            if is_lng:
                lng += (~result_val >> 1) if (result_val & 1) else (result_val >> 1)
            else:
                lat += (~result_val >> 1) if (result_val & 1) else (result_val >> 1)
        result.append([lat / 1e5, lng / 1e5])
    return result


def get_route(waypoints: list[dict]) -> dict:
    """
    Get a route through a list of waypoints.
    waypoints: [{"lat": float, "lng": float}, ...]  (at least 2)

    Returns:
    {
        "legs": [
            {"distance_miles": float, "duration_hours": float, "polyline": [[lat,lng], ...]},
            ...
        ],
        "total_miles": float,
        "total_hours": float,
        "full_polyline": [[lat, lng], ...]
    }
    """
    coords = ";".join(f"{wp['lng']},{wp['lat']}" for wp in waypoints)
    url = f"{OSRM_BASE}/{coords}"
    params = {
        "overview": "full",
        "geometries": "polyline",
        "steps": "false",
        "annotations": "false",
    }
    response = requests.get(url, params=params, timeout=15)
    response.raise_for_status()
    data = response.json()

    if data.get("code") != "Ok":
        raise ValueError(f"OSRM error: {data.get('message', 'unknown')}")

    route = data["routes"][0]
    raw_legs = route["legs"]

    legs = []
    full_polyline = []
    total_meters = 0.0
    total_seconds = 0.0

    for i, leg in enumerate(raw_legs):
        dist_miles = leg["distance"] / METERS_PER_MILE
        dur_hours = leg["duration"] / SECONDS_PER_HOUR
        total_meters += leg["distance"]
        total_seconds += leg["duration"]
        legs.append({
            "distance_miles": round(dist_miles, 2),
            "duration_hours": round(dur_hours, 4),
        })

    # Decode full polyline once from the top-level geometry
    full_polyline = _decode_polyline(route["geometry"])

    return {
        "legs": legs,
        "total_miles": round(total_meters / METERS_PER_MILE, 2),
        "total_hours": round(total_seconds / SECONDS_PER_HOUR, 4),
        "full_polyline": full_polyline,
    }
