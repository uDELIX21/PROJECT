import React, { Suspense, lazy, useEffect, useRef, useState } from "react";
import {
  Anchor,
  BarChart3,
  BookOpen,
  ChevronDown,
  Film,
  FlaskConical,
  LayoutDashboard,
  LogIn,
  LogOut,
  MapPin,
  MessageSquare,
  Menu,
  Moon,
  Radio,
  Shield,
  ShieldAlert,
  Sun,
  KeyRound,
  X,
} from "lucide-react";
import { apiFetch, getToken, onSessionExpired, setToken } from "./api";
import { AuthPage } from "./pages/AuthPage";
import { PublicDashboard } from "./pages/PublicDashboard";
import { OceanSenseAssistant } from "./components/OceanSenseAssistant";

const AdminPortalPage = lazy(() => import("./pages/AdminPortalPage").then((m) => ({ default: m.AdminPortalPage })));
const AnalysisReportsPage = lazy(() => import("./pages/AnalysisReportsPage").then((m) => ({ default: m.AnalysisReportsPage })));
const CommunityPage = lazy(() => import("./pages/CommunityPage").then((m) => ({ default: m.CommunityPage })));
const EducationPage = lazy(() => import("./pages/EducationPage").then((m) => ({ default: m.EducationPage })));
const LocationsPage = lazy(() => import("./pages/LocationsPage").then((m) => ({ default: m.LocationsPage })));
const ObservationsPage = lazy(() => import("./pages/ObservationsPage").then((m) => ({ default: m.ObservationsPage })));
const OurWorkPage = lazy(() => import("./pages/OurWorkPage").then((m) => ({ default: m.OurWorkPage })));
const ReportIncidentPage = lazy(() => import("./pages/ReportIncidentPage").then((m) => ({ default: m.ReportIncidentPage })));
const TelemetryAlertsPage = lazy(() => import("./pages/TelemetryAlertsPage").then((m) => ({ default: m.TelemetryAlertsPage })));

import { User } from "./types";
import { useLocation, useNavigate } from "react-router-dom";
import { getTabFromPath, TAB_TO_PATH } from "./navigation";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "OS";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function App() {
  const location = useLocation();
  const routerNavigate = useNavigate();
  const [activeTab, setActiveTabState] = useState<string>(() => getTabFromPath(window.location.pathname) ?? "dashboard");
  const setActiveTab = (tab: string) => {
    setActiveTabState(tab);
    routerNavigate(TAB_TO_PATH[tab] || "/");
  };
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(() => Boolean(getToken()));
  const [guestEntered, setGuestEntered] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showChangePw, setShowChangePw] = useState(false);
  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  const [openMenu, setOpenMenu] = useState<"more" | "user" | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const savedTheme = localStorage.getItem("oceansense_theme");
    if (savedTheme === "dark" || savedTheme === "light") return savedTheme === "dark";
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
    localStorage.setItem("oceansense_theme", darkMode ? "dark" : "light");
  }, [darkMode]);
  const [observationsLocationFilter, setObservationsLocationFilter] = useState<string>("");
  const [focusedLocationId, setFocusedLocationId] = useState<number | null>(null);
  const [focusedIncidentRef, setFocusedIncidentRef] = useState<string>("");

  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (getToken()) {
      apiFetch<User>("/api/auth/me")
        .then((u) => {
          setCurrentUser(u);
          setGuestEntered(true);
        })
        .catch(() => {
          setToken(null);
          setGuestEntered(false);
        })
        .finally(() => setAuthChecking(false));
    } else {
      setAuthChecking(false);
    }
  }, []);

  useEffect(() => {
    return onSessionExpired(() => {
      setCurrentUser(null);
      setGuestEntered(false);
      setAuthError("Your session has expired. Please sign in again.");
      setActiveTab("dashboard");
    });
  }, []);

  useEffect(() => {
    if (!showChangePw) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowChangePw(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [showChangePw]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenMenu(null);
        setMobileOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);



  useEffect(() => {
    const tab = getTabFromPath(location.pathname);
    if (!tab) {
      routerNavigate("/", { replace: true });
      return;
    }
    setActiveTabState(tab);
  }, [location.pathname, routerNavigate]);

  useEffect(() => {
    if (!currentUser) return;
    apiFetch("/api/activity/page-view", {
      method: "POST",
      body: JSON.stringify({ page: activeTab, path: TAB_TO_PATH[activeTab] || "/" }),
    }).catch(() => {});
  }, [activeTab, currentUser?.id]);

  const navigateTo = (tab: string) => {
    setActiveTab(tab);
    setOpenMenu(null);
    setMobileOpen(false);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwErr(null);
    setPwMsg(null);
    try {
      const res = await apiFetch<{ message: string }>("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ current_password: curPw, new_password: newPw }),
      });
      setPwMsg(res.message);
      setCurPw("");
      setNewPw("");
    } catch (err: any) {
      setPwErr(err.message);
    }
  };

  const handleLogout = async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    setToken(null);
    setCurrentUser(null);
    setGuestEntered(false);
    setOpenMenu(null);
    setMobileOpen(false);
    setActiveTab("dashboard");
  };

  const isStaff = Boolean(
    currentUser && (currentUser.role === "researcher" || currentUser.role === "admin")
  );

  const dataItems = [
    { id: "dashboard", label: "Public Dashboard", icon: LayoutDashboard },
    { id: "locations", label: "Locations & Map", icon: MapPin },
    ...(isStaff
      ? [{ id: "observations", label: "Observations", icon: FlaskConical }]
      : []),
  ];

  const analysisItems = [
    { id: "analysis", label: "Analysis & Reports", icon: BarChart3 },
    { id: "education", label: "Learn (SDG 14)", icon: BookOpen },
  ];

  const isDataActive = dataItems.some((item) => item.id === activeTab);
  const isAnalysisActive = analysisItems.some((item) => item.id === activeTab);

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-navy-900 text-white">
        <div className="flex items-center gap-3 text-sm font-semibold text-teal-200">
          <Anchor className="h-5 w-5 animate-pulse" />
          Loading OceanSense Ghana...
        </div>
      </div>
    );
  }

  if (!currentUser && !guestEntered) {
    return (
      <AuthPage
        isLandingGate
        initialError={authError}
        onSuccess={(user) => {
          setCurrentUser(user);
          setGuestEntered(true);
          setAuthError(null);
          setActiveTab("dashboard");
        }}
        onBack={() => {
          setGuestEntered(true);
          setActiveTab("dashboard");
        }}
      />
    );
  }

  const navGroups = [
    {
      title: "Overview",
      items: [
        { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
        { id: "locations", label: "Locations & Map", icon: MapPin },
        { id: "report", label: "Report Incident", icon: ShieldAlert },
        { id: "community", label: "Community", icon: MessageSquare },
        { id: "ourwork", label: "Our Work", icon: Film },
      ],
    },
    {
      title: "Science & Literacy",
      items: [
        { id: "analysis", label: "Analysis & Reports", icon: BarChart3 },
        { id: "education", label: "Learn (SDG 14)", icon: BookOpen },
      ],
    },
    ...(isStaff && currentUser
      ? [
          {
            title: "Staff Workspace",
            items: [
              { id: "observations", label: "Observations", icon: FlaskConical },
              { id: "telemetry", label: "Telemetry & Alerts", icon: Radio },
              {
                id: "admin",
                label: currentUser.role === "admin" ? "Admin & Review" : "Incident Review",
                icon: Shield,
              },
            ],
          },
        ]
      : []),
  ];

  return (
    <div className="app-shell min-h-screen flex flex-col bg-slate-50 text-slate-900 overflow-x-clip">
      {/* Slim White Top Bar (AquaMesh-inspired) */}
      <header
        ref={navRef}
        className="no-print fixed top-0 left-0 right-0 z-[1100] flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 backdrop-blur-md px-4 sm:px-6"
      >
        {/* Left: Mobile Menu + Brand */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            className="inline-flex items-center justify-center rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={() => navigateTo("dashboard")}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#00E5FF] via-[#06B6D4] to-[#2EE59D] text-slate-950 shadow-md shadow-cyan-500/30">
              <Anchor className="h-4 w-4" strokeWidth={2.2} />
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-base font-extrabold tracking-tight text-navy-900">
                OCEANSENSE
              </span>
              <span className="rounded-md bg-[#00E5FF]/15 px-1.5 py-0.5 text-[11px] font-extrabold uppercase tracking-widest text-ocean-700">
                GHANA
              </span>
            </div>
          </button>

          <span className="hidden rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-slate-500 xl:inline-block">
            UN SDG 14 · Marine Observatory
          </span>
        </div>

        {/* Center: Compact Horizontal Navigation */}
        <nav className="hidden lg:flex items-center gap-1" aria-label="Primary navigation">
          {[
            { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
            { id: "locations", label: "Map", icon: MapPin },
            { id: "report", label: "Reports", icon: ShieldAlert },
            { id: "community", label: "Community", icon: MessageSquare },
        { id: "ourwork", label: "Our Work", icon: Film },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                aria-current={active ? "page" : undefined}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition ${
                  active
                    ? "bg-gradient-to-r from-[#00E5FF]/20 to-[#2EE59D]/20 font-bold text-navy-900 ring-1 ring-[#06B6D4]/40"
                    : "font-medium text-slate-600 hover:bg-slate-100 hover:text-navy-900"
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? "text-teal-700" : "text-slate-400"}`} strokeWidth={2} />
                <span>{item.label}</span>
              </button>
            );
          })}

          {/* Secondary & Staff Pages under More dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === "more" ? null : "more")}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm transition ${
                ["analysis", "education", "observations", "telemetry", "admin"].includes(activeTab)
                  ? "bg-gradient-to-r from-[#00E5FF]/20 to-[#2EE59D]/20 font-bold text-navy-900 ring-1 ring-[#06B6D4]/40"
                  : "font-medium text-slate-600 hover:bg-slate-100 hover:text-navy-900"
              }`}
              aria-expanded={openMenu === "more"}
              aria-haspopup="true"
              aria-controls="more-navigation-menu"
            >
              <span>More</span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>

            {openMenu === "more" && (
              <div id="more-navigation-menu" className="absolute left-0 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-1.5 text-slate-800 shadow-lg">
                <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Science &amp; Literacy
                </div>
                <button
                  type="button"
                  onClick={() => navigateTo("analysis")}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm ${
                    activeTab === "analysis"
                      ? "bg-gradient-to-r from-[#00E5FF]/20 to-[#2EE59D]/20 font-bold text-navy-900 ring-1 ring-[#06B6D4]/40"
                      : "font-medium text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <BarChart3 className="h-4 w-4 text-slate-400" />
                  Analysis &amp; Reports
                </button>
                <button
                  type="button"
                  onClick={() => navigateTo("education")}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm ${
                    activeTab === "education"
                      ? "bg-gradient-to-r from-[#00E5FF]/20 to-[#2EE59D]/20 font-bold text-navy-900 ring-1 ring-[#06B6D4]/40"
                      : "font-medium text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <BookOpen className="h-4 w-4 text-slate-400" />
                  Learn (SDG 14)
                </button>

                {isStaff && currentUser && (
                  <>
                    <div className="my-1.5 border-t border-slate-100" />
                    <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Staff Workspace
                    </div>
                    <button
                      type="button"
                      onClick={() => navigateTo("observations")}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm ${
                        activeTab === "observations"
                          ? "bg-gradient-to-r from-[#00E5FF]/20 to-[#2EE59D]/20 font-bold text-navy-900 ring-1 ring-[#06B6D4]/40"
                          : "font-medium text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      <FlaskConical className="h-4 w-4 text-slate-400" />
                      Observations
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo("telemetry")}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm ${
                        activeTab === "telemetry"
                          ? "bg-gradient-to-r from-[#00E5FF]/20 to-[#2EE59D]/20 font-bold text-navy-900 ring-1 ring-[#06B6D4]/40"
                          : "font-medium text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      <Radio className="h-4 w-4 text-slate-400" />
                      Telemetry &amp; Alerts
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo("admin")}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm ${
                        activeTab === "admin"
                          ? "bg-gradient-to-r from-[#00E5FF]/20 to-[#2EE59D]/20 font-bold text-navy-900 ring-1 ring-[#06B6D4]/40"
                          : "font-medium text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      <Shield className="h-4 w-4 text-slate-400" />
                      {currentUser.role === "admin" ? "Admin & Review" : "Incident Review"}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </nav>

        {/* Right Theme Toggle + User Avatar / Sign In */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDarkMode((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            aria-label={darkMode ? "Switch to light theme" : "Switch to matte dark theme"}
            title={darkMode ? "Switch to light theme" : "Switch to matte dark theme"}
          >
            {darkMode ? (
              <>
                <Sun className="h-4 w-4 text-amber-400" strokeWidth={2} />
                <span className="hidden sm:inline">Light</span>
              </>
            ) : (
              <>
                <Moon className="h-4 w-4 text-slate-600" strokeWidth={2} />
                <span className="hidden sm:inline">Dark</span>
              </>
            )}
          </button>
          {currentUser ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu(openMenu === "user" ? null : "user")}
                className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 py-1 pl-1.5 pr-3 text-sm font-semibold text-navy-900 transition hover:bg-slate-100"
                aria-label="User account menu"
                aria-expanded={openMenu === "user"}
                aria-haspopup="true"
                aria-controls="user-account-menu"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-navy-900 text-xs font-bold text-white">
                  {getInitials(currentUser.full_name)}
                </span>
                <span className="hidden max-w-[140px] truncate sm:inline">
                  {currentUser.full_name}
                </span>
                <ChevronDown className="h-4 w-4 text-slate-500" />
              </button>

              {openMenu === "user" && (
                <div id="user-account-menu" className="absolute right-0 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-2 text-slate-800 shadow-lg">
                  <div className="border-b border-slate-100 px-3 py-2.5">
                    <div className="text-sm font-bold text-navy-900">
                      {currentUser.full_name}
                    </div>
                    <div className="truncate text-xs text-slate-500">
                      {currentUser.email}
                    </div>
                    <span className="mt-1.5 inline-block rounded-full bg-teal-100 px-2.5 py-0.5 text-xs font-semibold uppercase text-teal-800">
                      {currentUser.role === "public" ? "Community" : currentUser.role}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      setPwErr(null);
                      setPwMsg(null);
                      setShowChangePw(true);
                    }}
                    className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <KeyRound className="h-4 w-4 text-slate-500" strokeWidth={2} />
                    Change Password
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold text-red-700 hover:bg-red-50"
                  >
                    <LogOut className="h-4 w-4" strokeWidth={2} />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setAuthError(null);
                navigateTo("auth");
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-ocean-700 px-3.5 py-1.5 text-sm font-semibold text-white transition hover:bg-ocean-600"
            >
              <LogIn className="h-4 w-4" strokeWidth={2} />
              <span>Sign In / Sign Up</span>
            </button>
          )}
        </div>
      </header>

      {/* Body: Left Sidebar + Main Workspace */}
      <div className="flex flex-1 pt-14">
        {/* Mobile Slide-Over Sidebar */}
        {mobileOpen && (
          <div className="no-print fixed inset-0 z-[1150] flex lg:hidden">
            <div
              className="fixed inset-0 bg-black/40"
              onClick={() => setMobileOpen(false)}
            />
            <aside className="relative z-10 flex w-64 flex-col justify-between bg-white p-4 shadow-xl">
              <div className="space-y-5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <span className="text-sm font-extrabold text-navy-900">OceanSense Ghana</span>
                  <button
                    type="button"
                    onClick={() => setMobileOpen(false)}
                    aria-label="Close navigation menu"
                    className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                {navGroups.map((group) => (
                  <div key={group.title} className="space-y-1">
                    <div className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {group.title}
                    </div>
                    {group.items.map((item: any) => {
                      const Icon = item.icon;
                      const active = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => navigateTo(item.id)}
                          aria-current={active ? "page" : undefined}
                          className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-left text-sm ${
                            active
                              ? "bg-gradient-to-r from-[#00E5FF]/20 to-[#2EE59D]/20 font-bold text-navy-900 ring-1 ring-[#06B6D4]/40"
                              : "font-medium text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <Icon className="h-4 w-4" />
                            {item.label}
                          </span>
                          {item.badge > 0 && activeTab !== item.id && (
                            <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-extrabold text-navy-900 tabular-nums">
                              {item.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </aside>
          </div>
        )}

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1400px]">
            <Suspense fallback={<div className="py-12 text-center text-sm font-medium text-slate-500">Loading module...</div>}>
            {activeTab === "dashboard" && (
              <PublicDashboard
                onNavigate={navigateTo}
                currentUser={currentUser}
                onOpenStation={(locId) => {
                  setFocusedLocationId(locId);
                  navigateTo("locations");
                }}
                onTrackIncident={(ref) => {
                  setFocusedIncidentRef(ref);
                  navigateTo("report");
                }}
              />
            )}
            {activeTab === "locations" && (
              <LocationsPage
                currentUser={currentUser}
                initialLocationId={focusedLocationId}
                onViewObservations={(locId) => {
                  setObservationsLocationFilter(String(locId));
                  navigateTo("observations");
                }}
              />
            )}
            {activeTab === "report" && <ReportIncidentPage initialTrackRef={focusedIncidentRef} />}
            {activeTab === "community" && <CommunityPage currentUser={currentUser} onNavigate={navigateTo} />}
            {activeTab === "ourwork" && <OurWorkPage onNavigate={navigateTo} />}
            {activeTab === "analysis" && <AnalysisReportsPage currentUser={currentUser} />}
            {activeTab === "education" && <EducationPage />}
            {activeTab === "auth" && (
              <AuthPage
                initialError={authError}
                onSuccess={(user) => {
                  setCurrentUser(user);
                  setAuthError(null);
                  setActiveTab("dashboard");
                }}
                onBack={() => setActiveTab("dashboard")}
              />
            )}
            {activeTab === "observations" && isStaff && currentUser && (
              <ObservationsPage
                currentUser={currentUser}
                initialLocationFilter={observationsLocationFilter}
              />
            )}
            {activeTab === "telemetry" && isStaff && currentUser && (
              <TelemetryAlertsPage currentUser={currentUser} />
            )}
            {activeTab === "admin" && isStaff && currentUser && (
              <AdminPortalPage currentUser={currentUser} />
            )}
            </Suspense>
          </div>
        </main>
      </div>

      {/* Compact Auto-Hide Footer Bar (reveals on hover) */}
      <div className="no-print fixed bottom-0 left-0 right-0 z-30 flex justify-center pointer-events-none">
        <footer className="pointer-events-auto w-full border-t border-slate-200 bg-white/95 backdrop-blur-md shadow-lg translate-y-[calc(100%-8px)] hover:translate-y-0 transition-transform duration-200 ease-out">
          <div className="mx-auto flex h-2 items-center justify-center">
            <span className="h-1 w-12 rounded-full bg-teal-600/60" />
          </div>
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-[11px] text-slate-500 sm:px-6">
            <div className="flex items-center gap-2 font-medium text-slate-700">
              <div className="flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5">
                <img src="/images/uenr-crest.png" alt="UENR" className="h-4 w-4 object-contain" />
                <img src="/images/itds-logo.jpg" alt="ITDS" className="h-4 w-4 rounded-full object-cover" />
              </div>
              <span className="font-bold text-navy-900">
                OceanSense Ghana · UENR &amp; ITDS
              </span>
              <span className="hidden sm:inline text-slate-400">|</span>
              <span className="hidden sm:inline text-slate-500">
                Coastal Marine Observatory
              </span>
            </div>
            <div className="text-slate-500">
              UN SDG 14 · Data provenance &amp; validation enforced
            </div>
          </div>
        </footer>
      </div>

      <OceanSenseAssistant />

      {showChangePw && currentUser && (
        <div className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/50 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="change-password-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 id="change-password-title" className="text-xl font-bold text-navy-900">Change Password</h2>
            <p className="mt-1 text-sm text-slate-600">
              Update the password for <span className="font-semibold">{currentUser.email}</span>.
            </p>
            {pwMsg && (
              <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-900">
                {pwMsg}
              </div>
            )}
            {pwErr && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
                {pwErr}
              </div>
            )}
            <form onSubmit={handleChangePassword} className="mt-4 space-y-4">
              <div>
                <label htmlFor="current-password" className="block text-sm font-semibold text-slate-700">Current Password</label>
                <input
                  id="current-password"
                  autoFocus
                  autoComplete="current-password"
                  required
                  type="password"
                  value={curPw}
                  onChange={(e) => setCurPw(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-ocean-700/20"
                />
              </div>
              <div>
                <label htmlFor="new-password" className="block text-sm font-semibold text-slate-700">New Password (min 8 chars)</label>
                <input
                  id="new-password"
                  autoComplete="new-password"
                  required
                  type="password"
                  minLength={8}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-ocean-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-ocean-700/20"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowChangePw(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-600"
                >
                  Update Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
