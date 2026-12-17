import React, { useEffect, useState } from "react";
import { AlertTriangle, Download, FlaskConical, Printer, Sliders } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiFetch, downloadWithAuth } from "../api";
import { MonitoringLocation, User } from "../types";

interface AnalysisReportsPageProps {
  currentUser: User | null;
}

/**
 * Solve seawater carbonate equilibrium on the Total pH scale from (pCO2, T, S, TA)
 * using Weiss (1974) K0, Lueker et al. (2000) K1/K2, Dickson (1990) KB,
 * Millero (1995) KW, and Mucci (1983) Ksp(aragonite).
 */
function solveCarbonateEquilibrium(
  pco2Uatm: number,
  tempC: number,
  salinityPsu = 35.0,
  taUmolKg = 2300.0
) {
  const T = tempC + 273.15;
  const S = salinityPsu;
  const ta = taUmolKg * 1e-6;
  const pco2Atm = pco2Uatm * 1e-6;

  // Weiss (1974) CO2 solubility K0 (mol/kg/atm)
  const lnK0 =
    -60.2409 +
    93.4517 * (100 / T) +
    23.3585 * Math.log(T / 100) +
    S * (0.023517 - 0.023656 * (T / 100) + 0.0047036 * Math.pow(T / 100, 2));
  const K0 = Math.exp(lnK0);
  const co2Aq = K0 * pco2Atm;

  // Lueker et al. (2000) K1, K2 (Total scale)
  const pK1 =
    3633.86 / T -
    61.2172 +
    9.6777 * Math.log(T) -
    0.011555 * S +
    0.0001152 * S * S;
  const K1 = Math.pow(10, -pK1);

  const pK2 =
    471.78 / T +
    25.929 -
    3.16967 * Math.log(T) -
    0.01781 * S +
    0.0001122 * S * S;
  const K2 = Math.pow(10, -pK2);

  // Millero (1995) KW (Total scale approximation)
  const lnKW =
    148.9652 -
    13847.26 / T -
    23.6521 * Math.log(T) +
    Math.sqrt(S) * (-5.977 + 118.67 / T + 1.0495 * Math.log(T)) -
    0.01615 * S;
  const KW = Math.exp(lnKW);

  // Dickson (1990) KB & Uppstrom (1974) total boron
  const totalBoron = 0.0004157 * (S / 35.0);
  const lnKB =
    (-8966.9 - 2890.53 * Math.sqrt(S) - 77.942 * S + 1.728 * Math.pow(S, 1.5) - 0.0996 * S * S) / T +
    148.0248 +
    137.1942 * Math.sqrt(S) +
    1.62142 * S -
    (24.4344 + 25.085 * Math.sqrt(S) + 0.2474 * S) * Math.log(T) +
    0.053105 * Math.sqrt(S) * T;
  const KB = Math.exp(lnKB);

  // Bisection on pH in [5.5, 9.5]
  let lo = 5.5;
  let hi = 9.5;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    const H = Math.pow(10, -mid);
    const hco3 = (K1 * co2Aq) / H;
    const co3 = (K2 * hco3) / H;
    const boh4 = (totalBoron * KB) / (H + KB);
    const oh = KW / H;
    const taCalc = hco3 + 2 * co3 + boh4 + oh - H;
    if (taCalc > ta) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  const ph = 0.5 * (lo + hi);
  const H = Math.pow(10, -ph);
  const hco3 = (K1 * co2Aq) / H;
  const co3 = (K2 * hco3) / H;

  // Mucci (1983) Ksp for aragonite
  const logKspArag =
    -171.945 -
    0.077993 * T +
    2903.293 / T +
    71.595 * Math.log10(T) +
    (-0.068393 + 0.0017276 * T + 88.135 / T) * Math.sqrt(S) -
    0.10018 * S +
    0.0059415 * Math.pow(S, 1.5);
  const KspArag = Math.pow(10, logKspArag);
  const ca = 0.01028 * (S / 35.0);
  const omegaArag = (ca * co3) / KspArag;

  return {
    ph,
    co3UmolKg: co3 * 1e6,
    omegaArag,
  };
}

export const AnalysisReportsPage: React.FC<AnalysisReportsPageProps> = ({ currentUser }) => {
  const [locations, setLocations] = useState<MonitoringLocation[]>([]);
  const [locationId, setLocationId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [provenanceFilter, setProvenanceFilter] = useState("");
  const [includeSimInExport, setIncludeSimInExport] = useState(false);

  const [analysis, setAnalysis] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [simCo2, setSimCo2] = useState(425);
  const [simTemp, setSimTemp] = useState(27.5);
  const [simSalinity, setSimSalinity] = useState(35.0);
  const [simTa, setSimTa] = useState(2300);
  const [error, setError] = useState<string | null>(null);

  const loadAnalysis = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (locationId) params.set("location_id", locationId);
      if (dateFrom) params.set("date_from", new Date(dateFrom).toISOString());
      if (dateTo) params.set("date_to", new Date(dateTo).toISOString());
      if (statusFilter) params.set("verification_status", statusFilter);
      if (provenanceFilter) params.set("provenance_type", provenanceFilter);

      const [an, locs] = await Promise.all([
        apiFetch<any>(`/api/analysis?${params.toString()}`),
        apiFetch<MonitoringLocation[]>("/api/locations"),
      ]);
      setAnalysis(an);
      setLocations(locs);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalysis().catch((e) => setError(e.message));
  }, [locationId, dateFrom, dateTo, statusFilter, provenanceFilter]);

  const handleExportObs = async () => {
    const params = new URLSearchParams();
    if (locationId) params.set("location_id", locationId);
    if (dateFrom) params.set("date_from", new Date(dateFrom).toISOString());
    if (dateTo) params.set("date_to", new Date(dateTo).toISOString());
    if (statusFilter) params.set("verification_status", statusFilter);
    if (includeSimInExport) params.set("include_simulated", "true");
    await downloadWithAuth(`/api/exports/observations.csv?${params.toString()}`, "oceansense_observations.csv");
  };

  const handleExportInc = async () => {
    const params = new URLSearchParams();
    if (includeSimInExport) params.set("include_simulated", "true");
    await downloadWithAuth(`/api/exports/incidents.csv?${params.toString()}`, "oceansense_incidents.csv");
  };

  return (
    <div className="space-y-6 min-w-0 overflow-x-hidden">
      {/* Print-Only Institutional UENR / ITDS Header */}
      <div className="hidden print:flex items-center justify-between border-b-2 border-navy-900 pb-4 mb-4">
        <div className="flex items-center gap-3">
          <img src="/images/uenr-crest.png" alt="UENR" className="h-12 w-12 object-contain" />
          <img src="/images/itds-logo.jpg" alt="ITDS" className="h-12 w-12 rounded-full object-cover" />
          <div>
            <div className="text-lg font-extrabold text-navy-900">
              OceanSense Ghana — Scientific Analysis &amp; Data Quality Report
            </div>
            <div className="text-xs text-slate-600">
              University of Energy and Natural Resources (UENR) · Department of ITDS · UN SDG 14
            </div>
          </div>
        </div>
        <div className="text-right text-xs text-slate-600">
          <div>Generated: {new Date().toLocaleString()}</div>
          {currentUser && <div>Prepared by: {currentUser.full_name}</div>}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-navy-900">
            Data Analysis, Visualisation &amp; Reports
          </h1>
          <p className="mt-1 text-sm sm:text-base text-slate-600">
            Time-series trends, location comparisons, incident distributions, and rule-based screening flags from stored database records.
          </p>
        </div>

        {(currentUser?.role === "researcher" || currentUser?.role === "admin") && (
          <div className="no-print flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 mr-2">
              <input
                type="checkbox"
                checked={includeSimInExport}
                onChange={(e) => setIncludeSimInExport(e.target.checked)}
              />
              Include SIMULATED in exports
            </label>
            <button
              type="button"
              onClick={handleExportObs}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-teal-600"
            >
              <Download className="h-4 w-4" strokeWidth={2} /> Observations CSV
            </button>
            <button
              type="button"
              onClick={handleExportInc}
              className="inline-flex items-center gap-1.5 rounded-lg bg-ocean-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-navy-900"
            >
              <Download className="h-4 w-4" strokeWidth={2} /> Incidents CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-4 w-4" strokeWidth={2} /> Print Report
            </button>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="no-print grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-5">
        <select
          value={locationId}
          onChange={(e) => setLocationId(e.target.value)}
          className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none"
        >
          <option value="">All Monitoring Locations</option>
          {locations.map((l) => (
            <option key={l.id} value={l.id}>
              {l.location_name}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none"
          title="From date"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none"
          title="To date"
        />
        {(currentUser?.role === "researcher" || currentUser?.role === "admin") ? (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="validated">Validated only</option>
            <option value="under_review">Under review</option>
            <option value="unreviewed">Unreviewed</option>
            <option value="rejected">Rejected</option>
          </select>
        ) : (
          <div className="flex items-center rounded-lg bg-slate-100 px-3 text-sm font-medium text-slate-700">
            Public view: Validated only
          </div>
        )}
        <select
          value={provenanceFilter}
          onChange={(e) => setProvenanceFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none"
        >
          <option value="">All Data Sources</option>
          <option value="manually_entered">Manually entered</option>
          <option value="external_dataset">External dataset</option>
          <option value="instrument_generated">Instrument-generated</option>
          <option value="simulated_demo">Simulated demo</option>
        </select>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => loadAnalysis().catch((e) => setError(e.message))}
            className="mt-3 rounded-md bg-red-800 px-3 py-1.5 font-semibold text-white hover:bg-red-900"
          >
            Retry loading reports
          </button>
        </div>
      )}

      {loading && !analysis && (
        <div className="space-y-6 animate-pulse">
          <div className="h-44 rounded-xl bg-slate-200" />
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="h-80 rounded-xl bg-slate-200" />
            <div className="h-80 rounded-xl bg-slate-200" />
            <div className="h-80 rounded-xl bg-slate-200" />
            <div className="h-80 rounded-xl bg-slate-200" />
          </div>
        </div>
      )}

      {analysis && (
        <>
          <div className="rounded-xl border border-ocean-700/30 bg-ocean-100/40 p-4 text-sm text-navy-900">
            <div className="font-bold text-ocean-700">
              Scientific Interpretation Standard (UN SDG 14.3)
            </div>
            <p className="mt-1 text-xs sm:text-sm text-slate-700 leading-relaxed">
              <strong>A single pH reading is never proof of ocean acidification.</strong> Long-term,
              multi-season validated time series, calibrated instruments, and documented measurement
              methods (pH units, °C, PSU, mg/L) are required to confirm acidification trends.
            </p>
          </div>

          {analysis.data_quality_summary && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-navy-900">
                    Data Quality &amp; Provenance Summary
                  </h2>
                  <p className="text-xs text-slate-600">
                    Verification coverage, simulated demonstration records, and missing-parameter checks across stored observations.
                  </p>
                </div>
                <span className="text-xs font-medium text-slate-500">
                  Latest observation:{" "}
                  {analysis.data_quality_summary.latest_observation_at
                    ? new Date(analysis.data_quality_summary.latest_observation_at).toLocaleString()
                    : "None"}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 text-xs">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
                  <div className="font-semibold text-emerald-900">Validated</div>
                  <div className="mt-1 text-xl font-extrabold text-emerald-950">
                    {analysis.data_quality_summary.validated}
                  </div>
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                  <div className="font-semibold text-amber-900">Unreviewed</div>
                  <div className="mt-1 text-xl font-extrabold text-amber-950">
                    {analysis.data_quality_summary.unreviewed}
                  </div>
                </div>
                <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-3">
                  <div className="font-semibold text-sky-900">Under Review</div>
                  <div className="mt-1 text-xl font-extrabold text-sky-950">
                    {analysis.data_quality_summary.under_review}
                  </div>
                </div>
                <div className="rounded-lg border border-red-200 bg-red-50/70 p-3">
                  <div className="font-semibold text-red-900">Rejected</div>
                  <div className="mt-1 text-xl font-extrabold text-red-950">
                    {analysis.data_quality_summary.rejected}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-300 bg-slate-100 p-3">
                  <div className="font-semibold text-slate-800">Simulated Demo</div>
                  <div className="mt-1 text-xl font-extrabold text-slate-900">
                    {analysis.data_quality_summary.simulated}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="font-semibold text-slate-700">Partial / Missing Params</div>
                  <div className="mt-1 text-xl font-extrabold text-navy-900">
                    {analysis.data_quality_summary.missing_parameter_count}
                  </div>
                </div>
              </div>
              {analysis.data_quality_summary.qc_breakdown && (
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5 text-xs">
                  <span className="font-semibold text-slate-600">Instrument QC Breakdown:</span>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-800">
                    QC Passed: {analysis.data_quality_summary.qc_breakdown.passed}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700">
                    Pending QC: {analysis.data_quality_summary.qc_breakdown.pending_qc}
                  </span>
                  <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-800">
                    QC Flagged: {analysis.data_quality_summary.qc_breakdown.flagged}
                  </span>
                  <span className="rounded-full bg-red-50 px-2.5 py-0.5 font-semibold text-red-800">
                    QC Failed: {analysis.data_quality_summary.qc_breakdown.failed}
                  </span>
                </div>
              )}
            </div>
          )}

          {analysis.limitations.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 space-y-1.5">
              <div className="flex items-center gap-2 font-bold">
                <AlertTriangle className="h-4 w-4 text-amber-700" strokeWidth={2} />
                Data Limitations &amp; Scientific Notice
              </div>
              {analysis.limitations.map((lim: string, idx: number) => (
                <p key={idx}>• {lim}</p>
              ))}
            </div>
          )}

          <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-3 text-xs">
            <div>
              <span className="font-semibold uppercase tracking-wider text-slate-500">Assessment Scope</span>
              <div className="mt-0.5 text-sm font-bold text-navy-900">
                {locationId ? locations.find((l) => String(l.id) === locationId)?.location_name || "Selected Station" : "All Coastal Stations"}
              </div>
            </div>
            <div>
              <span className="font-semibold uppercase tracking-wider text-slate-500">Records Evaluated</span>
              <div className="mt-0.5 text-sm font-bold tabular-nums text-navy-900">
                {analysis.total_observations} observation(s)
              </div>
            </div>
            <div>
              <span className="font-semibold uppercase tracking-wider text-slate-500">Report Generated</span>
              <div className="mt-0.5 text-sm font-bold tabular-nums text-navy-900">
                {new Date().toLocaleDateString()}
              </div>
            </div>
          </div>

          {analysis.water_body_report && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <h2 className="text-lg sm:text-xl font-bold text-navy-900">
                    Water-Body Salinity &amp; pH Report
                  </h2>
                  <p className="mt-0.5 text-sm text-slate-600">
                    Calculated from {analysis.total_observations} stored observation(s) matching current filters
                    {" · "}
                    <strong>{analysis.water_body_report.provenance_breakdown.real_or_external_records}</strong> real/external,{" "}
                    <strong>{analysis.water_body_report.provenance_breakdown.simulated_demo_records}</strong> simulated
                  </p>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-4 space-y-1.5">
                  <div className="text-xs font-bold uppercase tracking-wide text-teal-800">
                    Water pH Level
                  </div>
                  <div className="flex flex-wrap items-baseline gap-3">
                    <span className="text-3xl font-extrabold text-navy-900">
                      {analysis.water_body_report.ph.mean !== null
                        ? analysis.water_body_report.ph.mean.toFixed(2)
                        : "—"}
                    </span>
                    <span className="text-sm text-slate-700">
                      Mean ({analysis.water_body_report.ph.count} reading(s)
                      {analysis.water_body_report.ph.min !== null &&
                        ` · Range ${analysis.water_body_report.ph.min.toFixed(2)}–${analysis.water_body_report.ph.max.toFixed(2)}`}
                      )
                    </span>
                  </div>
                  <p className="text-sm text-slate-700">
                    {analysis.water_body_report.ph.assessment}
                  </p>
                </div>

                <div className="rounded-xl border border-ocean-700/20 bg-ocean-100/40 p-4 space-y-1.5">
                  <div className="text-xs font-bold uppercase tracking-wide text-ocean-700">
                    Salinity Level (PSU)
                  </div>
                  <div className="flex flex-wrap items-baseline gap-3">
                    <span className="text-3xl font-extrabold text-navy-900">
                      {analysis.water_body_report.salinity.mean !== null
                        ? `${analysis.water_body_report.salinity.mean.toFixed(2)} PSU`
                        : "—"}
                    </span>
                    <span className="text-sm text-slate-700">
                      Mean ({analysis.water_body_report.salinity.count} reading(s)
                      {analysis.water_body_report.salinity.min !== null &&
                        ` · Range ${analysis.water_body_report.salinity.min.toFixed(2)}–${analysis.water_body_report.salinity.max.toFixed(2)} PSU`}
                      )
                    </span>
                  </div>
                  <p className="text-sm text-slate-700">
                    {analysis.water_body_report.salinity.assessment}
                  </p>
                </div>
              </div>

              {analysis.location_comparison.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b-2 border-slate-200 bg-slate-50 text-slate-700">
                        <th className="px-3.5 py-3 font-semibold">Location</th>
                        <th className="px-3.5 py-3 font-semibold text-right">Records</th>
                        <th className="px-3.5 py-3 font-semibold text-right">Mean pH</th>
                        <th className="px-3.5 py-3 font-semibold text-right">Mean Salinity (PSU)</th>
                        <th className="px-3.5 py-3 font-semibold text-right">Mean Temp (°C)</th>
                        <th className="px-3.5 py-3 font-semibold text-right">Mean DO (mg/L)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {analysis.location_comparison.map((loc: any) => (
                        <tr key={loc.location_name} className="even:bg-slate-50/70 hover:bg-ocean-100/20">
                          <td className="px-3.5 py-3 font-semibold text-navy-900">{loc.location_name}</td>
                          <td className="px-3.5 py-3 text-right tabular-nums text-slate-700">{loc.count}</td>
                          <td className="px-3.5 py-3 text-right tabular-nums font-semibold text-teal-800">
                            {loc.avg_ph !== null ? loc.avg_ph.toFixed(2) : "—"}
                          </td>
                          <td className="px-3.5 py-3 text-right tabular-nums font-semibold text-ocean-700">
                            {loc.avg_salinity !== null ? loc.avg_salinity.toFixed(2) : "—"}
                          </td>
                          <td className="px-3.5 py-3 text-right tabular-nums text-slate-800">
                            {loc.avg_temperature !== null ? loc.avg_temperature.toFixed(1) : "—"}
                          </td>
                          <td className="px-3.5 py-3 text-right tabular-nums text-slate-800">
                            {loc.avg_dissolved_oxygen !== null ? loc.avg_dissolved_oxygen.toFixed(2) : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
              <h2 className="mb-3 text-base sm:text-lg font-bold text-navy-900">
                pH &amp; Dissolved Oxygen Over Time ({analysis.total_observations} records)
              </h2>
              {analysis.time_series.length === 0 ? (
                <div className="flex h-72 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-sm text-slate-500">
                  No time-series data matches the current filters.
                </div>
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={analysis.time_series} margin={{ top: 10, right: 12, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" />
                      <XAxis dataKey="date" tick={{ fontSize: 12, fill: "#334155" }} />
                      <YAxis yAxisId="left" domain={[7.4, 8.5]} tick={{ fontSize: 12, fill: "#334155" }} width={44} />
                      <YAxis yAxisId="right" orientation="right" domain={[0, 10]} tick={{ fontSize: 12, fill: "#334155" }} width={40} />
                      <Tooltip
                        contentStyle={{ borderRadius: "0.5rem", borderColor: "#cbd5e1", fontSize: "13px" }}
                      />
                      <Legend wrapperStyle={{ fontSize: 13 }} />
                      <Line yAxisId="left" type="monotone" dataKey="ph" name="pH" stroke="#0F766E" strokeWidth={2.5} dot={{ r: 3.5 }} connectNulls />
                      <Line yAxisId="right" type="monotone" dataKey="dissolved_oxygen" name="DO (mg/L)" stroke="#15803D" strokeWidth={2.5} dot={{ r: 3.5 }} connectNulls />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
              <h2 className="mb-3 text-base sm:text-lg font-bold text-navy-900">
                Temperature (°C) &amp; Salinity (PSU) Trends
              </h2>
              {analysis.time_series.length === 0 ? (
                <div className="flex h-72 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-sm text-slate-500">
                  No temperature or salinity data matches the current filters.
                </div>
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={analysis.time_series} margin={{ top: 10, right: 12, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" />
                      <XAxis dataKey="date" tick={{ fontSize: 12, fill: "#334155" }} />
                      <YAxis yAxisId="left" domain={[20, 35]} tick={{ fontSize: 12, fill: "#334155" }} width={40} />
                      <YAxis yAxisId="right" orientation="right" domain={[30, 38]} tick={{ fontSize: 12, fill: "#334155" }} width={40} />
                      <Tooltip
                        contentStyle={{ borderRadius: "0.5rem", borderColor: "#cbd5e1", fontSize: "13px" }}
                      />
                      <Legend wrapperStyle={{ fontSize: 13 }} />
                      <Line yAxisId="left" type="monotone" dataKey="temperature" name="Temp (°C)" stroke="#145374" strokeWidth={2.5} dot={{ r: 3.5 }} connectNulls />
                      <Line yAxisId="right" type="monotone" dataKey="salinity" name="Salinity (PSU)" stroke="#0B1F3A" strokeWidth={2.5} dot={{ r: 3.5 }} connectNulls />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Horizontal Bar Chart for Location Comparison */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
              <h2 className="mb-3 text-base sm:text-lg font-bold text-navy-900">
                Comparison Between Monitoring Locations (Mean pH)
              </h2>
              {analysis.location_comparison.length === 0 ? (
                <div className="flex h-80 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-sm text-slate-500">
                  No location comparison records available.
                </div>
              ) : (
                <div className="h-80 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      layout="vertical"
                      data={analysis.location_comparison}
                      margin={{ top: 8, right: 20, left: 10, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" />
                      <XAxis
                        type="number"
                        domain={[7.4, 8.4]}
                        tick={{ fontSize: 12, fill: "#334155" }}
                      />
                      <YAxis
                        type="category"
                        dataKey="location_name"
                        width={165}
                        tick={{ fontSize: 12, fill: "#1e293b" }}
                      />
                      <Tooltip
                        contentStyle={{ borderRadius: "0.5rem", borderColor: "#cbd5e1", fontSize: "13px" }}
                        formatter={(value: any) => [
                          typeof value === "number" ? value.toFixed(2) : value,
                          "Mean pH",
                        ]}
                      />
                      <Bar dataKey="avg_ph" name="Mean pH" fill="#145374" radius={[0, 6, 6, 0]} barSize={22} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Horizontal Bar Chart for Incident Distribution */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
              <h2 className="mb-3 text-base sm:text-lg font-bold text-navy-900">
                Reported Environmental Incidents by Category
              </h2>
              {analysis.incident_distribution.by_category.length === 0 ? (
                <div className="flex h-80 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-sm text-slate-500">
                  No reported incidents yet.
                </div>
              ) : (
                <div className="h-80 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      layout="vertical"
                      data={analysis.incident_distribution.by_category}
                      margin={{ top: 8, right: 20, left: 10, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        tick={{ fontSize: 12, fill: "#334155" }}
                      />
                      <YAxis
                        type="category"
                        dataKey="category"
                        width={175}
                        tick={{ fontSize: 12, fill: "#1e293b" }}
                      />
                      <Tooltip
                        contentStyle={{ borderRadius: "0.5rem", borderColor: "#cbd5e1", fontSize: "13px" }}
                      />
                      <Bar dataKey="count" name="Reports" fill="#0F766E" radius={[0, 6, 6, 0]} barSize={22} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Side-by-Side Station Comparison Table */}
          {locations.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
              <div>
                <h2 className="text-lg font-bold text-navy-900">
                  Side-by-Side Coastal Station Comparison
                </h2>
                <p className="text-sm text-slate-600">
                  Latest validated readings across monitoring locations with consistent measurement units.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b-2 border-slate-200 bg-slate-50 text-slate-700">
                      <th className="px-3.5 py-2.5 font-semibold">Station / Region</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">Readings</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">Latest pH</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">Temp (°C)</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">Salinity (PSU)</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">DO (mg/L)</th>
                      <th className="px-3.5 py-2.5 font-semibold">Provenance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {locations.map((loc) => {
                      const o = loc.latest_approved_observation;
                      return (
                        <tr key={loc.id} className="even:bg-slate-50/70 hover:bg-ocean-100/20">
                          <td className="px-3.5 py-3">
                            <div className="font-semibold text-navy-900">{loc.location_name}</div>
                            <div className="text-xs text-slate-500">{loc.region}</div>
                          </td>
                          <td className="px-3.5 py-3 text-right tabular-nums text-slate-700">
                            {loc.observation_count}
                          </td>
                          <td className="px-3.5 py-3 text-right font-semibold tabular-nums text-teal-800">
                            {o?.ph !== null && o?.ph !== undefined ? o.ph.toFixed(2) : "—"}
                          </td>
                          <td className="px-3.5 py-3 text-right tabular-nums text-slate-800">
                            {o?.temperature !== null && o?.temperature !== undefined ? `${o.temperature.toFixed(1)} °C` : "—"}
                          </td>
                          <td className="px-3.5 py-3 text-right tabular-nums text-slate-800">
                            {o?.salinity !== null && o?.salinity !== undefined ? `${o.salinity.toFixed(1)} PSU` : "—"}
                          </td>
                          <td className="px-3.5 py-3 text-right tabular-nums text-slate-800">
                            {o?.dissolved_oxygen !== null && o?.dissolved_oxygen !== undefined ? `${o.dissolved_oxygen.toFixed(2)} mg/L` : "—"}
                          </td>
                          <td className="px-3.5 py-3">
                            {loc.is_demonstration || o?.provenance_type === "simulated_demo" ? (
                              <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-800">
                                SIMULATED DEMO
                              </span>
                            ) : o ? (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                                FIELD · APPROVED
                              </span>
                            ) : (
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                                NO DATA
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Explainable Rule-Based Screening Flags */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
            <h2 className="text-lg font-bold text-navy-900">
              Rule-Based Screening Flags ({analysis.anomaly_flags.length})
            </h2>
            <p className="text-sm text-slate-600">
              Automated screening checks identify measurements outside configured coastal ranges.
              A screening flag indicates that <strong>manual review is required</strong>—it is{" "}
              <strong>not</strong> automatically a pollution event or proof of ocean acidification.
            </p>
            {analysis.anomaly_flags.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600">
                No observations triggered screening thresholds under the current filters.
              </div>
            ) : (
              <div className="space-y-3">
                {analysis.anomaly_flags.map((item: any) => (
                  <div key={item.id} className="rounded-lg border border-amber-200 bg-amber-50/70 p-4 text-sm space-y-2">
                    <div className="flex flex-wrap justify-between gap-2 font-bold text-navy-900">
                      <span>
                        {item.observation_code} — {item.location_name}
                      </span>
                      <span className="text-xs uppercase text-amber-900">
                        {item.provenance_type === "simulated_demo"
                          ? "SIMULATED DEMO · Reviewed for demonstration"
                          : `${item.verification_status} · ${item.provenance_type}`}
                      </span>
                    </div>
                    {item.structured_flags && item.structured_flags.length > 0 ? (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {item.structured_flags.map((sf: any, idx: number) => (
                          <div key={idx} className="rounded-md border border-amber-200/80 bg-white/80 p-3 text-xs space-y-1">
                            <div className="flex items-center justify-between gap-2 font-bold text-navy-900">
                              <span>{sf.parameter}</span>
                              <span className="font-mono text-amber-800">{sf.recorded_value}</span>
                            </div>
                            <div className="text-slate-600">
                              <strong>Rule:</strong> {sf.rule}
                            </div>
                            <div className="text-slate-700">{sf.reason}</div>
                            <div className="pt-0.5 text-[11px] font-semibold text-amber-900">
                              Status: Manual review required before interpretation
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <ul className="list-disc pl-5 text-amber-950">
                        {item.flags.map((f: string, idx: number) => (
                          <li key={idx}>{f}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Interactive SDG 14.3 Ocean Acidification Educational Simulator */}
          <div className="rounded-xl border border-teal-200 bg-gradient-to-br from-white via-teal-50/30 to-ocean-100/30 p-6 shadow-sm space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-100 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-teal-800">
                  <Sliders className="h-3.5 w-3.5" />
                  SDG 14.3 Educational Model
                </div>
                <h2 className="mt-1.5 text-lg font-bold text-navy-900">
                  Ocean Acidification &amp; Carbonate Chemistry Simulator
                </h2>
                <p className="text-sm text-slate-600 max-w-3xl">
                  Explore how rising atmospheric CO₂ increases dissolved CO₂ in surface seawater,
                  lowering pH and reducing carbonate ions (CO₃²⁻) needed by shell-forming marine organisms.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: "Pre-Industrial (280 ppm)", co2: 280, temp: 26.0, sal: 35.0, ta: 2300 },
                  { label: "Current Coast (425 ppm)", co2: 425, temp: 27.5, sal: 35.0, ta: 2300 },
                  { label: "Mid-Century (500 ppm)", co2: 500, temp: 28.5, sal: 35.0, ta: 2300 },
                  { label: "High Emissions (750 ppm)", co2: 750, temp: 30.0, sal: 35.0, ta: 2300 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setSimCo2(preset.co2);
                      setSimTemp(preset.temp);
                      setSimSalinity(preset.sal);
                      setSimTa(preset.ta);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-navy-900 transition hover:border-teal-600 hover:bg-teal-50"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {(() => {
              const preInd = solveCarbonateEquilibrium(280, simTemp, simSalinity, simTa);
              const baseline = solveCarbonateEquilibrium(425, simTemp, simSalinity, simTa);
              const scenario = solveCarbonateEquilibrium(simCo2, simTemp, simSalinity, simTa);
              const deltaPh = scenario.ph - baseline.ph;

              const omegaTier =
                scenario.omegaArag >= 3.0
                  ? { label: "Favourable Calcification (Ω ≥ 3.0)", cls: "bg-emerald-100 text-emerald-900" }
                  : scenario.omegaArag >= 1.5
                  ? { label: "Reduced Carbonate Buffer (1.5 ≤ Ω < 3.0)", cls: "bg-amber-100 text-amber-900" }
                  : { label: "Undersaturated / High Calcification Stress (Ω < 1.5)", cls: "bg-red-100 text-red-900" };

              const carbonateNote =
                scenario.omegaArag >= 3.0
                  ? `CO₃²⁻ is ${scenario.co3UmolKg.toFixed(0)} µmol/kg (Ω_arag = ${scenario.omegaArag.toFixed(2)}); aragonite remains supersaturated, supporting shell formation.`
                  : scenario.omegaArag >= 1.5
                  ? `Elevated dissolved CO₂ reduces CO₃²⁻ to ${scenario.co3UmolKg.toFixed(0)} µmol/kg (Ω_arag = ${scenario.omegaArag.toFixed(2)}), increasing the energetic cost of juvenile shell calcification.`
                  : `CO₃²⁻ drops to ${scenario.co3UmolKg.toFixed(0)} µmol/kg (Ω_arag = ${scenario.omegaArag.toFixed(2)}), creating strong chemical stress for calcifying marine organisms.`;

              const scenarioData = [
                { scenario: "Pre-Ind. (280 ppm)", ph: Number(preInd.ph.toFixed(3)) },
                { scenario: "Baseline (425 ppm)", ph: Number(baseline.ph.toFixed(3)) },
                { scenario: `Scenario (${simCo2} ppm)`, ph: Number(scenario.ph.toFixed(3)) },
              ];

              return (
                <div className="space-y-4">
                  <div className="grid gap-6 lg:grid-cols-12">
                    <div className="space-y-3.5 lg:col-span-6">
                      <div>
                        <div className="flex justify-between text-xs font-semibold text-slate-700">
                          <span>Equilibrium pCO₂</span>
                          <span className="font-mono text-sm font-bold text-teal-800 tabular-nums">{simCo2} µatm</span>
                        </div>
                        <input
                          type="range"
                          min={280}
                          max={900}
                          step={5}
                          value={simCo2}
                          onChange={(e) => setSimCo2(parseInt(e.target.value, 10))}
                          className="mt-1 w-full accent-teal-700"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-xs font-semibold text-slate-700">
                          <span>Total Alkalinity (TA)</span>
                          <span className="font-mono text-sm font-bold text-teal-800 tabular-nums">{simTa} µmol/kg</span>
                        </div>
                        <input
                          type="range"
                          min={2000}
                          max={2500}
                          step={25}
                          value={simTa}
                          onChange={(e) => setSimTa(parseInt(e.target.value, 10))}
                          className="mt-1 w-full accent-teal-700"
                        />
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <div className="flex justify-between text-xs font-semibold text-slate-700">
                            <span>Surface Temp</span>
                            <span className="font-mono font-bold text-amber-700 tabular-nums">{simTemp.toFixed(1)} °C</span>
                          </div>
                          <input
                            type="range"
                            min={20}
                            max={34}
                            step={0.1}
                            value={simTemp}
                            onChange={(e) => setSimTemp(parseFloat(e.target.value))}
                            className="mt-1 w-full accent-amber-600"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-xs font-semibold text-slate-700">
                            <span>Salinity</span>
                            <span className="font-mono font-bold text-ocean-700 tabular-nums">{simSalinity.toFixed(1)} PSU</span>
                          </div>
                          <input
                            type="range"
                            min={30}
                            max={38}
                            step={0.1}
                            value={simSalinity}
                            onChange={(e) => setSimSalinity(parseFloat(e.target.value))}
                            className="mt-1 w-full accent-ocean-700"
                          />
                        </div>
                      </div>

                      <div className="rounded-lg border border-slate-200 bg-white/80 p-3 text-xs text-slate-600 space-y-1">
                        <div className="font-bold text-navy-900">Carbonate System Assumptions (Total pH Scale)</div>
                        <div>
                          Solves surface CO₂–HCO₃⁻–CO₃²⁻ equilibrium at TA = <strong>{simTa} µmol/kg</strong>, S = <strong>{simSalinity.toFixed(1)} PSU</strong>, T = <strong>{simTemp.toFixed(1)} °C</strong> using Lueker et al. (2000) K₁/K₂, Weiss (1974) K₀, Dickson (1990) K_B, and Mucci (1983) K_sp(arag). Baseline reference: 425 µatm pCO₂ (pH {baseline.ph.toFixed(2)}).
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3.5 lg:col-span-6">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                          <FlaskConical className="h-4 w-4 text-teal-700" />
                          Equilibrium Carbonate Output
                        </div>
                        <span className={`rounded-full px-3 py-0.5 text-[11px] font-bold uppercase ${omegaTier.cls}`}>
                          {omegaTier.label}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 border border-slate-200 text-center">
                        <div>
                          <div className="text-[11px] text-slate-500">Equilibrium pH (T)</div>
                          <div className="text-xl font-extrabold tabular-nums text-navy-900">{scenario.ph.toFixed(2)}</div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">ΔpH vs 425 ppm</div>
                          <div className="text-xl font-extrabold tabular-nums text-teal-800">
                            {deltaPh >= 0 ? "+" : ""}{deltaPh.toFixed(3)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Ω Aragonite</div>
                          <div className="text-xl font-extrabold tabular-nums text-navy-900">{scenario.omegaArag.toFixed(2)}</div>
                        </div>
                      </div>

                      <div className="rounded-lg bg-slate-50 p-3 border border-slate-200 text-xs">
                        <div className="font-bold text-navy-900">Carbonate Ion Concentration (CO₃²⁻)</div>
                        <div className="mt-0.5 text-slate-600">{carbonateNote}</div>
                      </div>

                      <div className="h-36 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={scenarioData} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                            <XAxis dataKey="scenario" tick={{ fontSize: 10, fill: "#475569" }} />
                            <YAxis domain={[7.5, 8.3]} tick={{ fontSize: 10, fill: "#475569" }} />
                            <Tooltip />
                            <Bar dataKey="ph" fill="#0F766E" radius={[4, 4, 0, 0]} maxBarSize={36} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 leading-relaxed">
                    <strong>Educational simulation:</strong> Results are illustrative and depend on the assumptions and simplified relationships used in this model. They are not field measurements, forecasts of actual Ghanaian coastal conditions or a substitute for a validated ocean-carbonate-system model.
                  </div>
                </div>
              );
            })()}
          </div>
        </>
      )}
    </div>
  );
};
