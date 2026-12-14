/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Client-side operational metrics derived from EPCR records the user is
 * allowed to see (already scoped by RLS). Used by Dashboard + ReportsScreen.
 */

import { EpcrRecord } from "../types/epcr";

export interface OperationalMetrics {
  filedCount: number;
  draftCount: number;
  transportedCount: number;
  transportRatePct: number;
  avgArrivalMinutes: number | null;
  avgDispatchMinutes: number | null;
  timedSampleCount: number;
  severity: {
    stable: number;
    unstable: number;
    critical: number;
    highAcuityCount: number;
    highAcuityPct: number;
  };
}

/** Parse "HH:MM" or "HH:MM:SS" to minutes since midnight. Returns null if invalid. */
function parseTimeToMinutes(t: string | undefined | null): number | null {
  if (!t || typeof t !== "string") return null;
  const m = t.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** Positive minute delta, allowing overnight wrap (e.g. 23:50 → 00:10 = 20 min). */
function minuteDelta(start: number, end: number): number {
  let d = end - start;
  if (d < 0) d += 24 * 60;
  // Reject implausible gaps (> 6 hours) as bad data
  if (d > 6 * 60) return -1;
  return d;
}

function isTransported(disposition: string): boolean {
  const d = (disposition || "").toLowerCase();
  return d.includes("transport") && !d.includes("refus");
}

/**
 * Compute operational KPIs from the records the current user can already see.
 * Drafts are excluded from transport / timing / severity denominators except draftCount.
 */
export function computeOperationalMetrics(records: EpcrRecord[]): OperationalMetrics {
  const drafts = records.filter((r) => r.status === "Draft");
  const filed = records.filter((r) => r.status === "Submitted" || r.status === "Archived");

  let stable = 0;
  let unstable = 0;
  let critical = 0;
  let transported = 0;

  const arrivalDeltas: number[] = [];
  const dispatchDeltas: number[] = [];

  for (const r of filed) {
    if (r.severity === "Critical") critical += 1;
    else if (r.severity === "Unstable") unstable += 1;
    else stable += 1;

    if (isTransported(r.disposition)) transported += 1;

    const call = parseTimeToMinutes(r.timeCall);
    const response = parseTimeToMinutes(r.timeResponse);
    const arrival = parseTimeToMinutes(r.timeArrival);

    if (call !== null && arrival !== null) {
      const d = minuteDelta(call, arrival);
      if (d >= 0) arrivalDeltas.push(d);
    }
    if (call !== null && response !== null) {
      const d = minuteDelta(call, response);
      if (d >= 0) dispatchDeltas.push(d);
    }
  }

  const filedCount = filed.length;
  const highAcuityCount = critical + unstable;

  const avg = (xs: number[]) =>
    xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;

  return {
    filedCount,
    draftCount: drafts.length,
    transportedCount: transported,
    transportRatePct: filedCount ? Math.round((transported / filedCount) * 100) : 0,
    avgArrivalMinutes: avg(arrivalDeltas),
    avgDispatchMinutes: avg(dispatchDeltas),
    timedSampleCount: arrivalDeltas.length,
    severity: {
      stable,
      unstable,
      critical,
      highAcuityCount,
      highAcuityPct: filedCount ? Math.round((highAcuityCount / filedCount) * 100) : 0,
    },
  };
}
