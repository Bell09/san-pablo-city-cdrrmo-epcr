/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { Lock, AlertTriangle, KeyRound } from "lucide-react";
import { useColors } from "./ThemeContext";
import { CDRRMO_LOGO } from "../constants/cdrrmo";
import { changePassword } from "../api/client";
import { Field, TextInput, PrimaryButton } from "./Primitives";

export const MIN_PASSWORD_LENGTH = 10;

export function ChangePasswordScreen({
  reason,
  onDone,
  onCancel,
}: {
  /** first-login: administrator-issued temporary password; recovery: arrived from a reset email */
  reason: "first-login" | "recovery";
  onDone: () => void | Promise<void>;
  onCancel: () => void;
}) {
  const { C, isDark } = useColors();
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    if (pw.length < MIN_PASSWORD_LENGTH) {
      setError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) {
      setError("Include both letters and numbers.");
      return;
    }
    if (pw !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await changePassword(pw);
      await onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update the password.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center p-6 eq-display"
      style={{ background: isDark ? "#0b0f0c" : "#f0f3e6" }}
    >
      <div className="w-full max-w-[420px] eq-enter-slow">
        <div className="flex items-center gap-4 mb-6 pb-5 border-b" style={{ borderColor: C.line }}>
          <img src={CDRRMO_LOGO} alt="CDRRMO" className="h-14 w-14 shrink-0 object-contain rounded-full" />
          <div>
            <div className="text-[18px] font-extrabold tracking-tight" style={{ color: C.text }}>
              CDRRMO EPCR
            </div>
            <div className="text-[12px]" style={{ color: C.textSoft }}>
              City of San Pablo
            </div>
          </div>
        </div>

        <h1 className="font-extrabold tracking-tight leading-none" style={{ color: C.text, fontSize: 26 }}>
          {reason === "first-login" ? "Set your password" : "Choose a new password"}
        </h1>
        <p className="mt-2 mb-6" style={{ color: C.textSoft, fontSize: 13.5 }}>
          {reason === "first-login"
            ? "Your account was created with a temporary password. Choose your own before continuing."
            : "Enter a new password for your account."}
        </p>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Field label="New Password" hint={`At least ${MIN_PASSWORD_LENGTH} characters, letters and numbers`}>
            <div className="relative">
              <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: C.textFaint }} />
              <TextInput
                type="password"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                className="pl-10 pr-3 py-2.5 text-[13.5px] rounded-xl"
                autoComplete="new-password"
              />
            </div>
          </Field>

          <Field label="Confirm Password">
            <div className="relative">
              <KeyRound size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: C.textFaint }} />
              <TextInput
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="pl-10 pr-3 py-2.5 text-[13.5px] rounded-xl"
                autoComplete="new-password"
              />
            </div>
          </Field>

          {error && (
            <div
              className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-[12.5px] border"
              role="alert"
              style={{ background: "rgba(184,48,48,0.10)", color: C.critical, borderColor: "rgba(184,48,48,0.25)" }}
            >
              <AlertTriangle size={14} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <PrimaryButton
            type="submit"
            disabled={busy}
            style={{ width: "100%", justifyContent: "center", paddingTop: 12, paddingBottom: 12, borderRadius: 12, fontSize: 14 }}
          >
            {busy ? "Saving…" : "Save Password & Continue"}
          </PrimaryButton>

          <button
            type="button"
            onClick={onCancel}
            className="eq-display eq-focus w-full text-center text-[13px] font-semibold cursor-pointer pt-1"
            style={{ color: C.brand }}
          >
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
