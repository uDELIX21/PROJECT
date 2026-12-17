import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, FileUp, LocateFixed, Search, ShieldCheck } from "lucide-react";
import { apiFetch } from "../api";
import { IncidentHistoryResponse, IncidentPublic } from "../types";

const CATEGORIES = [
  "Marine plastic pollution",
  "Oil pollution or suspected oil spills",
  "Illegal dumping",
  "Dead marine animals",
  "Destructive fishing activities",
  "Coastal habitat degradation",
  "Other marine environmental concerns",
];

const INPUT_CLASS =
  "mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-ocean-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-ocean-700/20";

interface ReportIncidentPageProps {
  initialTrackRef?: string;
}

export const ReportIncidentPage: React.FC<ReportIncidentPageProps> = ({ initialTrackRef = "" }) => {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [description, setDescription] = useState("");
  const [locationDescription, setLocationDescription] = useState("");
  const [incidentDate, setIncidentDate] = useState(
    new Date().toISOString().slice(0, 16)
  );
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [contactInfo, setContactInfo] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{
    reference_number: string;
    status: string;
    duplicate_warning: string | null;
  } | null>(null);

  const [trackRef, setTrackRef] = useState(initialTrackRef);
  const [trackedIncident, setTrackedIncident] = useState<IncidentPublic | null>(null);
  const [trackedHistory, setTrackedHistory] = useState<IncidentHistoryResponse | null>(null);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [recentPublicRefs, setRecentPublicRefs] = useState<IncidentPublic[]>([]);

  const handleUseGps = () => {
    if (!("geolocation" in navigator)) {
      setSubmitError("Browser geolocation is not supported on this device.");
      return;
    }
    setLocating(true);
    setSubmitError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        setLocating(false);
      },
      () => {
        setSubmitError("Unable to read live GPS location. Please allow location access in Windows and your browser.");
        setLocating(false);
      },
      { enableHighAccuracy: false, timeout: 20000, maximumAge: 30000 }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    setConfirmation(null);

    try {
      const fd = new FormData();
      fd.append("title", title);
      fd.append("category", category);
      fd.append("description", description);
      fd.append("location_description", locationDescription);
      fd.append("incident_date", new Date(incidentDate).toISOString());
      if (latitude.trim()) fd.append("latitude", latitude.trim());
      if (longitude.trim()) fd.append("longitude", longitude.trim());
      if (contactInfo.trim()) fd.append("contact_information", contactInfo.trim());
      if (honeypot) fd.append("website", honeypot);
      if (file) fd.append("evidence", file);

      const res = await apiFetch<{
        reference_number: string;
        status: string;
        duplicate_warning: string | null;
      }>("/api/incidents", {
        method: "POST",
        body: fd,
      });

      setConfirmation(res);
      setTrackRef(res.reference_number);
      setTitle("");
      setDescription("");
      setLocationDescription("");
      setLatitude("");
      setLongitude("");
      setContactInfo("");
      setFile(null);
    } catch (err: any) {
      setSubmitError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const lookupIncident = async (refToLookup: string) => {
    const cleaned = refToLookup.trim();
    if (!cleaned) return;
    setTrackError(null);
    setTrackedIncident(null);
    setTrackedHistory(null);
    try {
      const [res, hist] = await Promise.all([
        apiFetch<IncidentPublic>(`/api/incidents/track/${encodeURIComponent(cleaned)}`),
        apiFetch<IncidentHistoryResponse>(`/api/incidents/${encodeURIComponent(cleaned)}/history`).catch(() => null),
      ]);
      setTrackedIncident(res);
      setTrackedHistory(hist);
    } catch (err: any) {
      setTrackError(err.message);
    }
  };

  useEffect(() => {
    apiFetch<IncidentPublic[]>("/api/incidents/public?limit=4")
      .then(setRecentPublicRefs)
      .catch(() => {});
  }, [confirmation]);

  useEffect(() => {
    if (initialTrackRef && initialTrackRef.trim()) {
      setTrackRef(initialTrackRef);
      lookupIncident(initialTrackRef);
    }
  }, [initialTrackRef]);

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    await lookupIncident(trackRef);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12 items-start">
      <div className="lg:col-span-8 rounded-xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-navy-900">
          Report a Marine Environmental Incident
        </h1>
        <p className="mt-1.5 text-sm sm:text-base text-slate-600">
          No account is required. Submitted reports are reviewed by authorized researchers before
          being marked verified. Optional contact details are kept private.
        </p>

        {confirmation && (
          <div className="mt-5 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950 space-y-2">
            <div className="flex items-center gap-2 font-bold text-emerald-900">
              <CheckCircle2 className="h-5 w-5 text-emerald-700" strokeWidth={2} />
              Incident Report Saved Successfully
            </div>
            <p>
              Your unique tracking reference number is:{" "}
              <span className="rounded bg-white px-2.5 py-0.5 font-mono font-bold text-navy-900 border border-emerald-300">
                {confirmation.reference_number}
              </span>
            </p>
            <p className="text-xs text-emerald-800">
              Save this reference number to check review status at any time. Current status:{" "}
              <strong className="uppercase">{confirmation.status}</strong>.
            </p>
            {confirmation.duplicate_warning && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" strokeWidth={2} />
                <span>{confirmation.duplicate_warning}</span>
              </div>
            )}
          </div>
        )}

        {submitError && (
          <div className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {submitError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          {/* Anti-spam honeypot */}
          <div className="hidden" aria-hidden="true">
            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
              placeholder="Website"
            />
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-semibold text-slate-700">
                Report Title *
              </label>
              <input
                required
                minLength={4}
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={INPUT_CLASS}
                placeholder="e.g., Plastic debris washed ashore"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700">
                Incident Category *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={INPUT_CLASS}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-semibold text-slate-700">
                Location or Nearest Area *
              </label>
              <input
                required
                minLength={3}
                value={locationDescription}
                onChange={(e) => setLocationDescription(e.target.value)}
                className={INPUT_CLASS}
                placeholder="e.g., Jamestown Beach near Lighthouse"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700">
                Date &amp; Approximate Time Observed *
              </label>
              <input
                required
                type="datetime-local"
                value={incidentDate}
                onChange={(e) => setIncidentDate(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700">
              Detailed Description *
            </label>
            <textarea
              required
              minLength={10}
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={INPUT_CLASS}
              placeholder="Describe what you observed, extent, visible impacts, or vessel/source details if safely observable."
            />
          </div>

          {/* GPS Coordinates + Centered Action Button Below */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
            <div className="text-sm font-semibold text-slate-800">
              GPS Coordinates (Optional)
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Latitude
                </label>
                <input
                  type="number"
                  step="any"
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-ocean-700 focus:outline-none focus:ring-2 focus:ring-ocean-700/20"
                  placeholder="e.g., 5.5335"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Longitude
                </label>
                <input
                  type="number"
                  step="any"
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-ocean-700 focus:outline-none focus:ring-2 focus:ring-ocean-700/20"
                  placeholder="e.g., -0.2116"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-4 pt-1">
              <button
                type="button"
                onClick={handleUseGps}
                disabled={locating}
                className="inline-flex items-center gap-2 rounded-lg border border-blue-300 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-800 transition hover:bg-blue-100 disabled:opacity-60"
              >
                <LocateFixed className="h-4 w-4" strokeWidth={2} />
                {locating ? "Locating..." : "Use My Current GPS Location"}
              </button>
              {latitude.trim() && longitude.trim() && (
                <a
                  href={`https://www.google.com/maps?q=${latitude.trim()},${longitude.trim()}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-ocean-700 hover:underline"
                >
                  Verify in Google Maps <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-semibold text-slate-700">
                Optional Photo or PDF Evidence (Max 5 MB)
              </label>
              <label className="mt-1.5 flex cursor-pointer items-center gap-2.5 rounded-lg border border-dashed border-slate-400 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700 hover:bg-slate-100">
                <FileUp className="h-4 w-4 shrink-0 text-ocean-700" strokeWidth={2} />
                <span className="truncate">
                  {file ? file.name : "Choose JPG, PNG, WEBP, or PDF..."}
                </span>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,.pdf"
                  className="hidden"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700">
                Optional Contact Info (Private — Staff Only)
              </label>
              <input
                value={contactInfo}
                onChange={(e) => setContactInfo(e.target.value)}
                className={INPUT_CLASS}
                placeholder="Phone or email (never shown publicly)"
              />
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-teal-700 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-600 disabled:opacity-60"
            >
              {submitting ? "Submitting Report..." : "Submit Incident Report"}
            </button>
          </div>
        </form>
      </div>

      {/* Reference Number Tracker */}
      <div className="lg:col-span-4 space-y-5">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 text-navy-900">
            <Search className="h-5 w-5 text-ocean-700" strokeWidth={2} />
            <h2 className="text-lg font-bold">Track Report Status</h2>
          </div>
          <p className="mt-1.5 text-sm text-slate-600">
            Enter your reference number (e.g., <span className="font-mono font-semibold">OSG-2026-...</span>) to
            check verification progress.
          </p>
          <form onSubmit={handleTrack} className="mt-4 flex gap-2">
            <input
              value={trackRef}
              onChange={(e) => setTrackRef(e.target.value)}
              placeholder="OSG-2026-XXXXXX"
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5 font-mono text-sm uppercase focus:border-ocean-700 focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              className="shrink-0 rounded-lg border-2 border-teal-700 bg-white px-4 py-2.5 text-sm font-semibold text-teal-800 hover:bg-teal-50"
            >
              Check
            </button>
          </form>

          {recentPublicRefs.length > 0 && (
            <div className="mt-3 space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Recent Public References (Click to Inspect)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recentPublicRefs.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setTrackRef(r.reference_number);
                      lookupIncident(r.reference_number);
                    }}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] font-semibold text-ocean-700 hover:border-ocean-700 hover:bg-ocean-100/40"
                    title={r.title}
                  >
                    {r.reference_number}
                  </button>
                ))}
              </div>
            </div>
          )}

          {trackError && (
            <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              {trackError}
            </div>
          )}

          {trackedIncident && (
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-ocean-700">
                  {trackedIncident.reference_number}
                </span>
                <span className="rounded-full bg-navy-900 px-2.5 py-0.5 text-xs font-semibold uppercase text-white">
                  {trackedIncident.status.replace("_", " ")}
                </span>
              </div>
              <div className="font-bold text-navy-900">{trackedIncident.title}</div>
              <div className="text-slate-700">
                <strong>Category:</strong> {trackedIncident.category}
              </div>
              <div className="text-slate-700">
                <strong>Location:</strong> {trackedIncident.location_description}
              </div>
              <div className="text-slate-700">
                <strong>Observed:</strong>{" "}
                {new Date(trackedIncident.incident_date).toLocaleString()}
              </div>
              <div className="text-slate-700">
                <strong>Attachments:</strong> {trackedIncident.attachments.length} file(s)
              </div>
              {trackedIncident.linked_parent_ref && (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
                  Linked as a related/duplicate submission to primary incident{" "}
                  <button
                    type="button"
                    onClick={() => {
                      const p = trackedIncident.linked_parent_ref!;
                      setTrackRef(p);
                      lookupIncident(p);
                    }}
                    className="font-mono font-bold underline hover:text-navy-900"
                  >
                    {trackedIncident.linked_parent_ref}
                  </button>
                  .
                </div>
              )}
              {trackedHistory && trackedHistory.linked_duplicates.length > 0 && (
                <div className="rounded-md border border-slate-200 bg-white p-2 text-xs text-slate-700">
                  <strong>Linked duplicate reports:</strong>{" "}
                  {trackedHistory.linked_duplicates.join(", ")}
                </div>
              )}
              {trackedHistory && trackedHistory.timeline.length > 0 && (
                <div className="border-t border-slate-200 pt-2.5 space-y-1.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Investigation Timeline
                  </div>
                  <div className="space-y-1.5">
                    {trackedHistory.timeline.map((item, idx) => (
                      <div key={`${item.id}-${idx}`} className="rounded border border-slate-200 bg-white p-2 text-xs">
                        <div className="flex items-center justify-between gap-2 font-semibold text-navy-900">
                          <span>{item.action.replace(/_/g, " ")}</span>
                          <span className="text-[11px] font-normal text-slate-500">
                            {new Date(item.timestamp).toLocaleString()}
                          </span>
                        </div>
                        <div className="mt-0.5 text-slate-600">{item.summary}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600 shadow-sm space-y-2">
          <div className="flex items-center gap-2 font-bold text-navy-900">
            <ShieldCheck className="h-5 w-5 text-teal-700" strokeWidth={2} />
            Privacy &amp; Verification Policy
          </div>
          <p className="leading-relaxed">
            Public reports are never automatically treated as confirmed scientific or legal findings.
            Authorized researchers and administrators review submissions before marking them verified.
          </p>
        </div>
      </div>
    </div>
  );
};
