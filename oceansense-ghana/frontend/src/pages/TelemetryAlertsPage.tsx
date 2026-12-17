import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Copy,
  PlusCircle,
  Radio,
  Send,
  ShieldAlert,
} from "lucide-react";
import { apiFetch } from "../api";
import { MonitoringLocation, User } from "../types";
import { formatUtcDateTime } from "../utils/scientificIntegrity";

interface Organization {
  id: number;
  name: string;
  slug: string;
  sector: string;
  plan_tier: string;
  alert_email: string | null;
  alert_webhook_url: string | null;
  is_active: boolean;
  created_at: string;
}

interface SensorDevice {
  id: number;
  device_uid: string;
  name: string;
  organization_id: number | null;
  location_id: number;
  location_name: string;
  api_key_prefix: string;
  protocol: string;
  last_seen_at: string | null;
  is_active: boolean;
  created_at: string;
}

interface AlertEvent {
  id: number;
  organization_id: number | null;
  location_id: number;
  location_name: string;
  observation_id: number | null;
  severity: "warning" | "critical";
  parameter: string;
  recorded_value: string;
  threshold_rule: string;
  channel: string;
  status: "open" | "acknowledged" | "resolved";
  acknowledged_at: string | null;
  created_at: string;
}

interface TelemetryAlertsPageProps {
  currentUser: User;
}

export const TelemetryAlertsPage: React.FC<TelemetryAlertsPageProps> = ({ currentUser }) => {
  const [alerts, setAlerts] = useState<AlertEvent[]>([]);
  const [devices, setDevices] = useState<SensorDevice[]>([]);
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [locations, setLocations] = useState<MonitoringLocation[]>([]);
  const [alertFilter, setAlertFilter] = useState<string>("open");

  const [devUid, setDevUid] = useState("");
  const [devName, setDevName] = useState("");
  const [devLocId, setDevLocId] = useState("");
  const [devProtocol, setDevProtocol] = useState("http_webhook");
  const [issuedKey, setIssuedKey] = useState<string | null>(null);

  const [testKey, setTestKey] = useState("");
  const [testPh, setTestPh] = useState("8.02");
  const [testTemp, setTestTemp] = useState("28.1");
  const [testSal, setTestSal] = useState("35.0");
  const [testDo, setTestDo] = useState("3.4");

  const [orgName, setOrgName] = useState("");
  const [orgSector, setOrgSector] = useState("port_authority");
  const [orgTier, setOrgTier] = useState("enterprise");
  const [orgEmail, setOrgEmail] = useState("");

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadAll = async () => {
    const [al, dv, og, lc] = await Promise.all([
      apiFetch<AlertEvent[]>(`/api/alerts${alertFilter ? `?status=${alertFilter}` : ""}`),
      apiFetch<SensorDevice[]>("/api/telemetry/devices"),
      apiFetch<Organization[]>("/api/organizations"),
      apiFetch<MonitoringLocation[]>("/api/locations"),
    ]);
    setAlerts(al);
    setDevices(dv);
    setOrgs(og);
    setLocations(lc);
    if (!devLocId && lc.length > 0) {
      setDevLocId(String(lc[0].id));
    }
  };

  useEffect(() => {
    loadAll().catch((e) => setErr(e.message));
  }, [alertFilter]);

  const handleAlertAction = async (id: number, status: "acknowledged" | "resolved") => {
    setErr(null);
    setMsg(null);
    try {
      await apiFetch(`/api/alerts/${id}?new_status=${status}`, { method: "PATCH" });
      setMsg(`Alert #${id} marked as ${status}.`);
      await loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleRegisterDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    setIssuedKey(null);
    try {
      const created = await apiFetch<SensorDevice & { api_key: string }>("/api/telemetry/devices", {
        method: "POST",
        body: JSON.stringify({
          device_uid: devUid.trim(),
          name: devName.trim(),
          location_id: parseInt(devLocId, 10),
          protocol: devProtocol,
        }),
      });
      setIssuedKey(created.api_key);
      setTestKey(created.api_key);
      setDevUid("");
      setDevName("");
      setMsg(`Sensor ${created.device_uid} registered. Copy the one-time API key below.`);
      await loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleToggleDevice = async (id: number) => {
    setErr(null);
    try {
      await apiFetch(`/api/telemetry/devices/${id}/toggle`, { method: "PATCH" });
      await loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleSendTestTelemetry = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch("/api/telemetry/ingest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Device-Key": testKey.trim(),
        },
        body: JSON.stringify({
          ph: testPh ? parseFloat(testPh) : null,
          temperature: testTemp ? parseFloat(testTemp) : null,
          salinity: testSal ? parseFloat(testSal) : null,
          dissolved_oxygen: testDo ? parseFloat(testDo) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Telemetry ingestion failed");
      setMsg(
        `Ingested ${data.observation_code} at ${data.location_name} (QC: ${data.qc_status}, Alerts triggered: ${data.alerts_triggered}).`
      );
      await loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      const created = await apiFetch<Organization>("/api/organizations", {
        method: "POST",
        body: JSON.stringify({
          name: orgName.trim(),
          sector: orgSector,
          plan_tier: orgTier,
          alert_email: orgEmail.trim() || null,
        }),
      });
      setOrgName("");
      setOrgEmail("");
      setMsg(`Organization '${created.name}' created.`);
      await loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="space-y-6 min-w-0 overflow-x-hidden">
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-teal-700">
          Commercial &amp; Operational Infrastructure
        </p>
        <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-navy-900">
          Live Telemetry, Alerts &amp; Client Workspaces
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage IoT sensor webhooks, respond to real-time threshold exceedance alerts, and isolate private client compliance stations from public feeds.
        </p>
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

      {/* 1. Threshold Exceedance Alerts */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-amber-600" />
            <h2 className="text-lg font-bold text-navy-900">Threshold Exceedance Alerts</h2>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["open", "acknowledged", "resolved", ""].map((st) => (
              <button
                key={st || "all"}
                type="button"
                onClick={() => setAlertFilter(st)}
                className={`rounded-full px-3 py-1 text-xs font-semibold border transition ${
                  alertFilter === st
                    ? "border-navy-900 bg-navy-900 text-white"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {st ? st.charAt(0).toUpperCase() + st.slice(1) : "All"}
              </button>
            ))}
          </div>
        </div>

        {alerts.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
            No alerts matching this filter.
          </div>
        ) : (
          <div className="space-y-2.5">
            {alerts.map((al) => (
              <div
                key={al.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        al.severity === "critical"
                          ? "bg-red-100 text-red-900"
                          : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      {al.severity}
                    </span>
                    <span className="font-bold text-sm text-navy-900">
                      {al.parameter}: {al.recorded_value}
                    </span>
                    <span className="text-xs text-slate-500">· {al.location_name}</span>
                  </div>
                  <div className="text-xs text-slate-600">{al.threshold_rule}</div>
                  <div className="text-[11px] text-slate-500">
                    Triggered {formatUtcDateTime(al.created_at)} · Status: <strong>{al.status}</strong>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {al.status === "open" && (
                    <button
                      type="button"
                      onClick={() => handleAlertAction(al.id, "acknowledged")}
                      className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      Acknowledge
                    </button>
                  )}
                  {al.status !== "resolved" && (
                    <button
                      type="button"
                      onClick={() => handleAlertAction(al.id, "resolved")}
                      className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-600"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Resolve
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Sensor Devices & Live Telemetry Ingestion */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4 lg:col-span-7">
          <div className="flex items-center gap-2">
            <Radio className="h-5 w-5 text-teal-700" />
            <h2 className="text-lg font-bold text-navy-900">Registered IoT Sensor Devices</h2>
          </div>

          <form onSubmit={handleRegisterDevice} className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
            <input
              required
              value={devUid}
              onChange={(e) => setDevUid(e.target.value)}
              placeholder="Device UID (e.g., SONDE-TEMA-01)"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <input
              required
              value={devName}
              onChange={(e) => setDevName(e.target.value)}
              placeholder="Device Name (e.g., YSI EXO2)"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <select
              value={devLocId}
              onChange={(e) => setDevLocId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.location_name} ({l.visibility || "public"})
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <select
                value={devProtocol}
                onChange={(e) => setDevProtocol(e.target.value)}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="http_webhook">HTTP Webhook</option>
                <option value="mqtt_bridge">MQTT Bridge</option>
                <option value="lorawan">LoRaWAN Gateway</option>
              </select>
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-600"
              >
                <PlusCircle className="h-4 w-4" /> Register
              </button>
            </div>
          </form>

          {issuedKey && (
            <div className="rounded-xl border border-teal-300 bg-teal-50 p-3.5 text-xs text-teal-950 space-y-1.5">
              <div className="font-bold">One-Time Device API Key (save this now):</div>
              <div className="flex items-center justify-between gap-2 rounded bg-white px-3 py-2 font-mono text-xs border border-teal-200">
                <span className="truncate">{issuedKey}</span>
                <button
                  type="button"
                  onClick={() => navigator.clipboard.writeText(issuedKey)}
                  className="inline-flex items-center gap-1 font-sans font-semibold text-teal-800 hover:underline"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy
                </button>
              </div>
            </div>
          )}

          <div className="space-y-2">
            {devices.length === 0 ? (
              <p className="text-sm text-slate-500">No sensor devices registered yet.</p>
            ) : (
              devices.map((d) => (
                <div
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <div className="font-bold text-navy-900">
                      {d.device_uid} · <span className="font-normal text-slate-600">{d.name}</span>
                    </div>
                    <div className="text-slate-500">
                      {d.location_name} · {d.protocol} · Key: <span className="font-mono">{d.api_key_prefix}…</span> · Last seen:{" "}
                      {d.last_seen_at ? formatUtcDateTime(d.last_seen_at) : "Never"}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleDevice(d.id)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                      d.is_active ? "bg-emerald-100 text-emerald-900" : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {d.is_active ? "Active" : "Paused"}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Test Telemetry Webhook */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4 lg:col-span-5">
          <div className="flex items-center gap-2">
            <Send className="h-5 w-5 text-ocean-700" />
            <h2 className="text-lg font-bold text-navy-900">Test Telemetry Webhook</h2>
          </div>
          <p className="text-xs text-slate-600">
            Simulates an automated sonde packet hitting <code className="rounded bg-slate-100 px-1 py-0.5">POST /api/telemetry/ingest</code> with <code className="rounded bg-slate-100 px-1 py-0.5">X-Device-Key</code>. Readings below 4.0 mg/L DO automatically trigger an open alert.
          </p>
          <form onSubmit={handleSendTestTelemetry} className="space-y-3">
            <input
              required
              value={testKey}
              onChange={(e) => setTestKey(e.target.value)}
              placeholder="Paste X-Device-Key (osg_dev_...)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-semibold text-slate-600">pH (Total)</label>
                <input
                  value={testPh}
                  onChange={(e) => setTestPh(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Temp (°C)</label>
                <input
                  value={testTemp}
                  onChange={(e) => setTestTemp(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Salinity (PSU)</label>
                <input
                  value={testSal}
                  onChange={(e) => setTestSal(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600">DO (mg/L)</label>
                <input
                  value={testDo}
                  onChange={(e) => setTestDo(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-ocean-700"
            >
              Send Telemetry Packet
            </button>
          </form>
        </div>
      </div>

      {/* 3. Organizations (Admin) */}
      {currentUser.role === "admin" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-navy-900" />
            <h2 className="text-lg font-bold text-navy-900">Client Organizations &amp; Private Tenants</h2>
          </div>
          <form onSubmit={handleCreateOrg} className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-5">
            <input
              required
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              placeholder="Organization Name"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-2"
            />
            <select
              value={orgSector}
              onChange={(e) => setOrgSector(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="port_authority">Port &amp; Maritime</option>
              <option value="aquaculture">Aquaculture &amp; Hatchery</option>
              <option value="energy_compliance">Offshore / Industrial EPA</option>
              <option value="academic_civic">Academic / Civic</option>
            </select>
            <select
              value={orgTier}
              onChange={(e) => setOrgTier(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="pilot">Pilot</option>
              <option value="pro">Pro</option>
              <option value="enterprise">Enterprise</option>
            </select>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-600"
            >
              Create Tenant
            </button>
          </form>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {orgs.map((o) => (
              <div key={o.id} className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm text-navy-900">{o.name}</span>
                  <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold uppercase text-teal-800">
                    {o.plan_tier}
                  </span>
                </div>
                <div className="text-slate-500">
                  Slug: <span className="font-mono">{o.slug}</span> · Sector: {o.sector.replace(/_/g, " ")}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
