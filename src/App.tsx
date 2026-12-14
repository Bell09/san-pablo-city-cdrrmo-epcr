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
import { EpcrRecord, UserAccount, AuditEvent, HistoryEntry } from "./types/epcr";
import { SESSION_TIMEOUT_MS } from "./constants/cdrrmo";
import { uid, diffEpcr } from "./utils/epcr";
import { supabase } from "./lib/supabase";
import { subscribeToEpcrRealtime } from "./services/realtimeService";
import {
  fetchRecords, fetchNextControlNo, createRecord, updateRecord, setRecordStatus,
  deleteRecord, fetchMyProfile, fetchUsers, fetchAudit, fetchPublicEocBoardStats,
  signIn, signOut, requestPasswordReset, saveUser as apiSaveUser,
  updateUser as apiUpdateUser, removeUser as apiRemoveUser,
} from "./api/client";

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
  const [nextControlNo, setNextControlNo] = useState(1);
  const [eocBoard, setEocBoard] = useState({ crash: 0, fire: 0, medical: 0 });
  const [notice, setNotice] = useState("");
  const [screen, setScreen] = useState("dashboard");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<EpcrRecord | null>(null);
  const [pendingDelete, setPendingDelete] = useState<EpcrRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [recordFilters, setRecordFilters] = useState<{category?:string;status?:string;severity?:string;search?:string} | undefined>();
  const [searchFilters, setSearchFilters] = useState<{category?:string} | undefined>();
  const savingRef = useRef(false);
  const themeValue = useMemo(() => ({ isDark, toggle: () => setIsDark(v => !v) }), [isDark]);
  const { show: toast, ToastContainer } = useToast();
  const toastRef = useRef(toast);

  useEffect(() => { toastRef.current = toast; }, [toast]);
  useEffect(() => { document.documentElement.classList.toggle("dark", isDark); }, [isDark]);

  const resetSessionState = useCallback(() => {
    setMe(null); setRecords([]); setUsers([]); setAudit([]); setLoadError("");
    setRecovery(false); setScreen("dashboard"); setSelectedId(null); setEditing(null);
    setPendingDelete(null);
    try { localStorage.removeItem(ACTIVITY_KEY); } catch { /* storage may be unavailable */ }
  }, []);

  const refreshPublicBoard = useCallback(async () => {
    try { setEocBoard(await fetchPublicEocBoardStats()); } catch { /* public preview is non-critical */ }
  }, []);

  const refreshData = useCallback(async (user: UserAccount) => {
    try {
      const [rows, nextNo, log] = await Promise.all([fetchRecords(), fetchNextControlNo(), user.role === "Administrator" ? fetchAudit() : Promise.resolve([] as AuditEvent[])]);
      setRecords(rows);
      setNextControlNo(nextNo ?? (rows.reduce((n, r) => Math.max(n, r.controlNo || 0), 0) + 1));
      setAudit(log);
      if (user.role === "Administrator") setUsers(await fetchUsers());
      else setUsers([]);
      setLoadError("");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to load system data.";
      setLoadError(message);
      toastRef.current(message, "warn");
    }
  }, []);

  // Restore an existing Supabase session and react to sign-in, sign-out and recovery links.
  useEffect(() => {
    let alive = true;
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      if (!session) {
        if (alive) resetSessionState();
        setAuthReady(true);
        return;
      }
      // Defer Supabase queries until the auth callback has returned.
      window.setTimeout(async () => {
        try {
          const profile = await fetchMyProfile();
          if (!alive) return;
          if (!profile || profile.status !== "Active") {
            await signOut();
            resetSessionState();
          } else {
            setMe(profile);
            setNotice("");
          }
        } catch (error) {
          if (alive) setLoadError(error instanceof Error ? error.message : "Could not load your account.");
        } finally {
          if (alive) setAuthReady(true);
        }
      }, 0);
    });
    supabase.auth.getSession().then(({ data, error }) => {
      if (!alive) return;
      if (error) setLoadError(error.message);
      if (!data.session) { resetSessionState(); setAuthReady(true); }
    });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, [resetSessionState]);

  // Load server data after authentication and whenever a realtime event requests a refresh.
  useEffect(() => {
    if (!me) return;
    void refreshData(me);
  }, [me, reloadTick, refreshData]);

  useEffect(() => { void refreshPublicBoard(); }, [refreshPublicBoard, reloadTick]);

  // Subscribe to records, profiles and audit events. Re-fetching keeps RLS and signed photo URLs authoritative.
  useEffect(() => {
    if (!me?.id) return;
    return subscribeToEpcrRealtime({
      userId: me.id,
      userName: me.name,
      onChange: change => {
        setReloadTick(v => v + 1);
        if (change.hasRemoteChange) toastRef.current("Records or accounts were updated on another device.", "info");
      },
      onReconnected: () => {
        setReloadTick(v => v + 1);
        toastRef.current("Connection restored. System data synchronized.", "success");
      },
    });
  }, [me]);

  // Enforce the 15-minute inactivity policy without storing credentials in localStorage.
  useEffect(() => {
    if (!me) return;
    const markActivity = () => {
      try { localStorage.setItem(ACTIVITY_KEY, String(Date.now())); } catch { /* ignore */ }
    };
    const events = ["pointerdown", "keydown", "touchstart", "click"];
    events.forEach(event => window.addEventListener(event, markActivity as EventListener, { passive: true }));
    markActivity();
    const timer = window.setInterval(async () => {
      let last = Date.now();
      try {
        const stored = Number(localStorage.getItem(ACTIVITY_KEY));
        if (Number.isFinite(stored) && stored > 0) last = stored;
      } catch { /* ignore */ }
      if (Date.now() - last >= SESSION_TIMEOUT_MS) {
        await signOut();
        setNotice("You were signed out after 15 minutes of inactivity.");
        resetSessionState();
        toastRef.current("Session expired due to inactivity.", "warn");
      }
    }, 5000);
    return () => {
      window.clearInterval(timer);
      events.forEach(event => window.removeEventListener(event, markActivity as EventListener));
    };
  }, [me, resetSessionState]);

  const handleLogin = async (email: string, password: string) => {
    const profile = await signIn(email, password);
    setMe(profile);
    setNotice("");
    try { localStorage.setItem(ACTIVITY_KEY, String(Date.now())); } catch { /* ignore */ }
    if (profile.mustChangePassword) setRecovery(false);
  };

  const handleLogout = async () => {
    try { await signOut(); } finally { resetSessionState(); }
  };

  const handleSaveRecord = async (draft: EpcrRecord, mode: "draft" | "submit" | "edit") => {
    if (!me || savingRef.current) return;
    savingRef.current = true; setSaving(true);
    try {
      const now = new Date().toISOString();
      let saved: EpcrRecord;
      if (mode === "edit" || (editing && draft.id === editing.id)) {
        const previous = records.find(r => r.id === draft.id) ?? editing ?? draft;
        const changes = diffEpcr(previous, draft);
        const history: HistoryEntry[] = [...(previous.history ?? [])];
        if (changes.length) history.push({ id: uid(), at: now, by: me.name, action: "Edited", changes });
        saved = await updateRecord({ ...draft, status: previous.status, history, lastEditedBy: me.name, lastEditedAt: now });
      } else {
        saved = await createRecord({ ...draft, status: mode === "draft" ? "Draft" : "Submitted", ownerEmail: me.email, ownerName: me.name, lastEditedBy: me.name, lastEditedAt: now });
      }
      setRecords(prev => mode === "edit" ? prev.map(r => r.id === saved.id ? saved : r) : [saved, ...prev.filter(r => r.id !== saved.id)]);
      setSelectedId(saved.id); setEditing(null); setScreen("detail");
      setReloadTick(v => v + 1);
      toast(mode === "edit" ? "EPCR changes saved." : mode === "draft" ? "Draft saved." : "EPCR submitted.", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save EPCR.", "warn");
    } finally { savingRef.current = false; setSaving(false); }
  };

  const handleArchive = async (record: EpcrRecord, archived: boolean) => {
    if (!me) return;
    const now = new Date().toISOString();
    const history: HistoryEntry[] = [...(record.history ?? []), {
      id: uid(), at: now, by: me.name, action: archived ? "Archived" : "Restored",
      changes: [{ field: "Status", from: record.status, to: archived ? "Archived" : "Submitted" }],
    }];
    try {
      const saved = await setRecordStatus({ ...record, history }, archived ? "Archived" : "Submitted");
      setRecords(prev => prev.map(r => r.id === saved.id ? saved : r));
      setSelectedId(saved.id); setScreen("detail");
      setReloadTick(v => v + 1);
      toast(archived ? "EPCR archived." : "EPCR restored.", "success");
    } catch (error) { toast(error instanceof Error ? error.message : "Could not update archive status.", "warn"); }
  };

  const handleDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deleteRecord(pendingDelete);
      setRecords(prev => prev.filter(r => r.id !== pendingDelete.id));
      setSelectedId(null); setPendingDelete(null); setScreen("records");
      setReloadTick(v => v + 1);
      toast("EPCR permanently deleted.", "success");
    } catch (error) { toast(error instanceof Error ? error.message : "Could not delete EPCR.", "warn"); }
    finally { setDeleting(false); }
  };

  const openRecord = (record: EpcrRecord) => { setSelectedId(record.id); setEditing(null); setScreen("detail"); };
  const editRecord = (record: EpcrRecord) => { setEditing(record); setSelectedId(null); setScreen("epcr"); };
  const startNewRecord = () => { setEditing(null); setSelectedId(null); setScreen("epcr"); };
  const selectedRecord = records.find(r => r.id === selectedId) ?? null;

  const navigateToRecords = (filters: {category?:string;status?:string;severity?:string;search?:string}) => {
    setRecordFilters(filters); setScreen("records");
  };

  const logEvent = (_action: string, _detail: string) => {
    // Audit events are written by database triggers and refreshed through Supabase Realtime.
  };

  let content: React.ReactNode = null;
  if (me && selectedRecord && screen === "detail") {
    content = <RecordDetail record={selectedRecord} user={me} onBack={() => { setSelectedId(null); setScreen("records"); }} onEdit={() => editRecord(selectedRecord)} onArchive={archived => void handleArchive(selectedRecord, archived)} onDelete={me.role === "Administrator" ? () => setPendingDelete(selectedRecord) : undefined} toast={toast} />;
  } else if (me && screen === "epcr") {
    content = <EpcrForm key={editing?.id ?? "new"} initial={editing} user={me} nextControlNo={nextControlNo} onSave={(record, mode) => void handleSaveRecord(record, mode)} onCancel={() => { setEditing(null); setScreen(editing ? "detail" : "dashboard"); }} toast={toast} />;
  } else if (me && screen === "records") {
    content = <RecordsScreen records={records} user={me} onNew={startNewRecord} openRecord={openRecord} editRecord={editRecord} setArchived={(record, archived) => void handleArchive(record, archived)} initialFilters={recordFilters} onClearInitialFilters={() => setRecordFilters(undefined)} />;
  } else if (me && screen === "search") {
    content = <SearchScreen records={records} user={me} onNew={startNewRecord} openRecord={openRecord} editRecord={editRecord} setArchived={(record, archived) => void handleArchive(record, archived)} initialFilters={searchFilters} />;
  } else if (me && screen === "reports") {
    content = <ReportsScreen records={records} toast={toast} user={me} onFilterCategory={category => { setSearchFilters({category}); setScreen("search"); }} onNavigateToRecords={navigateToRecords} />;
  } else if (me && screen === "users" && me.role === "Administrator") {
    content = <UsersScreen users={users} setUsers={setUsers} audit={audit} logEvent={logEvent} me={me} toast={toast} saveUserApi={apiSaveUser} updateUserApi={apiUpdateUser} removeUserApi={apiRemoveUser} />;
  } else if (me) {
    content = <Dashboard setScreen={setScreen} openRecord={openRecord} editRecord={editRecord} records={records.filter(r => r.status !== "Archived")} allRecords={records} user={me} nextControlNo={nextControlNo} onNavigateToRecords={navigateToRecords} />;
  }

  if (!authReady) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Loading CDRRMO EPCR…</div>;
  }

  return (
    <ThemeCtx.Provider value={themeValue}>
      {!me ? (
        <LoginScreen onLogin={handleLogin} onResetPassword={requestPasswordReset} board={eocBoard} notice={notice} />
      ) : recovery || me.mustChangePassword ? (
        <ChangePasswordScreen reason={recovery ? "recovery" : "first-login"} onDone={async () => {
          setRecovery(false);
          const profile = await fetchMyProfile();
          if (profile) setMe(profile);
          toast("Password updated successfully.", "success");
        }} onCancel={() => { if (recovery) setRecovery(false); else void handleLogout(); }} />
      ) : (
        <Shell screen={screen} setScreen={value => { setScreen(value); if (value !== "records") setRecordFilters(undefined); if (value !== "search") setSearchFilters(undefined); }} user={me} onLogout={() => void handleLogout()}>
          {loadError && <div role="alert" className="mx-4 mt-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">{loadError}</div>}
          <AnimatePresence mode="wait">
            <motion.div key={screen + (selectedId ?? "") + (editing?.id ?? "")} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.16 }}>
              {content}
            </motion.div>
          </AnimatePresence>
        </Shell>
      )}
      {pendingDelete && <ConfirmDeleteDialog record={pendingDelete} busy={deleting} onConfirm={() => void handleDelete()} onCancel={() => { if (!deleting) setPendingDelete(null); }} />}
      <ToastContainer />
    </ThemeCtx.Provider>
  );
}
