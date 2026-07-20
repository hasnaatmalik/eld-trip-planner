"""
eld/services/log_builder.py

Converts the flat segment list from hos_engine into per-day Day objects
matching the API response schema.

Each segment has absolute-hour timestamps (float, hours since trip start).
We split at midnight boundaries and produce one Day dict per calendar day.

Day dict:
{
    "date": "YYYY-MM-DD",           # calendar date (Day 1 = today, etc.)
    "segments": [
        {
            "status": str,
            "start":  "HH:MM",     # local-day time (0–24 range)
            "end":    "HH:MM",
            "miles":  float,
            "location": str | None
        },
        ...
    ],
    "totals": {
        "off_duty": float,
        "sleeper_berth": float,
        "driving": float,
        "on_duty": float,
    },
    "total_miles": float,
}
"""
from datetime import date, timedelta
import math


def _hours_to_hhmm(h: float) -> str:
    """Convert a fractional hour (within a day, 0..24) to 'HH:MM'."""
    h = max(0.0, min(24.0, h))
    total_minutes = round(h * 60)
    hh = total_minutes // 60
    mm = total_minutes % 60
    return f"{hh:02d}:{mm:02d}"


def build_logs(segments: list[dict], trip_start_date: date = None) -> list[dict]:
    """
    Convert flat HOS segments (absolute hours) into per-day Day objects.

    trip_start_date: the calendar date of hour 0. Defaults to today.
    """
    if trip_start_date is None:
        trip_start_date = date.today()

    # Collect all day indices that have activity
    if not segments:
        return []

    max_hour = max(seg["end"] for seg in segments)
    num_days = math.ceil(max_hour / 24) + 1

    days = []
    for day_idx in range(num_days):
        day_start = float(day_idx * 24)
        day_end = float((day_idx + 1) * 24)
        day_date = trip_start_date + timedelta(days=day_idx)

        day_segs = []
        covered_until = day_start
        day_miles = 0.0

        for seg in segments:
            seg_start = seg["start"]
            seg_end = seg["end"]

            # Skip if segment doesn't overlap this day
            if seg_end <= day_start or seg_start >= day_end:
                continue

            # Clip to this day's boundary
            clipped_start = max(seg_start, day_start)
            clipped_end = min(seg_end, day_end)
            duration = clipped_end - clipped_start
            if duration <= 1e-6:
                continue

            # Miles pro-rated by proportion of segment covered
            seg_duration = seg_end - seg_start
            proportion = duration / seg_duration if seg_duration > 0 else 0
            clipped_miles = seg.get("miles", 0.0) * proportion

            # Only carry the remark when the segment starts on this day
            # (avoid duplicating a remark that already appeared on a previous day)
            carry_remark = seg.get("remark") if clipped_start == seg_start else None

            day_segs.append({
                "status": seg["status"],
                "start": _hours_to_hhmm(clipped_start - day_start),
                "end": _hours_to_hhmm(clipped_end - day_start),
                "miles": round(clipped_miles, 2),
                "cumulative_miles": seg.get("cumulative_miles", 0.0),
                "location": seg.get("location"),
                "remark": carry_remark,
            })
            covered_until = max(covered_until, clipped_end)
            day_miles += clipped_miles

        # Fill any gap at end of day with off_duty if needed
        if covered_until < day_end and day_segs:
            remaining = day_end - covered_until
            if remaining > 1e-6:
                day_segs.append({
                    "status": "off_duty",
                    "start": _hours_to_hhmm(covered_until - day_start),
                    "end": "24:00",
                    "miles": 0.0,
                    "location": None,
                    "remark": None,
                })

        # Skip completely empty days
        if not day_segs:
            continue

        # Compute totals
        totals = {"off_duty": 0.0, "sleeper_berth": 0.0, "driving": 0.0, "on_duty": 0.0}
        for seg in day_segs:
            h_start = _hhmm_to_hours(seg["start"])
            h_end = _hhmm_to_hours(seg["end"])
            totals[seg["status"]] = round(totals.get(seg["status"], 0.0) + (h_end - h_start), 4)

        days.append({
            "date": day_date.isoformat(),
            "segments": day_segs,
            "totals": totals,
            "total_miles": round(day_miles, 2),
        })

    return days


def _hhmm_to_hours(hhmm: str) -> float:
    """Convert 'HH:MM' to fractional hours."""
    parts = hhmm.split(":")
    return int(parts[0]) + int(parts[1]) / 60.0
