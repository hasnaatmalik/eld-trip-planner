"""
eld/services/hos_engine.py

FMCSA HOS simulation engine (§395.3, 70-hour/8-day property-carrying driver).

Rules enforced:
- 11-hour driving limit per shift
- 14-hour on-duty window (non-extendable) per shift
- 30-minute break after 8 cumulative hours of driving
- 10 consecutive hours off-duty / sleeper-berth between shifts (resets 11/14 clocks)
- Split sleeper berth §395.1(g): 7 hr sleeper_berth + 3 hr off_duty pair satisfies
  the 10-hr requirement; neither period counts against the 14-hr window when paired.
  Triggered reactively (14-hr window expires, drive hours remain) and proactively
  (alternating with consolidated rests each time the 11-hr drive limit is reached,
  mimicking real-world dispatcher scheduling to spread sleeper time efficiently).
- 70-hour/8-day rolling cycle (current_cycle_used as starting balance)
- 34-hour restart injected automatically if 70-hr limit would be exceeded
- Fuel stop every 1,000 miles (30 min, on_duty status)
- 1-hour pickup and 1-hour dropoff (on_duty status)

Output: list of Segment dicts
  {
    "status": "off_duty" | "driving" | "on_duty" | "sleeper_berth",
    "start":  float,   # hours since start of trip (absolute clock)
    "end":    float,
    "miles":  float,   # miles driven in this segment (0 for non-driving)
    "cumulative_miles": float,  # total miles from trip start at segment begin
    "location": str | None,
    "remark":   str | None,
  }
"""

from dataclasses import dataclass, field
from typing import Optional


# ── Constants ──────────────────────────────────────────────────────────────────
MAX_DRIVING_PER_SHIFT = 11.0       # hours
MAX_ON_DUTY_WINDOW = 14.0          # hours (from first on-duty event of shift)
BREAK_TRIGGER_HOURS = 8.0          # cumulative driving before mandatory break
BREAK_DURATION = 0.5               # hours
REST_DURATION = 10.0               # hours (resets clocks)
RESTART_DURATION = 34.0            # hours (resets 70-hr cycle)
MAX_CYCLE_HOURS = 70.0             # 8-day cycle limit
FUEL_INTERVAL_MILES = 1000.0       # miles between fuel stops
FUEL_STOP_DURATION = 0.5           # hours
PICKUP_DURATION = 1.0              # hours, on_duty
DROPOFF_DURATION = 1.0             # hours, on_duty
MPH_ASSUMED = 55.0                 # fallback; we use real duration from OSRM


@dataclass
class SimState:
    clock: float = 0.0                    # absolute hours from trip start
    driving_this_shift: float = 0.0       # hours driven since last 10-hr rest
    on_duty_window_start: Optional[float] = None   # clock time when shift started
    driving_since_last_break: float = 0.0 # hours driven since last 30-min break
    cycle_used: float = 0.0               # total on-duty hours this 8-day cycle
    miles_since_fuel: float = 0.0         # miles since last fuel stop
    total_miles_driven: float = 0.0       # accumulated miles since start of trip
    rest_count: int = 0                  # incremented on every rest; drives split alternation
    segments: list = field(default_factory=list)

    def shift_elapsed(self) -> float:
        if self.on_duty_window_start is None:
            return 0.0
        return self.clock - self.on_duty_window_start

    def driving_remaining(self) -> float:
        return max(0.0, MAX_DRIVING_PER_SHIFT - self.driving_this_shift)

    def window_remaining(self) -> float:
        if self.on_duty_window_start is None:
            return MAX_ON_DUTY_WINDOW
        elapsed = self.shift_elapsed()
        return max(0.0, MAX_ON_DUTY_WINDOW - elapsed)

    def break_needed(self) -> bool:
        return self.driving_since_last_break >= BREAK_TRIGGER_HOURS

    def cycle_remaining(self) -> float:
        return max(0.0, MAX_CYCLE_HOURS - self.cycle_used)


def _add_segment(state: SimState, status: str, duration: float,
                 miles: float = 0.0, location: str = None, remark: str = None):
    """Append a segment to the simulation log."""
    if duration <= 0:
        return
    state.segments.append({
        "status": status,
        "start": round(state.clock, 6),
        "end": round(state.clock + duration, 6),
        "miles": round(miles, 4),
        "cumulative_miles": round(state.total_miles_driven, 4),
        "location": location,
        "remark": remark,
    })
    state.clock += duration
    state.total_miles_driven += miles


def _begin_shift(state: SimState):
    """Mark the start of a new 14-hour on-duty window."""
    if state.on_duty_window_start is None:
        state.on_duty_window_start = state.clock


def _take_rest(state: SimState, location: str = None):
    """
    Insert a consolidated 10-hour sleeper-berth rest, resetting shift clocks.
    OTR drivers rest in the sleeper berth, so this is logged as sleeper_berth
    (not off_duty). Resets: driving_this_shift, driving_since_last_break,
    on_duty_window_start.
    """
    remark = f"10-hr rest{' at ' + location.split(',')[0] if location else ''}"
    _add_segment(state, "sleeper_berth", REST_DURATION, location=location, remark=remark)
    state.driving_this_shift = 0.0
    state.driving_since_last_break = 0.0
    state.on_duty_window_start = None


def _take_34hr_restart(state: SimState, location: str = None):
    """
    Insert a 34-hour sleeper-berth restart, resetting the 70-hr cycle.
    Logged as sleeper_berth — the driver is parked and resting in the cab.
    Resets: driving_this_shift, driving_since_last_break,
    on_duty_window_start, cycle_used.
    """
    remark = f"34-hr restart{' at ' + location.split(',')[0] if location else ''}"
    _add_segment(state, "sleeper_berth", RESTART_DURATION, location=location, remark=remark)
    state.driving_this_shift = 0.0
    state.driving_since_last_break = 0.0
    state.on_duty_window_start = None
    state.cycle_used = 0.0  # full cycle reset


# ── Split sleeper berth constants (§395.1(g)) ──────────────────────────────────
SPLIT_SLEEPER_LONG = 7.0    # hours in the berth (minimum 7)
SPLIT_SLEEPER_SHORT = 3.0   # hours off-duty in cab / passenger seat


def _take_split_sleeper_berth(state: SimState, location: str = None):
    """
    Insert a §395.1(g) split-sleeper pair: 7-hour sleeper_berth + 3-hour off_duty.

    Together these 10 hours satisfy the off-duty requirement, but per the regs
    neither period individually counts against the 14-hour driving window when
    they are used as a matched pair.  Concretely:
      - Insert the 7-hr sleeper block WITHOUT clearing on_duty_window_start yet
        (the 14-hr window is suspended, not reset, during the first block).
      - Insert the 3-hr off_duty block.
      - Only after both blocks are inserted, clear on_duty_window_start and
        reset driving_this_shift / driving_since_last_break.

    Used when: 14-hr window exhausted but 11-hr drive limit not yet reached
    (driver benefits from the split because they keep unused drive hours).
    """
    loc_short = location.split(',')[0] if location else ''

    # First block: 7-hour sleeper berth
    remark_long = f"Sleeper berth (7 hr){' at ' + loc_short if loc_short else ''}"
    _add_segment(state, "sleeper_berth", SPLIT_SLEEPER_LONG,
                 location=location, remark=remark_long)
    # NOTE: on_duty_window_start intentionally NOT reset here —
    # the 14-hr clock is suspended, not cleared, during the first period.

    # Second block: 3-hour off-duty (paired with first block)
    remark_short = f"Sleeper split off-duty (3 hr){' at ' + loc_short if loc_short else ''}"
    _add_segment(state, "off_duty", SPLIT_SLEEPER_SHORT,
                 location=location, remark=remark_short)

    # After both blocks: reset shift clocks just like a full rest
    state.driving_this_shift = 0.0
    state.driving_since_last_break = 0.0
    state.on_duty_window_start = None


def _take_break(state: SimState, location: str = None):
    """Insert a 30-minute break (logged as off_duty)."""
    remark = f"30-min break{' at ' + location.split(',')[0] if location else ''}"
    _add_segment(state, "off_duty", BREAK_DURATION, location=location, remark=remark)
    state.driving_since_last_break = 0.0


def _do_on_duty(state: SimState, duration: float, location: str = None, remark: str = None):
    """
    Add an on-duty (not driving) block, handling cycle limit.
    May inject a 34-hr restart if needed.
    """
    _begin_shift(state)
    remaining = state.cycle_remaining()
    if duration > remaining:
        # Would exceed cycle — restart first
        _take_34hr_restart(state, location=location)
        _begin_shift(state)
    _add_segment(state, "on_duty", duration, location=location, remark=remark)
    state.cycle_used += duration


def _do_driving(state: SimState, distance_miles: float, duration_hours: float,
                start_location: str = None, end_location: str = None):
    """
    Drive a leg, splitting as needed to honour all HOS limits.
    Inserts breaks, rests (consolidated or split-sleeper), and fuel stops.

    Rest selection logic:
    - 34-hr restart: when the 70-hr cycle is exhausted.
    - Split sleeper §395.1(g) — reactive: when the 14-hr window runs out
      but the driver still has 11-hr driving hours remaining.
    - Split sleeper §395.1(g) — proactive: alternates with consolidated rest
      each time the 11-hr driving limit is hit (state.rest_count % 2 == 0
      → split; odd → consolidated), mimicking real-world dispatcher use.
    - Consolidated 10-hr rest: 11-hr limit hit on odd rest_count, or 14-hr
      window ran out with no drive hours left to save.
    - 30-min break (off_duty): after 8 cumulative driving hours.
    """
    remaining_miles = distance_miles
    remaining_hours = duration_hours
    speed = distance_miles / duration_hours if duration_hours > 0 else MPH_ASSUMED

    _begin_shift(state)

    while remaining_hours > 1e-6:
        # ── Check 30-min break ────────────────────────────────────────────────
        if state.driving_since_last_break >= BREAK_TRIGGER_HOURS:
            _take_break(state, location=start_location)
            # After break the 14-hr window is still ticking — check it
            if state.window_remaining() <= 0:
                # 14-hr expired after the break: use split only if drive hours remain
                if state.driving_remaining() > 1e-6:
                    _take_split_sleeper_berth(state, location=start_location)
                else:
                    _take_rest(state, location=start_location)
                _begin_shift(state)

        # ── How much can we drive right now? ───────────────────────────────────
        can_drive_shift = state.driving_remaining()
        can_drive_window = state.window_remaining()
        can_drive_break = max(0.0, BREAK_TRIGGER_HOURS - state.driving_since_last_break)
        can_drive_cycle = state.cycle_remaining()

        # Miles to next forced fuel stop
        miles_to_fuel = max(0.0, FUEL_INTERVAL_MILES - state.miles_since_fuel)
        hours_to_fuel = miles_to_fuel / speed if speed > 0 else float('inf')

        # The binding constraint for this sub-segment
        chunk_hours = min(
            remaining_hours,
            can_drive_shift,
            can_drive_window,
            can_drive_break,
            can_drive_cycle,
            hours_to_fuel,
        )

        if chunk_hours <= 1e-6:
            # All limits exhausted — determine which rest is needed
            if can_drive_cycle <= 1e-6:
                # 70-hr cycle exhausted → 34-hr restart (sleeper_berth); no alternation
                _take_34hr_restart(state, location=start_location)
            elif can_drive_window <= 1e-6 and can_drive_shift > 1e-6:
                # 14-hr window out, but 11-hr drive time remains → reactive split
                _take_split_sleeper_berth(state, location=start_location)
                state.rest_count += 1
            elif can_drive_shift <= 1e-6:
                # 11-hr limit hit — proactive alternation (split on even rest_count)
                if state.rest_count % 2 == 0:
                    _take_split_sleeper_berth(state, location=start_location)
                else:
                    _take_rest(state, location=start_location)
                state.rest_count += 1
            elif can_drive_window <= 1e-6:
                # 14-hr window out with no drive hours left to save → full rest
                _take_rest(state, location=start_location)
                state.rest_count += 1
            else:
                _take_break(state, location=start_location)
            _begin_shift(state)
            continue

        # ── Drive the chunk ───────────────────────────────────────────────────
        chunk_miles = chunk_hours * speed
        dest_short = end_location.split(',')[0] if end_location else ''
        drive_remark = f"En route to {dest_short}" if dest_short else "Driving"
        _add_segment(state, "driving", chunk_hours, miles=chunk_miles,
                     location=start_location, remark=drive_remark)
        state.driving_this_shift += chunk_hours
        state.driving_since_last_break += chunk_hours
        state.cycle_used += chunk_hours
        state.miles_since_fuel += chunk_miles
        remaining_hours -= chunk_hours
        remaining_miles -= chunk_miles

        # ── Fuel stop if milestone reached ────────────────────────────────────
        if state.miles_since_fuel >= FUEL_INTERVAL_MILES - 0.01:
            state.miles_since_fuel = 0.0
            # Only add fuel stop if there's still driving left
            if remaining_hours > 1e-6:
                loc_short = start_location.split(',')[0] if start_location else ''
                _do_on_duty(state, FUEL_STOP_DURATION, location=start_location,
                            remark=f"Fuel stop at {loc_short}" if loc_short else "Fuel stop")

        # ── Exhausted shift or window — take rest ─────────────────────────────
        if remaining_hours > 1e-6:
            if state.window_remaining() <= 1e-6 and state.driving_remaining() > 1e-6:
                # 14-hr window out, drive hours remain → reactive split sleeper
                _take_split_sleeper_berth(state, location=end_location)
                state.rest_count += 1
                _begin_shift(state)
            elif state.driving_remaining() <= 1e-6:
                # 11-hr limit hit — proactive alternation (split on even rest_count)
                if state.rest_count % 2 == 0:
                    _take_split_sleeper_berth(state, location=end_location)
                else:
                    _take_rest(state, location=end_location)
                state.rest_count += 1
                _begin_shift(state)
            elif state.window_remaining() <= 1e-6:
                # 14-hr window out with no drive hours saved → full rest
                _take_rest(state, location=end_location)
                state.rest_count += 1
                _begin_shift(state)


def simulate(
    current_location: str,
    pickup_location: str,
    dropoff_location: str,
    current_cycle_used: float,
    leg1: dict,   # {distance_miles, duration_hours} (current -> pickup)
    leg2: dict,   # {distance_miles, duration_hours} (pickup -> dropoff)
) -> list[dict]:
    """
    Run the full HOS simulation and return a flat list of Segment dicts.
    Sequence: [drive leg1 (current -> pickup)] [on_duty pickup 1hr] [drive leg2 (pickup -> dropoff)] [on_duty dropoff 1hr]
    """
    state = SimState(cycle_used=current_cycle_used)

    # 1) Drive leg 1: current → pickup
    _do_driving(
        state,
        distance_miles=leg1["distance_miles"],
        duration_hours=leg1["duration_hours"],
        start_location=current_location,
        end_location=pickup_location,
    )

    # 2) Pickup (On Duty, Not Driving) — 1 hour
    pickup_short = pickup_location.split(',')[0]
    _do_on_duty(state, PICKUP_DURATION, location=pickup_location,
                remark=f"Pickup at {pickup_short}")

    # 3) Drive leg 2: pickup → dropoff
    _do_driving(
        state,
        distance_miles=leg2["distance_miles"],
        duration_hours=leg2["duration_hours"],
        start_location=pickup_location,
        end_location=dropoff_location,
    )

    # 4) Dropoff (On Duty, Not Driving) — 1 hour
    dropoff_short = dropoff_location.split(',')[0]
    _do_on_duty(state, DROPOFF_DURATION, location=dropoff_location,
                remark=f"Dropoff at {dropoff_short}")

    return state.segments
