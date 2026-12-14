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
  fetchPublicEocBoardStats,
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
  const [eocBoard, setEocBoard] = useState<{ crash: number; fire: number; medical: number }>({ crash: 0, fire: 0, medical: 0 });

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
