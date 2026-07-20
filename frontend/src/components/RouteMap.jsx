/**
 * components/RouteMap.jsx
 * Leaflet map: plots full polyline + custom SVG markers for each stop type.
 * Uses CartoDB dark tiles for the dark-mode aesthetic.
 */
import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

// ── Marker icon SVG templates ──────────────────────────────────────────────
const MARKER_SVGS = {
  current: { color: "#D97706", symbol: "◉", label: "Current" },
  pickup:  { color: "#4ADE80", symbol: "▲", label: "Pickup"  },
  dropoff: { color: "#F87171", symbol: "■", label: "Dropoff" },
  fuel:    { color: "#60A5FA", symbol: "⛽", label: "Fuel"    },
  rest:    { color: "#C084FC", symbol: "◯", label: "Rest"    },
};

function makeSvgIcon(type) {
  const cfg = MARKER_SVGS[type] || MARKER_SVGS.current;
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="28" height="36" viewBox="0 0 28 36">
      <rect x="2" y="2" width="24" height="24" rx="3" fill="${cfg.color}" stroke="#0A0A0A" stroke-width="1.5"/>
      <polygon points="14,34 6,26 22,26" fill="${cfg.color}"/>
      <text x="14" y="18" text-anchor="middle" dominant-baseline="middle"
            font-family="JetBrains Mono, monospace" font-size="11" font-weight="700"
            fill="#000" letter-spacing="-0.5">${type.slice(0,2).toUpperCase()}</text>
    </svg>`;
  return L.divIcon({
    html: svg,
    iconSize: [28, 36],
    iconAnchor: [14, 36],
    popupAnchor: [0, -36],
    className: "",
  });
}

const TILE_URL =
  "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png";
const TILE_ATTR =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';

export default function RouteMap({ loading, result }) {
  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const layersRef = useRef([]);

  // Init map once
  useEffect(() => {
    if (mapInstanceRef.current) return;
    const map = L.map(mapRef.current, {
      center: [37.5, -96],
      zoom: 4,
      zoomControl: true,
    });
    L.tileLayer(TILE_URL, { attribution: TILE_ATTR, maxZoom: 19 }).addTo(map);
    mapInstanceRef.current = map;
    return () => {
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  // Update layers when result changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    // Clear previous layers
    layersRef.current.forEach((l) => map.removeLayer(l));
    layersRef.current = [];

    if (!result?.route) return;

    const { polyline, stops } = result.route;

    // Draw polyline
    if (polyline && polyline.length > 1) {
      const line = L.polyline(polyline, {
        color: "#D97706",
        weight: 2.5,
        opacity: 0.85,
      }).addTo(map);
      layersRef.current.push(line);
      map.fitBounds(line.getBounds(), { padding: [32, 32] });
    }

    // Draw stop markers
    if (stops) {
      stops.forEach((stop) => {
        const marker = L.marker([stop.lat, stop.lng], {
          icon: makeSvgIcon(stop.type),
        })
          .bindPopup(
            `<div style="font-family:monospace;font-size:12px;color:#fff;background:#111;padding:6px 8px;border-radius:3px;border:1px solid #333">
              <strong style="color:${MARKER_SVGS[stop.type]?.color || "#fff"}">${stop.type.toUpperCase()}</strong><br/>
              <span style="color:#aaa">${stop.label}</span>
            </div>`,
            { className: "dark-popup" }
          )
          .addTo(map);
        layersRef.current.push(marker);
      });
    }
  }, [result]);

  return (
    <div className="map-panel">
      {loading && (
        <div
          className="skeleton skeleton--map"
          style={{ position: "absolute", inset: 0, zIndex: 500 }}
        />
      )}
      <div ref={mapRef} style={{ height: "100%", width: "100%" }} />
      <style>{`
        .dark-popup .leaflet-popup-content-wrapper {
          background: transparent;
          box-shadow: none;
          padding: 0;
        }
        .dark-popup .leaflet-popup-tip { background: #222; }
      `}</style>
    </div>
  );
}
