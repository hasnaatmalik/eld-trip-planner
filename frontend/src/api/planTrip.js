/**
 * api/planTrip.js
 * Fetch wrapper for POST /api/plan-trip/
 */

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8000/api";

/**
 * @param {Object} params
 * @param {string} params.current_location
 * @param {string} params.pickup_location
 * @param {string} params.dropoff_location
 * @param {number} params.current_cycle_used
 * @returns {Promise<Object>}
 */
export async function planTrip(params) {
  const response = await fetch(`${API_BASE}/plan-trip/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });

  const data = await response.json();

  if (!response.ok) {
    const message = data?.error || data?.detail || "Unknown error from server";
    throw new Error(message);
  }

  return data;
}
