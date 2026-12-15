/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import { User, Lock, Clock, AlertTriangle, Mail, Check, Ambulance, Flame, Siren } from "lucide-react";
import { useColors } from "./ThemeContext";
import { CDRRMO_LOGO, MAX_ATTEMPTS, LOCK_SECONDS } from "../constants/cdrrmo";
import { signIn, requestPasswordReset } from "../api/client";
import { supabase } from "../lib/supabase";
import { UserAccount } from "../types/epcr";
import { Field, TextInput, PrimaryButton } from "./Primitives";

export function LoginScreen({
  onLogin,
  notice,
}: {
  onLogin: (u: UserAccount) => void;
  notice?: string;
  /** Legacy props from the pre-Supabase version; ignored. The board now loads its own numbers. */
  users?: unknown;
  board?: unknown;
}) {
  // Public aggregate counts (public.board_stats): three totals only, no patient or record data.
  const [board30, setBoard30] = useState<{ crash: number; fire: number; medical: number } | null>(null);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const { data, error } = await supabase.rpc("board_stats");
      if (!alive || error || !data) return;
      const d = data as { crash?: number; fire?: number; medical?: number };
      setBoard30({ crash: d.crash ?? 0, fire: d.fire ?? 0, medical: d.medical ?? 0 });
    };
    void load();
    const t = setInterval(load, 60000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const { C, G, isDark } = useColors();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempts, setAttempts] = useState(0);
  const [lockUntil, setLockUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [mode, setMode] = useState<"login" | "reset">("login");
  const [resetSent, setResetSent] = useState(false);

  useEffect(() => {
    if (!lockUntil) return;
    const t = setInterval(() => {
      setNow(Date.now());
    }, 500);
    return () => clearInterval(t);
  }, [lockUntil]);

  const locked = lockUntil > now;
  const secondsLeft = Math.max(0, Math.ceil((lockUntil - now) / 1000));

  useEffect(() => {
    if (lockUntil && !locked) {
      setLockUntil(0);
      setAttempts(0);
      setError("");
    }
  }, [locked, lockUntil]);

  const handleLogin = async () => {
    if (locked || busy) return;
    if (!email.trim() || !password) {
      setError("Please enter your email and password.");
      return;
    }
    setBusy(true);
    try {
      const profile = await signIn(email, password);
      setError("");
      setAttempts(0);
      onLogin(profile);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sign-in failed.";
      if (/^Incorrect credentials/.test(msg)) {
        const n = attempts + 1;
        setAttempts(n);
        if (n >= MAX_ATTEMPTS) {
          setLockUntil(Date.now() + LOCK_SECONDS * 1000);
          setNow(Date.now());
          setError("");
        } else {
          setError(`${msg} ${MAX_ATTEMPTS - n} attempt${MAX_ATTEMPTS - n === 1 ? "" : "s"} left before lockout.`);
        }
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!email.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      await requestPasswordReset(email);
    } catch {
      // Intentionally generic: never reveal whether an account exists.
    } finally {
      setBusy(false);
      setResetSent(true);
    }
  };

  return (
    <div className="min-h-screen flex eq-display" style={{ background: isDark ? "#0b0f0c" : "#f0f3e6" }}>
      {/* Left visual column with live dashboard preview */}
      <div className="hidden lg:flex w-[46%] flex-col justify-between p-12 relative overflow-hidden" style={{ background: G.loginLeft }}>
        <div
          className="absolute inset-0 opacity-[0.04]"
          style={{ backgroundImage: "radial-gradient(circle at 1px 1px, #fff 1px, transparent 0)", backgroundSize: "24px 24px" }}
        />
        <div className="relative flex flex-col gap-5">
          <div className="flex items-center gap-7">
            <div className="relative shrink-0">
              <div
                className="absolute -inset-6 rounded-full"
                style={{ background: "radial-gradient(circle, rgba(160,220,110,0.38) 0%, rgba(160,220,110,0.1) 50%, transparent 75%)", filter: "blur(12px)" }}
              />
              <img
                src={CDRRMO_LOGO}
                alt="CDRRMO"
                className="relative h-44 w-44 xl:h-48 xl:w-48 object-contain rounded-full border-2 border-white/25 shadow-2xl drop-shadow-[0_12px_24px_rgba(0,0,0,0.4)] transition-transform duration-300 hover:scale-105"
              />
            </div>
            <div className="leading-tight text-white">
              <div
                className="inline-flex items-center rounded-full px-3.5 py-1 mb-2.5 eq-data text-[11.5px] tracking-widest uppercase font-semibold"
                style={{ background: "rgba(255,255,255,0.12)", color: "rgba(200,235,160,0.95)", border: "1px solid rgba(255,255,255,0.18)" }}
              >
                City of San Pablo
              </div>
              <div className="font-extrabold text-[32px] tracking-tight leading-tight">
                CDRRMO EPCR
              </div>
              <div className="text-[14.5px] mt-1.5 text-emerald-100/85 font-normal max-w-sm">
                Emergency Patient Care Report Digitization System
              </div>
            </div>
          </div>
        </div>

        <div className="relative max-w-xl">
          <div className="flex items-center gap-2.5 mb-4">
            <span className="h-2 w-2 rounded-full" style={{ background: "#2ee59d", boxShadow: "0 0 10px #2ee59d" }} />
            <span className="eq-data text-[11.5px] font-bold uppercase tracking-[0.18em]" style={{ color: "#7ee8b8" }}>
              EOC Operations Board (30 Days)
            </span>
          </div>
          <div className="grid grid-cols-3 gap-3.5">
            {[
              { key: "crash" as const, label: "Road Crash", Icon: Ambulance, grad: "linear-gradient(135deg,#f5a524,#e07b00)" },
              { key: "fire" as const, label: "Fire Incident", Icon: Flame, grad: "linear-gradient(135deg,#f0524f,#c92a2a)" },
              { key: "medical" as const, label: "Medical Aid", Icon: Siren, grad: "linear-gradient(135deg,#2fbf71,#1b8f4f)" },
            ].map((c) => (
              <div
                key={c.key}
                className="rounded-2xl p-4"
                style={{
                  background: "linear-gradient(160deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.04) 100%)",
                  border: "1px solid rgba(255,255,255,0.14)",
                  backdropFilter: "blur(12px)",
                }}
              >
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl" style={{ background: c.grad }}>
                  <c.Icon size={18} color="#fff" />
                </span>
                <div className="eq-data mt-3 text-[38px] font-extrabold leading-none text-white" aria-live="polite">
                  {board30 ? board30[c.key] : "—"}
                </div>
                <div className="eq-display mt-2 text-[12.5px] text-emerald-100/75">{c.label}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative eq-display text-[11.5px] text-emerald-100/40">
          Republic of the Philippines · City Government of San Pablo CDRRMO
        </div>
      </div>

      {/* Right sign-in form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-8 lg:p-12">
        <div className="w-full max-w-[420px] eq-enter-slow">
          {/* Mobile brand header & EOC snapshot */}
          <div className="lg:hidden mb-6 pb-5 border-b space-y-4" style={{ borderColor: C.line }}>
            <div className="flex items-center gap-3.5">
              <img
                src={CDRRMO_LOGO}
                alt="CDRRMO"
                className="h-14 w-14 sm:h-16 sm:w-16 shrink-0 object-contain rounded-full border border-black/10 dark:border-white/20 shadow-md"
              />
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: isDark ? C.brandBright : "#2e7d32" }}>
                  City of San Pablo
                </div>
                <div className="text-[19px] sm:text-[20px] font-extrabold tracking-tight" style={{ color: C.text }}>
                  CDRRMO EPCR
                </div>
                <div className="text-[11.5px]" style={{ color: C.textSoft }}>
                  Emergency Patient Care Report System
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { key: "crash" as const, label: "Road Crash", Icon: Ambulance, grad: G.crash },
                { key: "fire" as const, label: "Fire Incident", Icon: Flame, grad: G.fire },
                { key: "medical" as const, label: "Medical Aid", Icon: Siren, grad: G.medical },
              ].map((t) => (
                <div key={t.key} className="rounded-xl p-2.5 text-white shadow-sm" style={{ background: t.grad }}>
                  <div className="flex items-center justify-between mb-1">
                    <t.Icon size={13} color="#fff" />
                    <span className="eq-data text-[18px] font-bold leading-none">
                      {board30 ? board30[t.key] : "—"}
                    </span>
                  </div>
                  <div className="eq-display text-[10.5px] font-semibold text-white/90 truncate">{t.label}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="mb-7">
            <h1 className="eq-display text-[26px] sm:text-[30px] font-extrabold tracking-tight leading-none" style={{ color: C.text }}>
              {mode === "login" ? "Sign In" : "Reset Password"}
            </h1>
            <p className="eq-display mt-2" style={{ color: C.textSoft, fontSize: 13.5 }}>
              {mode === "login"
                ? "Enter your credentials to access CDRRMO EPCR."
                : "Enter your account email to receive reset instructions."}
            </p>
          </div>

          {notice && mode === "login" && (
            <div
              className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 mb-4 text-[12.5px] border"
              style={{ background: "rgba(192,120,32,0.12)", color: C.unstable, borderColor: "rgba(192,120,32,0.25)" }}
            >
              <Clock size={14} className="shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {mode === "login" ? (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                handleLogin();
              }}
            >
              <Field label="Email Address">
                <div className="relative">
                  <User size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: C.textFaint }} />
                  <TextInput
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="e.g., j.manalo@cdrrmo.sanpablo.gov.ph"
                    className="pl-10 pr-3 py-2.5 text-[13.5px] rounded-xl"
                    autoComplete="username"
                    type="email"
                  />
                </div>
              </Field>

              <Field label="Password">
                <div className="relative">
                  <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: C.textFaint }} />
                  <TextInput
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="pl-10 pr-3 py-2.5 text-[13.5px] rounded-xl"
                    autoComplete="current-password"
                  />
                </div>
              </Field>

              {locked && (
                <div
                  className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-[12.5px] border"
                  role="alert"
                  style={{ background: "rgba(184,48,48,0.10)", color: C.critical, borderColor: "rgba(184,48,48,0.25)" }}
                >
                  <Lock size={14} className="shrink-0" />
                  <span>Too many failed attempts. Try again in {secondsLeft} seconds.</span>
                </div>
              )}

              {error && !locked && (
                <div
                  className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-[12.5px] border"
                  role="alert"
                  style={{ background: "rgba(184,48,48,0.10)", color: C.critical, borderColor: "rgba(184,48,48,0.25)" }}
                >
                  <AlertTriangle size={14} className="shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex items-center justify-end pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setMode("reset");
                    setResetSent(false);
                  }}
                  className="eq-display eq-focus text-[13px] font-semibold cursor-pointer"
                  style={{ color: C.brand }}
                >
                  Forgot password?
                </button>
              </div>

              <PrimaryButton
                type="submit"
                disabled={locked || busy}
                style={{
                  width: "100%",
                  justifyContent: "center",
                  paddingTop: 12,
                  paddingBottom: 12,
                  borderRadius: 12,
                  fontSize: 14,
                }}
              >
                {busy ? "Signing in…" : "Sign In to CDRRMO EPCR"}
              </PrimaryButton>
            </form>
          ) : (
            <div className="space-y-4">
              <Field label="Account Email">
                <div className="relative">
                  <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: C.textFaint }} />
                  <TextInput
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-10 pr-3 py-2.5 text-[13.5px] rounded-xl"
                  />
                </div>
              </Field>

              {resetSent && (
                <div
                  className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-[12.5px] border"
                  style={{ background: "rgba(42,122,66,0.12)", color: C.stable, borderColor: "rgba(42,122,66,0.25)" }}
                >
                  <Check size={14} className="shrink-0" />
                  <span>If an account exists for that email, a reset link is on its way. Check your agency inbox.</span>
                </div>
              )}

              <PrimaryButton
                onClick={handleReset}
                disabled={!email.trim() || busy}
                style={{ width: "100%", justifyContent: "center", paddingTop: 12, paddingBottom: 12, borderRadius: 12, fontSize: 14 }}
              >
                {busy ? "Sending…" : "Send Reset Link"}
              </PrimaryButton>

              <button
                type="button"
                onClick={() => setMode("login")}
                className="eq-display eq-focus w-full text-center text-[13px] font-semibold cursor-pointer pt-2"
                style={{ color: C.brand }}
              >
                Back to Sign In
              </button>
            </div>
          )}

          <p className="eq-display text-[11.5px] mt-6 text-center leading-relaxed" style={{ color: C.textFaint }}>
            Access restricted to authorized San Pablo CDRRMO personnel.<br />
            All system actions are audited and logged.
          </p>
        </div>
      </div>
    </div>
  );
}
