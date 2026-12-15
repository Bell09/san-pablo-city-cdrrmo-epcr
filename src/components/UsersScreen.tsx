/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from "react";
import { Plus, X, ToggleRight, ToggleLeft, Trash2, Search, Pencil, ChevronRight, Mail, Shield, Clock } from "lucide-react";
import { useColors } from "./ThemeContext";
import { UserAccount, AuditEvent } from "../types/epcr";
import { initials, fmtStamp } from "../utils/epcr";
import { TopBar } from "./Shell";
import {
  Segmented,
  PrimaryButton,
  GhostButton,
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
  logEvent,
  me,
  toast,
  saveUserApi,
  updateUserApi,
  removeUserApi,
}: {
  users: UserAccount[];
  setUsers: React.Dispatch<React.SetStateAction<UserAccount[]>>;
  audit: AuditEvent[];
  logEvent: (action: string, detail: string) => void;
  me: UserAccount;
  toast: (msg: string, t?: "success" | "warn" | "info") => void;
  saveUserApi: (user: { name: string; email: string; role: string; actor: string }) => Promise<UserAccount>;
  updateUserApi: (email: string, patch: Partial<UserAccount> & { actor: string }) => Promise<UserAccount>;
  removeUserApi: (email: string, actor: string) => Promise<void>;
}) {
  const { C, G, isDark } = useColors();
  const [tab, setTab] = useState<"Accounts" | "Audit log">("Accounts");
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState<"User" | "Administrator">("User");
  const [newEmail, setNewEmail] = useState("");
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"All" | "User" | "Administrator">("All");
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editRole, setEditRole] = useState<"User" | "Administrator">("User");
  const [detailUser, setDetailUser] = useState<UserAccount | null>(null);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "All" && u.role !== roleFilter) return false;
      if (!q) return true;
      return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
    });
  }, [users, searchQuery, roleFilter]);

  const headerBg = isDark ? "rgba(255,255,255,0.03)" : "#f6f8f2";
  const rowHover = isDark ? "rgba(255,255,255,0.04)" : "#f6f8f2";

  const toggleStatus = async (u: UserAccount) => {
    const next = u.status === "Active" ? "Inactive" : "Active";
    try {
      await updateUserApi(u.email, { status: next, actor: me.name });
      setUsers((prev) => prev.map((x) => (x.email === u.email ? { ...x, status: next } : x)));
      logEvent(next === "Active" ? "Account activated" : "Account deactivated", u.name);
      toast(`${u.name} set to ${next}.`, next === "Active" ? "success" : "warn");
    } catch {
      toast("Failed to update status on server.", "warn");
    }
  };

  const changeRole = async (u: UserAccount, role: "User" | "Administrator") => {
    try {
      await updateUserApi(u.email, { role, actor: me.name });
      setUsers((prev) => prev.map((x) => (x.email === u.email ? { ...x, role } : x)));
      logEvent("Role changed", `${u.name}: ${u.role} → ${role}`);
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
      logEvent("Account removed", `${u.name} (soft delete — records stay attributable)`);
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
      logEvent("Account created", `${newName.trim()} (${newRole})`);
      toast(`${newName.trim()} added. Temporary password: Welcome@2026`);
      setNewName("");
      setNewEmail("");
      setNewRole("User");
      setShowAdd(false);
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : "Failed to create user.", "warn");
    }
  };

  const startEdit = (u: UserAccount) => {
    setShowAdd(false);
    setEditingUser(u);
    setEditName(u.name);
    setEditEmail(u.email);
    setEditRole(u.role);
  };

  const saveEditUser = async () => {
    if (!editingUser) return;
    const trimmedName = editName.trim();
    const trimmedEmail = editEmail.trim();
    if (!trimmedName || !trimmedEmail) {
      toast("Full name and email are required.", "warn");
      return;
    }
    if (
      trimmedEmail.toLowerCase() !== editingUser.email.toLowerCase() &&
      users.some((u) => u.email.toLowerCase() === trimmedEmail.toLowerCase())
    ) {
      toast("Another account already uses that email.", "warn");
      return;
    }
    try {
      const updated = await updateUserApi(editingUser.email, {
        name: trimmedName,
        email: trimmedEmail,
        role: editRole,
        actor: me.name,
      });
      setUsers((prev) => prev.map((x) => (x.email === editingUser.email ? { ...x, ...updated } : x)));
      if (detailUser?.email === editingUser.email) {
        setDetailUser({ ...detailUser, ...updated });
      }
      logEvent("Account updated", `${trimmedName} (${trimmedEmail}, ${editRole})`);
      toast(`${trimmedName} updated successfully.`, "success");
      setEditingUser(null);
    } catch {
      toast("Failed to update user account.", "warn");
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
              activeTextColor="#fff"
            />
            {tab === "Accounts" && (
              <PrimaryButton icon={showAdd ? X : Plus} onClick={() => setShowAdd(!showAdd)}>
                {showAdd ? "Cancel" : "Add User"}
              </PrimaryButton>
            )}
          </>
        }
      />

      {tab === "Accounts" && showAdd && (
        <div className="px-4 sm:px-6 lg:px-8 pt-5 sm:pt-6">
          <SectionCard title="Register New CDRRMO User" eyebrow="Create Responder or Admin Account">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 sm:gap-5 items-end">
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
              <PrimaryButton onClick={addUser} disabled={!newName.trim() || !newEmail.trim()} style={{ justifyContent: "center" }}>
                Save User
              </PrimaryButton>
            </div>
          </SectionCard>
        </div>
      )}

      {tab === "Accounts" && editingUser && (
        <div className="px-4 sm:px-6 lg:px-8 pt-5 sm:pt-6">
          <SectionCard
            title={`Edit User · ${editingUser.name}`}
            eyebrow="Update Account Information"
            action={
              <GhostButton icon={X} onClick={() => setEditingUser(null)}>
                Cancel
              </GhostButton>
            }
          >
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 sm:gap-5 items-end">
              <Field label="Full Name">
                <TextInput
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Full name"
                />
              </Field>
              <Field label="Official Agency Email">
                <TextInput
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  placeholder="Email address"
                />
              </Field>
              <Field label="Assigned Role">
                <SelectInput
                  value={editRole}
                  disabled={editingUser.email === me.email}
                  onChange={(e) => setEditRole(e.target.value as "User" | "Administrator")}
                >
                  <option value="User">User (Responder)</option>
                  <option value="Administrator">Administrator</option>
                </SelectInput>
              </Field>
              <PrimaryButton
                onClick={saveEditUser}
                disabled={!editName.trim() || !editEmail.trim()}
                style={{ justifyContent: "center" }}
              >
                Save Changes
              </PrimaryButton>
            </div>
          </SectionCard>
        </div>
      )}

      <div className="p-4 sm:p-6 lg:p-8 eq-enter">
        {tab === "Accounts" ? (
          <SectionCard
            title={`${users.filter((u) => u.status !== "Removed").length} Active Accounts`}
            eyebrow="Role-Based Access Control (RBAC)"
            action={
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative min-w-[200px] sm:min-w-[230px]">
                  <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: C.textFaint }} />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search name or email..."
                    aria-label="Search user accounts"
                    className="eq-display eq-input w-full pl-8 pr-7 py-1.5 text-[12.5px]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                      style={{ color: C.textFaint }}
                      aria-label="Clear user search"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
                <div className="w-40">
                  <SelectInput
                    aria-label="Filter by role"
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value as "All" | "User" | "Administrator")}
                  >
                    <option value="All">All Roles</option>
                    <option value="User">User</option>
                    <option value="Administrator">Administrator</option>
                  </SelectInput>
                </div>
              </div>
            }
            noPad
          >
            {/* Mobile Accounts card list */}
            <div className="md:hidden">
              {filteredUsers.map((u, idx) => {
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
                              type="button"
                              onClick={() => startEdit(u)}
                              title={`Edit ${u.name}`}
                              aria-label={`Edit ${u.name}`}
                              className="eq-focus flex h-[38px] w-[38px] items-center justify-center rounded-xl cursor-pointer"
                              style={{ background: G.brandSoft, color: isDark ? C.brandBright : C.brand }}
                            >
                              <Pencil size={14} />
                            </button>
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
                            <button
                              type="button"
                              onClick={() => setDetailUser(u)}
                              title={`View details for ${u.name}`}
                              aria-label={`View details for ${u.name}`}
                              className="eq-focus flex h-[38px] w-[38px] items-center justify-center rounded-xl cursor-pointer"
                              style={{ background: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)", color: C.textSoft }}
                            >
                              <ChevronRight size={15} />
                            </button>
                          </div>
                        )
                      )}
                      {(removed || self) && (
                        <button
                          type="button"
                          onClick={() => setDetailUser(u)}
                          title={`View details for ${u.name}`}
                          aria-label={`View details for ${u.name}`}
                          className="eq-focus ml-auto flex h-[38px] w-[38px] items-center justify-center rounded-xl cursor-pointer"
                          style={{ background: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)", color: C.textSoft }}
                        >
                          <ChevronRight size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              {filteredUsers.length === 0 && (
                <div className="py-10 text-center eq-display text-[13px]" style={{ color: C.textFaint }}>
                  No matching user accounts found.
                </div>
              )}
            </div>

            <div className="hidden md:block overflow-x-auto eq-scroll">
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
                  {filteredUsers.map((u) => {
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
                                background: u.status === "Active" ? G.brand : isDark ? "rgba(255,255,255,0.12)" : "#c0c8b0",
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
                              style={{
                                background: G.brandSoft,
                                color: isDark ? (u.role === "Administrator" ? "#c084fc" : C.brandBright) : (ROLE_COLORS[u.role] || C.textSoft),
                              }}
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
                          <div className="flex items-center gap-1.5">
                            {removed ? (
                              <span className="eq-display text-[12px] mr-1" style={{ color: C.textFaint }}>
                                Disabled
                              </span>
                            ) : self ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => startEdit(u)}
                                  title="Edit profile"
                                  aria-label={`Edit ${u.name}`}
                                  className="eq-focus inline-flex items-center gap-1 text-[12px] font-semibold rounded-lg px-2.5 py-1.5 cursor-pointer"
                                  style={{ background: G.brandSoft, color: isDark ? C.brandBright : C.brand }}
                                >
                                  <Pencil size={12} /> Edit
                                </button>
                              </>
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
                              <>
                                <button
                                  type="button"
                                  onClick={() => startEdit(u)}
                                  title={`Edit ${u.name}`}
                                  aria-label={`Edit ${u.name}`}
                                  className="eq-focus inline-flex items-center gap-1 text-[12px] font-semibold rounded-lg px-2.5 py-1.5 cursor-pointer"
                                  style={{ background: G.brandSoft, color: isDark ? C.brandBright : C.brand }}
                                >
                                  <Pencil size={12} /> Edit
                                </button>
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
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => setDetailUser(u)}
                              title={`View details for ${u.name}`}
                              aria-label={`View details for ${u.name}`}
                              className="eq-focus flex h-7 w-7 items-center justify-center rounded-lg cursor-pointer ml-auto"
                              style={{ background: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)", color: C.textSoft }}
                            >
                              <ChevronRight size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredUsers.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center eq-display text-[13px]" style={{ color: C.textFaint }}>
                        No matching user accounts found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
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
              {audit.slice(0, 100).map((a, idx) => (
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
              ))}
              {audit.length === 0 && (
                <div className="py-12 text-center eq-display text-[13px]" style={{ color: C.textFaint }}>
                  No audit events recorded yet.
                </div>
              )}
            </div>

            <div className="hidden md:block overflow-x-auto eq-scroll">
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
          </SectionCard>
        )}
      </div>

      {detailUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          onClick={() => setDetailUser(null)}
          role="dialog"
          aria-modal="true"
          aria-label="User Details"
        >
          <div
            className="eq-card w-full max-w-md p-6 space-y-5 shadow-2xl"
            style={{ background: G.panel, borderColor: C.lineStrong }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <div
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-[14px] font-bold text-white shadow-sm"
                  style={{ background: detailUser.status === "Active" ? G.brand : isDark ? "rgba(255,255,255,0.14)" : "#9ca3af" }}
                >
                  {initials(detailUser.name)}
                </div>
                <div className="min-w-0">
                  <h3 className="eq-display text-[16px] font-bold truncate" style={{ color: C.text }}>
                    {detailUser.name}
                  </h3>
                  <div className="flex items-center gap-2 mt-1">
                    <Badge tone={detailUser.status === "Active" ? "stable" : detailUser.status === "Removed" ? "critical" : "neutral"}>
                      {detailUser.status}
                    </Badge>
                    <span className="eq-display text-[12px] font-semibold" style={{ color: C.textSoft }}>
                      {detailUser.role}
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailUser(null)}
                aria-label="Close user details"
                className="eq-focus flex h-8 w-8 items-center justify-center rounded-lg cursor-pointer"
                style={{ color: C.textFaint }}
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2.5 rounded-xl border p-4" style={{ borderColor: C.line, background: isDark ? "rgba(255,255,255,0.025)" : "#fafbf7" }}>
              <div className="flex items-center gap-2.5 text-[13px]">
                <Mail size={14} style={{ color: C.textFaint }} />
                <span className="eq-data break-all" style={{ color: C.text }}>{detailUser.email}</span>
              </div>
              <div className="flex items-center gap-2.5 text-[13px]">
                <Shield size={14} style={{ color: C.textFaint }} />
                <span className="eq-display" style={{ color: C.textSoft }}>Role: {detailUser.role}</span>
              </div>
              <div className="flex items-center gap-2.5 text-[13px]">
                <Clock size={14} style={{ color: C.textFaint }} />
                <span className="eq-data" style={{ color: C.textSoft }}>Last active: {detailUser.last}</span>
              </div>
            </div>

            <div>
              <p className="eq-data text-[10.5px] uppercase tracking-wider font-semibold mb-2" style={{ color: C.textFaint }}>
                Recent Account Activity
              </p>
              <div className="space-y-2 max-h-40 overflow-y-auto eq-scroll">
                {audit
                  .filter((a) => a.actor === detailUser.name || a.detail.includes(detailUser.name))
                  .slice(0, 5)
                  .map((a) => (
                    <div key={a.id} className="rounded-lg border px-3 py-2 text-[12px]" style={{ borderColor: C.line }}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold" style={{ color: C.text }}>{a.action}</span>
                        <span className="eq-data text-[10.5px]" style={{ color: C.textFaint }}>{fmtStamp(a.at)}</span>
                      </div>
                      <div className="mt-0.5 truncate" style={{ color: C.textSoft }}>{a.detail}</div>
                    </div>
                  ))}
                {audit.filter((a) => a.actor === detailUser.name || a.detail.includes(detailUser.name)).length === 0 && (
                  <p className="eq-display text-[12.5px] py-2" style={{ color: C.textFaint }}>
                    No recent activity logged for this account.
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              {detailUser.status !== "Removed" && (
                <GhostButton
                  icon={Pencil}
                  onClick={() => {
                    const target = detailUser;
                    setDetailUser(null);
                    startEdit(target);
                  }}
                >
                  Edit User
                </GhostButton>
              )}
              <PrimaryButton onClick={() => setDetailUser(null)}>Close</PrimaryButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
