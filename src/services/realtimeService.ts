/**
 * Supabase Realtime subscriptions for EPCR cross-device synchronization.
 *
 * Realtime payloads are used only as change signals. The app reloads data
 * through the existing API so the current Supabase RLS policies remain in force.
 */
import type { RealtimeChannel, RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

export type RealtimeTable = "records" | "profiles" | "audit_events";

export interface RealtimeChange {
  tables: RealtimeTable[];
  hasRemoteChange: boolean;
}

interface SubscribeOptions {
  userId: string;
  userName: string;
  onChange: (change: RealtimeChange) => void;
  onReconnected: () => void;
}

type Row = Record<string, unknown>;

function isOwnChange(
  table: RealtimeTable,
  payload: RealtimePostgresChangesPayload<Row>,
  userId: string,
  userName: string
): boolean {
  const row = (payload.new ?? payload.old ?? {}) as Row;

  if (table === "audit_events") {
    return row.actor_id === userId;
  }

  if (table === "profiles") {
    return row.id === userId;
  }

  return typeof row.last_edited_by === "string" && row.last_edited_by === userName;
}

/**
 * Subscribes to changes visible to the signed-in user under Supabase RLS.
 * Postgres Changes events are not a durable queue, so a reconnect always
 * triggers an authoritative reload from the database.
 */
export function subscribeToEpcrRealtime({
  userId,
  userName,
  onChange,
  onReconnected,
}: SubscribeOptions): () => void {
  let hasConnected = false;
  let disposed = false;
  let pendingTimer: ReturnType<typeof setTimeout> | undefined;
  const pendingTables = new Set<RealtimeTable>();
  let hasRemoteChange = false;

  const flushChanges = () => {
    pendingTimer = undefined;
    if (disposed || pendingTables.size === 0) return;

    const tables = Array.from(pendingTables);
    pendingTables.clear();
    const remote = hasRemoteChange;
    hasRemoteChange = false;
    onChange({ tables, hasRemoteChange: remote });
  };

  const queueChange = (
    table: RealtimeTable,
    payload: RealtimePostgresChangesPayload<Row>
  ) => {
    pendingTables.add(table);
    if (!isOwnChange(table, payload, userId, userName)) {
      hasRemoteChange = true;
    }
    if (pendingTimer) clearTimeout(pendingTimer);
    pendingTimer = setTimeout(flushChanges, 250);
  };

  const channel: RealtimeChannel = supabase
    .channel(`epcr-live-${userId}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "records" },
      (payload) => queueChange("records", payload as RealtimePostgresChangesPayload<Row>)
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "profiles" },
      (payload) => queueChange("profiles", payload as RealtimePostgresChangesPayload<Row>)
    )
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "audit_events" },
      (payload) => queueChange("audit_events", payload as RealtimePostgresChangesPayload<Row>)
    )
    .subscribe((status) => {
      if (disposed) return;

      if (status === "SUBSCRIBED") {
        if (hasConnected) {
          // Events may have been missed while disconnected; reload authoritative data.
          onReconnected();
        }
        hasConnected = true;
      }
    });

  const handleOnline = () => {
    if (!disposed && hasConnected) onReconnected();
  };

  if (typeof window !== "undefined") {
    window.addEventListener("online", handleOnline);
  }

  return () => {
    disposed = true;
    if (pendingTimer) clearTimeout(pendingTimer);
    if (typeof window !== "undefined") {
      window.removeEventListener("online", handleOnline);
    }
    void supabase.removeChannel(channel);
  };
}
