import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Clock,
  LayoutGrid,
  BookOpen,
  Database,
  KeyRound,
  Lock,
  Download,
  Megaphone,
  RefreshCw,
  Shield,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { apiFetch, downloadWithAuth, getAdminPortalToken, getToken, onAdminPortalLocked, setAdminPortalToken } from "../api";
import { BackupInfo, IncidentAdmin, SystemAudit, User } from "../types";
import { formatUtcDateTime } from "../utils/scientificIntegrity";

interface AdminPortalPageProps {
  currentUser: User;
}

const AttachmentThumbnail: React.FC<{
  att: { id: number; original_filename: string; file_type: string };
  onPreview: (url: string, name: string) => void;
}> = ({ att, onPreview }) => {
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [imgErr, setImgErr] = useState(false);
  const isImage =
    att.file_type.startsWith("image/") ||
    /\.(jpg|jpeg|png|webp)$/i.test(att.original_filename);

  useEffect(() => {
    if (!isImage) return;
    let active = true;
    let createdUrl: string | null = null;
    const token = getToken();
    fetch(`/api/incidents/attachments/${att.id}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (blob && active) {
          createdUrl = URL.createObjectURL(blob);
          setThumbUrl(createdUrl);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [att.id, isImage]);

  if (!isImage || !thumbUrl || imgErr) {
    return (
      <button
        type="button"
        onClick={() => downloadWithAuth(`/api/incidents/attachments/${att.id}`, att.original_filename)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-ocean-700/30 bg-white px-3 py-1.5 text-xs font-semibold text-ocean-700 hover:bg-ocean-100/40"
      >
        <Download className="h-3.5 w-3.5" strokeWidth={2} /> {att.original_filename}
      </button>
    );
  }

  return (
    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-1.5 pr-3">
      <button
        type="button"
        onClick={() => onPreview(thumbUrl, att.original_filename)}
        className="overflow-hidden rounded-md focus:outline-none focus:ring-2 focus:ring-ocean-700"
        title="Click to enlarge photo"
      >
        <img
          src={thumbUrl}
          alt={att.original_filename}
          onError={() => setImgErr(true)}
          className="h-14 w-20 object-cover transition hover:scale-105"
        />
      </button>
      <div className="text-xs">
        <div className="max-w-[140px] truncate font-semibold text-navy-900">
          {att.original_filename}
        </div>
        <button
          type="button"
          onClick={() => downloadWithAuth(`/api/incidents/attachments/${att.id}`, att.original_filename)}
          className="mt-0.5 inline-flex items-center gap-1 font-semibold text-ocean-700 hover:underline"
        >
          <Download className="h-3 w-3" /> Download
        </button>
      </div>

    </div>
  );
};

export const AdminPortalPage: React.FC<AdminPortalPageProps> = ({ currentUser }) => {
  const isAdmin = currentUser.role === "admin";
  const [portalAuthChecking, setPortalAuthChecking] = useState<boolean>(isAdmin);
  const [portalUnlocked, setPortalUnlocked] = useState<boolean>(() => !isAdmin || Boolean(getAdminPortalToken()));
  const [portalExpiresAt, setPortalExpiresAt] = useState<string | null>(null);
  const [portalPasscode, setPortalPasscode] = useState<string>("");
  const [portalUnlockLoading, setPortalUnlockLoading] = useState<boolean>(false);
  const [portalUnlockError, setPortalUnlockError] = useState<string | null>(null);
  const [showChangePortalPinModal, setShowChangePortalPinModal] = useState<boolean>(false);
  const [currentPortalPin, setCurrentPortalPin] = useState<string>("");
  const [newPortalPin, setNewPortalPin] = useState<string>("");
  const [changingPortalPin, setChangingPortalPin] = useState<boolean>(false);

  const [incidents, setIncidents] = useState<IncidentAdmin[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [audits, setAudits] = useState<SystemAudit[]>([]);
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  const [settings, setSettings] = useState<any>(null);
  const [advisory, setAdvisory] = useState({
    active: false,
    severity: "warning" as "info" | "warning" | "critical",
    title: "",
    message: "",
  });
  const [savingAdvisory, setSavingAdvisory] = useState(false);
  const [loading, setLoading] = useState(true);

  const [showCreateUserModal, setShowCreateUserModal] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; name: string } | null>(null);
  const [newUser, setNewUser] = useState({
    full_name: "",
    email: "",
    password: "",
    role: "researcher",
  });
  const [reviewNotes, setReviewNotes] = useState<Record<number, string>>({});
  const [linkRefs, setLinkRefs] = useState<Record<number, string>>({});
  const [researchDocs, setResearchDocs] = useState<
    { id: number; title: string; source_attribution: string; topic: string; year_range: string; excerpt: string; is_seeded: boolean }[]
  >([]);
  const [resTitle, setResTitle] = useState("");
  const [resSource, setResSource] = useState("");
  const [resTopic, setResTopic] = useState("Marine Research");
  const [resYears, setResYears] = useState("1975–2025");
  const [resContent, setResContent] = useState("");
  const [resFile, setResFile] = useState<File | null>(null);
  const [auditUserFilter, setAuditUserFilter] = useState<string>("ALL");
  const [auditSearch, setAuditSearch] = useState<string>("");
  const [activityModalUser, setActivityModalUser] = useState<User | null>(null);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityData, setActivityData] = useState<{
    last_login: string | null;
    pages_visited: { page: string; count: number; last_visited: string }[];
    timeline: SystemAudit[];
  } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const incData = await apiFetch<IncidentAdmin[]>("/api/incidents");
      setIncidents(incData);

      if (isAdmin) {
        const [u, a, b, s, adv, rdocs] = await Promise.all([
          apiFetch<User[]>("/api/users"),
          apiFetch<SystemAudit[]>("/api/admin/audit-logs?limit=60"),
          apiFetch<BackupInfo[]>("/api/admin/backups"),
          apiFetch<any>("/api/admin/settings"),
          apiFetch<any>("/api/admin/advisory"),
          apiFetch<any[]>("/api/assistant/research"),
        ]);
        setUsers(u);
        setAudits(a);
        setBackups(b);
        setSettings(s);
        setResearchDocs(rdocs);
        if (adv) {
          setAdvisory({
            active: Boolean(adv.active),
            severity: adv.severity || "warning",
            title: adv.title || "",
            message: adv.message || "",
          });
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const unsubscribe = onAdminPortalLocked(() => {
      setPortalUnlocked(false);
      setPortalUnlockError("Secondary admin session expired or locked. Please re-enter the Admin Portal passcode.");
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!isAdmin) {
      setPortalAuthChecking(false);
      setPortalUnlocked(true);
      loadAll().catch((e) => setErr(e.message));
      return;
    }

    let cancelled = false;
    setPortalAuthChecking(true);
    apiFetch<{ configured: boolean; unlocked: boolean; expires_at: string | null }>(
      "/api/admin/portal-auth/status"
    )
      .then((statusRes) => {
        if (cancelled) return;
        setPortalUnlocked(statusRes.unlocked);
        setPortalExpiresAt(statusRes.expires_at);
        if (statusRes.unlocked) {
          loadAll().catch((e) => setErr(e.message));
        } else {
          setLoading(false);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setPortalUnlocked(false);
          setPortalUnlockError(e.message);
          setLoading(false);
        }
      })
      .finally(() => {
        if (!cancelled) setPortalAuthChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  const handleUnlockPortal = async (e: React.FormEvent) => {
    e.preventDefault();
    setPortalUnlockError(null);
    setPortalUnlockLoading(true);
    try {
      const res = await apiFetch<{ admin_portal_token: string; expires_in_minutes: number }>(
        "/api/admin/portal-auth/verify",
        {
          method: "POST",
          body: JSON.stringify({ passphrase: portalPasscode }),
        }
      );
      setAdminPortalToken(res.admin_portal_token);
      setPortalPasscode("");
      setPortalUnlocked(true);
      await loadAll();
    } catch (e: any) {
      setPortalUnlockError(e.message || "Invalid Admin Portal passcode.");
    } finally {
      setPortalUnlockLoading(false);
    }
  };

  const handleLockPortal = () => {
    setAdminPortalToken(null);
    setPortalUnlocked(false);
    setPortalPasscode("");
    setPortalUnlockError(null);
  };

  const handleChangePortalPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    setChangingPortalPin(true);
    try {
      const res = await apiFetch<{
        message: string;
        admin_portal_token: string;
        expires_in_minutes: number;
      }>("/api/admin/portal-auth/change", {
        method: "POST",
        body: JSON.stringify({
          current_passphrase: currentPortalPin,
          new_passphrase: newPortalPin,
        }),
      });
      setAdminPortalToken(res.admin_portal_token);
      setCurrentPortalPin("");
      setNewPortalPin("");
      setShowChangePortalPinModal(false);
      setMsg(res.message);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setChangingPortalPin(false);
    }
  };


  const openUserActivity = async (u: User) => {
    setActivityModalUser(u);
    setActivityLoading(true);
    try {
      const data = await apiFetch<{
        last_login: string | null;
        pages_visited: { page: string; count: number; last_visited: string }[];
        timeline: SystemAudit[];
      }>(`/api/admin/users/${u.id}/activity`);
      setActivityData(data);
    } catch {
      // Graceful fallback using already-loaded audits
      const userAudits = audits.filter((a) => a.user_id === u.id);
      const loginRow = userAudits.find((a) => a.action === "USER_LOGIN");
      const pageMap: Record<string, { page: string; count: number; last_visited: string }> = {};
      userAudits.forEach((a) => {
        if (a.action === "PAGE_VIEW") {
          const p = (a.affected_record || "").replace("page:", "") || "/";
          if (!pageMap[p]) pageMap[p] = { page: p, count: 0, last_visited: a.created_at };
          pageMap[p].count += 1;
        }
      });
      setActivityData({
        last_login: loginRow ? loginRow.created_at : null,
        pages_visited: Object.values(pageMap),
        timeline: userAudits,
      });
    } finally {
      setActivityLoading(false);
    }
  };

  const handleAddResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      if (resFile) {
        const fd = new FormData();
        fd.append("title", resTitle.trim());
        fd.append("source_attribution", resSource.trim());
        fd.append("topic", resTopic.trim());
        fd.append("year_range", resYears.trim());
        fd.append("file", resFile);
        const token = getToken();
        const resp = await fetch("/api/assistant/research/upload", {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: fd,
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.detail || "Upload failed");
        setMsg(`Indexed research file '${data.title}' for Ask OceanSense.`);
      } else {
        const data = await apiFetch<any>("/api/assistant/research", {
          method: "POST",
          body: JSON.stringify({
            title: resTitle.trim(),
            source_attribution: resSource.trim(),
            topic: resTopic.trim(),
            year_range: resYears.trim(),
            content: resContent.trim(),
          }),
        });
        setMsg(`Indexed research study '${data.title}' for Ask OceanSense.`);
      }
      setResTitle("");
      setResSource("");
      setResContent("");
      setResFile(null);
      await loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleDeleteResearch = async (id: number) => {
    setErr(null);
    setMsg(null);
    try {
      await apiFetch(`/api/assistant/research/${id}`, { method: "DELETE" });
      setMsg("Removed research document from knowledge base.");
      await loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleIncidentReview = async (id: number, status: string) => {
    setErr(null);
    setMsg(null);
    try {
      const updated = await apiFetch<IncidentAdmin>(`/api/incidents/${id}/review`, {
        method: "PATCH",
        body: JSON.stringify({
          status,
          internal_notes: reviewNotes[id] ?? undefined,
          linked_parent_ref: linkRefs[id] !== undefined ? linkRefs[id] : undefined,
        }),
      });
      setMsg(`Updated incident ${updated.reference_number} to ${updated.status}.`);
      await loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      const created = await apiFetch<User>("/api/users", {
        method: "POST",
        body: JSON.stringify(newUser),
      });
      setMsg(`Created ${created.role} account for ${created.email}.`);
      setNewUser({ full_name: "", email: "", password: "", role: "researcher" });
      setShowCreateUserModal(false);
      await loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleSaveAdvisory = async (activeOverride?: boolean) => {
    setErr(null);
    setMsg(null);
    setSavingAdvisory(true);
    try {
      const nextActive = activeOverride !== undefined ? activeOverride : advisory.active;
      const saved = await apiFetch<any>("/api/admin/advisory", {
        method: "POST",
        body: JSON.stringify({
          active: nextActive,
          severity: advisory.severity,
          title: advisory.title,
          message: advisory.message,
        }),
      });
      setAdvisory({
        active: Boolean(saved.active),
        severity: saved.severity || "warning",
        title: saved.title || "",
        message: saved.message || "",
      });
      setMsg(saved.active ? "Coastal advisory published to all connected users." : "Coastal advisory cleared.");
      await loadAll();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setSavingAdvisory(false);
    }
  };

  const handleToggleUserStatus = async (u: User) => {
    setErr(null);
    try {
      const next = u.account_status === "active" ? "suspended" : "active";
      await apiFetch(`/api/users/${u.id}`, {
        method: "PATCH",
        body: JSON.stringify({ account_status: next }),
      });
      setMsg(`Account ${u.email} is now ${next}.`);
      await loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleResetUserPassword = async (u: User) => {
    const newPassword = prompt(`Enter a new password (min 8 characters) for ${u.email}:`);
    if (!newPassword) return;
    if (newPassword.length < 8) {
      setErr("Password must be at least 8 characters.");
      return;
    }
    setErr(null);
    try {
      await apiFetch(`/api/users/${u.id}`, {
        method: "PATCH",
        body: JSON.stringify({ password: newPassword }),
      });
      setMsg(`Password reset for ${u.email}.`);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleBackup = async () => {
    setErr(null);
    try {
      const b = await apiFetch<BackupInfo>("/api/admin/backup", { method: "POST" });
      setMsg(`Created local backup: ${b.filename}`);
      await loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleRestore = async (filename: string) => {
    if (!confirm(`Restore database and uploads from ${filename}? Current unsaved state will be replaced.`)) return;
    setErr(null);
    try {
      const res = await apiFetch<{ message: string }>(
        `/api/admin/restore?filename=${encodeURIComponent(filename)}`,
        { method: "POST" }
      );
      setMsg(res.message);
      await loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleClearDemo = async () => {
    if (!confirm("Remove all SIMULATED demonstration observations, demo incidents, and unused demo locations? This action cannot be undone.")) return;
    setErr(null);
    try {
      const res = await apiFetch<any>("/api/admin/demo/clear", { method: "DELETE" });
      setMsg(
        `Removed ${res.observations_deleted} simulated observations, ${res.incidents_deleted} demo incidents, and ${res.locations_deleted} demo locations.`
      );
      await loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleSeedDemo = async () => {
    setErr(null);
    try {
      const res = await apiFetch<any>("/api/admin/demo/seed", { method: "POST" });
      setMsg(
        `Seeded ${res.locations_created} demo locations, ${res.observations_created} simulated observations, ${res.incidents_created} demo incidents.`
      );
      await loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  if (isAdmin && portalAuthChecking) {
    return (
      <div className="mx-auto max-w-md py-16">
        <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-lg space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-ocean-100 text-ocean-700 animate-pulse">
            <Shield className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-navy-900">Verifying Admin Clearance...</h2>
          <p className="text-xs text-slate-500">Checking secondary authentication status for {currentUser.email}.</p>
        </div>
      </div>
    );
  }

  if (isAdmin && !portalUnlocked) {
    return (
      <div className="mx-auto max-w-md py-10 sm:py-16">
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl">
          <div className="bg-gradient-to-r from-navy-900 via-ocean-800 to-teal-800 px-6 py-6 text-white">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-cyan-200">
              <Lock className="h-3.5 w-3.5" />
              2-Step Admin Verification
            </div>
            <h1 className="mt-3 text-xl font-extrabold sm:text-2xl">
              Admin Portal Security Gate
            </h1>
            <p className="mt-1 text-xs text-slate-200/90 sm:text-sm">
              Signed in as <strong>{currentUser.full_name}</strong> ({currentUser.email}). Enter your secondary Admin Portal passcode to unlock system controls.
            </p>
          </div>

          <form onSubmit={handleUnlockPortal} className="p-6 sm:p-8 space-y-5">
            {portalUnlockError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
                {portalUnlockError}
              </div>
            )}

            <div>
              <label
                htmlFor="admin-portal-second-pin"
                className="block text-xs font-bold uppercase tracking-wider text-slate-700"
              >
                Secondary Admin Passcode / PIN *
              </label>
              <div className="relative mt-1.5">
                <KeyRound className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  id="admin-portal-second-pin" name="admin_secondary_pin" autoComplete="new-password"
                  type="password"
                  required
                  autoFocus
                  value={portalPasscode}
                  onChange={(e) => setPortalPasscode(e.target.value)}
                  placeholder="Enter secondary admin passcode"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-4 text-sm font-medium text-navy-900 focus:border-ocean-700 focus:bg-white focus:outline-none"
                />
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">
                Placeholder default: <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-semibold text-slate-700">202614</code> (customizable via <code className="font-mono">.env</code> or inside the portal once unlocked).
              </p>
            </div>

            <button
              type="submit"
              disabled={portalUnlockLoading || !portalPasscode.trim()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-ocean-700 px-5 py-3 text-sm font-bold text-white shadow-md transition hover:bg-ocean-600 disabled:opacity-60"
            >
              <Shield className="h-4 w-4" />
              {portalUnlockLoading ? "Verifying Clearance..." : "Verify & Unlock Admin Portal"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-navy-900">
            {isAdmin ? "Administration & Incident Review Portal" : "Incident Review Portal"}
          </h1>
          <p className="mt-1 text-sm sm:text-base text-slate-600">
            Review public incident submissions, manage internal notes, and (for administrators) manage users, backups, and audit logs.
          </p>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowChangePortalPinModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
            >
              <KeyRound className="h-3.5 w-3.5 text-ocean-700" />
              Change Portal Passcode
            </button>
            <button
              type="button"
              onClick={handleLockPortal}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900 shadow-sm hover:bg-amber-100"
              title={portalExpiresAt ? `Clearance active until ${formatUtcDateTime(portalExpiresAt)}` : "Lock Admin Portal"}
            >
              <Lock className="h-3.5 w-3.5" />
              Lock Admin Portal
            </button>
          </div>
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

      {loading && incidents.length === 0 ? (
        <div className="space-y-6 animate-pulse">
          <div className="h-48 rounded-xl bg-slate-200" />
          <div className="h-48 rounded-xl bg-slate-200" />
        </div>
      ) : (
        <>
          {/* Incident Review Queue */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <h2 className="text-lg sm:text-xl font-bold text-navy-900">
              Public Incident Review Queue ({incidents.length})
            </h2>
            {incidents.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600">
                No public incident reports are currently queued for review.
              </div>
            ) : (
              <div className="space-y-3.5">
                {incidents.map((inc) => (
                  <div key={inc.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-sm space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-navy-900 text-base flex flex-wrap items-center gap-2">
                        <span className="font-mono text-ocean-700">{inc.reference_number}</span>
                        <span>{inc.title}</span>
                        {inc.linked_parent_ref && (
                          <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                            Duplicate of {inc.linked_parent_ref}
                          </span>
                        )}
                      </div>
                      <select
                        value={inc.status}
                        onChange={(e) => handleIncidentReview(inc.id, e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold focus:border-ocean-700 focus:outline-none"
                      >
                        <option value="submitted">Submitted</option>
                        <option value="under_review">Under review</option>
                        <option value="verified">Verified</option>
                        <option value="rejected">Rejected</option>
                        <option value="resolved">Resolved</option>
                      </select>
                    </div>
                    <div className="text-xs sm:text-sm text-slate-600">
                      <strong>Category:</strong> {inc.category} · <strong>Location:</strong>{" "}
                      {inc.location_description} · <strong>Observed:</strong>{" "}
                      {formatUtcDateTime(inc.incident_date)}
                    </div>
                    <p className="text-slate-700">{inc.description}</p>
                    {inc.contact_information && (
                      <div className="text-xs sm:text-sm text-slate-600">
                        <strong>Private Contact Info:</strong> {inc.contact_information}
                      </div>
                    )}
                    {inc.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2.5">
                        {inc.attachments.map((att) => (
                          <AttachmentThumbnail
                            key={att.id}
                            att={att}
                            onPreview={(url, name) => setPreviewPhoto({ url, name })}
                          />
                        ))}
                      </div>
                    )}
                    <div className="grid gap-2 pt-1 sm:grid-cols-12">
                      <input
                        value={reviewNotes[inc.id] ?? inc.internal_notes ?? ""}
                        onChange={(e) =>
                          setReviewNotes({ ...reviewNotes, [inc.id]: e.target.value })
                        }
                        placeholder="Internal staff review notes..."
                        className="sm:col-span-7 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-ocean-700 focus:outline-none"
                      />
                      <input
                        value={linkRefs[inc.id] ?? inc.linked_parent_ref ?? ""}
                        onChange={(e) =>
                          setLinkRefs({ ...linkRefs, [inc.id]: e.target.value.toUpperCase() })
                        }
                        placeholder="Link primary ref (e.g. OSG-2026-...)"
                        className="sm:col-span-3 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs uppercase focus:border-ocean-700 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleIncidentReview(inc.id, inc.status)}
                        className="sm:col-span-2 rounded-lg bg-navy-900 px-4 py-2 text-sm font-semibold text-white hover:bg-ocean-700"
                      >
                        Save Review
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {isAdmin && (
            <>
              {/* User Management */}
              <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-navy-900">
                    <Shield className="h-5 w-5 text-ocean-700" strokeWidth={2} />
                    <h2 className="text-lg sm:text-xl font-bold">User Account Management</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCreateUserModal(true)}
                    className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-teal-600"
                  >
                    <UserPlus className="h-4 w-4" strokeWidth={2} />
                    Create User
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b-2 border-slate-200 bg-slate-50 text-slate-700">
                        <th className="px-4 py-3 font-semibold">Name</th>
                        <th className="px-4 py-3 font-semibold">Email</th>
                        <th className="px-4 py-3 font-semibold">Role</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                        <th className="px-4 py-3 font-semibold">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {users.map((u) => (
                        <tr key={u.id} className="even:bg-slate-50/70 hover:bg-ocean-100/20">
                          <td className="px-4 py-3.5 font-semibold text-navy-900">{u.full_name}</td>
                          <td className="px-4 py-3.5 text-slate-700">{u.email}</td>
                          <td className="px-4 py-3.5 uppercase text-xs font-bold text-slate-700">{u.role}</td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                                u.account_status === "active"
                                  ? "bg-emerald-100 text-emerald-900"
                                  : "bg-red-100 text-red-900"
                              }`}
                            >
                              {u.account_status}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex flex-wrap items-center gap-3">
                              <button
                                type="button"
                                onClick={() => openUserActivity(u)}
                                className="inline-flex items-center gap-1 rounded-lg border border-ocean-700/30 bg-ocean-50 px-2.5 py-1 text-xs font-semibold text-ocean-700 hover:bg-ocean-100"
                              >
                                <Activity className="h-3.5 w-3.5" />
                                View Activity
                              </button>
                              {u.id !== currentUser.id && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleUserStatus(u)}
                                  className="font-semibold text-ocean-700 hover:underline"
                                >
                                  {u.account_status === "active" ? "Suspend" : "Activate"}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleResetUserPassword(u)}
                                className="font-semibold text-slate-600 hover:text-navy-900 hover:underline"
                              >
                                Reset Password
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Backups & Demonstration Data / Danger Zone */}
              <div className="grid gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-navy-900">
                      <Database className="h-5 w-5 text-teal-700" strokeWidth={2} />
                      <h2 className="text-lg font-bold">Database &amp; Uploads Backup</h2>
                    </div>
                    <button
                      type="button"
                      onClick={handleBackup}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-sm font-semibold text-white hover:bg-ocean-700"
                    >
                      Create Backup Now
                    </button>
                  </div>
                  <div className="space-y-2.5 text-sm">
                    {backups.length === 0 ? (
                      <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-8 text-center">
                        <Database className="mx-auto mb-2 h-10 w-10 text-slate-400" strokeWidth={1.75} />
                        <p className="text-sm font-medium text-slate-600">No backups created yet.</p>
                        <p className="mt-0.5 text-xs text-slate-500">Click &ldquo;Create Backup Now&rdquo; to snapshot the SQLite database and uploads.</p>
                      </div>
                    ) : (
                      backups.map((b) => (
                        <div
                          key={b.filename}
                          className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5"
                        >
                          <div>
                            <div className="font-mono font-semibold text-navy-900">{b.filename}</div>
                            <div className="text-xs text-slate-600">
                              {(b.size_bytes / 1024).toFixed(1)} KB ·{" "}
                              {formatUtcDateTime(b.created_at)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRestore(b.filename)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                          >
                            <RefreshCw className="h-3.5 w-3.5" strokeWidth={2} /> Restore
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="space-y-5">
                  {/* Live Coastal Advisory Broadcast */}
                  <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Megaphone className="h-5 w-5 text-teal-700" strokeWidth={2} />
                        <h2 className="text-lg font-bold text-navy-900">
                          Live Coastal Advisory Broadcast
                        </h2>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${
                          advisory.active
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {advisory.active ? "Broadcasting" : "Inactive"}
                      </span>
                    </div>
                    <p className="text-sm text-slate-600">
                      Publish an urgent notice that appears automatically on every connected user&apos;s dashboard within 15 seconds.
                    </p>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-slate-700">Headline</label>
                        <input
                          value={advisory.title}
                          onChange={(e) => setAdvisory((a) => ({ ...a, title: e.target.value }))}
                          placeholder="e.g., High Turbidity & Algal Bloom Advisory — Jamestown"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700">Severity</label>
                        <select
                          value={advisory.severity}
                          onChange={(e) =>
                            setAdvisory((a) => ({
                              ...a,
                              severity: e.target.value as "info" | "warning" | "critical",
                            }))
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none"
                        >
                          <option value="info">Info (Teal)</option>
                          <option value="warning">Warning (Amber)</option>
                          <option value="critical">Critical (Red)</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Advisory Message</label>
                      <textarea
                        rows={2}
                        value={advisory.message}
                        onChange={(e) => setAdvisory((a) => ({ ...a, message: e.target.value }))}
                        placeholder="Provide clear guidance for coastal communities and field observers..."
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={savingAdvisory || !advisory.title.trim()}
                        onClick={() => handleSaveAdvisory(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-600 disabled:opacity-60"
                      >
                        <Megaphone className="h-4 w-4" />
                        Publish Live Advisory
                      </button>
                      {advisory.active && (
                        <button
                          type="button"
                          disabled={savingAdvisory}
                          onClick={() => handleSaveAdvisory(false)}
                          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Clear Advisory
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
                    <h2 className="text-lg font-bold text-navy-900">
                      Local Configuration &amp; Demo Seeding
                    </h2>
                    <p className="text-sm text-slate-600">
                      Re-seed demonstration records for testing or inspect local deployment paths.
                    </p>
                    <div>
                      <button
                        type="button"
                        onClick={handleSeedDemo}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100"
                      >
                        Seed Demo Data
                      </button>
                    </div>
                    {settings && (
                      <div className="rounded-lg bg-slate-50 p-3.5 text-xs text-slate-700 space-y-1 font-mono border border-slate-200">
                        <div>Host: {settings.host}:{settings.port}</div>
                        <div>SQLite DB: {settings.database_path}</div>
                        <div>Uploads: {settings.upload_directory}</div>
                        <div>Max Upload: {settings.max_upload_mb} MB</div>
                      </div>
                    )}
                  </div>

                  {/* Danger Zone */}
                  <div className="rounded-xl border-2 border-red-300 bg-red-50/70 p-6 shadow-sm space-y-3">
                    <div className="flex items-center gap-2 text-red-900">
                      <AlertTriangle className="h-5 w-5 text-red-700" strokeWidth={2} />
                      <h2 className="text-lg font-bold">Danger Zone</h2>
                    </div>
                    <p className="text-sm text-red-900/90">
                      Permanently remove all <strong>SIMULATED</strong> demonstration observations,
                      demo incidents, and unused demo locations before institutional deployment.
                    </p>
                    <div>
                      <button
                        type="button"
                        onClick={handleClearDemo}
                        className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-red-700"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={2} /> Remove Demo Data
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* System Audit Logs */}
              <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-bold text-navy-900">
                    System Audit Logs
                  </h2>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <select
                      aria-label="Filter audit logs by user"
                      value={auditUserFilter}
                      onChange={(e) => setAuditUserFilter(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-800 focus:border-ocean-700 focus:outline-none"
                    >
                      <option value="ALL">All Users</option>
                      {users.map((u) => (
                        <option key={u.id} value={String(u.id)}>
                          {u.full_name} ({u.role})
                        </option>
                      ))}
                      <option value="SYSTEM">Public / System</option>
                    </select>
                    <input
                      type="text"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="Search action or details..."
                      className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs sm:text-sm text-slate-800 focus:border-ocean-700 focus:outline-none"
                    />
                    {(auditUserFilter !== "ALL" || auditSearch) && (
                      <button
                        type="button"
                        onClick={() => {
                          setAuditUserFilter("ALL");
                          setAuditSearch("");
                        }}
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
                <div className="max-h-80 overflow-y-auto space-y-2 text-sm">
                  {audits
                    .filter((a) => {
                      const matchesUser =
                        auditUserFilter === "ALL"
                          ? true
                          : auditUserFilter === "SYSTEM"
                          ? a.user_id == null
                          : String(a.user_id) === auditUserFilter;
                      const q = auditSearch.trim().toLowerCase();
                      const matchesQ =
                        !q ||
                        a.action.toLowerCase().includes(q) ||
                        a.description.toLowerCase().includes(q) ||
                        (a.user_name || '').toLowerCase().includes(q);
                      return matchesUser && matchesQ;
                    })
                    .map((a) => (
                      <div key={a.id} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 py-2">
                        <div>
                          <span className="font-mono font-semibold text-ocean-700 mr-2">{a.action}</span>
                          <span className="text-slate-700">{a.description}</span>
                        </div>
                        <span className="text-xs text-slate-500">
                          {a.user_name} · {formatUtcDateTime(a.created_at)}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            </>
          )}
          {/* Research Knowledge Base (AI RAG) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-teal-700" strokeWidth={2} />
                <div>
                  <h2 className="text-lg font-bold text-navy-900">Research Knowledge Base (Ask OceanSense AI)</h2>
                  <p className="text-xs text-slate-500">
                    Pre-seeded with 50-year global &amp; Gulf of Guinea marine research. Add new papers or field summaries (.txt, .md, .csv, or pasted text).
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-800">
                {researchDocs.length} Indexed Studies
              </span>
            </div>

            <form onSubmit={handleAddResearch} className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
              <input
                required
                value={resTitle}
                onChange={(e) => setResTitle(e.target.value)}
                placeholder="Study Title (e.g., Tema Bay Acidification Survey 2024)"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <input
                required
                value={resSource}
                onChange={(e) => setResSource(e.target.value)}
                placeholder="Source / Authors (e.g., UENR Marine Lab, 2024)"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <input
                value={resTopic}
                onChange={(e) => setResTopic(e.target.value)}
                placeholder="Topic (e.g., Ocean Acidification)"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <input
                value={resYears}
                onChange={(e) => setResYears(e.target.value)}
                placeholder="Year Range (e.g., 1975–2025)"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <textarea
                required={!resFile}
                rows={3}
                value={resContent}
                onChange={(e) => setResContent(e.target.value)}
                placeholder="Paste key findings, species impacts, or historical baselines (or choose a .txt/.md/.csv file below)..."
                className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3">
                <input
                  type="file"
                  accept=".txt,.md,.csv,.pdf"
                  onChange={(e) => setResFile(e.target.files?.[0] || null)}
                  className="text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-200 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-800 hover:file:bg-slate-300"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-600"
                >
                  Index into AI Knowledge Base
                </button>
              </div>
            </form>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {researchDocs.map((rd) => (
                <div key={rd.id} className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold text-navy-900">{rd.title}</div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        {rd.year_range}
                      </span>
                      {!rd.is_seeded && (
                        <button
                          type="button"
                          onClick={() => handleDeleteResearch(rd.id)}
                          className="rounded p-1 text-red-600 hover:bg-red-50"
                          title="Remove custom study"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="text-[11px] font-medium text-teal-800">
                    {rd.source_attribution} · {rd.topic}
                  </div>
                  <p className="text-slate-600 leading-relaxed">{rd.excerpt}</p>
                </div>
              ))}
            </div>
          </div>

        </>
      )}


      {/* User Activity Drawer / Modal */}
      {activityModalUser && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-sm"
          onClick={() => setActivityModalUser(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="h-full w-full max-w-xl overflow-y-auto bg-white p-6 shadow-2xl space-y-6"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-navy-900">{activityModalUser.full_name}</h3>
                  <span className="rounded-full bg-ocean-100 px-2 py-0.5 text-[10px] font-bold uppercase text-ocean-800">
                    {activityModalUser.role}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">{activityModalUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setActivityModalUser(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="Close activity panel"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {activityLoading ? (
              <div className="py-12 text-center text-sm text-slate-500">Loading user activity...</div>
            ) : activityData ? (
              <>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                    <Clock className="h-3.5 w-3.5 text-ocean-700" />
                    Last Login
                  </div>
                  <div className="mt-1 text-sm font-bold text-navy-900">
                    {activityData.last_login
                      ? formatUtcDateTime(activityData.last_login)
                      : "No recorded sign-in yet"}
                  </div>
                </div>

                <div>
                  <div className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                    <LayoutGrid className="h-3.5 w-3.5 text-teal-700" />
                    Pages Visited
                  </div>
                  {activityData.pages_visited.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-500">
                      No page visits recorded yet for this account.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {activityData.pages_visited.map((p) => (
                        <div
                          key={p.page}
                          className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3"
                        >
                          <div>
                            <div className="text-xs font-bold text-navy-900">{p.page}</div>
                            <div className="text-[11px] text-slate-500">
                              Last: {formatUtcDateTime(p.last_visited)}
                            </div>
                          </div>
                          <span className="rounded-md bg-teal-100 px-2 py-0.5 text-xs font-bold text-teal-800">
                            {p.count}×
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                      <Activity className="h-3.5 w-3.5 text-amber-600" />
                      Full Action Timeline ({activityData.timeline.length})
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAuditUserFilter(String(activityModalUser.id));
                        setActivityModalUser(null);
                      }}
                      className="text-xs font-semibold text-ocean-700 hover:underline"
                    >
                      Filter in System Audit Logs →
                    </button>
                  </div>
                  {activityData.timeline.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-500">
                      No audit events recorded for this user yet.
                    </div>
                  ) : (
                    <div className="space-y-3 border-l-2 border-slate-200 pl-4">
                      {activityData.timeline.map((ev) => (
                        <div key={ev.id} className="relative">
                          <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-ocean-700" />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-xs font-bold text-ocean-700">{ev.action}</span>
                            <span className="text-[11px] text-slate-500">{formatUtcDateTime(ev.created_at)}</span>
                          </div>
                          <div className="mt-0.5 text-xs text-slate-700">{ev.description}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* Create User Modal */}
      {showCreateUserModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <UserPlus className="h-5 w-5 text-teal-700" strokeWidth={2} />
                <h3 className="text-lg font-bold text-navy-900">Create Staff Account</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateUserModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700">Full Name *</label>
                <input
                  required
                  placeholder="e.g., Ama Mensah"
                  value={newUser.full_name}
                  onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700">Email *</label>
                <input
                  required
                  type="email"
                  placeholder="name@oceansense.org"
                  value={newUser.email}
                  onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700">
                  Password (min 8 characters) *
                </label>
                <input
                  required
                  type="password"
                  minLength={8}
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700">Role *</label>
                <select
                  value={newUser.role}
                  onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none"
                >
                  <option value="researcher">Researcher</option>
                  <option value="admin">Administrator</option>
                </select>
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateUserModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-600"
                >
                  <UserPlus className="h-4 w-4" strokeWidth={2} /> Create User
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Enlarge Photo Modal */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="max-h-[90vh] max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <span className="truncate text-sm font-bold text-navy-900">{previewPhoto.name}</span>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <img
              src={previewPhoto.url}
              alt={previewPhoto.name}
              className="max-h-[80vh] w-auto object-contain bg-slate-900"
            />
          </div>
        </div>
      )}

      {/* Change Secondary Admin Portal Passcode Modal */}
      {showChangePortalPinModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowChangePortalPinModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-ocean-700" strokeWidth={2} />
                <h3 className="text-lg font-bold text-navy-900">Change Admin Portal Passcode</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowChangePortalPinModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleChangePortalPasscode} className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700">
                  Current Portal Passcode *
                </label>
                <input
                  type="password"
                  required
                  value={currentPortalPin}
                  onChange={(e) => setCurrentPortalPin(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700">
                  New Portal Passcode (min 4 characters) *
                </label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={newPortalPin}
                  onChange={(e) => setNewPortalPin(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowChangePortalPinModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={changingPortalPin}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-ocean-700 px-5 py-2 text-sm font-semibold text-white hover:bg-ocean-600 disabled:opacity-60"
                >
                  {changingPortalPin ? "Updating..." : "Update Passcode"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
