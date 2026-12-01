/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ThemeCtx } from "./components/ThemeContext";
import { useToast } from "./components/Primitives";
import { Shell } from "./components/Shell";
import { LoginScreen } from "./components/LoginScreen";
import { ChangePasswordScreen } from "./components/ChangePasswordScreen";
import { ConfirmDeleteDialog } from "./components/ConfirmDeleteDialog";
import { Dashboard } from "./components/Dashboard";
import { EpcrForm } from "./components/EpcrForm";
import { RecordDetail } from "./components/RecordDetail";
import { RecordsScreen } from "./components/RecordsScreen";
import { SearchScreen } from "./components/SearchScreen";
import { ReportsScreen } from "./components/ReportsScreen";
import { UsersScreen } from "./components/UsersScreen";
import { EpcrRecord, UserAccount, AuditEvent } from "./types/epcr";
import { SESSION_TIMEOUT_MS } from "./constants/cdrrmo";
import { uid, diffEpcr } from "./utils/epcr";
import { supabase } from "./lib/supabase";
import { subscribeToEpcrRealtime } from "./services/realtimeService";
import {
  fetchRecords,
  fetchNextControlNo,
  createRecord,
  updateRecord,
  setRecordStatus,
  deleteRecord,
  fetchMyProfile,
  fetchUsers,
  fetchAudit,
  saveUser as apiSaveUser,
  updateUser as apiUpdateUser,
  removeUser as apiRemoveUser,
  signOut,
} from "./api/client";

// Only a timestamp lives in localStorage (for the 15-minute inactivity rule).
// The session itself is a Supabase Auth session; credentials are never stored by the app.
const ACTIVITY_KEY = "cdrrmo.epcr.lastActive";

export default function App() {
  const [isDark, setIsDark] = useState(false);

  const [me, setMe] = useState<UserAccount | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [recovery, setRecovery] = useState(false);

  const [records, setRecords] = useState<EpcrRecord[]>([]);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [audit, setAudit] = useState<AuditEvent[]>([]);
  const [loadError, setLoadError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  const [notice, setNotice] = useState("");
  const [screen, setScreen] = useState("dashboard");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const savingRef = useRef(false);
  const [pendingDelete, setPendingDelete] = useState<EpcrRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const themeValue = useMemo(() => ({ isDark, toggle: () => setIsDark((d) => !d) }), [isDark]);
  const { show: toast, ToastContainer } = useToast();
  const toastRef = useRef(toast);

  useEffect(() => {
    toastRef.current = toast;
  }, [toast]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
  }, [isDark]);

  const resetSessionState = useCallback(() => {
    setMe(null);
    setRecords([]);
    setUsers([]);
    setAudit([]);
    setLoadError("");
    setRecovery(false);
    setScreen("dashboard");
    setSelectedId(null);
    try {
      localStorage.removeItem(ACTIVITY_KEY);
    } catch {
      // ignore
    }
  }, []);

  // Restore an existing Supabase session on load, and react to auth events.
  useEffect(() => {
    let alive = true;

    const loadProfile = async () => {
      try {
        const profile = await fetchMyProfile();
        if (!alive) return;
        if (profile && profile.status === "Active") {
          setMe(profile);
        } else {
          if (profile) await signOut();
          setMe(null);
        }
      } catch {
        if (alive) setMe(null);
      } finally {
        if (alive) setAuthReady(true);
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      if (data.session) void loadProfile();
      else if (alive) setAuthReady(true);
    });

    // Keep this callback synchronous: no Supabase calls inside it.
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      if (event === "SIGNED_OUT") resetSessionState();
    });

    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [resetSessionState]);

  const refreshAudit = useCallback(async () => {
    if (me?.role !== "Administrator") return;
    try {
      setAudit(await fetchAudit());
    } catch {
      // non-critical
    }
  }, [me?.role]);

  // Load data once signed in. Row Level Security decides what each role receives.
  useEffect(() => {
    if (!me) return;
    let alive = true;
    (async () => {
      setLoadError("");
      try {
        const recs = await fetchRecords();
        if (alive) setRecords(recs);
      } catch (e) {
        if (alive) setLoadError(e instanceof Error ? e.message : "Could not load records.");
      }
      if (me.role === "Administrator") {
        const [u, a] = await Promise.all([fetchUsers().catch(() => null), fetchAudit().catch(() => null)]);
        if (!alive) return;
        if (u) setUsers(u);
        if (a) setAudit(a);
      }
    })();
    return () => {
      alive = false;
    };
  }, [me?.id, me?.role, reloadTick]);

  const logout = useCallback(
    async (reason = "") => {
      setNotice(reason);
      await signOut(); // fires SIGNED_OUT -> resetSessionState
      resetSessionState();
    },
    [resetSessionState]
  );

  // Supabase Realtime: use database events as signals, then reload through the
  // existing RLS-protected API instead of trusting patient data in event payloads.
  useEffect(() => {
    if (!me?.id) return;

    return subscribeToEpcrRealtime({
      userId: me.id,
      userName: me.name,
      onChange: ({ tables, hasRemoteChange }) => {
        // Refresh records, admin user lists, audit data, and mounted analytics.
        setReloadTick((tick) => tick + 1);

        // Re-check the current account if a profile changes. A deactivated account
        // must not remain signed in with a stale client-side profile.
        if (tables.includes("profiles")) {
          void fetchMyProfile()
            .then((profile) => {
              if (!profile || profile.status !== "Active") {
                void logout("Your account status changed. Please contact your Administrator.");
              } else {
                setMe(profile);
              }
            })
            .catch(() => {
              // Do not sign out on a temporary network failure.
            });
        }

        if (hasRemoteChange) {
          toastRef.current("Another user made changes. The latest authorized data has been loaded.", "info");
        }
      },
      onReconnected: () => {
        // Realtime does not replay missed events; refetch the database source of truth.
        setReloadTick((tick) => tick + 1);
        toastRef.current("Connection restored. Your data is being synchronized.", "info");
      },
    });
  }, [me?.id, me?.name, logout]);

  // Inactivity timeout watcher (15 minutes per PRD 7.1)
  useEffect(() => {
    if (!me) return;

    const touch = () => {
      try {
        localStorage.setItem(ACTIVITY_KEY, String(Date.now()));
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
      const last = Number(localStorage.getItem(ACTIVITY_KEY) || 0);
      if (!last || Date.now() - last > SESSION_TIMEOUT_MS) {
        void logout("You were automatically signed out after 15 minutes of inactivity.");
      }
    }, 15000);

    return () => {
      evs.forEach((e) => window.removeEventListener(e, onActivity));
      clearInterval(timer);
    };
  }, [me?.id, logout]);

  const handleLogin = (profile: UserAccount) => {
    try {
      localStorage.setItem(ACTIVITY_KEY, String(Date.now()));
    } catch {
      // ignore
    }
    setNotice("");
    setMe(profile);
    setScreen("dashboard");
  };

  // RLS already scopes records: administrators receive everything, responders only their own.
  const visibleRecords = records;

  // Preview of the next control number. Asked of the database (it knows the true sequence value,
  // including records this user cannot see); Postgres still assigns the real number on insert.
  const [nextControlNo, setNextControlNo] = useState<number | null>(null);
  useEffect(() => {
    if (!me || screen !== "dashboard") return;
    let alive = true;
    fetchNextControlNo().then((n) => alive && setNextControlNo(n));
    return () => {
      alive = false;
    };
  }, [me?.id, screen, records.length]);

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
    if (!me || savingRef.current) return;
    savingRef.current = true;
    const now = new Date().toISOString();
    const entry = {
      id: uid(),
      at: now,
      by: me.name,
      action: archived ? "Archived" : "Restored",
      changes: [{ field: "Status", from: archived ? r.status : "Archived", to: archived ? "Archived" : "Submitted" }],
    };
    try {
      const saved = await setRecordStatus(
        { ...r, history: [...r.history, entry] },
        archived ? "Archived" : "Submitted"
      );
      setRecords((prev) => prev.map((x) => (x.id === saved.id ? saved : x)));
      void refreshAudit();
      toast(
        `${r.id} ${archived ? "archived. It remains retrievable as read-only." : "restored successfully."}`,
        archived ? "info" : "success"
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not change the archive status.", "warn");
    } finally {
      savingRef.current = false;
    }
  };

  const confirmDelete = async () => {
    const r = pendingDelete;
    if (!r || !me || me.role !== "Administrator" || deleting) return;
    setDeleting(true);
    try {
      await deleteRecord(r);
      setRecords((prev) => prev.filter((x) => x.id !== r.id));
      if (selectedId === r.id) {
        setSelectedId(null);
        setScreen("records");
      }
      void refreshAudit();
      toast(`${r.id} deleted permanently.`, "info");
      setPendingDelete(null);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not delete the record.", "warn");
    } finally {
      setDeleting(false);
    }
  };

  const handleSave = async (form: EpcrRecord, mode: "draft" | "submit" | "edit") => {
    if (!me || savingRef.current) return;
    const now = new Date().toISOString();
    const existing = records.find((r) => r.id === form.id);

    const next: EpcrRecord = {
      ...form,
      lastEditedAt: now,
      lastEditedBy: me.name,
      status: mode === "submit" ? "Submitted" : existing ? existing.status : "Draft",
    };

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

    next.history = [...(existing?.history ?? []), { id: uid(), at: now, by: me.name, action, changes }];

    savingRef.current = true;
    try {
      // Postgres assigns id, control number, owner and timestamps (see supabase/migrations).
      const saved = existing ? await updateRecord(next) : await createRecord(next);
      setRecords((prev) => (existing ? prev.map((r) => (r.id === saved.id ? saved : r)) : [saved, ...prev]));
      setSelectedId(saved.id);
      void refreshAudit();

      if (mode === "draft") {
        toast(`Draft ${saved.id} saved.`, "success");
        return;
      }
      toast(
        mode === "submit"
          ? `EPCR ${saved.id} submitted successfully to registry.`
          : `Changes to ${saved.id} saved with full history audit trail.`
      );
      setScreen("detail");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not save the record.", "warn");
    } finally {
      savingRef.current = false;
    }
  };

  const listActions = {
    user: me!,
    openRecord,
    editRecord,
    setArchived,
    onDelete: me?.role === "Administrator" ? (r: EpcrRecord) => setPendingDelete(r) : undefined,
  };

  const active = me && screen === "users" && me.role !== "Administrator" ? "dashboard" : screen;

  if (!authReady) {
    return (
      <ThemeCtx.Provider value={themeValue}>
        <div
          className="min-h-screen flex items-center justify-center eq-display text-[13px]"
          style={{ background: isDark ? "#090d16" : "#f0f3e6", color: isDark ? "#9aa5b8" : "#5a6650" }}
        >
          Loading…
        </div>
      </ThemeCtx.Provider>
    );
  }

  // Arrived from a password-reset email, or signed in with an administrator-issued temporary password.
  if (recovery || (me && me.mustChangePassword)) {
    return (
      <ThemeCtx.Provider value={themeValue}>
        <ChangePasswordScreen
          reason={recovery ? "recovery" : "first-login"}
          onDone={async () => {
            setRecovery(false);
            const profile = await fetchMyProfile();
            if (profile && profile.status === "Active") setMe(profile);
          }}
          onCancel={() => void logout("")}
        />
      </ThemeCtx.Provider>
    );
  }

  return (
    <ThemeCtx.Provider value={themeValue}>
      {!me ? (
        <LoginScreen onLogin={handleLogin} notice={notice} />
      ) : (
        <>
          <Shell
            screen={active === "edit" ? "records" : active}
            setScreen={go}
            user={me}
            onLogout={() => void logout("")}
          >
            {loadError && (
              <div
                role="alert"
                className="mx-8 mt-6 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-[13px]"
                style={{ background: "rgba(184,48,48,0.10)", color: "#b83030", borderColor: "rgba(184,48,48,0.25)" }}
              >
                <span>{loadError}</span>
                <button
                  className="font-semibold underline cursor-pointer"
                  onClick={() => setReloadTick((t) => t + 1)}
                >
                  Retry
                </button>
              </div>
            )}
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
                    key={`new-${selectedId ?? "blank"}`}
                    initial={selectedRecord && screen === "epcr" ? selectedRecord : null}
                    user={me}
                    onSave={handleSave}
                    onCancel={() => go("records")}
                    toast={toast}
                  />
                )}

                {active === "edit" && selectedRecord && (
                  <EpcrForm
                    key={`edit-${selectedRecord.id}`}
                    initial={selectedRecord}
                    user={me}
                    onSave={handleSave}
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
                    key={reloadTick}
                    toast={toast}
                    user={me}
                    onFilterCategory={(category) => navigateToSearch({ category })}
                  />
                )}

                {active === "users" && (
                  <UsersScreen
                    users={users}
                    setUsers={setUsers}
                    audit={audit}
                    onAuditChange={refreshAudit}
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
                    onDelete={me.role === "Administrator" ? () => setPendingDelete(selectedRecord) : undefined}
                    toast={toast}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </Shell>
          {pendingDelete && (
            <ConfirmDeleteDialog
              record={pendingDelete}
              busy={deleting}
              onConfirm={() => void confirmDelete()}
              onCancel={() => setPendingDelete(null)}
            />
          )}
          <ToastContainer />
        </>
      )}
    </ThemeCtx.Provider>
  );
}  const logout = useCallback(nse-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ThemeCtx } from "./components/ThemeContext";
import { useToast } from "./components/Primitives";
import { Shell } from "./components/Shell";
import { LoginScreen } from "./components/LoginScreen";
import { ChangePasswordScreen } from "./components/ChangePasswordScreen";
import { ConfirmDeleteDialog } from "./components/ConfirmDeleteDialog";
import { Dashboard } from "./components/Dashboard";
import { EpcrForm } from "./components/EpcrForm";
import { RecordDetail } from "./components/RecordDetail";
import { RecordsScreen } from "./components/RecordsScreen";
import { SearchScreen } from "./components/SearchScreen";
import { ReportsScreen } from "./components/ReportsScreen";
import { UsersScreen } from "./components/UsersScreen";
import { EpcrRecord, UserAccount, AuditEvent } from "./types/epcr";
import { SESSION_TIMEOUT_MS } from "./constants/cdrrmo";
import { uid, diffEpcr } from "./utils/epcr";
import { supabase } from "./lib/supabase";
import { subscribeToEpcrRealtime } from "./services/realtimeService";
import {
  fetchRecords,
  fetchNextControlNo,
  createRecord,
  updateRecord,
  setRecordStatus,
  deleteRecord,
  fetchMyProfile,
  fetchUsers,
  fetchAudit,
  saveUser as apiSaveUser,
  updateUser as apiUpdateUser,
  removeUser as apiRemoveUser,
  signOut,
} from "./api/client";

// Only a timestamp lives in localStorage (for the 15-minute inactivity rule).
// The session itself is a Supabase Auth session; credentials are never stored by the app.
const ACTIVITY_KEY = "cdrrmo.epcr.lastActive";

export default function App() {
  const [isDark, setIsDark] = useState(false);

  const [me, setMe] = useState<UserAccount | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [recovery, setRecovery] = useState(false);

  const [records, setRecords] = useState<EpcrRecord[]>([]);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [audit, setAudit] = useState<AuditEvent[]>([]);
  const [loadError, setLoadError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  const [notice, setNotice] = useState("");
  const [screen, setScreen] = useState("dashboard");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const savingRef = useRef(false);
  const [pendingDelete, setPendingDelete] = useState<EpcrRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const themeValue = useMemo(() => ({ isDark, toggle: () => setIsDark((d) => !d) }), [isDark]);
  const { show: toast, ToastContainer } = useToast();
  const toastRef = useRef(toast);

  useEffect(() => {
    toastRef.current = toast;
  }, [toast]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
  }, [isDark]);

  const resetSessionState = useCallback(() => {
    setMe(null);
    setRecords([]);
    setUsers([]);
    setAudit([]);
    setLoadError("");
    setRecovery(false);
    setScreen("dashboard");
    setSelectedId(null);
    try {
      localStorage.removeItem(ACTIVITY_KEY);
    } catch {
      // ignore
    }
  }, []);

  // Restore an existing Supabase session on load, and react to auth events.
  useEffect(() => {
    let alive = true;

    const loadProfile = async () => {
      try {
        const profile = await fetchMyProfile();
        if (!alive) return;
        if (profile && profile.status === "Active") {
          setMe(profile);
        } else {
          if (profile) await signOut();
          setMe(null);
        }
      } catch {
        if (alive) setMe(null);
      } finally {
        if (alive) setAuthReady(true);
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      if (data.session) void loadProfile();
      else if (alive) setAuthReady(true);
    });

    // Keep this callback synchronous: no Supabase calls inside it.
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      if (event === "SIGNED_OUT") resetSessionState();
    });

    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [resetSessionState]);

  const refreshAudit = useCallback(async () => {
    if (me?.role !== "Administrator") return;
    try {
      setAudit(await fetchAudit());
    } catch {
      // non-critical
    }
  }, [me?.role]);

  // Load data once signed in. Row Level Security decides what each role receives.
  useEffect(() => {
    if (!me) return;
    let alive = true;
    (async () => {
      setLoadError("");
      try {
        const recs = await fetchRecords();
        if (alive) setRecords(recs);
      } catch (e) {
        if (alive) setLoadError(e instanceof Error ? e.message : "Could not load records.");
      }
      if (me.role === "Administrator") {
        const [u, a] = await Promise.all([fetchUsers().catch(() => null), fetchAudit().catch(() => null)]);
        if (!alive) return;
        if (u) setUsers(u);
        if (a) setAudit(a);
      }
    })();
    return () => {
      alive = false;
    };
  }, [me?.id, me?.role, reloadTick]);

  const logout = useCallback(
    async (reason = "") => {
      setNotice(reason);
      await signOut(); // fires SIGNED_OUT -> resetSessionState
      resetSessionState();
    },
    [resetSessionState]
  );

  // Inactivity timeout watcher (15 minutes per PRD 7.1)
  useEffect(() => {
    if (!me) return;

    const touch = () => {
      try {
        localStorage.setItem(ACTIVITY_KEY, String(Date.now()));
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
      const last = Number(localStorage.getItem(ACTIVITY_KEY) || 0);
      if (!last || Date.now() - last > SESSION_TIMEOUT_MS) {
        void logout("You were automatically signed out after 15 minutes of inactivity.");
      }
    }, 15000);

    return () => {
      evs.forEach((e) => window.removeEventListener(e, onActivity));
      clearInterval(timer);
    };
  }, [me?.id, logout]);

  const handleLogin = (profile: UserAccount) => {
    try {
      localStorage.setItem(ACTIVITY_KEY, String(Date.now()));
    } catch {
      // ignore
    }
    setNotice("");
    setMe(profile);
    setScreen("dashboard");
  };

  // RLS already scopes records: administrators receive everything, responders only their own.
  const visibleRecords = records;

  // Preview of the next control number. Asked of the database (it knows the true sequence value,
  // including records this user cannot see); Postgres still assigns the real number on insert.
  const [nextControlNo, setNextControlNo] = useState<number | null>(null);
  useEffect(() => {
    if (!me || screen !== "dashboard") return;
    let alive = true;
    fetchNextControlNo().then((n) => alive && setNextControlNo(n));
    return () => {
      alive = false;
    };
  }, [me?.id, screen, records.length]);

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
    if (!me || savingRef.current) return;
    savingRef.current = true;
    const now = new Date().toISOString();
    const entry = {
      id: uid(),
      at: now,
      by: me.name,
      action: archived ? "Archived" : "Restored",
      changes: [{ field: "Status", from: archived ? r.status : "Archived", to: archived ? "Archived" : "Submitted" }],
    };
    try {
      const saved = await setRecordStatus(
        { ...r, history: [...r.history, entry] },
        archived ? "Archived" : "Submitted"
      );
      setRecords((prev) => prev.map((x) => (x.id === saved.id ? saved : x)));
      void refreshAudit();
      toast(
        `${r.id} ${archived ? "archived. It remains retrievable as read-only." : "restored successfully."}`,
        archived ? "info" : "success"
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not change the archive status.", "warn");
    } finally {
      savingRef.current = false;
    }
  };

  const confirmDelete = async () => {
    const r = pendingDelete;
    if (!r || !me || me.role !== "Administrator" || deleting) return;
    setDeleting(true);
    try {
      await deleteRecord(r);
      setRecords((prev) => prev.filter((x) => x.id !== r.id));
      if (selectedId === r.id) {
        setSelectedId(null);
        setScreen("records");
      }
      void refreshAudit();
      toast(`${r.id} deleted permanently.`, "info");
      setPendingDelete(null);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not delete the record.", "warn");
    } finally {
      setDeleting(false);
    }
  };

  const handleSave = async (form: EpcrRecord, mode: "draft" | "submit" | "edit") => {
    if (!me || savingRef.current) return;
    const now = new Date().toISOString();
    const existing = records.find((r) => r.id === form.id);

    const next: EpcrRecord = {
      ...form,
      lastEditedAt: now,
      lastEditedBy: me.name,
      status: mode === "submit" ? "Submitted" : existing ? existing.status : "Draft",
    };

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

    next.history = [...(existing?.history ?? []), { id: uid(), at: now, by: me.name, action, changes }];

    savingRef.current = true;
    try {
      // Postgres assigns id, control number, owner and timestamps (see supabase/migrations).
      const saved = existing ? await updateRecord(next) : await createRecord(next);
      setRecords((prev) => (existing ? prev.map((r) => (r.id === saved.id ? saved : r)) : [saved, ...prev]));
      setSelectedId(saved.id);
      void refreshAudit();

      if (mode === "draft") {
        toast(`Draft ${saved.id} saved.`, "success");
        return;
      }
      toast(
        mode === "submit"
          ? `EPCR ${saved.id} submitted successfully to registry.`
          : `Changes to ${saved.id} saved with full history audit trail.`
      );
      setScreen("detail");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not save the record.", "warn");
    } finally {
      savingRef.current = false;
    }
  };

  const listActions = {
    user: me!,
    openRecord,
    editRecord,
    setArchived,
    onDelete: me?.role === "Administrator" ? (r: EpcrRecord) => setPendingDelete(r) : undefined,
  };

  const active = me && screen === "users" && me.role !== "Administrator" ? "dashboard" : screen;

  if (!authReady) {
    return (
      <ThemeCtx.Provider value={themeValue}>
        <div
          className="min-h-screen flex items-center justify-center eq-display text-[13px]"
          style={{ background: isDark ? "#090d16" : "#f0f3e6", color: isDark ? "#9aa5b8" : "#5a6650" }}
        >
          Loading…
        </div>
      </ThemeCtx.Provider>
    );
  }

  // Arrived from a password-reset email, or signed in with an administrator-issued temporary password.
  if (recovery || (me && me.mustChangePassword)) {
    return (
      <ThemeCtx.Provider value={themeValue}>
        <ChangePasswordScreen
          reason={recovery ? "recovery" : "first-login"}
          onDone={async () => {
            setRecovery(false);
            const profile = await fetchMyProfile();
            if (profile && profile.status === "Active") setMe(profile);
          }}
          onCancel={() => void logout("")}
        />
      </ThemeCtx.Provider>
    );
  }

  return (
    <ThemeCtx.Provider value={themeValue}>
      {!me ? (
        <LoginScreen onLogin={handleLogin} notice={notice} />
      ) : (
        <>
          <Shell
            screen={active === "edit" ? "records" : active}
            setScreen={go}
            user={me}
            onLogout={() => void logout("")}
          >
            {loadError && (
              <div
                role="alert"
                className="mx-8 mt-6 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-[13px]"
                style={{ background: "rgba(184,48,48,0.10)", color: "#b83030", borderColor: "rgba(184,48,48,0.25)" }}
              >
                <span>{loadError}</span>
                <button
                  className="font-semibold underline cursor-pointer"
                  onClick={() => setReloadTick((t) => t + 1)}
                >
                  Retry
                </button>
              </div>
            )}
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
                    key={`new-${selectedId ?? "blank"}`}
                    initial={selectedRecord && screen === "epcr" ? selectedRecord : null}
                    user={me}
                    onSave={handleSave}
                    onCancel={() => go("records")}
                    toast={toast}
                  />
                )}

                {active === "edit" && selectedRecord && (
                  <EpcrForm
                    key={`edit-${selectedRecord.id}`}
                    initial={selectedRecord}
                    user={me}
                    onSave={handleSave}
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
                    key={reloadTick}
                    toast={toast}
                    user={me}
                    onFilterCategory={(category) => navigateToSearch({ category })}
                  />
                )}

                {active === "users" && (
                  <UsersScreen
                    users={users}
                    setUsers={setUsers}
                    audit={audit}
                    onAuditChange={refreshAudit}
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
                    onDelete={me.role === "Administrator" ? () => setPendingDelete(selectedRecord) : undefined}
                    toast={toast}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </Shell>
          {pendingDelete && (
            <ConfirmDeleteDialog
              record={pendingDelete}
              busy={deleting}
              onConfirm={() => void confirmDelete()}
              onCancel={() => setPendingDelete(null)}
            />
          )}
          <ToastContainer />
        </>
      )}
    </ThemeCtx.Provider>
  );
}
