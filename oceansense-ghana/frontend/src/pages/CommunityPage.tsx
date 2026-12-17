import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CornerDownRight,
  Link2,
  LogIn,
  MapPin,
  MessageSquare,
  Pin,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { apiFetch } from "../api";
import {
  CommunityMessage,
  IncidentPublic,
  MonitoringLocation,
  PublicSummary,
  User,
} from "../types";
import { formatUtcTime } from "../utils/scientificIntegrity";

interface CommunityPageProps {
  currentUser: User | null;
  onNavigate: (tab: string) => void;
}

const TOPICS = ["General", "Field Sightings", "Water Quality", "Coastal Cleanup"] as const;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "OS";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const CommunityPage: React.FC<CommunityPageProps> = ({ currentUser, onNavigate }) => {
  const [messages, setMessages] = useState<CommunityMessage[]>([]);
  const [locations, setLocations] = useState<MonitoringLocation[]>([]);
  const [incidents, setIncidents] = useState<IncidentPublic[]>([]);

  const [reportCategory, setReportCategory] = useState<string>("All");
  const [reportLocationFilter, setReportLocationFilter] = useState<string>("");
  const [reportDateFilter, setReportDateFilter] = useState<string>("");
  const [includeSimulatedReports, setIncludeSimulatedReports] = useState<boolean>(true);

  const [topicFilter, setTopicFilter] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);

  const [postTopic, setPostTopic] = useState<string>("General");
  const [linkedRef, setLinkedRef] = useState<string>("");
  const [body, setBody] = useState("");
  const [replyTo, setReplyTo] = useState<CommunityMessage | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isStaff = Boolean(
    currentUser && (currentUser.role === "admin" || currentUser.role === "researcher")
  );

  const fetchMessages = async (silent = false) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const params = new URLSearchParams();
      if (topicFilter !== "All") params.set("topic", topicFilter);
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      params.set("limit", "100");
      const data = await apiFetch<CommunityMessage[]>(`/api/community/messages?${params.toString()}`);
      setMessages(data);
      setLastRefreshed(new Date());
      setError(null);
    } catch (err: any) {
      if (!silent) setError(err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    Promise.all([
      apiFetch<MonitoringLocation[]>("/api/locations"),
      apiFetch<PublicSummary>("/api/public/summary?include_simulated=true"),
    ])
      .then(([locs, sum]) => {
        setLocations(locs);
        setIncidents(sum.recent_incidents);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchMessages(false);
  }, [topicFilter, searchQuery]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      fetchMessages(true);
    }, 10000);
    return () => window.clearInterval(timer);
  }, [topicFilter, searchQuery]);

  const pinnedMessages = useMemo(
    () => messages.filter((m) => m.is_pinned),
    [messages]
  );

  const visibleIncidents = useMemo(() => {
    return incidents.filter((inc) => {
      if (!includeSimulatedReports && inc.is_demonstration) return false;
      if (reportCategory !== "All" && inc.category !== reportCategory) return false;
      if (
        reportLocationFilter.trim() &&
        !inc.location_description.toLowerCase().includes(reportLocationFilter.trim().toLowerCase()) &&
        !inc.title.toLowerCase().includes(reportLocationFilter.trim().toLowerCase())
      ) {
        return false;
      }
      if (reportDateFilter && !inc.incident_date.startsWith(reportDateFilter)) return false;
      return true;
    });
  }, [incidents, includeSimulatedReports, reportCategory, reportLocationFilter, reportDateFilter]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim() || !currentUser) return;
    setSending(true);
    setError(null);
    try {
      await apiFetch<CommunityMessage>("/api/community/messages", {
        method: "POST",
        body: JSON.stringify({
          topic: postTopic,
          body: body.trim(),
          reply_to_id: replyTo ? replyTo.id : null,
          linked_ref: linkedRef || null,
        }),
      });
      setBody("");
      setReplyTo(null);
      setLinkedRef("");
      await fetchMessages(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  const handleTogglePin = async (id: number) => {
    setError(null);
    try {
      const updated = await apiFetch<CommunityMessage>(`/api/community/messages/${id}/pin`, {
        method: "POST",
      });
      setMessages((prev) => prev.map((m) => (m.id === id ? updated : m)));
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDelete = async (id: number) => {
    setError(null);
    try {
      await apiFetch(`/api/community/messages/${id}`, { method: "DELETE" });
      setMessages((prev) => prev.filter((m) => m.id !== id));
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleLinkedRefClick = (ref: string) => {
    if (ref.startsWith("OSG-")) {
      onNavigate("report");
    } else {
      onNavigate("locations");
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-teal-100 px-3 py-1 text-xs font-bold uppercase tracking-wider text-teal-800">
            <MessageSquare className="h-3.5 w-3.5" />
            Coastal Community &amp; Field Reports
          </div>
          <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-navy-900 sm:text-3xl">
            Community Field Notes &amp; Announcements
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Share public coastal observations, coordinate cleanups, ask marine conservation questions, and link monitoring stations or formal incident reports.
          </p>
        </div>

        <div className="flex flex-col items-start sm:items-end gap-1.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Community updates every 10s
            </span>
            <button
              type="button"
              onClick={() => fetchMessages(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 shadow-sm hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-teal-700" : ""}`} />
              Refresh
            </button>
          </div>
          <div className="text-[11px] text-slate-500">
            Last refreshed: <strong className="text-slate-700">{formatUtcTime(lastRefreshed)}</strong>
          </div>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => void fetchMessages(false)}
            className="mt-2 rounded-md bg-red-800 px-3 py-1.5 font-semibold text-white hover:bg-red-900"
          >
            Retry loading discussion
          </button>
        </div>
      )}

      {/* Main Split: Primary Discussion Feed (8 cols) + Secondary Announcements & Links Panel (4 cols) */}
      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <div className="space-y-4 lg:col-span-8">
          {/* Topic Filters & Search directly above the Discussion Feed */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
            <div className="flex flex-wrap gap-1.5">
              {["All", ...TOPICS].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTopicFilter(t)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    topicFilter === t
                      ? "bg-navy-900 text-white shadow-sm"
                      : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notes or stations..."
                className="w-full rounded-lg border border-slate-300 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-ocean-700 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* Messages Feed + Compose */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="max-h-[520px] space-y-3 overflow-y-auto p-5">
              {loading ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  Loading community field notes...
                </div>
              ) : messages.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
                  <MessageSquare className="mx-auto h-8 w-8 text-slate-400" />
                  <div className="mt-2 text-sm font-semibold text-slate-700">
                    No matching field notes found.
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Start a conversation below—anyone signed in can post observations, cleanup notes, or questions.
                  </p>
                </div>
              ) : (
                messages.map((m) => {
                  const isOwn = Boolean(currentUser && m.user_id === currentUser.id);
                  const canDelete = Boolean(currentUser && (isOwn || currentUser.role === "admin"));
                  const roleBadge =
                    m.author_role === "admin"
                      ? "bg-navy-900 text-white"
                      : m.author_role === "researcher"
                      ? "bg-ocean-100 text-ocean-700"
                      : "bg-teal-100 text-teal-800";
                  const roleLabel =
                    m.author_role === "public"
                      ? "Community"
                      : m.author_role.charAt(0).toUpperCase() + m.author_role.slice(1);

                  return (
                    <div
                      key={m.id}
                      className={`rounded-xl border p-4 transition ${
                        m.is_pinned
                          ? "border-amber-300 bg-amber-50/40"
                          : isOwn
                          ? "border-teal-200 bg-teal-50/40"
                          : "border-slate-200 bg-slate-50/70"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-700 text-xs font-bold text-white">
                            {getInitials(m.author_name)}
                          </span>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-navy-900">{m.author_name}</span>
                              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${roleBadge}`}>
                                {roleLabel}
                              </span>
                              <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                {m.topic}
                              </span>
                              {m.is_pinned && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                  <Pin className="h-2.5 w-2.5" /> Announcement
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {new Date(m.created_at).toLocaleString()}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {currentUser && (
                            <button
                              type="button"
                              onClick={() => {
                                setReplyTo(m);
                                setPostTopic(m.topic);
                                textareaRef.current?.focus();
                              }}
                              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-ocean-700 hover:bg-ocean-100/50"
                            >
                              <CornerDownRight className="h-3.5 w-3.5" />
                              Reply
                            </button>
                          )}

                          {isStaff && (
                            <button
                              type="button"
                              onClick={() => handleTogglePin(m.id)}
                              className="rounded-md p-1 text-slate-400 hover:bg-amber-50 hover:text-amber-700"
                              title={m.is_pinned ? "Unpin announcement" : "Pin announcement"}
                            >
                              <Pin className="h-3.5 w-3.5" />
                            </button>
                          )}

                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDelete(m.id)}
                              className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                              aria-label="Delete message"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {m.reply_to_author && (
                        <div className="mt-2 inline-flex items-center gap-1 rounded border border-slate-200 bg-white/80 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                          <CornerDownRight className="h-3 w-3 text-teal-700" />
                          Replying to <strong className="text-navy-900">{m.reply_to_author}</strong>
                        </div>
                      )}

                      {m.linked_ref && (
                        <button
                          type="button"
                          onClick={() => handleLinkedRefClick(m.linked_ref!)}
                          className="ml-1 mt-2 inline-flex items-center gap-1 rounded-full border border-ocean-700/30 bg-ocean-100/60 px-2.5 py-0.5 text-[11px] font-semibold text-ocean-700 hover:bg-ocean-100"
                        >
                          <Link2 className="h-3 w-3" />
                          {m.linked_ref}
                        </button>
                      )}

                      <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-800">
                        {m.body}
                      </p>
                    </div>
                  );
                })
              )}
            </div>

            {/* Compose Box */}
            <div className="border-t border-slate-200 bg-slate-50/80 p-5">
              {currentUser ? (
                <form onSubmit={handleSend} className="space-y-3">
                  {replyTo && (
                    <div className="flex items-center justify-between rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-900">
                      <span>
                        Replying to <strong>{replyTo.author_name}</strong>: &ldquo;
                        {replyTo.body.slice(0, 70)}
                        {replyTo.body.length > 70 ? "..." : ""}&rdquo;
                      </span>
                      <button
                        type="button"
                        onClick={() => setReplyTo(null)}
                        className="rounded p-0.5 hover:bg-teal-100"
                        aria-label="Cancel reply"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
                      <label className="text-xs font-semibold text-slate-700">Topic:</label>
                      <select
                        value={postTopic}
                        onChange={(e) => setPostTopic(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 focus:border-ocean-700 focus:outline-none"
                      >
                        {TOPICS.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="text-xs font-semibold text-slate-700">Link Station / Incident:</label>
                      <select
                        value={linkedRef}
                        onChange={(e) => setLinkedRef(e.target.value)}
                        className="max-w-[230px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 focus:border-ocean-700 focus:outline-none"
                      >
                        <option value="">None</option>
                        {incidents.length > 0 && (
                          <optgroup label="Recent Incidents">
                            {incidents.map((inc) => (
                              <option key={inc.reference_number} value={inc.reference_number}>
                                {inc.reference_number} — {inc.title.slice(0, 28)}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {locations.length > 0 && (
                          <optgroup label="Monitoring Stations">
                            {locations.map((loc) => (
                              <option key={loc.id} value={loc.location_name}>
                                {loc.location_name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-col gap-3 sm:flex-row">
                    <textarea
                      ref={textareaRef}
                      rows={2}
                      required
                      maxLength={1000}
                      value={body}
                      onChange={(e) => setBody(e.target.value)}
                      placeholder="Share a coastal observation, cleanup update, or marine conservation question..."
                      className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-ocean-700 focus:outline-none focus:ring-2 focus:ring-ocean-700/20"
                    />
                    <button
                      type="submit"
                      disabled={sending || !body.trim()}
                      className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-600 disabled:opacity-60"
                    >
                      <Send className="h-4 w-4" />
                      {sending ? "Posting..." : "Post Note"}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm text-slate-700">
                    Sign in or create a free community account to post field notes and replies.
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate("auth")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-ocean-700 px-4 py-2 text-sm font-semibold text-white hover:bg-ocean-600"
                  >
                    <LogIn className="h-4 w-4" />
                    Sign In / Create Account
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Secondary Panel: Field Announcements & Formal Reporting Links */}
        <aside className="space-y-4 lg:col-span-4">
          {/* Pinned Field Announcements */}
          <div className="rounded-2xl border border-amber-300 bg-amber-50/70 p-4 shadow-sm space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-amber-900">
              <Pin className="h-3.5 w-3.5 text-amber-700" />
              Field Announcements ({pinnedMessages.length})
            </div>
            {pinnedMessages.length === 0 ? (
              <p className="text-xs text-slate-600">No active field announcements pinned.</p>
            ) : (
              pinnedMessages.map((pm) => (
                <div
                  key={`pin-${pm.id}`}
                  className="rounded-xl border border-amber-200 bg-white p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-navy-900">{pm.author_name}</span>
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-900">
                      {pm.topic}
                    </span>
                  </div>
                  <p className="text-slate-700 leading-relaxed">{pm.body}</p>
                  {isStaff && (
                    <button
                      type="button"
                      onClick={() => handleTogglePin(pm.id)}
                      className="text-[11px] font-semibold text-amber-800 hover:underline"
                    >
                      Unpin
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Formal Incident Reporting vs Community Notes */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-navy-900">
              <ShieldAlert className="h-4 w-4 text-amber-600" />
              Formal Incident Reporting
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              To submit formal pollution evidence (oil spills, plastic surges, algal blooms) with GPS coordinates, photo uploads, and a trackable <span className="font-mono font-semibold">OSG-</span> reference ID, use the Incident Reporting form.
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => onNavigate("report")}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Report Incident / Track Reference
              </button>
              <button
                type="button"
                onClick={() => onNavigate("locations")}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <MapPin className="h-3.5 w-3.5 text-ocean-700" />
                View Monitoring Stations
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Recent Public Pollution Reports & Status Tracking */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-navy-900">
              Recent Environmental Incident Reports
            </h2>
            <p className="text-xs text-slate-600">
              Filter public and demonstration reports by category, location, date, or provenance.
            </p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={includeSimulatedReports}
              onChange={(e) => setIncludeSimulatedReports(e.target.checked)}
              className="rounded border-slate-300 text-teal-700"
            />
            Include Simulated Demo Reports
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600">Category</label>
            <select
              value={reportCategory}
              onChange={(e) => setReportCategory(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-navy-900"
            >
              <option value="All">All Categories</option>
              {Array.from(new Set(incidents.map((i) => i.category))).map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600">Location Filter</label>
            <input
              value={reportLocationFilter}
              onChange={(e) => setReportLocationFilter(e.target.value)}
              placeholder="e.g., Jamestown, Tema..."
              className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs text-slate-900"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600">Date Filter</label>
            <input
              type="date"
              value={reportDateFilter}
              onChange={(e) => setReportDateFilter(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs text-slate-900"
            />
          </div>
        </div>

        {visibleIncidents.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-600">
            No environmental incident reports match the current filters.
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {visibleIncidents.map((inc) => (
              <div
                key={inc.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-sm space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-ocean-700">
                    {inc.reference_number}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {inc.is_demonstration && (
                      <span className="rounded-full border border-slate-300 bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-800">
                        SIMULATED DEMO
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        inc.is_demonstration
                          ? "bg-slate-100 text-slate-700"
                          : inc.status === "verified" || inc.status === "resolved"
                          ? "bg-emerald-100 text-emerald-900"
                          : inc.status === "rejected"
                          ? "bg-red-100 text-red-900"
                          : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      {inc.is_demonstration
                        ? "Demo Record"
                        : inc.status.replace("_", " ")}
                    </span>
                  </div>
                </div>
                <div className="font-semibold text-navy-900">{inc.title}</div>
                <div className="text-xs text-slate-600">
                  {inc.category} · {inc.location_description} ·{" "}
                  {new Date(inc.incident_date).toLocaleDateString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
