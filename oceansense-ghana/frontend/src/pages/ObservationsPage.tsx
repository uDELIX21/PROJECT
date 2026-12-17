import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckSquare,
  Eye,
  FileUp,
  History,
  Pencil,
  PlusCircle,
  Search,
  Trash2,
} from "lucide-react";
import { apiFetch } from "../api";
import {
  MonitoringLocation,
  Observation,
  ObservationAudit,
  User,
} from "../types";

interface ObservationsPageProps {
  currentUser: User;
  initialLocationFilter?: string;
}

const STATUS_STYLE: Record<string, string> = {
  validated: "border-emerald-300 bg-emerald-50 text-emerald-900",
  under_review: "border-blue-300 bg-blue-50 text-blue-900",
  unreviewed: "border-amber-300 bg-amber-50 text-amber-900",
  rejected: "border-red-300 bg-red-50 text-red-900",
};

export const ObservationsPage: React.FC<ObservationsPageProps> = ({ currentUser, initialLocationFilter = "" }) => {
  const [observations, setObservations] = useState<Observation[]>([]);
  const [locations, setLocations] = useState<MonitoringLocation[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [qcFilter, setQcFilter] = useState("");
  const [provenanceFilter, setProvenanceFilter] = useState("");
  const [locationFilter, setLocationFilter] = useState(initialLocationFilter);

  useEffect(() => {
    if (initialLocationFilter !== undefined) {
      setLocationFilter(initialLocationFilter);
    }
  }, [initialLocationFilter]);
  const [sortBy, setSortBy] = useState("observation_date");
  const [sortOrder, setSortOrder] = useState("desc");

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [detailObs, setDetailObs] = useState<Observation | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [showCsvImport, setShowCsvImport] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvLocationId, setCsvLocationId] = useState("");
  const [csvSource, setCsvSource] = useState("");
  const [csvProvenance, setCsvProvenance] = useState("external_dataset");

  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    location_id: "",
    observation_date: new Date().toISOString().slice(0, 16),
    ph: "",
    temperature: "",
    salinity: "",
    dissolved_oxygen: "",
    measurement_method: "",
    instrument: "",
    data_source: "",
    provenance_type: "manually_entered",
    calibration_date: "",
    sampling_depth_m: "",
    collection_conditions: "",
    qc_status: "pending_qc",
    ph_scale: "",
    sensor_id: "",
    do_method: "",
    measurement_uncertainty: "",
    notes: "",
  });

  const [auditLogs, setAuditLogs] = useState<ObservationAudit[] | null>(null);
  const [auditTargetCode, setAuditTargetCode] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() => typeof navigator !== "undefined" ? navigator.onLine : true);
  const [offlineQueue, setOfflineQueue] = useState<any[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("oceansense_offline_queue") || "[]");
    } catch {
      return [];
    }
  });
  const [syncingQueue, setSyncingQueue] = useState(false);

  const persistQueue = (items: any[]) => {
    setOfflineQueue(items);
    localStorage.setItem("oceansense_offline_queue", JSON.stringify(items));
  };

  const syncOfflineQueue = async () => {
    if (offlineQueue.length === 0 || syncingQueue) return;
    setSyncingQueue(true);
    setErr(null);
    let synced = 0;
    const remaining: any[] = [];
    for (const item of offlineQueue) {
      try {
        await apiFetch<Observation>("/api/observations", {
          method: "POST",
          body: JSON.stringify(item),
        });
        synced += 1;
      } catch {
        remaining.push(item);
      }
    }
    persistQueue(remaining);
    setSyncingQueue(false);
    if (synced > 0) {
      setMsg(`Synced ${synced} queued offline observation(s).${remaining.length ? ` (${remaining.length} remaining)` : ""}`);
      loadData().catch(() => {});
    }
  };

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const loadData = async () => {
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    if (statusFilter) params.set("verification_status", statusFilter);
    if (qcFilter) params.set("qc_status", qcFilter);
    if (provenanceFilter) params.set("provenance_type", provenanceFilter);
    if (locationFilter) params.set("location_id", locationFilter);
    params.set("sort_by", sortBy);
    params.set("sort_order", sortOrder);

    const [obsData, locData] = await Promise.all([
      apiFetch<Observation[]>(`/api/observations?${params.toString()}`),
      apiFetch<MonitoringLocation[]>("/api/locations"),
    ]);
    setObservations(obsData);
    setLocations(locData);
    setSelectedIds([]);
    if (!form.location_id && locData.length > 0) {
      setForm((f) => ({ ...f, location_id: String(locData[0].id) }));
    }
    if (!csvLocationId && locData.length > 0) {
      setCsvLocationId(String(locData[0].id));
    }
  };

  useEffect(() => {
    loadData().catch((e) => setErr(e.message));
  }, [statusFilter, qcFilter, provenanceFilter, locationFilter, sortBy, sortOrder]);

  const downloadCsvTemplate = () => {
    const sample = [
      "observation_date,ph,temperature,salinity,dissolved_oxygen,measurement_method,instrument,sampling_depth_m,collection_conditions,qc_status,ph_scale,sensor_id,do_method,measurement_uncertainty,data_source,notes",
      "2026-12-08T09:00:00Z,8.08,27.5,35.1,6.3,Multiparameter sonde,YSI ProDSS,1.5,Rising tide calm swell,passed,total,YSI-GH-01,optical,±0.02 pH,Field Survey,Actual field measurement",
    ].join("\n");
    const blob = new Blob([sample], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "oceansense_import_template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvFile) return;
    setErr(null);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append("location_id", csvLocationId);
      fd.append("data_source", csvSource);
      fd.append("provenance_type", csvProvenance);
      fd.append("file", csvFile);
      const res = await apiFetch<{ imported_count: number; errors: string[]; location_name: string }>(
        "/api/observations/import-csv",
        { method: "POST", body: fd }
      );
      setMsg(
        `Imported ${res.imported_count} observation(s) for ${res.location_name} as Unreviewed.${
          res.errors.length > 0 ? ` (${res.errors.length} row error(s): ${res.errors[0]})` : ""
        }`
      );
      setShowCsvImport(false);
      setCsvFile(null);
      await loadData();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadData().catch((e) => setErr(e.message));
  };

  const resetForm = () => {
    setEditingId(null);
    setForm({
      location_id: locations[0] ? String(locations[0].id) : "",
      observation_date: new Date().toISOString().slice(0, 16),
      ph: "",
      temperature: "",
      salinity: "",
      dissolved_oxygen: "",
      measurement_method: "",
      instrument: "",
      data_source: "",
      provenance_type: "manually_entered",
      calibration_date: "",
      sampling_depth_m: "",
      collection_conditions: "",
      qc_status: "pending_qc",
      ph_scale: "",
      sensor_id: "",
      do_method: "",
      measurement_uncertainty: "",
      notes: "",
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    const payload = {
      location_id: Number(form.location_id),
      observation_date: new Date(form.observation_date).toISOString(),
      ph: form.ph.trim() === "" ? null : parseFloat(form.ph),
      temperature: form.temperature.trim() === "" ? null : parseFloat(form.temperature),
      salinity: form.salinity.trim() === "" ? null : parseFloat(form.salinity),
      dissolved_oxygen:
        form.dissolved_oxygen.trim() === "" ? null : parseFloat(form.dissolved_oxygen),
      measurement_method: form.measurement_method,
      instrument: form.instrument,
      data_source: form.data_source,
      provenance_type: form.provenance_type,
      calibration_date: form.calibration_date ? new Date(form.calibration_date).toISOString() : null,
      sampling_depth_m: form.sampling_depth_m.trim() === "" ? null : parseFloat(form.sampling_depth_m),
      collection_conditions: form.collection_conditions.trim() || null,
      qc_status: form.qc_status,
      ph_scale: form.ph_scale.trim() || null,
      sensor_id: form.sensor_id.trim() || null,
      do_method: form.do_method.trim() || null,
      measurement_uncertainty: form.measurement_uncertainty.trim() || null,
      notes: form.notes.trim() || null,
    };

    try {
      if (editingId) {
        const updated = await apiFetch<Observation>(`/api/observations/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        setMsg(
          `Updated observation ${updated.observation_code} (previous values preserved in audit log).`
        );
      } else if (!navigator.onLine) {
        persistQueue([...offlineQueue, payload]);
        setMsg("Device offline — observation saved to local Offline Field Queue.");
        setShowForm(false);
        resetForm();
        return;
      } else {
        const created = await apiFetch<Observation>("/api/observations", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setMsg(`Recorded observation ${created.observation_code} as Unreviewed.`);
      }
      setShowForm(false);
      resetForm();
      await loadData();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleStatusChange = async (id: number, verification_status: string) => {
    setErr(null);
    setMsg(null);
    try {
      const updated = await apiFetch<Observation>(`/api/observations/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ verification_status }),
      });
      setMsg(`Changed ${updated.observation_code} status to ${verification_status}.`);
      await loadData();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleBulkStatus = async (verification_status: string) => {
    if (selectedIds.length === 0) return;
    setErr(null);
    setMsg(null);
    try {
      await Promise.all(
        selectedIds.map((id) =>
          apiFetch(`/api/observations/${id}/status`, {
            method: "PATCH",
            body: JSON.stringify({ verification_status }),
          })
        )
      );
      setMsg(`Updated ${selectedIds.length} observation(s) to ${verification_status}.`);
      await loadData();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleDelete = async (obs: Observation) => {
    if (!confirm(`Delete observation ${obs.observation_code}? This cannot be undone.`)) return;
    setErr(null);
    try {
      await apiFetch(`/api/observations/${obs.id}`, { method: "DELETE" });
      setMsg(`Deleted observation ${obs.observation_code}.`);
      await loadData();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const openAudit = async (obs: Observation) => {
    try {
      const logs = await apiFetch<ObservationAudit[]>(`/api/observations/${obs.id}/audit`);
      setAuditLogs(logs);
      setAuditTargetCode(obs.observation_code);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const startEdit = (obs: Observation) => {
    setEditingId(obs.id);
    setForm({
      location_id: String(obs.location_id),
      observation_date: obs.observation_date.slice(0, 16),
      ph: obs.ph !== null ? String(obs.ph) : "",
      temperature: obs.temperature !== null ? String(obs.temperature) : "",
      salinity: obs.salinity !== null ? String(obs.salinity) : "",
      dissolved_oxygen: obs.dissolved_oxygen !== null ? String(obs.dissolved_oxygen) : "",
      measurement_method: obs.measurement_method,
      instrument: obs.instrument,
      data_source: obs.data_source,
      provenance_type: obs.provenance_type,
      calibration_date: obs.calibration_date ? obs.calibration_date.slice(0, 16) : "",
      sampling_depth_m: obs.sampling_depth_m != null ? String(obs.sampling_depth_m) : "",
      collection_conditions: obs.collection_conditions || "",
      qc_status: obs.qc_status || "pending_qc",
      ph_scale: obs.ph_scale || "",
      sensor_id: obs.sensor_id || "",
      do_method: obs.do_method || "",
      measurement_uncertainty: obs.measurement_uncertainty || "",
      notes: obs.notes || "",
    });
    setShowForm(true);
  };

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === observations.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(observations.map((o) => o.id));
    }
  };

  const validatedCount = observations.filter((o) => o.verification_status === "validated").length;
  const pendingCount = observations.filter(
    (o) => o.verification_status === "unreviewed" || o.verification_status === "under_review"
  ).length;
  const flaggedCount = observations.filter((o) => o.anomaly_flags.length > 0).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-navy-900">
            Environmental Observations &amp; Verification
          </h1>
          <p className="mt-1 text-sm sm:text-base text-slate-600">
            New observations always start as <strong>Unreviewed</strong>. Missing values are kept
            distinct from zero. All edits preserve prior values in the audit trail.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowCsvImport(!showCsvImport)}
            className="inline-flex items-center gap-2 rounded-lg border border-ocean-700 bg-white px-4 py-2 text-sm font-semibold text-ocean-700 hover:bg-ocean-100/40"
          >
            <FileUp className="h-4 w-4" />
            Import CSV Dataset
          </button>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowForm(!showForm);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-600"
          >
            <PlusCircle className="h-4 w-4" />
            New Observation
          </button>
        </div>
      </div>

      {/* Quick Status Strip */}
      <div className="grid gap-3 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => setStatusFilter("")}
          className={`rounded-xl border p-3 text-left transition ${
            statusFilter === ""
              ? "border-navy-900 bg-white shadow-sm"
              : "border-slate-200 bg-white hover:border-slate-300"
          }`}
        >
          <div className="text-[11px] font-semibold uppercase text-slate-500">Showing</div>
          <div className="mt-0.5 text-xl font-bold text-navy-900">{observations.length}</div>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter("validated")}
          className={`rounded-xl border p-3 text-left transition ${
            statusFilter === "validated"
              ? "border-emerald-600 bg-emerald-50/60 shadow-sm"
              : "border-slate-200 bg-white hover:border-slate-300"
          }`}
        >
          <div className="text-[11px] font-semibold uppercase text-emerald-700">Validated</div>
          <div className="mt-0.5 text-xl font-bold text-emerald-900">{validatedCount}</div>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter("unreviewed")}
          className={`rounded-xl border p-3 text-left transition ${
            statusFilter === "unreviewed"
              ? "border-amber-600 bg-amber-50/60 shadow-sm"
              : "border-slate-200 bg-white hover:border-slate-300"
          }`}
        >
          <div className="text-[11px] font-semibold uppercase text-amber-700">Pending Review</div>
          <div className="mt-0.5 text-xl font-bold text-amber-900">{pendingCount}</div>
        </button>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="text-[11px] font-semibold uppercase text-amber-700">Screening Flags</div>
          <div className="mt-0.5 text-xl font-bold text-navy-900">{flaggedCount}</div>
        </div>
      </div>

      {msg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
          {err}
        </div>
      )}

      {showCsvImport && (
        <form
          onSubmit={handleCsvImport}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-navy-900">Import Real / External CSV Dataset</h2>
            <button
              type="button"
              onClick={downloadCsvTemplate}
              className="text-xs font-semibold text-ocean-700 hover:underline"
            >
              Download Sample CSV Template
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Monitoring Location *</label>
              <select
                required
                value={csvLocationId}
                onChange={(e) => setCsvLocationId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.location_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Data Source / Attribution *</label>
              <input
                required
                value={csvSource}
                onChange={(e) => setCsvSource(e.target.value)}
                placeholder="e.g., University of Ghana Field Survey 2026"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Provenance Type *</label>
              <select
                value={csvProvenance}
                onChange={(e) => setCsvProvenance(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="external_dataset">External dataset</option>
                <option value="manually_entered">Manually entered</option>
                <option value="instrument_generated">Instrument-generated</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">CSV File *</label>
            <input
              required
              type="file"
              accept=".csv"
              onChange={(e) => setCsvFile(e.target.files?.[0] || null)}
              className="mt-1 block w-full text-xs text-slate-600"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              className="rounded-lg bg-ocean-700 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-900"
            >
              Import Rows as Unreviewed
            </button>
            <button
              type="button"
              onClick={() => setShowCsvImport(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
        >
          <h2 className="text-base font-bold text-navy-900">
            {editingId ? "Edit Environmental Observation" : "Record Environmental Observation"}
          </h2>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Monitoring Location *
              </label>
              <select
                required
                value={form.location_id}
                onChange={(e) => setForm({ ...form, location_id: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.location_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Observation Date &amp; Time *
              </label>
              <input
                required
                type="datetime-local"
                value={form.observation_date}
                onChange={(e) => setForm({ ...form, observation_date: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Data Provenance *
              </label>
              <select
                value={form.provenance_type}
                onChange={(e) => setForm({ ...form, provenance_type: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="manually_entered">Manually entered</option>
                <option value="external_dataset">Imported from external dataset</option>
                <option value="instrument_generated">Instrument-generated</option>
                <option value="simulated_demo">Simulated demonstration data</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Water pH (blank if missing)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="14"
                value={form.ph}
                onChange={(e) => setForm({ ...form, ph: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="e.g., 8.08"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Temperature (°C)
              </label>
              <input
                type="number"
                step="0.1"
                min="-5"
                max="50"
                value={form.temperature}
                onChange={(e) => setForm({ ...form, temperature: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="e.g., 27.5"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Salinity (PSU)
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="60"
                value={form.salinity}
                onChange={(e) => setForm({ ...form, salinity: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="e.g., 35.0"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Dissolved Oxygen (mg/L)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="30"
                value={form.dissolved_oxygen}
                onChange={(e) => setForm({ ...form, dissolved_oxygen: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="e.g., 6.20"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Measurement Method *
              </label>
              <input
                required
                value={form.measurement_method}
                onChange={(e) => setForm({ ...form, measurement_method: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="e.g., Calibrated glass electrode"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Instrument / Equipment *
              </label>
              <input
                required
                value={form.instrument}
                onChange={(e) => setForm({ ...form, instrument: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="e.g., YSI ProDSS Multiparameter"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Data Source / Attribution *
              </label>
              <input
                required
                value={form.data_source}
                onChange={(e) => setForm({ ...form, data_source: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="e.g., Field Survey / BIOTTA Dataset"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Calibration Date (Optional)
              </label>
              <input
                type="datetime-local"
                value={form.calibration_date}
                onChange={(e) => setForm({ ...form, calibration_date: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Sampling Depth (m)
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="5000"
                value={form.sampling_depth_m}
                onChange={(e) => setForm({ ...form, sampling_depth_m: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="e.g., 1.5"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Collection Conditions
              </label>
              <input
                value={form.collection_conditions}
                onChange={(e) => setForm({ ...form, collection_conditions: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="e.g., Rising tide, calm swell"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Quality Control (QC) Status
              </label>
              <select
                value={form.qc_status}
                onChange={(e) => setForm({ ...form, qc_status: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="pending_qc">Pending QC</option>
                <option value="passed">QC Passed</option>
                <option value="flagged">QC Flagged</option>
                <option value="failed">QC Failed</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                pH Scale
              </label>
              <select
                value={form.ph_scale}
                onChange={(e) => setForm({ ...form, ph_scale: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Not specified</option>
                <option value="total">Total scale (pH_T)</option>
                <option value="nbs">NBS scale</option>
                <option value="seawater">Seawater scale (SWS)</option>
                <option value="free">Free scale</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Sensor / Probe ID
              </label>
              <input
                value={form.sensor_id}
                onChange={(e) => setForm({ ...form, sensor_id: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="e.g., YSI-GH-01"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                DO Method
              </label>
              <select
                value={form.do_method}
                onChange={(e) => setForm({ ...form, do_method: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Not specified</option>
                <option value="optical">Optical (luminescence)</option>
                <option value="winkler">Winkler titration</option>
                <option value="electrochemical">Electrochemical (Clark)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Measurement Uncertainty
              </label>
              <input
                value={form.measurement_uncertainty}
                onChange={(e) => setForm({ ...form, measurement_uncertainty: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="e.g., ±0.02 pH, ±0.1 °C"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Additional Notes
            </label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              className="rounded-lg bg-ocean-700 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-900"
            >
              {editingId ? "Save Changes" : "Submit Observation"}
            </button>
            {!editingId && (
              <button
                type="button"
                onClick={() => {
                  const payload = {
                    location_id: Number(form.location_id),
                    observation_date: new Date(form.observation_date).toISOString(),
                    ph: form.ph.trim() === "" ? null : parseFloat(form.ph),
                    temperature: form.temperature.trim() === "" ? null : parseFloat(form.temperature),
                    salinity: form.salinity.trim() === "" ? null : parseFloat(form.salinity),
                    dissolved_oxygen: form.dissolved_oxygen.trim() === "" ? null : parseFloat(form.dissolved_oxygen),
                    measurement_method: form.measurement_method || "Field survey",
                    instrument: form.instrument || "Field probe",
                    data_source: form.data_source || "Offline Field Capture",
                    provenance_type: form.provenance_type,
                    calibration_date: form.calibration_date ? new Date(form.calibration_date).toISOString() : null,
                    sampling_depth_m: form.sampling_depth_m.trim() === "" ? null : parseFloat(form.sampling_depth_m),
                    collection_conditions: form.collection_conditions.trim() || null,
                    qc_status: form.qc_status,
                    ph_scale: form.ph_scale.trim() || null,
                    sensor_id: form.sensor_id.trim() || null,
                    do_method: form.do_method.trim() || null,
                    measurement_uncertainty: form.measurement_uncertainty.trim() || null,
                    notes: form.notes.trim() || null,
                  };
                  persistQueue([...offlineQueue, payload]);
                  setMsg("Saved observation to Offline Field Queue.");
                  setShowForm(false);
                  resetForm();
                }}
                className="rounded-lg border border-teal-600 bg-teal-50 px-3.5 py-2 text-sm font-semibold text-teal-900 hover:bg-teal-100"
              >
                Save to Offline Queue
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Offline Field Capture Queue Banner */}
      {(offlineQueue.length > 0 || !isOnline) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <div>
            <strong>{isOnline ? "Online" : "Offline Mode"}:</strong>{" "}
            {offlineQueue.length} field observation(s) queued locally on this device.
          </div>
          {offlineQueue.length > 0 && isOnline && (
            <button
              type="button"
              disabled={syncingQueue}
              onClick={syncOfflineQueue}
              className="rounded-lg bg-amber-700 px-3 py-1.5 font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
            >
              {syncingQueue ? "Syncing..." : `Sync Queued Readings (${offlineQueue.length})`}
            </button>
          )}
        </div>
      )}

      {/* Search & Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5">
        <form onSubmit={handleSearchSubmit} className="grid gap-3 sm:grid-cols-6">
          <div className="sm:col-span-2 flex gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, source, instrument, location..."
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            />
            <button
              type="submit"
              className="rounded-lg bg-navy-900 px-3 py-1.5 text-white hover:bg-ocean-700"
            >
              <Search className="h-4 w-4" />
            </button>
          </div>
          <select
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          >
            <option value="">All Locations</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.location_name}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          >
            <option value="">All Verification Statuses</option>
            <option value="unreviewed">Unreviewed</option>
            <option value="under_review">Under review</option>
            <option value="validated">Validated</option>
            <option value="rejected">Rejected</option>
          </select>
          <select
            value={qcFilter}
            onChange={(e) => setQcFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          >
            <option value="">All QC Statuses</option>
            <option value="pending_qc">Pending QC</option>
            <option value="passed">QC Passed</option>
            <option value="flagged">QC Flagged</option>
            <option value="failed">QC Failed</option>
          </select>
          <select
            value={provenanceFilter}
            onChange={(e) => setProvenanceFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          >
            <option value="">All Provenance Types</option>
            <option value="manually_entered">Manually entered</option>
            <option value="external_dataset">External dataset</option>
            <option value="instrument_generated">Instrument-generated</option>
            <option value="simulated_demo">Simulated demo</option>
          </select>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <span>Sort by:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="rounded border border-slate-300 px-2 py-1"
            >
              <option value="observation_date">Observation Date</option>
              <option value="ph">pH</option>
              <option value="temperature">Temperature</option>
              <option value="salinity">Salinity</option>
              <option value="dissolved_oxygen">Dissolved Oxygen</option>
            </select>
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="rounded border border-slate-300 px-2 py-1"
            >
              <option value="desc">Descending</option>
              <option value="asc">Ascending</option>
            </select>
          </div>

          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-navy-900 px-3 py-1.5 text-white">
              <CheckSquare className="h-3.5 w-3.5 text-teal-300" />
              <span className="font-semibold">{selectedIds.length} selected:</span>
              <button
                type="button"
                onClick={() => handleBulkStatus("validated")}
                className="rounded bg-emerald-600 px-2 py-0.5 font-semibold hover:bg-emerald-500"
              >
                Validate
              </button>
              <button
                type="button"
                onClick={() => handleBulkStatus("under_review")}
                className="rounded bg-blue-600 px-2 py-0.5 font-semibold hover:bg-blue-500"
              >
                Under Review
              </button>
              <button
                type="button"
                onClick={() => handleBulkStatus("rejected")}
                className="rounded bg-red-600 px-2 py-0.5 font-semibold hover:bg-red-500"
              >
                Reject
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Observations Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-700 border-b-2 border-slate-200">
            <tr>
              <th className="px-3.5 py-3.5 w-10">
                <input
                  type="checkbox"
                  checked={observations.length > 0 && selectedIds.length === observations.length}
                  onChange={toggleSelectAll}
                />
              </th>
              <th className="px-3.5 py-3.5 font-semibold">Code / Location</th>
              <th className="px-3.5 py-3.5 font-semibold">Observed</th>
              <th className="px-3.5 py-3.5 font-semibold">pH</th>
              <th className="px-3.5 py-3.5 font-semibold">Temp (°C)</th>
              <th className="px-3.5 py-3.5 font-semibold">Salinity (PSU)</th>
              <th className="px-3.5 py-3.5 font-semibold">DO (mg/L)</th>
              <th className="px-3.5 py-3.5 font-semibold">Provenance</th>
              <th className="px-3.5 py-3.5 font-semibold">Status</th>
              <th className="px-3.5 py-3.5 font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {observations.map((o) => (
              <tr key={o.id} className="even:bg-slate-50/70 hover:bg-ocean-100/20 transition-colors">
                <td className="px-3.5 py-3.5">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(o.id)}
                    onChange={() => toggleSelect(o.id)}
                  />
                </td>
                <td className="px-3.5 py-3.5">
                  <div className="font-semibold text-navy-900">{o.observation_code}</div>
                  <div className="text-xs text-slate-600">{o.location_name}</div>
                  {o.anomaly_flags.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setDetailObs(o)}
                      title={o.anomaly_flags.join(" | ")}
                      className="mt-1 inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 hover:bg-amber-200"
                    >
                      <AlertTriangle className="h-3 w-3" /> Screening Flag
                    </button>
                  )}
                </td>
                <td className="px-3.5 py-3.5 text-slate-700 whitespace-nowrap">
                  {new Date(o.observation_date).toLocaleDateString()}
                </td>
                <td className="px-3.5 py-3.5 font-semibold text-teal-800">
                  {o.ph !== null ? o.ph.toFixed(2) : <span className="text-slate-400 font-normal">Missing</span>}
                </td>
                <td className="px-3.5 py-3.5 text-slate-800">
                  {o.temperature !== null ? o.temperature.toFixed(1) : <span className="text-slate-400">Missing</span>}
                </td>
                <td className="px-3.5 py-3.5 text-slate-800">
                  {o.salinity !== null ? o.salinity.toFixed(1) : <span className="text-slate-400">Missing</span>}
                </td>
                <td className="px-3.5 py-3.5 text-slate-800">
                  {o.dissolved_oxygen !== null ? o.dissolved_oxygen.toFixed(2) : <span className="text-slate-400">Missing</span>}
                </td>
                <td className="px-3.5 py-3.5">
                  {o.provenance_type === "simulated_demo" ? (
                    <span className="inline-block rounded-full border border-slate-300 bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
                      SIMULATED
                    </span>
                  ) : (
                    <span className="inline-block rounded-full border border-emerald-200 bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900 capitalize">
                      {o.provenance_type.replace("_", " ")}
                    </span>
                  )}
                </td>
                <td className="px-3.5 py-3.5">
                  <select
                    value={o.verification_status}
                    onChange={(e) => handleStatusChange(o.id, e.target.value)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                      STATUS_STYLE[o.verification_status] || "border-slate-300 bg-white"
                    }`}
                  >
                    <option value="unreviewed">Unreviewed</option>
                    <option value="under_review">Under review</option>
                    <option value="validated">Validated</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </td>
                <td className="px-3.5 py-3.5">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDetailObs(o)}
                      title="Inspect Provenance & Flags"
                      aria-label="Inspect Provenance & Flags"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-navy-900"
                    >
                      <Eye className="h-4 w-4" strokeWidth={2} />
                    </button>
                    {(currentUser.role === "admin" || o.verification_status !== "validated") && (
                      <button
                        type="button"
                        onClick={() => startEdit(o)}
                        title="Edit Observation"
                        aria-label="Edit Observation"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-ocean-700 hover:bg-ocean-100/40"
                      >
                        <Pencil className="h-4 w-4" strokeWidth={2} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openAudit(o)}
                      title="View Audit Trail"
                      aria-label="View Audit Trail"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-navy-900"
                    >
                      <History className="h-4 w-4" strokeWidth={2} />
                    </button>
                    {currentUser.role === "admin" && (
                      <button
                        type="button"
                        onClick={() => handleDelete(o)}
                        title="Delete Observation"
                        aria-label="Delete Observation"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50 hover:text-red-800"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={2} />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {observations.length === 0 && (
              <tr>
                <td colSpan={10} className="p-6 text-center text-slate-500">
                  No observations match the selected filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Provenance & Details Modal */}
      {detailObs && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="text-sm font-bold text-navy-900">
                Observation Details — {detailObs.observation_code}
              </h3>
              <button
                type="button"
                onClick={() => setDetailObs(null)}
                className="rounded px-2 py-1 font-semibold text-slate-600 hover:bg-slate-100"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div><strong>Location:</strong> {detailObs.location_name}</div>
              <div><strong>Region:</strong> {detailObs.region}</div>
              <div><strong>Coordinates:</strong> {detailObs.latitude ?? "—"}, {detailObs.longitude ?? "—"}</div>
              <div><strong>Observed:</strong> {new Date(detailObs.observation_date).toLocaleString()}</div>
              <div><strong>pH:</strong> {detailObs.ph ?? "Missing"}</div>
              <div><strong>Temperature:</strong> {detailObs.temperature !== null ? `${detailObs.temperature} °C` : "Missing"}</div>
              <div><strong>Salinity:</strong> {detailObs.salinity !== null ? `${detailObs.salinity} PSU` : "Missing"}</div>
              <div><strong>Dissolved Oxygen:</strong> {detailObs.dissolved_oxygen !== null ? `${detailObs.dissolved_oxygen} mg/L` : "Missing"}</div>
            </div>
            <div className="border-t border-slate-200 pt-2.5 space-y-1">
              <div><strong>Measurement Method:</strong> {detailObs.measurement_method}</div>
              <div><strong>Instrument:</strong> {detailObs.instrument}</div>
              <div><strong>Calibration Date:</strong> {detailObs.calibration_date ? new Date(detailObs.calibration_date).toLocaleString() : "Not recorded"}</div>
              <div><strong>Sampling Depth:</strong> {detailObs.sampling_depth_m != null ? `${detailObs.sampling_depth_m} m` : "Surface / Not recorded"}</div>
              <div><strong>Collection Conditions:</strong> {detailObs.collection_conditions || "Not recorded"}</div>
              <div><strong>QC Status:</strong> {(detailObs.qc_status || "pending_qc").replace("_", " ").toUpperCase()}</div>
              <div><strong>pH Scale:</strong> {detailObs.ph_scale || "Not recorded"}</div>
              <div><strong>Sensor ID:</strong> {detailObs.sensor_id || "Not recorded"}</div>
              <div><strong>DO Method:</strong> {detailObs.do_method || "Not recorded"}</div>
              <div><strong>Uncertainty:</strong> {detailObs.measurement_uncertainty || "Not recorded"}</div>
              <div><strong>Data Source:</strong> {detailObs.data_source}</div>
              <div><strong>Provenance:</strong> {detailObs.provenance_type}</div>
              <div><strong>Researcher:</strong> {detailObs.researcher_name || "System"}</div>
              <div><strong>Notes:</strong> {detailObs.notes || "None"}</div>
            </div>
            {detailObs.anomaly_flags.length > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950 space-y-1">
                <div className="font-bold">Rule-Based Screening Flags (Not a Confirmed Anomaly):</div>
                {detailObs.anomaly_flags.map((f, idx) => (
                  <div key={idx}>• {f}</div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Audit Modal */}
      {auditLogs && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[80vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-navy-900">
                Observation Audit Trail — {auditTargetCode}
              </h3>
              <button
                type="button"
                onClick={() => setAuditLogs(null)}
                className="rounded px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                Close
              </button>
            </div>
            {auditLogs.map((log) => (
              <div key={log.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                <div className="flex justify-between font-semibold text-navy-900">
                  <span>{log.action}</span>
                  <span className="text-slate-500">
                    {log.user_name} · {new Date(log.created_at).toLocaleString()}
                  </span>
                </div>
                {log.previous_values && (
                  <div className="text-slate-600 break-all">
                    <strong>Previous:</strong> {log.previous_values}
                  </div>
                )}
                {log.new_values && (
                  <div className="text-slate-700 break-all">
                    <strong>New:</strong> {log.new_values}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
