import React, { useEffect, useState } from "react";
import { AlertTriangle, ExternalLink, LocateFixed, MapPin, PlusCircle, Radio, Search } from "lucide-react";
import { apiFetch } from "../api";
import { GhanaMap } from "../components/GhanaMap";
import { IncidentPublic, MonitoringLocation, Observation, User } from "../types";
import {
  formatProvenanceLabel,
  formatUtcDateTime,
  formatVerificationLabel,
} from "../utils/scientificIntegrity";

interface LocationsPageProps {
  currentUser: User | null;
  initialLocationId?: number | null;
  onViewObservations?: (locationId: number) => void;
}

function getStationImage(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("labadi")) return "/images/station-labadi.jpg";
  if (n.includes("tema")) return "/images/station-tema.jpg";
  if (n.includes("jamestown")) return "/images/station-jamestown.jpg";
  if (n.includes("cape coast")) return "/images/station-cape-coast.jpg";
  if (n.includes("takoradi")) return "/images/station-takoradi.jpg";
  return "/images/ghana-coast-hero.jpg";
}

export const LocationsPage: React.FC<LocationsPageProps> = ({ currentUser, initialLocationId = null, onViewObservations }) => {
  const [locations, setLocations] = useState<MonitoringLocation[]>([]);
  const [incidents, setIncidents] = useState<IncidentPublic[]>([]);
  const [selectedLoc, setSelectedLoc] = useState<MonitoringLocation | null>(null);
  const [locSearch, setLocSearch] = useState("");
  const [regionFilter, setRegionFilter] = useState("");
  const [obsDateFilter, setObsDateFilter] = useState("");
  const [provenanceFilter, setProvenanceFilter] = useState("");
  const [verificationFilter, setVerificationFilter] = useState("");
  const [incidentCategoryFilter, setIncidentCategoryFilter] = useState("");
  const [incidentStatusFilter, setIncidentStatusFilter] = useState("");
  const [locObs, setLocObs] = useState<Observation[]>([]);
  const [loading, setLoading] = useState(true);
  const [obsLoading, setObsLoading] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [form, setForm] = useState({
    location_name: "",
    region: "Greater Accra",
    description: "",
    latitude: "",
    longitude: "",
    is_demonstration: false,
    has_active_sensor: false,
    sampling_frequency: "",
    next_expected_at: "",
  });
  const [selectedMapIncident, setSelectedMapIncident] = useState<IncidentPublic | null>(null);
  const [editingSchedule, setEditingSchedule] = useState(false);
  const [scheduleForm, setScheduleForm] = useState({
    sampling_frequency: "",
    next_expected_at: "",
    has_active_sensor: false,
  });
  const [msg, setMsg] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const loadLocations = async () => {
    setLoading(true);
    try {
      const [data, incData] = await Promise.all([
        apiFetch<MonitoringLocation[]>("/api/locations"),
        apiFetch<IncidentPublic[]>("/api/incidents/public").catch(() => []),
      ]);
      setLocations(data);
      setIncidents(incData);
      if (initialLocationId) {
        const target = data.find((l) => l.id === initialLocationId);
        if (target) {
          setSelectedLoc(target);
        } else if (data.length > 0 && !selectedLoc) {
          setSelectedLoc(data[0]);
        }
      } else if (data.length > 0 && !selectedLoc) {
        setSelectedLoc(data[0]);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLocations().catch((e) => setErr(e.message));
  }, []);

  useEffect(() => {
    if (initialLocationId && locations.length > 0) {
      const target = locations.find((l) => l.id === initialLocationId);
      if (target) setSelectedLoc(target);
    }
  }, [initialLocationId, locations]);

  useEffect(() => {
    if (!selectedLoc) return;
    setObsLoading(true);
    apiFetch<Observation[]>(`/api/observations?location_id=${selectedLoc.id}&limit=50`)
      .then(setLocObs)
      .catch(() => setLocObs([]))
      .finally(() => setObsLoading(false));
  }, [selectedLoc]);

  const fillCurrentGps = () => {
    if (!("geolocation" in navigator)) {
      setErr("Browser geolocation is not supported.");
      return;
    }
    setLocating(true);
    setErr(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((f) => ({
          ...f,
          latitude: pos.coords.latitude.toFixed(6),
          longitude: pos.coords.longitude.toFixed(6),
        }));
        setLocating(false);
      },
      () => {
        setErr("Unable to get current GPS location. Allow browser location access.");
        setLocating(false);
      },
      { enableHighAccuracy: false, timeout: 20000, maximumAge: 30000 }
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      const created = await apiFetch<MonitoringLocation>("/api/locations", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          latitude: parseFloat(form.latitude),
          longitude: parseFloat(form.longitude),
          sampling_frequency: form.sampling_frequency.trim() || null,
          next_expected_at: form.next_expected_at ? new Date(form.next_expected_at).toISOString() : null,
        }),
      });
      setMsg(`Registered monitoring location: ${created.location_name}`);
      setShowAddForm(false);
      setForm({
        location_name: "",
        region: "Greater Accra",
        description: "",
        latitude: "",
        longitude: "",
        is_demonstration: false,
        has_active_sensor: false,
        sampling_frequency: "",
        next_expected_at: "",
      });
      await loadLocations();
      setSelectedLoc(created);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-navy-900">
            Monitoring Locations &amp; Interactive Map
          </h1>
          <p className="mt-1 text-sm sm:text-base text-slate-600">
            Explore coastal monitoring sites in Ghana, inspect coordinates, and review associated observations.
          </p>
        </div>
        {(currentUser?.role === "researcher" || currentUser?.role === "admin") && (
          <button
            type="button"
            onClick={() => setShowAddForm(!showAddForm)}
            className="inline-flex items-center gap-2 rounded-lg bg-ocean-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-900"
          >
            <PlusCircle className="h-4 w-4" strokeWidth={2} />
            Register Location
          </button>
        )}
      </div>

      {msg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {err}
        </div>
      )}

      {showAddForm && currentUser && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-navy-900">Register New Monitoring Location</h2>
            <button
              type="button"
              onClick={fillCurrentGps}
              disabled={locating}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100"
            >
              <LocateFixed className="h-4 w-4" strokeWidth={2} />
              {locating ? "Getting GPS..." : "Use My Live GPS"}
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-semibold text-slate-700">Location Name</label>
              <input
                required
                value={form.location_name}
                onChange={(e) => setForm({ ...form, location_name: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none"
                placeholder="e.g., Elmina Lagoon Mouth"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700">Region / Coastal Area</label>
              <input
                required
                value={form.region}
                onChange={(e) => setForm({ ...form, region: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700">Latitude (-90 to 90)</label>
              <input
                required
                type="number"
                step="any"
                value={form.latitude}
                onChange={(e) => setForm({ ...form, latitude: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none"
                placeholder="5.0833"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700">Longitude (-180 to 180)</label>
              <input
                required
                type="number"
                step="any"
                value={form.longitude}
                onChange={(e) => setForm({ ...form, longitude: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none"
                placeholder="-1.3500"
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-semibold text-slate-700">Sampling Frequency (Optional)</label>
              <input
                value={form.sampling_frequency}
                onChange={(e) => setForm({ ...form, sampling_frequency: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none"
                placeholder="e.g., Weekly manual campaign or 15-min sensor"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700">Next Expected Observation (Optional)</label>
              <input
                type="datetime-local"
                value={form.next_expected_at}
                onChange={(e) => setForm({ ...form, next_expected_at: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700">Description</label>
            <textarea
              required
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap gap-6 text-sm">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.is_demonstration}
                onChange={(e) => setForm({ ...form, is_demonstration: e.target.checked })}
              />
              Demonstration location
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.has_active_sensor}
                onChange={(e) => setForm({ ...form, has_active_sensor: e.target.checked })}
              />
              Has active physical sensor deployed
            </label>
          </div>
          <div className="flex gap-2.5">
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-600"
            >
              Save Location
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Map & Station Filters */}
      {!loading && (() => {
        const regions = Array.from(new Set(locations.map((l) => l.region).filter(Boolean)));
        const incCategories = Array.from(new Set(incidents.map((i) => i.category).filter(Boolean)));
        const hasFilters = Boolean(
          regionFilter ||
            obsDateFilter ||
            provenanceFilter ||
            verificationFilter ||
            incidentCategoryFilter ||
            incidentStatusFilter ||
            locSearch.trim()
        );
        return (
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Map &amp; Station Filters
              </span>
              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setRegionFilter("");
                    setObsDateFilter("");
                    setProvenanceFilter("");
                    setVerificationFilter("");
                    setIncidentCategoryFilter("");
                    setIncidentStatusFilter("");
                    setLocSearch("");
                  }}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Reset filters
                </button>
              )}
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6 text-xs">
              <select
                aria-label="Filter by region"
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-slate-800"
              >
                <option value="">All Regions</option>
                {regions.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
              <input
                type="date"
                aria-label="Observation date from"
                value={obsDateFilter}
                onChange={(e) => setObsDateFilter(e.target.value)}
                title="Observations on or after date"
                className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-slate-800"
              />
              <select
                aria-label="Filter by data provenance"
                value={provenanceFilter}
                onChange={(e) => setProvenanceFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-slate-800"
              >
                <option value="">All Provenance</option>
                <option value="simulated_demo">Simulated Demo</option>
                <option value="manually_entered">Manually Entered</option>
                <option value="external_dataset">Imported Dataset</option>
                <option value="instrument_generated">Instrument Generated</option>
              </select>
              <select
                aria-label="Filter by verification status"
                value={verificationFilter}
                onChange={(e) => setVerificationFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-slate-800"
              >
                <option value="">All Verification</option>
                <option value="validated">Validated / Reviewed</option>
                <option value="under_review">Under Review</option>
                <option value="unreviewed">Unreviewed</option>
              </select>
              <select
                aria-label="Filter by incident category"
                value={incidentCategoryFilter}
                onChange={(e) => setIncidentCategoryFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-slate-800"
              >
                <option value="">All Incident Categories</option>
                {incCategories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                aria-label="Filter by incident status"
                value={incidentStatusFilter}
                onChange={(e) => setIncidentStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-slate-800"
              >
                <option value="">All Incident Statuses</option>
                <option value="submitted">Submitted</option>
                <option value="under_review">Under Review</option>
                <option value="verified">Verified</option>
                <option value="resolved">Resolved</option>
              </select>
            </div>
          </div>
        );
      })()}

      {/* Split Layout: Interactive Map on Left, Scrollable Location List on Right */}
      {loading ? (
        <div className="grid gap-6 lg:grid-cols-12 animate-pulse">
          <div className="lg:col-span-7 h-[480px] rounded-xl bg-slate-200" />
          <div className="lg:col-span-5 h-[480px] rounded-xl bg-slate-200" />
        </div>
      ) : (() => {
        const filteredLocations = locations.filter((loc) => {
          if (regionFilter && loc.region !== regionFilter) return false;
          if (locSearch.trim()) {
            const q = locSearch.toLowerCase();
            if (!loc.location_name.toLowerCase().includes(q) && !loc.region.toLowerCase().includes(q)) {
              return false;
            }
          }
          const latest = loc.latest_approved_observation;
          if (obsDateFilter && (!latest || latest.observation_date.slice(0, 10) < obsDateFilter)) {
            return false;
          }
          if (provenanceFilter && latest?.provenance_type !== provenanceFilter) {
            return false;
          }
          if (verificationFilter && latest?.verification_status !== verificationFilter) {
            return false;
          }
          return true;
        });

        const filteredIncidents = incidents.filter((inc) => {
          if (incidentCategoryFilter && inc.category !== incidentCategoryFilter) return false;
          if (incidentStatusFilter && inc.status !== incidentStatusFilter) return false;
          return true;
        });

        return (
        <div className="grid gap-6 lg:grid-cols-12 items-start">
          <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <GhanaMap
              locations={filteredLocations}
              incidents={filteredIncidents}
              selectedLocationId={selectedLoc?.id}
              onSelectLocation={(loc) => {
                setSelectedLoc(loc);
                setEditingSchedule(false);
              }}
              onSelectIncident={(inc) => setSelectedMapIncident(inc)}
              heightClass="h-[480px]"
            />
          </div>

          <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">
                All Locations ({locations.length})
              </h2>
            </div>
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={locSearch}
                onChange={(e) => setLocSearch(e.target.value)}
                placeholder="Filter by station or region..."
                className="w-full rounded-lg border border-slate-300 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-ocean-700 focus:bg-white focus:outline-none"
              />
            </div>
            {locations.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                No monitoring locations registered yet.
              </p>
            ) : (
              <div className="max-h-[460px] space-y-2.5 overflow-y-auto pr-1">
                {filteredLocations.map((loc) => (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => setSelectedLoc(loc)}
                    className={`w-full rounded-xl border p-3.5 text-left transition ${
                      selectedLoc?.id === loc.id
                        ? "border-ocean-700 bg-ocean-100/40 shadow-sm"
                        : "border-slate-200 bg-slate-50/50 hover:border-slate-300 hover:bg-white"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <img
                        src={getStationImage(loc.location_name)}
                        alt={loc.location_name}
                        className="h-14 w-20 shrink-0 rounded-lg object-cover border border-slate-200"
                      />
                      <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-bold text-navy-900">{loc.location_name}</div>
                      {loc.is_demonstration && (
                        <span className="shrink-0 rounded-full border border-slate-300 bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-800">
                          DEMO
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" strokeWidth={2} />
                      <span>
                        {loc.region} · {loc.latitude.toFixed(4)}, {loc.longitude.toFixed(4)}
                      </span>
                    </div>
                    <div className="mt-1.5 text-xs font-medium text-slate-600">
                      {loc.observation_count} observation(s) ·{" "}
                      {loc.has_active_sensor ? "Active sensor" : "No automated sensor"}
                    </div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {selectedMapIncident && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-amber-900">
                {selectedMapIncident.reference_number}
              </span>
              <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold uppercase text-amber-900 border border-amber-200">
                {selectedMapIncident.status.replace("_", " ")}
              </span>
              <span className="text-xs text-slate-600">{selectedMapIncident.category}</span>
            </div>
            <div className="font-bold text-navy-900">{selectedMapIncident.title}</div>
            <div className="text-xs text-slate-600">{selectedMapIncident.location_description}</div>
          </div>
          <div className="flex items-center gap-2">
            {selectedMapIncident.latitude != null && selectedMapIncident.longitude != null && (
              <a
                href={`https://www.google.com/maps?q=${selectedMapIncident.latitude},${selectedMapIncident.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100"
              >
                Google Maps <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={() => setSelectedMapIncident(null)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Selected Location Details & Observations */}
      {selectedLoc ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <img
              src={getStationImage(selectedLoc.location_name)}
              alt={selectedLoc.location_name}
              className="h-52 w-full object-cover"
            />
          </div>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-navy-900">{selectedLoc.location_name}</h2>
              <p className="mt-1 text-sm text-slate-600">
                {selectedLoc.region} · Coordinates: {selectedLoc.latitude.toFixed(5)}°,{" "}
                {selectedLoc.longitude.toFixed(5)}° ·{" "}
                <a
                  href={`https://www.google.com/maps?q=${selectedLoc.latitude},${selectedLoc.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-ocean-700 hover:underline"
                >
                  Open in Google Maps <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedLoc.is_demonstration && (
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-200 px-3 py-1 text-xs font-semibold text-slate-800">
                  <AlertTriangle className="h-3.5 w-3.5" /> Demonstration Location
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                <Radio className="h-3.5 w-3.5" />
                {selectedLoc.has_active_sensor ? "Active Sensor" : "Manual / Historical"}
              </span>
              {(currentUser?.role === "researcher" || currentUser?.role === "admin") && (
                <button
                  type="button"
                  onClick={() => {
                    setScheduleForm({
                      sampling_frequency: selectedLoc.sampling_frequency || "",
                      next_expected_at: selectedLoc.next_expected_at
                        ? selectedLoc.next_expected_at.slice(0, 16)
                        : "",
                      has_active_sensor: selectedLoc.has_active_sensor,
                    });
                    setEditingSchedule((v) => !v);
                  }}
                  className="rounded-full border border-ocean-700/30 bg-ocean-100/40 px-3 py-1 text-xs font-semibold text-ocean-700 hover:bg-ocean-100"
                >
                  {editingSchedule ? "Cancel Edit" : "Edit Sampling Schedule"}
                </button>
              )}
            </div>
          </div>

          {editingSchedule && (currentUser?.role === "researcher" || currentUser?.role === "admin") && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setErr(null);
                setMsg(null);
                try {
                  const updated = await apiFetch<MonitoringLocation>(`/api/locations/${selectedLoc.id}`, {
                    method: "PATCH",
                    body: JSON.stringify({
                      sampling_frequency: scheduleForm.sampling_frequency.trim() || null,
                      next_expected_at: scheduleForm.next_expected_at
                        ? new Date(scheduleForm.next_expected_at).toISOString()
                        : null,
                      has_active_sensor: scheduleForm.has_active_sensor,
                    }),
                  });
                  setMsg(`Updated sampling schedule for ${updated.location_name}.`);
                  setEditingSchedule(false);
                  await loadLocations();
                  setSelectedLoc(updated);
                } catch (e: any) {
                  setErr(e.message);
                }
              }}
              className="rounded-xl border border-ocean-700/20 bg-slate-50 p-4 space-y-3"
            >
              <div className="text-xs font-bold uppercase tracking-wider text-navy-900">
                Update Station Sampling Schedule &amp; Sensor Status
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Sampling Frequency</label>
                  <input
                    value={scheduleForm.sampling_frequency}
                    onChange={(e) => setScheduleForm({ ...scheduleForm, sampling_frequency: e.target.value })}
                    placeholder="e.g., Weekly manual campaign"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Next Expected Observation</label>
                  <input
                    type="datetime-local"
                    value={scheduleForm.next_expected_at}
                    onChange={(e) => setScheduleForm({ ...scheduleForm, next_expected_at: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
                <div className="flex items-end pb-1.5">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={scheduleForm.has_active_sensor}
                      onChange={(e) => setScheduleForm({ ...scheduleForm, has_active_sensor: e.target.checked })}
                    />
                    Operational automated sensor
                  </label>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-600"
                >
                  Save Schedule
                </button>
              </div>
            </form>
          )}

          <p className="text-sm sm:text-base text-slate-700 leading-relaxed">{selectedLoc.description}</p>
          <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:grid-cols-3 lg:grid-cols-6 text-xs">
            <div>
              <div className="font-semibold uppercase tracking-wider text-slate-500">Region</div>
              <div className="mt-0.5 text-sm font-bold text-navy-900">{selectedLoc.region}</div>
            </div>
            <div>
              <div className="font-semibold uppercase tracking-wider text-slate-500">Coordinates</div>
              <div className="mt-0.5 text-sm font-bold tabular-nums text-navy-900">
                {selectedLoc.latitude.toFixed(4)}°, {selectedLoc.longitude.toFixed(4)}°
              </div>
            </div>
            <div>
              <div className="font-semibold uppercase tracking-wider text-slate-500">Monitoring Status</div>
              <div className="mt-0.5 text-sm font-bold text-navy-900">
                {selectedLoc.is_demonstration ? "Demonstration Site" : "Field Station"}
              </div>
            </div>
            <div>
              <div className="font-semibold uppercase tracking-wider text-slate-500">Sampling Schedule</div>
              <div className="mt-0.5 text-sm font-bold text-navy-900">
                {selectedLoc.has_active_sensor ? "Operational Sensor" : "Planned / Manual Survey"}
              </div>
              <div className="text-[11px] text-slate-500">
                {selectedLoc.sampling_frequency || "Frequency not set"}
                {selectedLoc.next_expected_at ? ` · Next: ${formatUtcDateTime(selectedLoc.next_expected_at)}` : ""}
              </div>
            </div>
            <div>
              <div className="font-semibold uppercase tracking-wider text-slate-500">Latest Observation</div>
              <div className="mt-0.5 text-sm font-bold text-navy-900">
                {selectedLoc.latest_approved_observation?.ph != null
                  ? `${selectedLoc.latest_approved_observation.ph.toFixed(2)} pH`
                  : `${selectedLoc.observation_count} record(s)`}
              </div>
              <div className="text-[11px] text-slate-500">
                {selectedLoc.latest_approved_observation
                  ? formatProvenanceLabel(selectedLoc.latest_approved_observation.provenance_type)
                  : "No records"}
              </div>
            </div>
            <div>
              <div className="font-semibold uppercase tracking-wider text-slate-500">Last Measurement</div>
              <div className="mt-0.5 text-xs font-bold text-navy-900">
                {selectedLoc.latest_approved_observation
                  ? formatUtcDateTime(selectedLoc.latest_approved_observation.observation_date)
                  : "—"}
              </div>
              <div className="text-[11px] text-slate-500">
                {selectedLoc.latest_approved_observation
                  ? formatVerificationLabel(
                      selectedLoc.latest_approved_observation.verification_status,
                      selectedLoc.latest_approved_observation.provenance_type
                    )
                  : "—"}
              </div>
            </div>
          </div>

          <div id="station-observations" className="border-t border-slate-200 pt-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-navy-900">
                Associated Observations ({locObs.length})
              </h3>
              <button
                type="button"
                onClick={() => {
                  if (
                    onViewObservations &&
                    (currentUser?.role === "researcher" || currentUser?.role === "admin")
                  ) {
                    onViewObservations(selectedLoc.id);
                  } else {
                    document
                      .getElementById("station-observations")
                      ?.scrollIntoView({ behavior: "smooth" });
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-ocean-700/30 bg-ocean-100/40 px-3 py-1.5 text-xs font-semibold text-ocean-700 hover:bg-ocean-100"
              >
                View all observations →
              </button>
            </div>
            {obsLoading ? (
              <div className="h-24 animate-pulse rounded-lg bg-slate-100" />
            ) : locObs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600">
                No observations available for this location under your current access level.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b-2 border-slate-200 bg-slate-50 text-slate-700">
                      <th className="px-3.5 py-3 font-semibold">Code</th>
                      <th className="px-3.5 py-3 font-semibold">Date</th>
                      <th className="px-3.5 py-3 font-semibold">pH</th>
                      <th className="px-3.5 py-3 font-semibold">Temp (°C)</th>
                      <th className="px-3.5 py-3 font-semibold">Salinity (PSU)</th>
                      <th className="px-3.5 py-3 font-semibold">DO (mg/L)</th>
                      <th className="px-3.5 py-3 font-semibold">Status / Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {locObs.map((o) => (
                      <tr key={o.id} className="even:bg-slate-50/70 hover:bg-ocean-100/20">
                        <td className="px-3.5 py-3 font-semibold text-navy-900">
                          {o.observation_code}
                        </td>
                        <td className="px-3.5 py-3 text-xs text-slate-700 whitespace-nowrap">
                          {formatUtcDateTime(o.observation_date)}
                        </td>
                        <td className="px-3.5 py-3 font-medium text-teal-800">
                          {o.ph !== null ? o.ph.toFixed(2) : "—"}
                        </td>
                        <td className="px-3.5 py-3 text-slate-800">
                          {o.temperature !== null ? o.temperature.toFixed(1) : "—"}
                        </td>
                        <td className="px-3.5 py-3 text-slate-800">
                          {o.salinity !== null ? o.salinity.toFixed(1) : "—"}
                        </td>
                        <td className="px-3.5 py-3 text-slate-800">
                          {o.dissolved_oxygen !== null ? o.dissolved_oxygen.toFixed(2) : "—"}
                        </td>
                        <td className="px-3.5 py-3">
                          <div className="flex flex-col gap-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {o.provenance_type === "simulated_demo" ? (
                                <span className="rounded-full border border-slate-300 bg-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-800">
                                  SIMULATED DATA
                                </span>
                              ) : (
                                <span className="rounded-full border border-sky-200 bg-sky-100 px-2.5 py-0.5 text-[11px] font-semibold text-sky-900">
                                  {formatProvenanceLabel(o.provenance_type)}
                                </span>
                              )}
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                  o.provenance_type === "simulated_demo"
                                    ? "bg-slate-100 text-slate-700"
                                    : o.verification_status === "validated"
                                    ? "bg-emerald-100 text-emerald-900"
                                    : o.verification_status === "rejected"
                                    ? "bg-red-100 text-red-900"
                                    : "bg-amber-100 text-amber-900"
                                }`}
                              >
                                {formatVerificationLabel(o.verification_status, o.provenance_type)}
                              </span>
                            </div>
                            <span className="text-[11px] text-slate-500">
                              {o.provenance_type === "simulated_demo"
                                ? `Field validation: Not performed · ${o.measurement_method}`
                                : `${o.measurement_method} · ${o.instrument}`}
                              {o.sampling_depth_m != null ? ` · Depth: ${o.sampling_depth_m}m` : ""}
                              {o.qc_status ? ` · QC: ${o.qc_status.replace("_", " ").toUpperCase()}` : ""}
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Select a monitoring location to view details.
        </div>
      )}
    </div>
  );
};
