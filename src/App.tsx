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
  removeUserApi as apiRemoveUser,
  signOut,
} from "./api/client";
