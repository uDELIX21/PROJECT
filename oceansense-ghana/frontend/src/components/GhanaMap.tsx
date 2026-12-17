import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import {
  AlertTriangle,
  Crosshair,
  ExternalLink,
  LocateFixed,
  MapPin,
  Navigation,
  WifiOff,
} from "lucide-react";
import { IncidentPublic, MonitoringLocation } from "../types";

interface GhanaMapProps {
  locations: MonitoringLocation[];
  incidents?: IncidentPublic[];
  selectedLocationId?: number | null;
  onSelectLocation?: (loc: MonitoringLocation) => void;
  onSelectIncident?: (inc: IncidentPublic) => void;
  heightClass?: string;
}

interface LivePosition {
  lat: number;
  lon: number;
  accuracy: number;
  updatedAt: string;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export const GhanaMap: React.FC<GhanaMapProps> = ({
  locations,
  incidents = [],
  selectedLocationId,
  onSelectLocation,
  onSelectIncident,
  heightClass = "h-80",
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);
  const liveLayerRef = useRef<L.LayerGroup | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const hasCenteredOnLiveRef = useRef(false);

  const [tilesOffline, setTilesOffline] = useState(false);
  const [paramFilter, setParamFilter] = useState<"all" | "ph" | "temperature" | "salinity" | "dissolved_oxygen">("all");
  const [showStations, setShowStations] = useState(true);
  const [showIncidents, setShowIncidents] = useState(true);
  const [tracking, setTracking] = useState(false);
  const [locating, setLocating] = useState(false);
  const [livePos, setLivePos] = useState<LivePosition | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [5.35, -0.75],
      zoom: 7,
      zoomControl: true,
    });

    const tileLayer = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 18,
    });

    let errorCount = 0;
    tileLayer.on("tileerror", () => {
      errorCount += 1;
      if (errorCount >= 3) {
        setTilesOffline(true);
      }
    });
    tileLayer.on("tileload", () => {
      setTilesOffline(false);
    });

    tileLayer.addTo(map);
    markersRef.current = L.layerGroup().addTo(map);
    liveLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      if (watchIdRef.current !== null && "geolocation" in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      map.remove();
      mapRef.current = null;
      markersRef.current = null;
      liveLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = markersRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const bounds: [number, number][] = [];

    if (showStations) {
      locations.forEach((loc) => {
        const obs = loc.latest_approved_observation;
        if (paramFilter !== "all") {
          const v = obs ? obs[paramFilter] : null;
          if (v === null || v === undefined) return;
        }
        const isSelected = loc.id === selectedLocationId;
        const fill = loc.has_active_sensor ? "#059669" : "#2563eb";
        const size = isSelected ? 22 : 16;
        const icon = L.divIcon({
          className: "",
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
          html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${fill};border:${isSelected ? "3px solid #0B1F3A" : "2.5px solid #ffffff"};box-shadow:0 2px 6px rgba(0,0,0,0.35);"></div>`,
        });
        const marker = L.marker([loc.latitude, loc.longitude], { icon });

        const phStr = obs?.ph !== null && obs?.ph !== undefined ? obs.ph.toFixed(2) : "—";
        const tempStr = obs?.temperature !== null && obs?.temperature !== undefined ? `${obs.temperature.toFixed(1)} °C` : "—";
        const salStr = obs?.salinity !== null && obs?.salinity !== undefined ? `${obs.salinity.toFixed(1)} PSU` : "—";
        const doStr = obs?.dissolved_oxygen !== null && obs?.dissolved_oxygen !== undefined ? `${obs.dissolved_oxygen.toFixed(2)} mg/L` : "—";

        const gmapsUrl = `https://www.google.com/maps?q=${loc.latitude},${loc.longitude}`;
        const gmapsDirUrl = `https://www.google.com/maps/dir/?api=1&destination=${loc.latitude},${loc.longitude}`;

        marker.bindPopup(
          `<div style="min-width:225px;font-family:system-ui,sans-serif">
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#0F766E;letter-spacing:0.04em">Monitoring Station</div>
            <div style="font-weight:800;font-size:14px;color:#0B1F3A;margin-top:2px">${loc.location_name}</div>
            <div style="font-size:12px;color:#475569">${loc.region} · ${loc.latitude.toFixed(4)}°N, ${loc.longitude.toFixed(4)}°E</div>
            <div style="margin-top:8px;display:grid;grid-template-columns:1fr 1fr;gap:4px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:6px;font-size:11px">
              <div><strong>pH:</strong> ${phStr}</div>
              <div><strong>Temp:</strong> ${tempStr}</div>
              <div><strong>Salinity:</strong> ${salStr}</div>
              <div><strong>DO:</strong> ${doStr}</div>
            </div>
            ${loc.is_demonstration ? '<div style="font-size:10px;font-weight:700;color:#b45309;margin-top:5px">DEMONSTRATION SITE · Not an active permanent sensor</div>' : '<div style="font-size:10px;font-weight:700;color:#047857;margin-top:5px">FIELD MONITORING STATION</div>'}
            <div style="margin-top:6px;display:flex;gap:10px;font-size:11px">
              <a href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" style="color:#145374;font-weight:600;text-decoration:underline">Google Maps</a>
              <a href="${gmapsDirUrl}" target="_blank" rel="noopener noreferrer" style="color:#0F766E;font-weight:600;text-decoration:underline">Directions</a>
            </div>
          </div>`
        );

        marker.on("click", () => {
          if (onSelectLocation) onSelectLocation(loc);
        });

        marker.addTo(group);
        bounds.push([loc.latitude, loc.longitude]);
      });
    }

    if (showIncidents) {
      incidents.forEach((inc) => {
        if (inc.latitude === null || inc.longitude === null) return;
        const isVerified = inc.status === "verified" || inc.status === "resolved";
        const bg = isVerified ? "#dc2626" : "#ea580c";
        const icon = L.divIcon({
          className: "",
          iconSize: [14, 14],
          iconAnchor: [7, 7],
          html: `<div style="width:14px;height:14px;transform:rotate(45deg);background:${bg};border:2px solid #ffffff;box-shadow:0 2px 5px rgba(0,0,0,0.35);"></div>`,
        });
        const incMarker = L.marker([inc.latitude, inc.longitude], { icon });
        const gmapsUrl = `https://www.google.com/maps?q=${inc.latitude},${inc.longitude}`;
        incMarker.bindPopup(
          `<div style="min-width:200px;font-family:system-ui,sans-serif">
            <div style="font-size:10px;font-weight:800;color:#dc2626;letter-spacing:0.04em">POLLUTION REPORT · ${inc.reference_number}</div>
            <div style="font-weight:700;color:#0B1F3A;margin-top:2px">${inc.title}</div>
            <div style="font-size:11px;color:#475569">${inc.category} · ${inc.status.replace("_", " ").toUpperCase()}</div>
            <div style="font-size:11px;color:#64748b;margin-top:3px">${inc.latitude.toFixed(4)}°N, ${inc.longitude.toFixed(4)}°E</div>
            <div style="margin-top:6px;font-size:11px">
              <a href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" style="color:#145374;font-weight:600;text-decoration:underline">Open in Google Maps</a>
            </div>
          </div>`
        );
        incMarker.on("click", () => {
          if (onSelectIncident) onSelectIncident(inc);
        });
        incMarker.addTo(group);
        bounds.push([inc.latitude, inc.longitude]);
      });
    }

    if (bounds.length > 0 && !tracking && !livePos) {
      map.fitBounds(bounds, { padding: [32, 32], maxZoom: 10 });
    }
  }, [locations, incidents, selectedLocationId, onSelectLocation, onSelectIncident, tracking, livePos, paramFilter, showStations, showIncidents]);

  useEffect(() => {
    const map = mapRef.current;
    const liveGroup = liveLayerRef.current;
    if (!map || !liveGroup) return;

    liveGroup.clearLayers();
    if (!livePos) return;

    L.circle([livePos.lat, livePos.lon], {
      radius: Math.min(livePos.accuracy, 2500),
      color: "#4f46e5",
      weight: 1,
      fillColor: "#6366f1",
      fillOpacity: 0.15,
    }).addTo(liveGroup);

    const userMarker = L.circleMarker([livePos.lat, livePos.lon], {
      radius: 9,
      color: "#ffffff",
      weight: 3,
      fillColor: "#4f46e5",
      fillOpacity: 1,
    });
    userMarker.bindPopup(
      `<div>
        <div style="font-weight:700;color:#1d4ed8">Your Exact Live Location</div>
        <div style="font-size:11px">${livePos.lat.toFixed(5)}°, ${livePos.lon.toFixed(5)}° (±${Math.round(livePos.accuracy)} m)</div>
        <a href="https://www.google.com/maps?q=${livePos.lat},${livePos.lon}" target="_blank" rel="noopener noreferrer" style="font-size:11px;color:#145374;font-weight:600;text-decoration:underline">Open in Google Maps</a>
      </div>`
    );
    userMarker.addTo(liveGroup);
  }, [livePos]);

  const applyPosition = (pos: GeolocationPosition) => {
    const next: LivePosition = {
      lat: pos.coords.latitude,
      lon: pos.coords.longitude,
      accuracy: pos.coords.accuracy,
      updatedAt: new Date().toLocaleTimeString(),
    };
    setLivePos(next);
    setLocating(false);
    setGeoError(null);
    if (mapRef.current && !hasCenteredOnLiveRef.current) {
      hasCenteredOnLiveRef.current = true;
      mapRef.current.flyTo([next.lat, next.lon], 14, { duration: 0.8 });
    }
  };

  const handleGeoError = (err: GeolocationPositionError, highAccuracyTried: boolean) => {
    if (highAccuracyTried && (err.code === 2 || err.code === 3)) {
      // Fallback to standard Wi-Fi / network location for Windows 11 laptops without hardware GPS
      navigator.geolocation.getCurrentPosition(
        applyPosition,
        (fallbackErr) => {
          setLocating(false);
          setTracking(false);
          if (fallbackErr.code === 1) {
            setGeoError(
              "Location permission denied. Allow location in your browser address bar AND enable Windows Settings → Privacy & security → Location."
            );
          } else {
            setGeoError(
              "Windows could not determine your location. Turn on Wi-Fi and check Windows Settings → Privacy & security → Location → Location services."
            );
          }
        },
        { enableHighAccuracy: false, timeout: 20000, maximumAge: 30000 }
      );
      return;
    }

    setLocating(false);
    if (err.code === 1) {
      setTracking(false);
      setGeoError(
        "Location permission denied. Click the lock/site-settings icon in your browser address bar to allow Location, and ensure Windows Location Services are ON."
      );
    } else if (err.code === 2) {
      setGeoError(
        "Location unavailable. Check that Windows Settings → Privacy & security → Location is turned ON."
      );
    } else {
      setGeoError("Location request timed out. Try clicking 'Track My Live Location' again.");
    }
  };

  const toggleLiveTracking = () => {
    setGeoError(null);
    if (tracking) {
      if (watchIdRef.current !== null && "geolocation" in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      setTracking(false);
      setLocating(false);
      hasCenteredOnLiveRef.current = false;
      return;
    }

    if (!("geolocation" in navigator)) {
      setGeoError("Your browser does not support device GPS / location tracking.");
      return;
    }

    if (!window.isSecureContext) {
      setGeoError(
        "Live GPS requires localhost/127.0.0.1 or HTTPS. Open the app at http://127.0.0.1:8000."
      );
      return;
    }

    setTracking(true);
    setLocating(true);
    hasCenteredOnLiveRef.current = false;

    navigator.geolocation.getCurrentPosition(
      applyPosition,
      (err) => handleGeoError(err, true),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 10000 }
    );

    watchIdRef.current = navigator.geolocation.watchPosition(
      applyPosition,
      () => {
        // Keep watching silently if occasional watch update times out
      },
      { enableHighAccuracy: false, timeout: 25000, maximumAge: 10000 }
    );
  };

  const centerOnLive = () => {
    if (livePos && mapRef.current) {
      mapRef.current.flyTo([livePos.lat, livePos.lon], 14, { duration: 0.6 });
    }
  };

  let nearestLoc: { loc: MonitoringLocation; km: number } | null = null;
  if (livePos && locations.length > 0) {
    locations.forEach((loc) => {
      const km = haversineKm(livePos.lat, livePos.lon, loc.latitude, loc.longitude);
      if (!nearestLoc || km < nearestLoc.km) {
        nearestLoc = { loc, km };
      }
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-teal-700" /> Monitoring Station
          </span>
          {incidents.some((i) => i.latitude !== null && i.longitude !== null) && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-red-600" /> Incident Report
            </span>
          )}
          {livePos && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-blue-600" /> Your Live Location
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {livePos && (
            <button
              type="button"
              onClick={centerOnLive}
              className="inline-flex items-center gap-1 rounded-lg border border-blue-300 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100"
            >
              <Crosshair className="h-3.5 w-3.5" /> Center on Me
            </button>
          )}
          <button
            type="button"
            onClick={toggleLiveTracking}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tracking
                ? "bg-blue-600 text-white hover:bg-blue-700"
                : "border border-slate-300 bg-white text-navy-900 hover:bg-slate-50"
            }`}
          >
            <LocateFixed className="h-3.5 w-3.5" />
            {locating
              ? "Locating..."
              : tracking
              ? "Live Tracking Active (Stop)"
              : "Track My Live Location"}
          </button>
        </div>
      </div>

      {geoError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          {geoError}
        </div>
      )}

      {livePos && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs text-blue-950">
          <div>
            <span className="font-semibold">Exact Live Location:</span>{" "}
            <span className="font-mono">
              {livePos.lat.toFixed(5)}°, {livePos.lon.toFixed(5)}°
            </span>{" "}
            (±{Math.round(livePos.accuracy)} m · updated {livePos.updatedAt})
            {nearestLoc && (
              <span className="ml-2 text-blue-800">
                · Nearest coastal site: <strong>{(nearestLoc as { loc: MonitoringLocation; km: number }).loc.location_name}</strong> (
                {(nearestLoc as { loc: MonitoringLocation; km: number }).km.toFixed(1)} km)
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <a
              href={`https://www.google.com/maps?q=${livePos.lat},${livePos.lon}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
            >
              Open in Google Maps <ExternalLink className="h-3 w-3" />
            </a>
            {nearestLoc && (
              <a
                href={`https://www.google.com/maps/dir/?api=1&origin=${livePos.lat},${livePos.lon}&destination=${(nearestLoc as { loc: MonitoringLocation; km: number }).loc.latitude},${(nearestLoc as { loc: MonitoringLocation; km: number }).loc.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
              >
                <Navigation className="h-3 w-3" /> Directions to Nearest
              </a>
            )}
          </div>
        </div>
      )}

      {tilesOffline && (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div>
            <span className="font-semibold">Offline Map Fallback Active:</span> Online OpenStreetMap tiles could not load (no internet connection). All monitoring locations, coordinates, and stored observations remain fully accessible below.
          </div>
        </div>
      )}

      {/* Map Parameter & Layer Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 font-semibold text-slate-600">Parameter:</span>
          {[
            { key: "all", label: "All" },
            { key: "ph", label: "pH" },
            { key: "temperature", label: "Temp (°C)" },
            { key: "salinity", label: "Salinity (PSU)" },
            { key: "dissolved_oxygen", label: "DO (mg/L)" },
          ].map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setParamFilter(p.key as any)}
              className={`rounded-md px-2 py-1 font-semibold transition ${
                paramFilter === p.key
                  ? "bg-navy-900 text-white"
                  : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={showStations}
              onChange={(e) => setShowStations(e.target.checked)}
              className="accent-teal-700"
            />
            Stations
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={showIncidents}
              onChange={(e) => setShowIncidents(e.target.checked)}
              className="accent-red-600"
            />
            Reports
          </label>
        </div>
      </div>

      <div
        ref={containerRef}
        className={`relative z-0 isolate w-full rounded-xl border border-slate-200 bg-slate-100 ${heightClass}`}
      />

      {/* Map Symbol Legend */}
      <div className="flex flex-wrap items-center gap-4 rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 text-[11px] text-slate-700">
        <span className="font-bold uppercase tracking-wider text-slate-500">Legend:</span>
        <span className="inline-flex items-center gap-1.5 font-medium">
          <span className="h-3 w-3 rounded-full border-2 border-white bg-blue-600 shadow-sm" />
          Monitoring Station
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium">
          <span className="h-3 w-3 rounded-full border-2 border-white bg-emerald-600 shadow-sm" />
          Active Instrument Station
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium">
          <span className="h-2.5 w-2.5 rotate-45 border border-white bg-orange-600 shadow-sm" />
          Submitted Incident
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium">
          <span className="h-2.5 w-2.5 rotate-45 border border-white bg-red-600 shadow-sm" />
          Verified Critical Incident
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium">
          <span className="h-3 w-3 rounded-full border-2 border-white bg-indigo-600 shadow-sm" />
          Your Live GPS
        </span>
      </div>

      {tilesOffline && locations.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {locations.map((loc) => (
            <button
              key={loc.id}
              type="button"
              onClick={() => onSelectLocation && onSelectLocation(loc)}
              className={`flex items-start gap-2 rounded-lg border p-2.5 text-left text-xs transition ${
                loc.id === selectedLocationId
                  ? "border-ocean-700 bg-ocean-100/50"
                  : "border-slate-200 bg-white hover:border-slate-300"
              }`}
            >
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
              <div>
                <div className="font-semibold text-navy-900">{loc.location_name}</div>
                <div className="text-slate-600">
                  {loc.region} · {loc.latitude.toFixed(4)}, {loc.longitude.toFixed(4)}
                </div>
                {loc.is_demonstration && (
                  <span className="mt-1 inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                    <AlertTriangle className="h-3 w-3" /> Demonstration
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
