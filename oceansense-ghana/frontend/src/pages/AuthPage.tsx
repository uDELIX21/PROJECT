import React, { useState } from "react";
import {
  Anchor,
  ArrowLeft,
  ArrowRight,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
  UserPlus,
  Waves,
} from "lucide-react";
import { apiFetch, setToken } from "../api";
import { User } from "../types";

interface AuthPageProps {
  initialMode?: "login" | "register";
  initialError?: string | null;
  isLandingGate?: boolean;
  onSuccess: (user: User) => void;
  onBack: () => void;
}

export const AuthPage: React.FC<AuthPageProps> = ({
  initialMode = "login",
  initialError = null,
  isLandingGate = false,
  onSuccess,
  onBack,
}) => {
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showForgotNote, setShowForgotNote] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === "register" && password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "login") {
        const res = await apiFetch<{ access_token: string; user: User }>("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        setToken(res.access_token);
        onSuccess(res.user);
      } else {
        const res = await apiFetch<{ access_token: string; user: User }>("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({
            full_name: fullName,
            email,
            password,
          }),
        });
        setToken(res.access_token);
        onSuccess(res.user);
      }
    } catch (err: any) {
      setError(err.message || "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const formCard = (
    <div className="rounded-2xl border border-white/20 bg-white/95 p-6 shadow-2xl backdrop-blur-md sm:p-8">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-navy-900">
            {mode === "login" ? "Sign In to Continue" : "Create Community Account"}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {mode === "login"
              ? "Access your OceanSense Ghana dashboard & reporting tools"
              : "Join to report coastal incidents and track marine water quality"}
          </p>
        </div>
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
          <Anchor className="h-5 w-5" strokeWidth={2} />
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => {
            setMode("login");
            setError(null);
          }}
          className={`rounded-lg py-2.5 text-sm font-semibold transition ${
            mode === "login"
              ? "bg-white text-navy-900 shadow-sm"
              : "text-slate-600 hover:text-navy-900"
          }`}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("register");
            setError(null);
            setShowForgotNote(false);
          }}
          className={`rounded-lg py-2.5 text-sm font-semibold transition ${
            mode === "register"
              ? "bg-white text-navy-900 shadow-sm"
              : "text-slate-600 hover:text-navy-900"
          }`}
        >
          Create Account
        </button>
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {mode === "register" && (
          <div>
            <label className="block text-sm font-semibold text-slate-700">
              Full Name *
            </label>
            <div className="relative mt-1.5">
              <UserIcon className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
              <input
                required
                minLength={2}
                maxLength={150}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Kwame Boateng"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 focus:border-ocean-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-ocean-700/20"
              />
            </div>
          </div>
        )}

        <div>
          <label className="block text-sm font-semibold text-slate-700">
            Email Address *
          </label>
          <div className="relative mt-1.5">
            <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-lg border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 focus:border-ocean-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-ocean-700/20"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label className="block text-sm font-semibold text-slate-700">
              Password *
            </label>
            {mode === "login" && (
              <button
                type="button"
                onClick={() => setShowForgotNote(!showForgotNote)}
                className="text-xs font-semibold text-ocean-700 hover:underline"
              >
                Forgot password?
              </button>
            )}
          </div>
          <div className="relative mt-1.5">
            <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
            <input
              required
              type="password"
              minLength={mode === "register" ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "register" ? "Minimum 8 characters" : "Enter your password"}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 focus:border-ocean-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-ocean-700/20"
            />
          </div>
        </div>

        {mode === "register" && (
          <div>
            <label className="block text-sm font-semibold text-slate-700">
              Confirm Password *
            </label>
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
              <input
                required
                type="password"
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your password"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 focus:border-ocean-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-ocean-700/20"
              />
            </div>
          </div>
        )}

        {showForgotNote && mode === "login" && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-navy-900">
              <KeyRound className="h-3.5 w-3.5 text-ocean-700" />
              Local Offline Password Reset
            </div>
            <p>
              Because OceanSense Ghana runs locally without an external email server, please ask an
              administrator to reset your password in <strong>Admin &amp; Review → User Account Management</strong>.
              Once signed in, you can also update your password anytime from your account menu.
            </p>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#00B4D8] via-[#06B6D4] to-[#10B981] px-5 py-3.5 text-sm font-extrabold uppercase tracking-wide text-slate-950 shadow-lg shadow-cyan-500/30 transition hover:brightness-110 disabled:opacity-60"
        >
          {mode === "register" ? (
            <>
              <UserPlus className="h-4 w-4" strokeWidth={2} />
              {submitting ? "Creating Account..." : "Create Community Account"}
            </>
          ) : (
            <>
              <Lock className="h-4 w-4" strokeWidth={2} />
              {submitting ? "Signing In..." : "Sign In to Dashboard"}
            </>
          )}
        </button>
      </form>

      <div className="mt-5 flex items-center justify-between border-t border-slate-200 pt-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5 text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
          Role-based access enabled
        </span>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 font-semibold text-ocean-700 hover:underline"
        >
          Preview Public Dashboard
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );

  if (isLandingGate) {
    return (
      <div
        className="relative flex min-h-screen flex-col justify-between overflow-hidden text-white"
        style={{
          backgroundImage: "url('/images/welcome-ocean-bg.jpg')",
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      >
        {/* Looping Underwater Video Background */}
        <video
          autoPlay
          loop
          muted
          playsInline
          poster="/images/welcome-ocean-bg.jpg"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          aria-hidden="true"
        >
          <source src="/videos/welcome-ocean.mp4" type="video/mp4" />
        </video>

        {/* Deep Ocean Gradient Overlay for Crisp Readability */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(125deg, rgba(4,13,26,0.92) 0%, rgba(7,30,56,0.78) 50%, rgba(6,95,115,0.68) 100%)",
          }}
          aria-hidden="true"
        />

        {/* Top Institutional Partner Bar */}
        <div className="relative z-10 flex min-h-screen flex-col justify-between">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 px-4 pt-5 sm:px-8 sm:pt-7">
          <div className="inline-flex flex-wrap items-center gap-3 rounded-2xl border border-white/25 bg-white/95 px-4 py-2 shadow-lg backdrop-blur-sm">
            <img
              src="/images/uenr-banner-logo.png"
              alt="University of Energy and Natural Resources (UENR)"
              className="h-10 w-auto object-contain sm:h-11"
            />
            <span className="h-7 w-px bg-slate-300" aria-hidden="true" />
            <div className="flex items-center gap-2">
              <img
                src="/images/itds-logo.jpg"
                alt="Department of Information Technology & Decision Sciences (ITDS)"
                className="h-10 w-10 rounded-full border border-slate-200 object-cover sm:h-11 sm:w-11"
              />
              <div className="hidden text-left leading-tight sm:block">
                <div className="text-[11px] font-extrabold uppercase tracking-wide text-navy-900">
                  ITDS
                </div>
                <div className="text-[10px] font-medium text-slate-600">
                  Info. Tech &amp; Decision Sciences
                </div>
              </div>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 rounded-full border border-teal-300/35 bg-navy-900/65 px-4 py-2 text-xs font-semibold text-teal-100 backdrop-blur-md">
            <Waves className="h-4 w-4 text-teal-300" />
            OceanSense Ghana · Marine Observatory
          </div>
        </div>

        {/* Center Split Hero & Login */}
        <div className="mx-auto grid w-full max-w-7xl items-center gap-8 px-4 py-8 sm:px-8 lg:grid-cols-12 lg:gap-12">
          <div className="space-y-6 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#00E5FF]/50 bg-[#00E5FF]/15 px-4 py-1.5 text-xs font-extrabold uppercase tracking-[0.2em] text-[#00E5FF] backdrop-blur-md">
              United Nations Sustainable Development Goal 14
            </div>

            <h1 className="font-display text-4xl font-extrabold uppercase leading-[0.98] tracking-tight text-white drop-shadow-lg sm:text-6xl lg:text-7xl">
              PROTECTING GHANA’S OCEAN LIFE
            </h1>

            <p className="max-w-2xl text-base leading-relaxed text-slate-100 sm:text-lg">
              Protecting Ghana&apos;s coastal waters, marine biodiversity, and fisheries through
              validated water-quality monitoring, ocean acidification tracking, and
              community-powered environmental reporting.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <div className="flex items-center gap-2.5 rounded-xl border border-white/20 bg-navy-900/55 px-4 py-2.5 backdrop-blur-sm">
                <img
                  src="/images/uenr-crest.png"
                  alt="UENR Crest"
                  className="h-8 w-8 rounded-md bg-white p-0.5 object-contain"
                />
                <div className="text-xs">
                  <div className="font-bold text-white">UENR · ITDS</div>
                  <div className="text-slate-300">Knowledge · Integrity · Impact</div>
                </div>
              </div>

              <div className="rounded-xl border border-white/20 bg-navy-900/55 px-4 py-2.5 text-xs backdrop-blur-sm">
                <div className="font-bold text-teal-200">Live Collaboration</div>
                <div className="text-slate-200">Sign in or create a community account</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">{formCard}</div>
        </div>

        {/* Bottom Attribution Strip */}
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-2 px-4 pb-5 text-xs text-slate-200/90 sm:px-8">
          <span>
            OceanSense Ghana · University of Energy and Natural Resources (UENR) — Department of ITDS
          </span>
          <span>UN SDG 14: Conserve and sustainably use the oceans, seas and marine resources</span>
        </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl py-4">
      <button
        type="button"
        onClick={onBack}
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ocean-700 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={2} />
        Back to Public Dashboard
      </button>

      <div className="grid overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:grid-cols-12">
        <div
          className="relative flex flex-col justify-between p-8 text-white lg:col-span-5"
          style={{
            backgroundImage:
              "linear-gradient(160deg, rgba(11,31,58,0.88) 0%, rgba(20,83,116,0.82) 60%, rgba(15,118,110,0.75) 100%), url('/images/welcome-ocean-bg.jpg')",
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        >
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 rounded-xl bg-white/95 px-3 py-1.5 shadow-sm">
              <img src="/images/uenr-crest.png" alt="UENR" className="h-7 w-7 object-contain" />
              <img src="/images/itds-logo.jpg" alt="ITDS" className="h-7 w-7 rounded-full object-cover" />
              <span className="text-xs font-extrabold text-navy-900">UENR · ITDS</span>
            </div>

            <h1 className="text-2xl font-black tracking-tight">
              PROTECTING GHANA’S OCEAN LIFE
            </h1>
            <p className="text-sm leading-relaxed text-slate-200">
              {mode === "login"
                ? "Sign in to access your community account or authorized researcher/administrator workspace."
                : "Create a free community account to submit and track coastal environmental incident reports across Ghana."}
            </p>
          </div>

          <div className="mt-8 rounded-xl border border-white/20 bg-white/10 p-4 text-xs text-slate-100 backdrop-blur-sm space-y-2">
            <div className="flex items-center gap-2 font-bold text-teal-200">
              <ShieldCheck className="h-4 w-4" strokeWidth={2} />
              Role-Based Access Control
            </div>
            <p className="leading-relaxed text-slate-200">
              Public sign-up creates a <strong>Community</strong> account with read/report access only.
              Scientific observation verification and administrative tools remain restricted to authorized staff.
            </p>
          </div>
        </div>

        <div className="p-2 lg:col-span-7">{formCard}</div>
      </div>
    </div>
  );
};
