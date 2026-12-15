/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ThemeCtx } from "./components/ThemeContext";
import { useToast } from "./components/Primitives";
import { Shell } from "./components/Shell";
import { LoginScreen } from "./components/LoginScreen";
import { Dashboard } from "./components/Dashboard";
import { EpcrForm } from "./components/EpcrForm";
import { RecordDetail } from "./components/RecordDetail";
import { RecordsScreen } from "./components/RecordsScreen";
import { SearchScreen } from "./components/SearchScreen";
import { ReportsScreen } from "./components/ReportsScreen";
import { UsersScreen } from "./components/UsersScreen";
import { EpcrRecord, UserAccount, AuditEvent } from "./types/epcr";
import {
  INITIAL_USERS,
  SESSION_TIMEOUT_MS,
} from "./constants/cdrrmo";
import {
  buildSeedRecords,
  uid,
  diffEpcr,
  isoDaysAgo,
} from "./utils/epcr";
import {
  buildWsUrl,
  LiveEvent,
  mergeAuditEvent,
  mergeRecordEvent,
  mergeUserEvent,
} from "./utils/realtime";
import {
  CLIENT_ID,
  fetchRecords,
  saveRecord as apiSaveRecord,
  archiveRecord as apiArchiveRecord,
  fetchUsers,
  saveUser as apiSaveUser,
  updateUser as apiUpdateUser,
  removeUser as apiRemoveUser,
  fetchAudit,
} from "./api/client";

const STORE_KEY = "cdrrmo.epcr.store.v3";
const SESSION_KEY = "cdrrmo.epcr.session.v3";
const DARK_KEY = "cdrrmo.epcr.dark.v1";

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DARK_KEY) === "1";
    } catch {
      return false;
    }
  });

  // Initial local state as fallback
  const [records, setRecords] = useState<EpcrRecord[]>(() => {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.records) return parsed.records;
      }
    } catch {
      // fallback
    }
    return buildSeedRecords();
  });

  const [users, setUsers] = useState<UserAccount[]>(() => {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.users) return parsed.users;
      }
    } catch {
      // fallback
    }
    return INITIAL_USERS;
  });

  const [audit, setAudit] = useState<AuditEvent[]>([]);

  const [sessionEmail, setSessionEmail] = useState<string>(() => {
    try {
      const s = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
      if (s && Date.now() - s.lastActive < SESSION_TIMEOUT_MS) {
        return s.email;
      }
    } catch {
      // no session
    }
    return "";
  });

  const [notice, setNotice] = useState("");
  const [screen, setScreen] = useState("dashboard");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const themeValue = useMemo(() => ({ isDark, toggle: () => setIsDark((d) => !d) }), [isDark]);
  const { show: toast, ToastContainer } = useToast();

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
    try {
      localStorage.setItem(DARK_KEY, isDark ? "1" : "0");
    } catch {
      // storage unavailable
    }
  }, [isDark]);

  const me = users.find((u) => u.email === sessionEmail && u.status === "Active") ?? null;
  const meRef = useRef<UserAccount | null>(me);
  meRef.current = me;
  const toastRef = useRef(toast);
  toastRef.current = toast;

  // Sync from backend server on mount & live WebSocket push across devices
  useEffect(() => {
    let mounted = true;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | undefined;
    let attempt = 0;
    let hasConnectedBefore = false;

    async function loadData() {
      try {
        const [serverRecs, serverUsers, serverAudit] = await Promise.all([
          fetchRecords().catch(() => null),
          fetchUsers().catch(() => null),
          fetchAudit().catch(() => null),
        ]);

        if (mounted) {
          if (serverRecs && serverRecs.length > 0) setRecords(serverRecs);
          if (serverUsers && serverUsers.length > 0) setUsers(serverUsers);
          if (serverAudit && serverAudit.length > 0) setAudit(serverAudit);
        }
      } catch (err) {
        console.warn("Could not sync with backend on initial load:", err);
      }
    }

    function connectWs() {
      if (!mounted) return;
      try {
        ws = new WebSocket(buildWsUrl(window.location));
      } catch {
        return;
      }

      ws.onopen = () => {
        attempt = 0;
        if (hasConnectedBefore) {
          loadData();
        }
        hasConnectedBefore = true;
      };

      ws.onmessage = (ev) => {
        if (!mounted) return;
        try {
          const msg = JSON.parse(ev.data) as LiveEvent;
          if (msg.type === "record:upserted") {
            setRecords((prev) => mergeRecordEvent(prev, msg.record));
            const currentMe = meRef.current;
            if (
              msg.originClientId !== CLIENT_ID &&
              currentMe &&
              (currentMe.role === "Administrator" || msg.record.ownerEmail === currentMe.email)
            ) {
              toastRef.current(
                `${msg.record.id} (${msg.record.status}) updated by ${msg.record.lastEditedBy || msg.record.ownerName}`,
                "info"
              );
            }
          } else if (msg.type === "user:upserted") {
            setUsers((prev) => mergeUserEvent(prev, msg.user));
          } else if (msg.type === "audit:created") {
            setAudit((prev) => mergeAuditEvent(prev, msg.event));
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (!mounted) return;
        const delay = Math.min(10000, 1000 * 2 ** attempt);
        attempt += 1;
        reconnectTimer = window.setTimeout(connectWs, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    }

    loadData();
    connectWs();

    return () => {
      mounted = false;
      if (reconnectTimer !== undefined) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  // Persist locally for offline reliability
  useEffect(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ records, users, audit }));
    } catch {
      // storage quota
    }
  }, [records, users, audit]);

  const logEvent = (action: string, detail: string, actor = me?.name ?? "System") => {
    const event: AuditEvent = { id: uid(), at: new Date().toISOString(), actor, action, detail };
    setAudit((prev) => [event, ...prev].slice(0, 300));
  };

  const logout = (reason = "") => {
    if (me) logEvent("Sign out", reason || "User signed out", me.name);
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
    setNotice(reason);
    setSessionEmail("");
    setScreen("dashboard");
    setSelectedId(null);
  };

  // Inactivity timeout watcher (15 minutes per PRD 7.1)
  useEffect(() => {
    if (!me) return;

    const touch = () => {
      try {
        localStorage.setItem(SESSION_KEY, JSON.stringify({ email: me.email, lastActive: Date.now() }));
      } catch {
        // ignore
      }
    };
    touch();

    let lastTouch = Date.now();
    const onActivity = () => {
      if (Date.now() - lastTouch > 5000) {
        lastTouch = Date.now();
        touch();
      }
    };

    const evs = ["mousedown", "keydown", "touchstart"];
    evs.forEach((e) => window.addEventListener(e, onActivity));

    const timer = setInterval(() => {
      try {
        const s = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
        if (!s || Date.now() - s.lastActive > SESSION_TIMEOUT_MS) {
          logout("You were automatically signed out after 15 minutes of inactivity.");
        }
      } catch {
        // ignore
      }
    }, 15000);

    return () => {
      evs.forEach((e) => window.removeEventListener(e, onActivity));
      clearInterval(timer);
    };
  }, [me?.email]);

  const board30 = useMemo(() => {
    const cutoff = isoDaysAgo(30);
    const live = records.filter((r) => r.status !== "Draft" && r.date >= cutoff);
    const c = (k: string) => live.filter((r) => r.category === k).length;
    return {
      crash: c("Road Crash"),
      fire: c("Fire Incident"),
      medical: c("Medical Assistance"),
    };
  }, [records]);

  const handleLogin = (a: UserAccount) => {
    setUsers((us) =>
      us.map((u) =>
        u.email === a.email
          ? {
              ...u,
              last: "Today, " + new Date().toLocaleTimeString("en-PH", { hour: "2-digit", minute: "2-digit" }),
            }
          : u
      )
    );
    logEvent("Sign in", `Role: ${a.role}`, a.name);
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify({ email: a.email, lastActive: Date.now() }));
    } catch {
      // ignore
    }
    setNotice("");
    setSessionEmail(a.email);
    setScreen("dashboard");
  };

  const nextControlNo = records.reduce((m, r) => Math.max(m, r.controlNo), 1280) + 1;

  // RBAC scope per PRD Section 5 & 7.3:
  // Administrators can view all records; Users view their filed records
  const visibleRecords = useMemo(() => {
    if (!me) return [];
    if (me.role === "Administrator") return records;
    return records.filter((r) => r.ownerEmail === me.email);
  }, [records, me]);

  const selectedRecord = records.find((r) => r.id === selectedId) ?? null;

  const [recordsFilters, setRecordsFilters] = useState<{
    category?: string;
    status?: string;
    severity?: string;
    search?: string;
  }>({});

  const navigateToRecords = (filters: {
    category?: string;
    status?: string;
    severity?: string;
    search?: string;
  } = {}) => {
    setRecordsFilters(filters);
    setSelectedId(null);
    setScreen("records");
  };

  const [searchFilters, setSearchFilters] = useState<{ category?: string }>({});

  const navigateToSearch = (filters: { category?: string } = {}) => {
    setSearchFilters(filters);
    setSelectedId(null);
    setScreen("search");
  };

  const go = (s: string) => {
    if (s === "epcr") setSelectedId(null);
    if (s === "records") setRecordsFilters({});
    if (s === "search") setSearchFilters({});
    setScreen(s);
  };

  const openRecord = (r: EpcrRecord) => {
    setSelectedId(r.id);
    setScreen("detail");
  };

  const editRecord = (r: EpcrRecord) => {
    setSelectedId(r.id);
    setScreen("edit");
  };

  const setArchived = async (r: EpcrRecord, archived: boolean) => {
    if (!me) return;
    const now = new Date().toISOString();
    const entry = {
      id: uid(),
      at: now,
      by: me.name,
      action: archived ? "Archived" : "Restored",
      changes: [{ field: "Status", from: archived ? r.status : "Archived", to: archived ? "Archived" : "Submitted" }],
    };

    const updated = {
      ...r,
      status: (archived ? "Archived" : "Submitted") as EpcrRecord["status"],
      lastEditedAt: now,
      lastEditedBy: me.name,
      history: [...r.history, entry],
    };

    setRecords((prev) => prev.map((x) => (x.id === r.id ? updated : x)));
    logEvent(archived ? "Record archived" : "Record restored", r.id);
    toast(
      `${r.id} ${archived ? "archived. It remains retrievable as read-only." : "restored successfully."}`,
      archived ? "info" : "success"
    );

    // Call server API
    apiArchiveRecord(r.id, archived, me.name).catch((e) =>
      console.warn("Backend archive error:", e)
    );
  };

  const handleSave = async (form: EpcrRecord, mode: "draft" | "submit" | "edit") => {
    if (!me) return;
    const now = new Date().toISOString();
    const existing = records.find((r) => r.id === form.id);
    let next: EpcrRecord = { ...form, lastEditedAt: now, lastEditedBy: me.name };

    if (!existing) {
      const controlNo = nextControlNo;
      next = {
        ...next,
        controlNo,
        id: `SP-${new Date().getFullYear()}-${controlNo}`,
        createdAt: now,
        ownerEmail: me.email,
        ownerName: me.name,
      };
    }

    next.status =
      mode === "submit" ? "Submitted" : mode === "edit" ? existing?.status ?? "Submitted" : "Draft";

    const changes = existing ? diffEpcr(existing, next) : [];
    if (existing && mode !== "submit" && changes.length === 0) {
      toast("No changes detected.", "info");
      if (mode === "edit") {
        setSelectedId(existing.id);
        setScreen("detail");
      }
      return;
    }

    const action = !existing
      ? mode === "submit"
        ? "Created & submitted"
        : "Created (draft)"
      : mode === "submit"
      ? "Submitted"
      : mode === "edit"
      ? "Edited"
      : "Draft saved";

    next.history = [
      ...(existing?.history ?? []),
      { id: uid(), at: now, by: me.name, action, changes },
    ];

    setRecords((prev) => (existing ? prev.map((r) => (r.id === next.id ? next : r)) : [next, ...prev]));
    logEvent(
      `Record ${action.toLowerCase()}`,
      `${next.id}${changes.length ? ` (${changes.length} field(s) updated)` : ""}`
    );

    // Sync to backend
    apiSaveRecord(next).catch((e) => console.warn("Backend record save warning:", e));

    if (mode === "draft") {
      toast(`Draft ${next.id} saved.`, "success");
      setSelectedId(next.id);
      return;
    }

    toast(
      mode === "submit"
        ? `EPCR ${next.id} submitted successfully to registry.`
        : `Changes to ${next.id} saved with full history audit trail.`
    );
    setSelectedId(next.id);
    setScreen("detail");
  };

  const handleAutoSave = (form: EpcrRecord) => {
    if (!me) return;
    const now = new Date().toISOString();
    setRecords((prev) => {
      const existing = prev.find((r) => r.id === form.id);
      const next: EpcrRecord = existing
        ? { ...form, status: "Draft", lastEditedAt: now, lastEditedBy: me.name }
        : {
            ...form,
            status: "Draft",
            createdAt: now,
            lastEditedAt: now,
            lastEditedBy: me.name,
            ownerEmail: me.email,
            ownerName: me.name,
            history: [
              ...(form.history ?? []),
              { id: uid(), at: now, by: me.name, action: "Auto-saved (draft)", changes: [] },
            ],
          };
      apiSaveRecord(next).catch((e) => console.warn("Auto-save warning:", e));
      return existing ? prev.map((r) => (r.id === next.id ? next : r)) : [next, ...prev];
    });
  };

  const listActions = {
    user: me!,
    openRecord,
    editRecord,
    setArchived,
  };

  const active = me && screen === "users" && me.role !== "Administrator" ? "dashboard" : screen;

  return (
    <ThemeCtx.Provider value={themeValue}>
      {!me ? (
        <LoginScreen onLogin={handleLogin} users={users} board={board30} notice={notice} />
      ) : (
        <>
          <Shell
            screen={active === "edit" ? "records" : active}
            setScreen={go}
            user={me}
            onLogout={() => logout("You have signed out.")}
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={active + (selectedId && (active === "detail" || active === "edit") ? `-${selectedId}` : "")}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="w-full"
              >
                {active === "dashboard" && (
                  <Dashboard
                    setScreen={go}
                    openRecord={openRecord}
                    editRecord={editRecord}
                    records={visibleRecords}
                    allRecords={records}
                    user={me}
                    nextControlNo={nextControlNo}
                    onNavigateToRecords={navigateToRecords}
                  />
                )}

                {active === "epcr" && (
                  <EpcrForm
                    key="new"
                    initial={selectedRecord && screen === "epcr" ? selectedRecord : null}
                    user={me}
                    nextControlNo={nextControlNo}
                    onSave={handleSave}
                    onAutoSave={handleAutoSave}
                    onCancel={() => go("records")}
                    toast={toast}
                  />
                )}

                {active === "edit" && selectedRecord && (
                  <EpcrForm
                    key={`edit-${selectedRecord.id}`}
                    initial={selectedRecord}
                    user={me}
                    nextControlNo={nextControlNo}
                    onSave={handleSave}
                    onAutoSave={handleAutoSave}
                    onCancel={() => setScreen("detail")}
                    toast={toast}
                  />
                )}

                {active === "records" && (
                  <RecordsScreen
                    records={visibleRecords}
                    onNew={() => go("epcr")}
                    initialFilters={recordsFilters}
                    onClearInitialFilters={() => setRecordsFilters({})}
                    {...listActions}
                  />
                )}

                {active === "search" && (
                  <SearchScreen
                    records={visibleRecords}
                    onNew={() => go("epcr")}
                    initialFilters={searchFilters}
                    {...listActions}
                  />
                )}

                {active === "reports" && (
                  <ReportsScreen
                    records={visibleRecords}
                    toast={toast}
                    user={me}
                    onFilterCategory={(category) => navigateToSearch({ category })}
                    onNavigateToRecords={navigateToRecords}
                  />
                )}

                {active === "users" && (
                  <UsersScreen
                    users={users}
                    setUsers={setUsers}
                    audit={audit}
                    logEvent={logEvent}
                    me={me}
                    toast={toast}
                    saveUserApi={apiSaveUser}
                    updateUserApi={apiUpdateUser}
                    removeUserApi={apiRemoveUser}
                  />
                )}

                {active === "detail" && selectedRecord && (
                  <RecordDetail
                    record={selectedRecord}
                    user={me}
                    onBack={() => setScreen("records")}
                    onEdit={() => editRecord(selectedRecord)}
                    onArchive={(a) => setArchived(selectedRecord, a)}
                    toast={toast}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </Shell>
          <ToastContainer />
        </>
      )}
    </ThemeCtx.Provider>
  );
}
