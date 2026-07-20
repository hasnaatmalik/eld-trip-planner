"""
eld/services/geocode.py

Wraps the Nominatim (OpenStreetMap) geocoding API.
Free, no API key required. Nominatim requires a descriptive User-Agent.
"""
import requests

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
USER_AGENT = "ELDTripPlanner/1.0 (take-home assessment)"


def geocode(address: str) -> dict:
    """
    Geocode a free-text address string.
    Returns: {"lat": float, "lng": float, "display_name": str}
    Raises: ValueError if address cannot be geocoded.
    """
    params = {
        "q": address,
        "format": "json",
        "limit": 1,
    }
    headers = {"User-Agent": USER_AGENT}
    response = requests.get(NOMINATIM_URL, params=params, headers=headers, timeout=10)
    response.raise_for_status()
    results = response.json()
    if not results:
        raise ValueError(f"Could not geocode address: {address!r}")
    result = results[0]
    return {
        "lat": float(result["lat"]),
        "lng": float(result["lon"]),
        "display_name": result.get("display_name", address),
    }
