import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Anchor,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FileText,
  FlaskConical,
  Image as ImageIcon,
  MapPin,
  Megaphone,
  Paperclip,
  Printer,
  RefreshCw,
  Shield,
  ShieldAlert,
  UserCheck,
  Waves,
  X,
} from "lucide-react";
import { apiFetch, getToken } from "../api";
import { IncidentPublic, MonitoringLocation, PublicSummary, User } from "../types";
import {
  formatProvenanceLabel,
  formatUtcDateTime,
  formatUtcTime,
  formatVerificationLabel,
  getDataFreshnessStatus,
} from "../utils/scientificIntegrity";

const HERO_SLIDES = [
  { src: "/images/hero-slide-1.jpg", alt: "Aerial view of tropical coastline, white sand, and turquoise ocean" },
  { src: "/images/hero-slide-2.jpg", alt: "Deep blue ocean waves and open marine waters" },
  { src: "/images/hero-slide-3.jpg", alt: "Vibrant underwater coral reef and marine life" },
  { src: "/images/hero-slide-4.jpg", alt: "Emerald coastal lagoon surrounded by lush vegetation" },
  { src: "/images/hero-slide-5.jpg", alt: "Split-level ocean view showing reef fish below clear coastal waters" },
];

interface PublicDashboardProps {
  onNavigate: (tab: string) => void;
  currentUser?: User | null;
  onOpenStation?: (locId: number) => void;
  onTrackIncident?: (ref: string) => void;
}

const StaffAttachmentPreview: React.FC<{ attachmentId: number; filename: string; fileType: string }> = ({
  attachmentId,
  filename,
  fileType,
}) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const isImage = fileType.startsWith("image/") || /\.(jpg|jpeg|png|webp)$/i.test(filename);

  useEffect(() => {
    if (!isImage) return;
    let active = true;
    let createdUrl: string | null = null;
    setFailed(false);
    fetch(`/api/incidents/attachments/${attachmentId}`, {
      headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : {},
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!active) return;
        if (blob && blob.size > 0) {
          createdUrl = URL.createObjectURL(blob);
          setBlobUrl(createdUrl);
        } else {
          setFailed(true);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [attachmentId, isImage]);

  if (!isImage) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
        <FileText className="h-4 w-4 text-ocean-700" />
        <span className="truncate font-medium">{filename}</span>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
      {failed ? (
        <div className="flex h-36 flex-col items-center justify-center gap-1.5 px-4 text-center text-xs text-slate-500">
          <ImageIcon className="h-6 w-6 text-slate-400" />
          <span className="font-semibold text-slate-700">Image preview unavailable</span>
          <span className="text-[11px] text-slate-400">
            File missing on disk or test placeholder record
          </span>
        </div>
      ) : blobUrl ? (
        <img
          src={blobUrl}
          alt={filename}
          onError={() => setFailed(true)}
          className="h-40 w-full object-cover"
        />
      ) : (
        <div className="flex h-40 items-center justify-center text-xs text-slate-400">
          Loading preview...
        </div>
      )}
      <div className="truncate px-2.5 py-1.5 text-[11px] font-medium text-slate-600">{filename}</div>
    </div>
  );
};

export const PublicDashboard: React.FC<PublicDashboardProps> = ({
  onNavigate,
  currentUser = null,
  onOpenStation,
  onTrackIncident,
}) => {
  const [summary, setSummary] = useState<PublicSummary | null>(null);
  const [locations, setLocations] = useState<MonitoringLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [syncError, setSyncError] = useState(false);
  const [includeSimulated, setIncludeSimulated] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [incidentFilter, setIncidentFilter] = useState<"all" | "pending" | "verified">("all");
  const [selectedIncident, setSelectedIncident] = useState<IncidentPublic | null>(null);
  const [dismissedAdvisoryAt, setDismissedAdvisoryAt] = useState<string | null>(null);
  const [heroSlideIdx, setHeroSlideIdx] = useState(0);

  useEffect(() => {
    const slideTimer = window.setInterval(() => {
      setHeroSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 7000);
    return () => window.clearInterval(slideTimer);
  }, []);

  const fetchDashboardData = async (silent = false, simFlag = includeSimulated) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const [sum, locs] = await Promise.all([
        apiFetch<PublicSummary>(`/api/public/summary?include_simulated=${simFlag}`),
        apiFetch<MonitoringLocation[]>("/api/locations"),
      ]);
      setSummary(sum);
      setLocations(locs);
      setLastUpdated(new Date());
      setSyncError(false);
      setError(null);
    } catch (err: any) {
      setSyncError(true);
      if (!silent) {
        setError(err.message);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchDashboardData(false, includeSimulated);
  }, [includeSimulated]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      fetchDashboardData(true, includeSimulated);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, includeSimulated]);

  if (loading) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="h-10 w-56 rounded-lg bg-slate-200" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-44 rounded-xl bg-slate-200" />
          ))}
        </div>
        <div className="h-64 rounded-xl bg-slate-200" />
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="h-80 rounded-xl bg-slate-200" />
          <div className="h-80 rounded-xl bg-slate-200" />
        </div>
      </div>
    );
  }

  if (error || !summary) {
    return (
      <section role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
        <h2 className="font-bold">Dashboard data couldn’t be loaded</h2>
        <p className="mt-1">{error || "Please try again."}</p>
        <button
          type="button"
          onClick={() => void fetchDashboardData(false, includeSimulated)}
          className="mt-4 rounded-lg bg-red-800 px-4 py-2 font-semibold text-white hover:bg-red-900 focus-visible:outline-offset-2"
        >
          Try again
        </button>
      </section>
    );
  }

  const { counts } = summary;
  const activeAdvisory = summary.active_advisory;
  const showAdvisory = Boolean(
    activeAdvisory &&
      activeAdvisory.active &&
      activeAdvisory.title &&
      dismissedAdvisoryAt !== activeAdvisory.updated_at
  );

  const freshness = getDataFreshnessStatus(summary.latest_observation_at, syncError);

  return (
    <div className="space-y-5">
      {/* Print-Only Institutional UENR / ITDS Header */}
      <div className="hidden print:flex items-center justify-between border-b-2 border-navy-900 pb-4 mb-4">
        <div className="flex items-center gap-3">
          <img src="/images/uenr-crest.png" alt="UENR" className="h-12 w-12 object-contain" />
          <img src="/images/itds-logo.jpg" alt="ITDS" className="h-12 w-12 rounded-full object-cover" />
          <div>
            <div className="text-lg font-extrabold text-navy-900">
              OceanSense Ghana — Coastal Situation Brief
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

      {/* Live Coastal Advisory Broadcast Banner */}
      {showAdvisory && activeAdvisory && (
        <div
          className={`flex items-start justify-between gap-3 rounded-xl border-2 px-4 py-3.5 shadow-sm ${
            activeAdvisory.severity === "critical"
              ? "border-red-300 bg-red-50 text-red-950"
              : activeAdvisory.severity === "warning"
              ? "border-amber-300 bg-amber-50 text-amber-950"
              : "border-teal-300 bg-teal-50 text-teal-950"
          }`}
        >
          <div className="flex items-start gap-3">
            <Megaphone
              className={`mt-0.5 h-5 w-5 shrink-0 ${
                activeAdvisory.severity === "critical"
                  ? "text-red-700"
                  : activeAdvisory.severity === "warning"
                  ? "text-amber-700"
                  : "text-teal-700"
              }`}
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-white/80 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider">
                  OceanSense advisory · {activeAdvisory.severity}
                </span>
                <span className="text-sm font-extrabold">{activeAdvisory.title}</span>
              </div>
              {activeAdvisory.message && (
                <p className="mt-1 text-xs sm:text-sm opacity-90">{activeAdvisory.message}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDismissedAdvisoryAt(activeAdvisory.updated_at || "dismissed")}
            className="no-print rounded-lg p-1 opacity-70 hover:bg-black/5 hover:opacity-100"
            aria-label="Dismiss advisory"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Dashboard Header & Synchronisation Bar */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Dashboard</h1>
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${freshness.cls}`}>
              {freshness.label}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Latest measurement:{" "}
            <strong className="text-slate-700">
              {summary.latest_observation_at ? formatUtcDateTime(summary.latest_observation_at) : "None"}
            </strong>
            {" · "}
            Last sync: <strong className="text-slate-700">{formatUtcTime(lastUpdated)}</strong>
            {" · "}
            <span className="text-emerald-700 font-semibold">
              {counts.real_approved_observations ?? (counts.approved_observations - counts.simulated_approved_observations)} field approved
            </span>
            {" / "}
            <span className="text-slate-600 font-semibold">
              {counts.simulated_approved_observations} simulated demo
            </span>
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm cursor-pointer">
            <input
              type="checkbox"
              checked={includeSimulated}
              onChange={(e) => setIncludeSimulated(e.target.checked)}
              className="rounded border-slate-300 text-teal-700"
            />
            Include Simulated Demo
          </label>
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
              autoRefresh
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-slate-200 bg-white text-slate-600"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                autoRefresh ? "bg-emerald-500" : "bg-slate-400"
              }`}
            />
            {autoRefresh ? "Auto-Sync (15s)" : "Auto-Sync Paused"}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5 text-ocean-700" />
            Print Brief
          </button>
          <button
            type="button"
            onClick={() => fetchDashboardData(true, includeSimulated)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-teal-700" : ""}`} />
            {refreshing ? "Syncing..." : "Refresh"}
          </button>
          <button
            type="button"
            onClick={() => onNavigate("report")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-teal-600"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            Report Incident
          </button>
        </div>
      </div>

      {/* Compact Provenance & Role-Aware Action Strip */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {includeSimulated && counts.simulated_approved_observations > 0 ? (
          <div className="flex flex-1 items-center gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/60 px-3.5 py-2.5 text-xs text-slate-700">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              <strong className="text-slate-900">Illustrative Demonstration Notice:</strong>{" "}
              {counts.simulated_approved_observations} of {counts.approved_observations} records
              shown are <strong>SIMULATED</strong> demonstration values (reviewed for demonstration;
              scientific field validation not performed). Uncheck &ldquo;Include Simulated Demo&rdquo; above to view real field records only.
            </span>
          </div>
        ) : (
          <div className="flex flex-1 items-center gap-2.5 rounded-xl border border-emerald-200/80 bg-emerald-50/60 px-3.5 py-2.5 text-xs text-slate-700">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            <span>
              <strong className="text-slate-900">Field Records Filter Active:</strong>{" "}
              Simulated demonstration records are excluded from the indicators and charts above.
            </span>
          </div>
        )}

        {currentUser && (
          <div className="flex w-full sm:w-auto max-w-full flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs shadow-sm">
            <UserCheck className="h-4 w-4 text-teal-700" />
            <span className="font-semibold text-slate-800">{currentUser.full_name}</span>
            <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold uppercase text-teal-800">
              {currentUser.role === "public" ? "Community" : currentUser.role}
            </span>
            {currentUser.role === "admin" || currentUser.role === "researcher" ? (
              <button
                type="button"
                onClick={() => onNavigate("admin")}
                className="ml-1 inline-flex items-center gap-1 rounded-md bg-navy-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-navy-800"
              >
                <Shield className="h-3 w-3 text-teal-300" />
                Review Queue
                {summary.recent_incidents.filter((i) => i.status === "submitted" || i.status === "under_review").length > 0 && (
                  <span className="rounded-full bg-amber-400 px-1.5 text-[10px] font-extrabold text-navy-900">
                    {summary.recent_incidents.filter((i) => i.status === "submitted" || i.status === "under_review").length}
                  </span>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate("locations")}
                className="ml-1 inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                Explore Stations →
              </button>
            )}
          </div>
        )}
      </div>

            {/* Awwwards Editorial Showcase Hero (Finn Thomson Whisky-inspired) */}
      <section className="osg-reveal no-print space-y-5 pt-2 pb-4">
        {/* Top Centered Bold ALL-CAPS SDG 14 Headline */}
        <div className="text-center space-y-2">
          <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight text-slate-900 dark:text-white sm:text-5xl lg:text-6xl">
            SDG 14: LIFE BELOW WATER
          </h1>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#06B6D4]/40 bg-[#00E5FF]/10 px-3.5 py-1 text-[11px] font-extrabold uppercase tracking-[0.22em] text-ocean-700 dark:text-[#00E5FF]">
            <Anchor className="h-3.5 w-3.5" />
            OCEANSENSE GHANA · UENR / ITDS
          </div>
        </div>

        {/* Framed Asymmetric Dark Editorial Showcase Card */}
        <div className="w-full overflow-hidden rounded-3xl border border-white/10 bg-[#06111F] text-white shadow-2xl">
          {/* Top Bar inside Showcase */}
          <div className="grid grid-cols-3 items-start gap-4 px-5 pt-5 sm:px-8 sm:pt-7">
            <div className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
              <Waves className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">550 KM COASTLINE</span>
            </div>
            <div className="text-center">
              <div className="font-display text-xs font-extrabold uppercase tracking-[0.18em] text-white sm:text-sm">
                OCEANSENSE
              </div>
              <div className="text-[9px] font-bold uppercase tracking-[0.28em] text-[#2EE59D]">
                GHANA
              </div>
            </div>
            <div className="flex justify-end">
              <img
                src="/images/ghana-canoe-palms.png"
                alt="Ghanaian coastal canoe and palm shoreline"
                className="h-14 w-24 rounded-lg border border-white/15 object-cover shadow-lg sm:h-20 sm:w-36"
              />
            </div>
          </div>

          {/* Main Asymmetric Grid: Featured Photo Left + Bold SDG 14 Statement Right */}
          <div className="grid items-center gap-6 px-5 py-6 sm:px-8 sm:py-8 lg:grid-cols-12 lg:gap-10">
            <div className="lg:col-span-6">
              <div className="relative h-64 w-full overflow-hidden rounded-2xl border border-[#00E5FF]/25 shadow-2xl shadow-cyan-500/10 sm:h-80 lg:h-[360px]">
                <div
                  className="flex h-full w-full transition-transform duration-700 ease-in-out"
                  style={{ transform: `translateX(-${heroSlideIdx * 100}%)` }}
                >
                  {HERO_SLIDES.map((slide) => (
                    <img
                      key={slide.src}
                      src={slide.src}
                      alt={slide.alt}
                      className="h-full w-full shrink-0 object-cover"
                    />
                  ))}
                </div>
                <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-slate-950/60 px-2.5 py-1 backdrop-blur-sm">
                  {HERO_SLIDES.map((slide, idx) => (
                    <button
                      key={slide.src}
                      type="button"
                      onClick={() => setHeroSlideIdx(idx)}
                      aria-label={`Show slide ${idx + 1}`}
                      className={`h-2 rounded-full transition-all ${
                        idx === heroSlideIdx
                          ? "w-5 bg-[#00E5FF]"
                          : "w-2 bg-white/45 hover:bg-white/75"
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-col justify-between space-y-6 lg:col-span-6">
              <div className="space-y-3">
                <div className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-[#00E5FF]">
                  UN SUSTAINABLE DEVELOPMENT GOAL 14
                </div>
                <div className="font-display text-2xl font-extrabold uppercase leading-[1.04] tracking-tight text-white sm:text-4xl">
                  CONSERVE &amp; SUSTAINABLY USE{" "}
                  <span className="text-[#2EE59D]">GHANA&apos;S OCEANS</span>
                </div>
                <div className="h-0.5 w-16 bg-gradient-to-r from-[#00E5FF] via-[#2EE59D] to-[#FF5A36]" />
              </div>

              {/* Bottom-Right Inset Photo */}
              <div className="flex justify-end pt-1">
                <img
                  src="/images/learn-acidification.jpg"
                  alt="Marine acidification & reef ecosystem"
                  className="h-14 w-28 rounded-lg border border-white/15 object-cover shadow-lg sm:h-20 sm:w-40"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Centered Editorial Tagline Below Showcase */}
        <p className="mx-auto max-w-2xl text-center text-sm font-medium text-slate-600 dark:text-slate-300 sm:text-base">
          Marine water-quality monitoring, acidification tracking, and coastal reporting
        </p>

        {/* Coastal & SDG Partnership Visual Spotlight */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <img
              src="/images/ghana-sdg-dialogue.png"
              alt="International Strategic Dialogue on NCDs and SDGs — Accra, Ghana"
              className="h-56 w-full bg-white object-contain p-2 sm:h-64"
            />
            <div className="border-t border-slate-100 px-4 py-3">
              <div className="text-[10px] font-extrabold uppercase tracking-widest text-ocean-700">
                Global &amp; National SDG Commitment
              </div>
              <div className="mt-0.5 text-sm font-bold text-slate-900">
                International Strategic Dialogue on NCDs &amp; SDGs (Accra, Ghana)
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <img
              src="/images/ghana-canoe-palms.png"
              alt="Artisanal canoe on Ghana coastal lagoon"
              className="h-56 w-full object-cover sm:h-64"
            />
            <div className="border-t border-slate-100 px-4 py-3">
              <div className="text-[10px] font-extrabold uppercase tracking-widest text-teal-700">
                Artisanal Coastal Livelihoods
              </div>
              <div className="mt-0.5 text-sm font-bold text-slate-900">
                Protecting Ghana&apos;s coastal canoes, lagoons, and fisher communities
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Floating Marine Life Image + Bold Motto + Ghana & Group 14 SDG 14 Cards */}
      <section className="osg-reveal no-print space-y-6">
        <div className="overflow-hidden rounded-3xl border border-[#00E5FF]/25 bg-[#06111F] p-6 text-white shadow-2xl sm:p-8 lg:p-10">
          <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-6">
              <div className="osg-float overflow-hidden rounded-2xl border border-[#00E5FF]/35 shadow-2xl shadow-cyan-500/20">
                <img
                  src="/images/water-body-life.jpg"
                  alt="Vibrant underwater marine life in clear ocean waters"
                  className="h-64 w-full object-cover sm:h-80"
                />
              </div>
            </div>

            <div className="space-y-4 lg:col-span-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#2EE59D]/40 bg-[#2EE59D]/15 px-3.5 py-1 text-[11px] font-extrabold uppercase tracking-[0.22em] text-[#2EE59D]">
                <Waves className="h-3.5 w-3.5" />
                SDG 14 · LIFE BELOW WATER
              </div>
              <h2 className="font-display text-3xl font-black uppercase leading-[1.04] tracking-tight text-white sm:text-4xl lg:text-5xl">
                OUR MOTTO:{" "}
                <span className="bg-gradient-to-r from-[#00E5FF] via-[#2EE59D] to-[#FFB020] bg-clip-text text-transparent">
                  ALL LIFE MATTERS, EVEN THE ONES IN THE DEEP OF THE WATERS
                </span>
              </h2>
              <p className="text-sm font-medium leading-relaxed text-slate-300 sm:text-base">
                Every tide, every reef, and every coastal community along Ghana&apos;s 550 km shoreline deserves protection.
              </p>
              <div className="h-1.5 w-28 rounded-full bg-gradient-to-r from-[#00E5FF] via-[#2EE59D] to-[#FF5A36]" />
            </div>
          </div>
        </div>

        {/* Ghana's Role & Group 14's Action in SDG 14 */}
        <div className="grid gap-5 md:grid-cols-2">
          <div className="relative overflow-hidden rounded-2xl border border-[#00E5FF]/25 bg-gradient-to-br from-[#06111F] via-[#0A1B30] to-[#0D243F] p-6 text-white shadow-xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#00E5FF]/35 bg-[#00E5FF]/10 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#00E5FF]">
              <Anchor className="h-3.5 w-3.5" />
              NATIONAL STEWARDSHIP
            </div>
            <h3 className="font-display text-lg font-extrabold uppercase tracking-tight text-white sm:text-xl">
              GHANA&apos;S ROLE IN SDG 14
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              Stewarding 550 km of coastline and 225,000 km² of marine waters—curbing coastal pollution, protecting sardinella stocks, and advancing ocean science.
            </p>
            <div className="mt-4 h-1 w-16 rounded-full bg-gradient-to-r from-[#00E5FF] to-[#2EE59D]" />
          </div>

          <div className="relative overflow-hidden rounded-2xl border border-[#2EE59D]/25 bg-gradient-to-br from-[#06111F] via-[#0B1E2E] to-[#0F2936] p-6 text-white shadow-xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#2EE59D]/35 bg-[#2EE59D]/10 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#2EE59D]">
              <FlaskConical className="h-3.5 w-3.5" />
              UENR · ITDS INNOVATION
            </div>
            <h3 className="font-display text-lg font-extrabold uppercase tracking-tight text-white sm:text-xl">
              WHAT GROUP 14 IS DOING
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              Engineering OceanSense Ghana at UENR / ITDS—uniting live IoT water-quality alerts, GPS citizen reporting, and 50-year marine research AI.
            </p>
            <div className="mt-4 h-1 w-16 rounded-full bg-gradient-to-r from-[#2EE59D] to-[#FFB020]" />
          </div>
        </div>
      </section>

      {/* Coastal Station Photo Strip */}
      <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-sm space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">Featured Ghanaian Coastal Stations</h2>
          <button
            type="button"
            onClick={() => onNavigate("locations")}
            className="text-xs font-semibold text-sky-700 hover:underline"
          >
            All Stations →
          </button>
        </div>
        {/* Coastal Water Bodies Photo Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              img: "/images/station-cape-coast.jpg",
              name: "Cape Coast Waters",
              region: "Central Region",
            },
            {
              img: "/images/station-labadi.jpg",
              name: "Labadi Coastline",
              region: "Greater Accra",
            },
            {
              img: "/images/station-takoradi.jpg",
              name: "Sekondi-Takoradi",
              region: "Western Region",
            },
            {
              img: "/images/station-tema.jpg",
              name: "Tema Coastal Basin",
              region: "Greater Accra",
            },
          ].map((site) => (
            <button
              key={site.name}
              type="button"
              onClick={() => {
                const keyword = site.name.split(" ")[0].toLowerCase();
                const match = locations.find((l) => l.location_name.toLowerCase().includes(keyword));
                if (match && onOpenStation) {
                  onOpenStation(match.id);
                } else {
                  onNavigate("locations");
                }
              }}
              className="group relative h-32 overflow-hidden rounded-xl border border-slate-200/80 text-left shadow-sm transition hover:shadow-md"
            >
              <img
                src={site.img}
                alt={site.name}
                className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent" />
              <div className="absolute bottom-2.5 left-3 right-3">
                <div className="text-xs font-bold text-white leading-tight">{site.name}</div>
                <div className="text-[10px] font-medium text-slate-200">{site.region}</div>
              </div>
            </button>
          ))}
        </div>

      </div>

      {/* Recent Observations & Recent Public Reports */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <h2 className="mb-3.5 text-base font-bold text-slate-900">
            Latest Observations ({includeSimulated ? "Field & Demo" : "Field Only"})
          </h2>
          {summary.recent_observations.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600">
              No observations match the current provenance filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                    <th className="px-3 py-2.5 font-semibold">Code / Location</th>
                    <th className="px-3 py-2.5 font-semibold">Date (UTC)</th>
                    <th className="px-3 py-2.5 font-semibold text-right">pH</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Temp</th>
                    <th className="px-3 py-2.5 font-semibold">Provenance &amp; Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summary.recent_observations.map((obs) => (
                    <tr
                      key={obs.id}
                      className="even:bg-slate-50/60 hover:bg-sky-50/40 transition-colors"
                    >
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-900">{obs.observation_code}</div>
                        <button
                          type="button"
                          onClick={() => {
                            if (onOpenStation) {
                              onOpenStation(obs.location_id);
                            } else {
                              onNavigate("locations");
                            }
                          }}
                          className="text-left text-xs font-medium text-sky-700 hover:underline"
                        >
                          {obs.location_name}
                        </button>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                        {formatUtcDateTime(obs.observation_date)}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-sky-700 text-right tabular-nums">
                        {obs.ph !== null ? obs.ph.toFixed(2) : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700 text-right tabular-nums">
                        {obs.temperature !== null ? `${obs.temperature.toFixed(1)}°C` : "—"}
                      </td>
                      <td className="px-3 py-2.5">
                        {obs.provenance_type === "simulated_demo" ? (
                          <div>
                            <span className="inline-block rounded-full border border-slate-300 bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-800">
                              SIMULATED
                            </span>
                            <div className="mt-0.5 text-[10px] text-slate-500">
                              Reviewed for demo
                            </div>
                          </div>
                        ) : (
                          <div>
                            <span className="inline-block rounded-full border border-emerald-200 bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-900">
                              {formatProvenanceLabel(obs.provenance_type)}
                            </span>
                            <div className="mt-0.5 text-[10px] text-slate-500">
                              {formatVerificationLabel(obs.verification_status, obs.provenance_type)}
                            </div>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">
              Recent Public Environmental Reports
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("report")}
              className="text-xs font-semibold text-sky-700 hover:underline"
            >
              Track Reference →
            </button>
          </div>

          {summary.recent_incidents.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-1.5">
              {[
                { key: "all", label: `All (${summary.recent_incidents.length})` },
                {
                  key: "pending",
                  label: `Submitted / Review (${summary.recent_incidents.filter((i) => i.status === "submitted" || i.status === "under_review").length})`,
                },
                {
                  key: "verified",
                  label: `Verified (${summary.recent_incidents.filter((i) => i.status === "verified" || i.status === "resolved").length})`,
                },
              ].map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setIncidentFilter(pill.key as "all" | "pending" | "verified")}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    incidentFilter === pill.key
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          )}

          {summary.recent_incidents.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600 space-y-2">
              <p className="font-medium text-slate-700">No public incident reports submitted yet.</p>
              <p className="text-xs text-slate-500">
                Help protect Ghana&apos;s coastline by reporting plastic pollution, oil spills, or habitat damage.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {summary.recent_incidents
                .filter((inc) => {
                  if (incidentFilter === "pending") {
                    return inc.status === "submitted" || inc.status === "under_review";
                  }
                  if (incidentFilter === "verified") {
                    return inc.status === "verified" || inc.status === "resolved";
                  }
                  return true;
                })
                .map((inc) => (
                  <button
                    key={inc.id}
                    type="button"
                    onClick={() => setSelectedIncident(inc)}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-left text-sm transition hover:border-sky-400 hover:bg-white hover:shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-sky-700">
                        {inc.reference_number}
                      </span>
                      <div className="flex items-center gap-2">
                        {inc.attachments && inc.attachments.length > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
                            <Paperclip className="h-3 w-3" />
                            {inc.attachments.length}
                          </span>
                        )}
                        {inc.is_demonstration && (
                          <span className="rounded-full border border-slate-300 bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-800">
                            SIMULATED
                          </span>
                        )}
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            inc.is_demonstration
                              ? "bg-slate-100 text-slate-700"
                              : inc.status === "verified" || inc.status === "resolved"
                              ? "bg-emerald-100 text-emerald-900"
                              : inc.status === "rejected"
                              ? "bg-red-100 text-red-900"
                              : "bg-amber-100 text-amber-900"
                          }`}
                        >
                          {inc.is_demonstration ? "Demo Record" : inc.status.replace("_", " ")}
                        </span>
                      </div>
                    </div>
                    <div className="mt-1 font-semibold text-slate-900">{inc.title}</div>
                    <div className="mt-0.5 flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="truncate">
                        {inc.category} · {inc.location_description}
                      </span>
                      <span className="shrink-0 font-semibold text-sky-700">Details →</span>
                    </div>
                  </button>
                ))}
            </div>
          )}
        </div>
      </div>

      {/* Incident Detail & Photo Preview Modal */}
      {selectedIncident && (
        <div
          className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/50 p-4"
          onClick={() => setSelectedIncident(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-ocean-700">
                    {selectedIncident.reference_number}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                      selectedIncident.status === "verified" || selectedIncident.status === "resolved"
                        ? "bg-emerald-100 text-emerald-900"
                        : selectedIncident.status === "rejected"
                        ? "bg-red-100 text-red-900"
                        : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    {selectedIncident.status.replace("_", " ")}
                  </span>
                </div>
                <h3 className="mt-1 text-xl font-bold text-navy-900">{selectedIncident.title}</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {selectedIncident.category} · {new Date(selectedIncident.incident_date).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedIncident(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-sm">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Description
                </div>
                <p className="mt-1 whitespace-pre-line leading-relaxed text-slate-800">
                  {selectedIncident.description}
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Location
                </div>
                <div className="mt-1 font-medium text-navy-900">
                  {selectedIncident.location_description}
                </div>
                {selectedIncident.latitude !== null && selectedIncident.longitude !== null && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                    <span className="tabular-nums">
                      {selectedIncident.latitude.toFixed(5)}°, {selectedIncident.longitude.toFixed(5)}°
                    </span>
                    <a
                      href={`https://www.google.com/maps?q=${selectedIncident.latitude},${selectedIncident.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-ocean-700 hover:underline"
                    >
                      Open in Google Maps <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                )}
              </div>

              {selectedIncident.attachments && selectedIncident.attachments.length > 0 && (
                <div>
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                    <ImageIcon className="h-3.5 w-3.5 text-teal-700" />
                    Submitted Evidence ({selectedIncident.attachments.length})
                  </div>
                  {currentUser && (currentUser.role === "admin" || currentUser.role === "researcher") ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {selectedIncident.attachments.map((att) => (
                        <StaffAttachmentPreview
                          key={att.id}
                          attachmentId={att.id}
                          filename={att.original_filename}
                          fileType={att.file_type}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                      {selectedIncident.attachments.map((att) => (
                        <div key={att.id} className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium text-slate-700">{att.original_filename}</span>
                          <span className="shrink-0 tabular-nums text-slate-500">
                            {(att.file_size_bytes / 1024).toFixed(1)} KB
                          </span>
                        </div>
                      ))}
                      <p className="pt-1 text-[11px] text-slate-500">
                        Photo evidence files are restricted to authorized reviewers for privacy.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {selectedIncident.linked_parent_ref && (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                Linked as a related/duplicate submission to primary incident{" "}
                <span className="font-mono font-bold">{selectedIncident.linked_parent_ref}</span>.
              </div>
            )}

            <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
              {onTrackIncident && (
                <button
                  type="button"
                  onClick={() => {
                    const ref = selectedIncident.reference_number;
                    setSelectedIncident(null);
                    onTrackIncident(ref);
                  }}
                  className="rounded-lg border border-sky-300 bg-sky-50 px-3.5 py-2 text-sm font-semibold text-sky-800 hover:bg-sky-100"
                >
                  Track Timeline →
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSelectedIncident(null);
                  onNavigate("locations");
                }}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                View on Locations Map
              </button>
              {currentUser && (currentUser.role === "admin" || currentUser.role === "researcher") && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIncident(null);
                    onNavigate("admin");
                  }}
                  className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-600"
                >
                  Open in Admin Review
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedIncident(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
