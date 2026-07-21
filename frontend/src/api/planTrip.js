/**
 * api/planTrip.js
 * Fetch wrapper for POST /api/plan-trip/
 */

// Normalize base URL to always end with /api/plan-trip/
let envUrl = (import.meta.env.VITE_API_URL || "http://localhost:8000/api").trim();

// Remove trailing slash
if (envUrl.endsWith("/")) {
  envUrl = envUrl.slice(0, -1);
}

// Ensure /api is present in base path
if (!envUrl.endsWith("/api")) {
  envUrl = `${envUrl}/api`;
}

const API_ENDPOINT = `${envUrl}/plan-trip/`;

/**
 * @param {Object} params
 * @param {string} params.current_location
 * @param {string} params.pickup_location
 * @param {string} params.dropoff_location
 * @param {number} params.current_cycle_used
 * @returns {Promise<Object>}
 */
export async function planTrip(params) {
  let response;
  try {
    response = await fetch(API_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
  } catch (netErr) {
    throw new Error(
      "Network connection error. Please verify your internet connection or backend API URL."
    );
  }

  const rawText = await response.text();
  let data;
  try {
    data = JSON.parse(rawText);
  } catch (jsonErr) {
    if (response.status === 502 || response.status === 503) {
      throw new Error(
        "The backend server is spinning up on Render (free tier cold start). Please wait ~20 seconds and click Plan Trip again."
      );
    }
    if (!response.ok) {
      throw new Error(
        `Server returned HTTP ${response.status} (${response.statusText}). Check your VITE_API_URL.`
      );
    }
    throw new Error("Invalid response format received from server.");
  }

  if (!response.ok) {
    const message = data?.error || data?.detail || `Server error (${response.status})`;
    throw new Error(message);
  }

  return data;
}
