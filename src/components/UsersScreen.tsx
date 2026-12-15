/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { Plus, X, ToggleRight, ToggleLeft, Trash2, Copy, KeyRound } from "lucide-react";
import { useColors } from "./ThemeContext";
import { UserAccount, AuditEvent } from "../types/epcr";
import { initials, fmtStamp } from "../utils/epcr";
import { TopBar } from "./Shell";
import {
  Segmented,
  PrimaryButton,
  SectionCard,
  Field,
  TextInput,
  SelectInput,
  Badge,
} from "./Primitives";

const ROLE_COLORS: Record<string, string> = { User: "#2d6320", Administrator: "#633280" };

export function UsersScreen({
  users,
  setUsers,
  audit,
  onAuditChange,
  me,
  toast,
  saveUserApi,
  updateUserApi,
  removeUserApi,
}: {
  users: UserAccount[];
  setUsers: React.Dispatch<React.SetStateAction<UserAccount[]>>;
  audit: AuditEvent[];
  /** Audit events are written by Postgres triggers / Edge Functions; this just re-reads them. */
  onAuditChange: () => void | Promise<void>;
  me: UserAccount;
  toast: (msg: string, t?: "success" | "warn" | "info") => void;
  saveUserApi: (user: { name: string; email: string; role: string; actor?: string }) => Promise<UserAccount>;
  updateUserApi: (email: string, patch: Partial<UserAccount> & { actor?: string }) => Promise<UserAccount>;
  removeUserApi: (email: string, actor?: string) => Promise<void>;
}) {
  const { C, G, isDark } = useColors();
  const [tab, setTab] = useState<"Accounts" | "Audit log">("Accounts");
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState<"User" | "Administrator">("User");
  const [newEmail, setNewEmail] = useState("");
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  // Shown once: the server never stores or returns a temporary password again.
  const [issued, setIssued] = useState<{ name: string; email: string; password: string } | null>(null);

  const headerBg = isDark ? "rgba(255,255,255,0.03)" : "#f6f8f2";
  const rowHover = isDark ? "rgba(255,255,255,0.04)" : "#f6f8f2";

  const toggleStatus = async (u: UserAccount) => {
    const next = u.status === "Active" ? "Inactive" : "Active";
    try {
      await updateUserApi(u.email, { status: next, actor: me.name });
      setUsers((prev) => prev.map((x) => (x.email === u.email ? { ...x, status: next } : x)));
      void onAuditChange();
      toast(`${u.name} set to ${next}.`, next === "Active" ? "success" : "warn");
    } catch {
      toast("Failed to update status.", "warn");
    }
  };

  const changeRole = async (u: UserAccount, role: "User" | "Administrator") => {
    try {
      await updateUserApi(u.email, { role, actor: me.name });
      setUsers((prev) => prev.map((x) => (x.email === u.email ? { ...x, role } : x)));
      void onAuditChange();
      toast(`${u.name} is now ${role}.`, "info");
    } catch {
      toast("Failed to change role on server.", "warn");
    }
  };

  const remove = async (u: UserAccount) => {
    try {
      await removeUserApi(u.email, me.name);
      setUsers((prev) => prev.map((x) => (x.email === u.email ? { ...x, status: "Removed" } : x)));
      setConfirmRemove(null);
      void onAuditChange();
      toast(`${u.name} removed. Historical records remain preserved.`, "warn");
    } catch {
      toast("Failed to remove user on server.", "warn");
    }
  };

  const addUser = async () => {
    const email = newEmail.trim();
    if (!newName.trim() || !email) return;
    if (users.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
      toast("An account with that email already exists.", "warn");
      return;
    }
    try {
      const saved = await saveUserApi({
        name: newName.trim(),
        role: newRole,
        email,
        actor: me.name,
      });
      setUsers((prev) => [...prev, saved]);
      void onAuditChange();
      if (saved.temporaryPassword) {
        setIssued({ name: saved.name, email: saved.email, password: saved.temporaryPassword });
      }
      toast(`${newName.trim()} added.`);
      setNewName("");
      setNewEmail("");
      setNewRole("User");
      setShowAdd(false);
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : "Failed to create user.", "warn");
    }
  };

  return (
    <div>
      <TopBar
        eyebrow="User Management"
        title="Accounts & Access Control"
        right={
          <>
            <Segmented
              options={["Accounts", "Audit log"]}
              value={tab}
              onChange={(v) => setTab(v as "Accounts" | "Audit log")}
              activeTextColor={isDark ? "#000000" : "#fff"}
            />
            {tab === "Accounts" && (
              <PrimaryButton icon={showAdd ? X : Plus} onClick={() => setShowAdd(!showAdd)}>
                {showAdd ? "Cancel" : "Add User"}
              </PrimaryButton>
            )}
          </>
        }
      />

      {tab === "Accounts" && issued && (
        <div className="px-4 sm:px-8 pt-4 sm:pt-6">
          <div
            className="rounded-xl border p-4 flex flex-wrap items-center gap-4"
            style={{ background: G.brandSoft, borderColor: C.lineStrong }}
          >
            <KeyRound size={18} style={{ color: C.brand }} className="shrink-0" />
            <div className="flex-1 min-w-[240px]">
              <div className="eq-display text-[13.5px] font-semibold" style={{ color: C.text }}>
                Temporary password for {issued.name} ({issued.email})
              </div>
              <div className="eq-display text-[12px] mt-0.5" style={{ color: C.textSoft }}>
                Shown once. Share it securely; they must choose a new password at first sign-in.
              </div>
              <code className="eq-data text-[15px] font-bold tracking-wide select-all" style={{ color: C.brand }}>
                {issued.password}
              </code>
            </div>
            <PrimaryButton
              icon={Copy}
              onClick={() => {
                navigator.clipboard?.writeText(issued.password).then(
                  () => toast("Temporary password copied."),
                  () => toast("Could not copy automatically; select and copy it manually.", "warn")
                );
              }}
            >
              Copy
            </PrimaryButton>
            <button
              type="button"
              onClick={() => setIssued(null)}
              className="eq-display eq-focus text-[13px] font-semibold cursor-pointer"
              style={{ color: C.textSoft }}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {tab === "Accounts" && showAdd && (
        <div className="px-4 sm:px-8 pt-4 sm:pt-6">
          <SectionCard title="Register New CDRRMO User" eyebrow="Create Responder or Admin Account">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-5 items-end">
              <Field label="Full Name">
                <TextInput
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Maria Santos"
                />
              </Field>
              <Field label="Official Agency Email">
                <TextInput
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="m.santos@cdrrmo.sanpablo.gov.ph"
                />
              </Field>
              <Field label="Assigned Role">
                <SelectInput
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as "User" | "Administrator")}
                >
                  <option value="User">User (Responder)</option>
                  <option value="Administrator">Administrator</option>
                </SelectInput>
              </Field>
              <PrimaryButton onClick={addUser} disabled={!newName.trim() || !newEmail.trim()}>
                Save User
              </PrimaryButton>
            </div>
          </SectionCard>
        </div>
      )}

      <div className="p-4 sm:p-8 eq-enter">
        {tab === "Accounts" ? (
          <SectionCard
            title={`${users.filter((u) => u.status !== "Removed").length} Active Accounts`}
            eyebrow="Role-Based Access Control (RBAC)"
            noPad
          >
            {/* Mobile Accounts card list */}
            <div className="md:hidden">
              {users.map((u, idx) => {
                const removed = u.status === "Removed";
                const self = u.email === me.email;
                return (
                  <div
                    key={u.email}
                    className="p-4 space-y-3"
                    style={{
                      borderBottom: idx < users.length - 1 ? `1px solid ${C.line}` : "none",
                      opacity: removed ? 0.55 : 1,
                    }}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white shadow-sm"
                          style={{
                            background: u.status === "Active" ? G.brand : isDark ? "rgba(255,255,255,0.12)" : "#c0c8b0",
                          }}
                        >
                          {initials(u.name)}
                        </div>
                        <div className="min-w-0">
                          <div className="eq-display text-[13.5px] font-semibold truncate" style={{ color: u.status === "Active" ? C.text : C.textFaint }}>
                            {u.name}
                            {self && <span className="ml-1.5 text-[11px] font-medium" style={{ color: C.textFaint }}>(you)</span>}
                          </div>
                          <div className="eq-data text-[11.5px] truncate" style={{ color: C.textSoft }}>{u.email}</div>
                          <div className="eq-data text-[11px] mt-0.5" style={{ color: C.textFaint }}>Last active: {u.last}</div>
                        </div>
                      </div>
                      <Badge
                        tone={
                          u.status === "Active"
                            ? "stable"
                            : u.status === "Removed"
                            ? "critical"
                            : "neutral"
                        }
                      >
                        {u.status}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {removed || self ? (
                        <span
                          className="eq-display text-[12px] rounded-full px-3 py-1 font-semibold"
                          style={{
                            background: G.brandSoft,
                            color: isDark ? (u.role === "Administrator" ? "#c084fc" : C.brandBright) : (ROLE_COLORS[u.role] || C.textSoft),
                          }}
                        >
                          {u.role}
                        </span>
                      ) : (
                        <div className="w-40">
                          <SelectInput
                            value={u.role}
                            aria-label={`Role for ${u.name}`}
                            onChange={(e) => changeRole(u, e.target.value as "User" | "Administrator")}
                          >
                            <option value="User">User</option>
                            <option value="Administrator">Administrator</option>
                          </SelectInput>
                        </div>
                      )}

                      {!removed && !self && (
                        confirmRemove === u.email ? (
                          <div className="flex items-center gap-1.5 ml-auto">
                            <button
                              onClick={() => remove(u)}
                              className="eq-display eq-focus text-[12px] font-semibold rounded-xl px-3 min-h-[38px] text-white cursor-pointer"
                              style={{ background: C.critical }}
                            >
                              Confirm Remove
                            </button>
                            <button
                              onClick={() => setConfirmRemove(null)}
                              className="eq-display eq-focus text-[12px] font-semibold rounded-xl px-3 min-h-[38px] cursor-pointer"
                              style={{ color: C.textSoft }}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 ml-auto">
                            <button
                              onClick={() => toggleStatus(u)}
                              className="eq-display eq-focus inline-flex items-center gap-1.5 text-[12px] font-semibold rounded-xl px-3 min-h-[38px] cursor-pointer"
                              style={{
                                background: u.status === "Active" ? "rgba(192,120,32,0.12)" : "rgba(42,122,66,0.12)",
                                color: u.status === "Active" ? C.unstable : C.stable,
                              }}
                            >
                              {u.status === "Active" ? <ToggleRight size={14} /> : <ToggleLeft size={14} />}
                              {u.status === "Active" ? "Deactivate" : "Activate"}
                            </button>
                            <button
                              onClick={() => setConfirmRemove(u.email)}
                              title="Remove account"
                              aria-label={`Remove ${u.name}`}
                              className="eq-focus flex h-[38px] w-[38px] items-center justify-center rounded-xl cursor-pointer"
                              style={{ background: "rgba(184,48,48,0.09)", color: C.critical }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block">
            <div className="overflow-x-auto eq-scroll">
              <table className="w-full">
                <thead>
                  <tr style={{ background: headerBg, borderBottom: `1px solid ${C.line}` }}>
                    {["User", "Role", "Email", "Status", "Last Active", "Actions"].map((h) => (
                      <th
                        key={h}
                        className="eq-data py-3.5 px-4 text-left text-[10.5px] uppercase tracking-wider font-semibold"
                        style={{ color: C.textFaint }}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => {
                    const removed = u.status === "Removed";
                    const self = u.email === me.email;
                    return (
                      <tr
                        key={u.email}
                        style={{ borderBottom: `1px solid ${C.line}`, opacity: removed ? 0.55 : 1 }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = rowHover)}
                        onMouseLeave={(e) => (e.currentTarget.style.background = "")}
                      >
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <div
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white shadow-sm"
                              style={{
                                background: u.status === "Active" ? G.brand : isDark ? "#2a3818" : "#c0c8b0",
                              }}
                            >
                              {initials(u.name)}
                            </div>
                            <span
                              className="eq-display text-[13px] font-semibold"
                              style={{ color: u.status === "Active" ? C.text : C.textFaint }}
                            >
                              {u.name}
                              {self && (
                                <span className="ml-1.5 text-[11px] font-medium" style={{ color: C.textFaint }}>
                                  (you)
                                </span>
                              )}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          {removed || self ? (
                            <span
                              className="eq-display text-[12px] rounded-full px-2.5 py-0.5 font-semibold"
                              style={{ background: G.brandSoft, color: ROLE_COLORS[u.role] || C.textSoft }}
                            >
                              {u.role}
                            </span>
                          ) : (
                            <div className="w-36">
                              <SelectInput
                                value={u.role}
                                aria-label={`Role for ${u.name}`}
                                onChange={(e) => changeRole(u, e.target.value as "User" | "Administrator")}
                              >
                                <option value="User">User</option>
                                <option value="Administrator">Administrator</option>
                              </SelectInput>
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 eq-data text-[12px]" style={{ color: C.textSoft }}>
                          {u.email}
                        </td>
                        <td className="py-3.5 px-4">
                          <Badge
                            tone={
                              u.status === "Active"
                                ? "stable"
                                : u.status === "Removed"
                                ? "critical"
                                : "neutral"
                            }
                          >
                            {u.status}
                          </Badge>
                        </td>
                        <td className="py-3.5 px-4 eq-data text-[12px]" style={{ color: C.textFaint }}>
                          {u.last}
                        </td>
                        <td className="py-3.5 px-4">
                          {removed ? (
                            <span className="eq-display text-[12px]" style={{ color: C.textFaint }}>
                              Disabled
                            </span>
                          ) : self ? (
                            <span className="eq-display text-[12px]" style={{ color: C.textFaint }}>
                              Current User
                            </span>
                          ) : confirmRemove === u.email ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={() => remove(u)}
                                className="eq-display eq-focus text-[12px] font-semibold rounded-lg px-2.5 py-1 text-white cursor-pointer"
                                style={{ background: C.critical }}
                              >
                                Confirm Remove
                              </button>
                              <button
                                onClick={() => setConfirmRemove(null)}
                                className="eq-display eq-focus text-[12px] font-semibold rounded-lg px-2.5 py-1 cursor-pointer"
                                style={{ color: C.textSoft }}
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={() => toggleStatus(u)}
                                className="eq-display eq-focus inline-flex items-center gap-1.5 text-[12px] font-semibold rounded-lg px-2.5 py-1.5 cursor-pointer"
                                style={{
                                  background:
                                    u.status === "Active"
                                      ? "rgba(192,120,32,0.12)"
                                      : "rgba(42,122,66,0.12)",
                                  color: u.status === "Active" ? C.unstable : C.stable,
                                }}
                              >
                                {u.status === "Active" ? <ToggleRight size={14} /> : <ToggleLeft size={14} />}
                                {u.status === "Active" ? "Deactivate" : "Activate"}
                              </button>
                              <button
                                onClick={() => setConfirmRemove(u.email)}
                                title="Remove account"
                                aria-label={`Remove ${u.name}`}
                                className="eq-focus flex h-7 w-7 items-center justify-center rounded-lg cursor-pointer"
                                style={{ background: "rgba(184,48,48,0.09)", color: C.critical }}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </div>
          </SectionCard>
        ) : (
          <SectionCard
            title={`${audit.length} Audit Events`}
            eyebrow="Immutable Action Log · Record Edits and Security Events"
            noPad
          >
            {/* Mobile Audit log cards */}
            <div className="md:hidden">
              {audit.length === 0 ? (
                <div className="py-12 text-center eq-display text-[13px]" style={{ color: C.textFaint }}>
                  No audit events recorded yet.
                </div>
              ) : (
                audit.slice(0, 100).map((a, idx) => (
                  <div
                    key={a.id}
                    className="p-4 space-y-1.5"
                    style={{ borderBottom: idx < Math.min(audit.length, 100) - 1 ? `1px solid ${C.line}` : "none" }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone="neutral">{a.action}</Badge>
                      <span className="eq-data text-[11px]" style={{ color: C.textFaint }}>{fmtStamp(a.at)}</span>
                    </div>
                    <div className="eq-display text-[13px] font-semibold" style={{ color: C.text }}>{a.actor}</div>
                    <div className="eq-display text-[12.5px] leading-snug" style={{ color: C.textSoft }}>{a.detail}</div>
                  </div>
                ))
              )}
            </div>

            <div className="hidden md:block">
            <div className="overflow-x-auto eq-scroll">
              <table className="w-full">
                <thead>
                  <tr style={{ background: headerBg, borderBottom: `1px solid ${C.line}` }}>
                    {["When", "Actor", "Action", "Detail"].map((h) => (
                      <th
                        key={h}
                        className="eq-data py-3.5 px-4 text-left text-[10.5px] uppercase tracking-wider font-semibold"
                        style={{ color: C.textFaint }}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {audit.slice(0, 100).map((a) => (
                    <tr key={a.id} style={{ borderBottom: `1px solid ${C.line}` }}>
                      <td className="py-3 px-4 eq-data text-[12px] whitespace-nowrap" style={{ color: C.textFaint }}>
                        {fmtStamp(a.at)}
                      </td>
                      <td className="py-3 px-4 eq-display text-[13px] font-semibold" style={{ color: C.text }}>
                        {a.actor}
                      </td>
                      <td className="py-3 px-4">
                        <Badge tone="neutral">{a.action}</Badge>
                      </td>
                      <td className="py-3 px-4 eq-display text-[13px]" style={{ color: C.textSoft }}>
                        {a.detail}
                      </td>
                    </tr>
                  ))}
                  {audit.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-12 text-center eq-display text-[13px]" style={{ color: C.textFaint }}>
                        No audit events recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            </div>
          </SectionCard>
        )}
      </div>
    </div>
  );
}
