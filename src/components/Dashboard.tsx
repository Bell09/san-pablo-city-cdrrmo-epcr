/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from "react";
import {
  FilePlus2,
  ChevronRight,
  Shield,
  User,
  Activity,
  Ambulance,
  Flame,
  Siren,
  Clock,
  Check,
  AlertTriangle,
  FolderOpen,
  Search as SearchIcon,
  BarChart3,
  Users,
} from "lucide-react";
import { useColors } from "./ThemeContext";
import { EpcrRecord, UserAccount } from "../types/epcr";
import { fmtStamp, initials, isoDaysAgo, canEditRecord } from "../utils/epcr";
import { computeOperationalMetrics } from "../utils/reports";
import { TopBar } from "./Shell";
import { Segmented, PrimaryButton, Badge, SectionCard, severityTone, statusTone } from "./Primitives";

export function Dashboard({
  setScreen,
  openRecord,
  editRecord,
  records,
  allRecords,
  user,
  nextControlNo,
  onNavigateToRecords,
}: {
  setScreen: (s: string) => void;
  openRecord: (r: EpcrRecord) => void;
  editRecord: (r: EpcrRecord) => void;
  records: EpcrRecord[];
  allRecords: EpcrRecord[];
  user: UserAccount;
  nextControlNo: number | null;
  onNavigateToRecords?: (filters: {
    category?: string;
    status?: string;
    severity?: string;
    search?: string;
  }) => void;
}) {
  const { C, G, isDark } = useColors();
  const [period, setPeriod] = useState<"7" | "30" | "all">("30");
  const isAdmin = user.role === "Administrator";
  const rowHover = isDark ? "rgba(255,255,255,0.04)" : "#f4f7ee";

  const handleFilterClick = (filters: {
    category?: string;
    status?: string;
    severity?: string;
    search?: string;
  }) => {
    if (onNavigateToRecords) {
      onNavigateToRecords(filters);
    } else {
      setScreen("records");
    }
  };

  const inPeriod = useMemo(() => {
    const cutoff = period === "all" ? "" : isoDaysAgo(Number(period));
    return records.filter((r) => r.status !== "Draft" && (!cutoff || r.date >= cutoff));
  }, [records, period]);

  const count = (cat: string) => inPeriod.filter((r) => r.category === cat).length;
  const crash = count("Road Crash");
  const fire = count("Fire Incident");
  const medical = count("Medical Assistance");

  const drafts = records.filter((r) => r.status === "Draft");
  const metrics = useMemo(() => computeOperationalMetrics(records), [records]);
  const critical = inPeriod.filter((r) => r.severity === "Critical").length;
  const unstable = inPeriod.filter((r) => r.severity === "Unstable").length;
  const stable = inPeriod.filter((r) => r.severity === "Stable").length;

  const recent = useMemo(() => {
    return [...records]
      .sort((a, b) => (b.date + String(b.controlNo).padStart(6, "0")).localeCompare(a.date + String(a.controlNo).padStart(6, "0")))
      .slice(0, 7);
  }, [records]);

  const lastUpdated = allRecords.reduce((m, r) => (r.lastEditedAt > m ? r.lastEditedAt : m), "");
  const periodLabel = period === "7" ? "Last 7 days" : period === "30" ? "Last 30 days" : "All time";
  const total = inPeriod.length || 1;

  const sevBar = (n: number, color: string) => (
    <div className="h-1.5 flex-1 rounded-full overflow-hidden" style={{ background: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)" }}>
      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.max(4, (n / total) * 100)}%`, background: color }} />
    </div>
  );

  const open = (r: EpcrRecord) => {
    if (r.status === "Draft" && canEditRecord(r, user)) {
      editRecord(r);
    } else {
      openRecord(r);
    }
  };

  return (
    <div>
      <TopBar
        eyebrow={`Emergency Operations Center · ${periodLabel}`}
        title="Incident Dashboard"
        right={
          <>
            <Segmented
              options={["7 days", "30 days", "All"]}
              value={period === "7" ? "7 days" : period === "30" ? "30 days" : "All"}
              onChange={(v) => setPeriod(v === "7 days" ? "7" : v === "30 days" ? "30" : "all")}
              activeTextColor={isDark ? "#000000" : "#fff"}
            />
            <PrimaryButton icon={FilePlus2} onClick={() => setScreen("epcr")}>
              New EPCR
            </PrimaryButton>
          </>
        }
      />

      <div className="p-8 space-y-6 eq-enter">
        {/* Context strip */}
        <div className="flex flex-wrap items-center gap-3 justify-between">
          <div className="eq-display flex items-center gap-2 text-[12.5px]" style={{ color: C.textFaint }}>
            <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold" style={{ background: G.brandSoft, color: C.brand }}>
              {isAdmin ? <Shield size={12} /> : <User size={12} />}
              {isAdmin ? "All CDRRMO records" : "Your records only"}
            </span>
            <span className="hidden sm:inline">·</span>
            <span className="hidden sm:inline">Updated {lastUpdated ? fmtStamp(lastUpdated) : "—"}</span>
          </div>
          <div className="eq-data text-[12px] font-semibold tracking-wide" style={{ color: C.textFaint }}>
            NEXT CONTROL NO. <span style={{ color: C.brand }}>{nextControlNo === null ? "—" : `#${nextControlNo}`}</span>
          </div>
        </div>

        {/* Primary stats */}
        <div className="grid grid-cols-12 gap-4 eq-stagger">
          <button
            type="button"
            onClick={() => handleFilterClick({ category: "All", status: "Active" })}
            className="eq-focus text-left col-span-12 md:col-span-4 eq-stat-tile rounded-2xl p-6 relative overflow-hidden transition-all duration-200 hover:scale-[1.015] hover:shadow-xl active:scale-[0.99] cursor-pointer group"
            style={{
              background: "linear-gradient(145deg, #4489b8 0%, #2f719b 55%, #1e5577 100%)",
              boxShadow: "0 4px 16px rgba(40,110,160,0.18)",
            }}
            title="Click to view all incidents in Patient Records"
          >
            <div
              className="absolute inset-0 opacity-[0.07] group-hover:opacity-[0.12] transition-opacity"
              style={{ backgroundImage: "radial-gradient(circle at 1px 1px, #fff 1px, transparent 0)", backgroundSize: "14px 14px" }}
            />
            <div className="relative flex flex-col h-full min-h-[140px] justify-between">
              <div className="flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20 group-hover:bg-white/30 transition-colors">
                  <Activity size={18} color="#fff" />
                </div>
                <div className="flex items-center gap-1 eq-display text-[11px] font-semibold uppercase tracking-wider text-white/80 group-hover:text-white transition-colors">
                  <span>CDRRMO EOC</span>
                  <ChevronRight size={13} className="opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                </div>
              </div>
              <div>
                <div className="eq-data text-[44px] font-bold leading-none tracking-tight text-white">
                  {inPeriod.length}
                </div>
                <div className="eq-display text-[14px] mt-2 font-medium text-white/90">
                  Total Incidents
                </div>
                <div className="eq-display text-[12px] mt-0.5 text-white/70 flex items-center justify-between">
                  <span>{periodLabel}</span>
                  <span className="text-[11px] underline opacity-0 group-hover:opacity-100 transition-opacity">View all records →</span>
                </div>
              </div>
            </div>
          </button>

          <div className="col-span-12 md:col-span-8 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <button
                type="button"
                onClick={() => handleFilterClick({ category: "Road Crash", status: "Active" })}
                className="eq-focus text-left eq-stat-tile rounded-2xl p-5 relative overflow-hidden transition-all duration-200 hover:scale-[1.025] hover:shadow-xl active:scale-[0.98] cursor-pointer group"
                style={{ background: G.crash, boxShadow: "0 4px 16px rgba(180,90,20,0.18)" }}
                title="Click to view and filter Road Crash records"
              >
                <div className="relative">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 group-hover:bg-white/30 transition-colors">
                      <Ambulance size={16} color="#fff" />
                    </div>
                    <ChevronRight size={14} className="text-white/70 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                  </div>
                  <div className="eq-data text-[34px] font-bold leading-none tracking-tight text-white">{crash}</div>
                  <div className="eq-display text-[12.5px] mt-2 font-medium text-white/90">Road Crash</div>
                  <div className="eq-display text-[11px] text-white/70 mt-1 opacity-0 group-hover:opacity-100 transition-opacity">Filter records →</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleFilterClick({ category: "Fire Incident", status: "Active" })}
                className="eq-focus text-left eq-stat-tile rounded-2xl p-5 relative overflow-hidden transition-all duration-200 hover:scale-[1.025] hover:shadow-xl active:scale-[0.98] cursor-pointer group"
                style={{ background: G.fire, boxShadow: "0 4px 16px rgba(140,30,30,0.18)" }}
                title="Click to view and filter Fire Incident records"
              >
                <div className="relative">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 group-hover:bg-white/30 transition-colors">
                      <Flame size={16} color="#fff" />
                    </div>
                    <ChevronRight size={14} className="text-white/70 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                  </div>
                  <div className="eq-data text-[34px] font-bold leading-none tracking-tight text-white">{fire}</div>
                  <div className="eq-display text-[12.5px] mt-2 font-medium text-white/90">Fire Incident</div>
                  <div className="eq-display text-[11px] text-white/70 mt-1 opacity-0 group-hover:opacity-100 transition-opacity">Filter records →</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleFilterClick({ category: "Medical Assistance", status: "Active" })}
                className="eq-focus text-left eq-stat-tile rounded-2xl p-5 relative overflow-hidden transition-all duration-200 hover:scale-[1.025] hover:shadow-xl active:scale-[0.98] cursor-pointer group"
                style={{ background: G.medical, boxShadow: "0 4px 16px rgba(30,90,40,0.18)" }}
                title="Click to view and filter Medical Assistance records"
              >
                <div className="relative">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 group-hover:bg-white/30 transition-colors">
                      <Siren size={16} color="#fff" />
                    </div>
                    <ChevronRight size={14} className="text-white/70 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                  </div>
                  <div className="eq-data text-[34px] font-bold leading-none tracking-tight text-white">{medical}</div>
                  <div className="eq-display text-[12.5px] mt-2 font-medium text-white/90">Medical Aid</div>
                  <div className="eq-display text-[11px] text-white/70 mt-1 opacity-0 group-hover:opacity-100 transition-opacity">Filter records →</div>
                </div>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => handleFilterClick({ category: "All", status: "Draft" })}
                className="eq-focus text-left eq-card eq-card-lift eq-stat-tile p-5 h-full relative overflow-hidden transition-all duration-200 hover:scale-[1.015] active:scale-[0.99] cursor-pointer group"
                title="Click to view and edit Pending drafts"
              >
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{ background: G.pending }}
                />
                <div className="relative h-full flex flex-col justify-between">
                  <div className="flex items-center justify-between mb-3">
                    <div
                      className="flex h-9 w-9 items-center justify-center rounded-xl transition-colors"
                      style={{
                        background: drafts.length
                          ? isDark
                            ? "rgba(248, 113, 113, 0.18)"
                            : "rgba(239, 68, 68, 0.16)"
                          : G.brandSoft,
                      }}
                    >
                      <Clock size={16} color={drafts.length ? (isDark ? "#fca5a5" : "#dc2626") : isDark ? C.brandBright : C.brand} />
                    </div>
                    <ChevronRight size={14} style={{ color: C.textFaint }} className="opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                  </div>
                  <div>
                    <div className="flex items-baseline gap-2.5">
                      <div className="eq-data text-[30px] font-bold leading-none tracking-tight" style={{ color: drafts.length ? (isDark ? "#fdba74" : "#ea580c") : C.text }}>
                        {drafts.length}
                      </div>
                      <div className="eq-display text-[13px] font-semibold" style={{ color: isDark ? "#ffffff" : "#1c1917" }}>
                        {drafts.length ? "Pending drafts" : "No pending drafts"}
                      </div>
                    </div>
                    <div className="eq-display text-[11.5px] font-medium mt-1.5 opacity-90 group-hover:opacity-100 transition-opacity" style={{ color: isDark ? "#fed7aa" : "#ea580c" }}>
                      View drafts →
                    </div>
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setScreen("reports")}
                className="eq-focus text-left eq-card eq-card-lift eq-stat-tile p-5 h-full relative overflow-hidden transition-all duration-200 hover:scale-[1.025] active:scale-[0.98] cursor-pointer group"
                title="Click to open Reports & Analytics"
              >
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{ background: G.reports }}
                />
                <div className="relative h-full flex flex-col justify-between">
                  <div className="flex items-center justify-between mb-3">
                    <div
                      className="flex h-9 w-9 items-center justify-center rounded-xl transition-colors"
                      style={{ background: G.brandSoft }}
                    >
                      <BarChart3 size={16} color={C.brand} />
                    </div>
                    <ChevronRight size={14} style={{ color: C.textFaint }} className="opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                  </div>
                  <div>
                    <div className="flex items-baseline gap-2.5">
                      <div className="eq-data text-[30px] font-bold leading-none tracking-tight" style={{ color: C.text }}>
                        {metrics.transportRatePct}%
                      </div>
                      <div className="eq-display text-[13px] font-semibold" style={{ color: C.text }}>
                        Reports & Analytics
                      </div>
                    </div>
                    <div
                      className="h-1.5 w-full rounded-full overflow-hidden mt-2.5"
                      style={{ background: isDark ? "rgba(255,255,255,0.08)" : "rgba(21,33,16,0.08)" }}
                    >
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${metrics.transportRatePct === 0 ? 0 : Math.min(100, Math.max(8, metrics.transportRatePct))}%`,
                          background: "linear-gradient(90deg, #eab308 0%, #ef4444 50%, #16a34a 100%)",
                        }}
                      />
                    </div>
                    <div className="eq-display text-[11.5px] mt-2 flex items-center justify-between gap-2">
                      <span className="truncate" style={{ color: C.textSoft }}>
                        {metrics.avgArrivalMinutes !== null
                          ? `${metrics.avgArrivalMinutes} min avg scene · ${metrics.filedCount} filed`
                          : `${metrics.filedCount} filed EPCRs`}
                      </span>
                      <span className="shrink-0 font-semibold opacity-80 group-hover:opacity-100 transition-opacity" style={{ color: C.brand }}>
                        Open →
                      </span>
                    </div>
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>

        {/* Severity mix */}
        <div className="eq-card p-5">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
            <div>
              <p className="eq-data text-[10px] tracking-[0.12em] uppercase font-semibold mb-1" style={{ color: C.textFaint }}>
                Severity Distribution
              </p>
              <p className="eq-display text-[13px] font-semibold" style={{ color: C.text }}>
                {periodLabel} · {inPeriod.length} verified reports
              </p>
              <p className="eq-display text-[11px] mt-1" style={{ color: C.textFaint }}>
                Click a severity tier to filter records
              </p>
            </div>
            <div className="flex-1 min-w-[200px] space-y-1.5 select-none">
              <button
                type="button"
                onClick={() => handleFilterClick({ severity: "Critical", status: "Active" })}
                className="w-full flex items-center gap-3 px-3 py-1.5 rounded-xl hover:bg-rose-500/10 active:bg-rose-500/20 hover:ring-1 hover:ring-rose-500/30 transition-all cursor-pointer text-left group select-none"
                title="Filter Critical severity records"
              >
                <span className="eq-display text-[12px] w-16 font-bold" style={{ color: C.critical }}>Critical</span>
                {sevBar(critical, C.critical)}
                <span className="eq-data text-[12px] w-6 text-right font-bold" style={{ color: C.text }}>{critical}</span>
              </button>
              <button
                type="button"
                onClick={() => handleFilterClick({ severity: "Unstable", status: "Active" })}
                className="w-full flex items-center gap-3 px-3 py-1.5 rounded-xl hover:bg-amber-500/10 active:bg-amber-500/20 hover:ring-1 hover:ring-amber-500/30 transition-all cursor-pointer text-left group select-none"
                title="Filter Unstable severity records"
              >
                <span className="eq-display text-[12px] w-16 font-bold" style={{ color: C.unstable }}>Unstable</span>
                {sevBar(unstable, C.unstable)}
                <span className="eq-data text-[12px] w-6 text-right font-bold" style={{ color: C.text }}>{unstable}</span>
              </button>
              <button
                type="button"
                onClick={() => handleFilterClick({ severity: "Stable", status: "Active" })}
                className="w-full flex items-center gap-3 px-3 py-1.5 rounded-xl hover:bg-emerald-500/10 active:bg-emerald-500/20 hover:ring-1 hover:ring-emerald-500/30 transition-all cursor-pointer text-left group select-none"
                title="Filter Stable severity records"
              >
                <span className="eq-display text-[12px] w-16 font-bold" style={{ color: C.stable }}>Stable</span>
                {sevBar(stable, C.stable)}
                <span className="eq-data text-[12px] w-6 text-right font-bold" style={{ color: C.text }}>{stable}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Recent reports & shortcuts */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <SectionCard
              title="Recent Reports"
              eyebrow="Emergency Patient Care Reports"
              action={
                <button
                  onClick={() => setScreen("records")}
                  className="eq-display eq-focus eq-btn inline-flex items-center gap-1 text-[13px] font-semibold rounded-lg px-3 py-1.5 cursor-pointer"
                  style={{ color: C.brand, background: G.brandSoft }}
                >
                  View all <ChevronRight size={13} />
                </button>
              }
              noPad
            >
              {recent.length === 0 ? (
                <p className="eq-display text-[13px] text-center py-10" style={{ color: C.textFaint }}>
                  No reports logged yet. Create your first EPCR.
                </p>
              ) : (
                <div>
                  {recent.map((r, idx) => {
                    const isDraft = r.status === "Draft";
                    const draftBg = isDark ? "rgba(251, 146, 60, 0.11)" : "rgba(251, 146, 60, 0.12)";
                    const draftHover = isDark ? "rgba(251, 146, 60, 0.18)" : "rgba(251, 146, 60, 0.19)";
                    return (
                    <button
                      key={r.id}
                      onClick={() => open(r)}
                      className="eq-focus eq-row w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4 px-4 sm:px-6 py-3.5 text-left group cursor-pointer"
                      style={{
                        borderBottom: idx < recent.length - 1 ? `1px solid ${C.line}` : "none",
                        background: isDraft ? draftBg : undefined,
                        boxShadow: isDraft ? "inset 3px 0 0 #f97316" : undefined,
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = isDraft ? draftHover : rowHover)}
                      onMouseLeave={(e) => (e.currentTarget.style.background = isDraft ? draftBg : "")}
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="relative">
                          <div
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[12px] font-bold text-white shadow-sm"
                            style={{ background: G.brand }}
                          >
                            {initials(r.name || "?")}
                          </div>
                          <span
                            className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2"
                            style={{
                              background:
                                r.severity === "Critical"
                                  ? C.critical
                                  : r.severity === "Unstable"
                                  ? C.unstable
                                  : C.stable,
                              borderColor: isDark ? "#131a15" : "#fff",
                            }}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="eq-display text-[13.5px] font-semibold truncate" style={{ color: C.text }}>
                            {r.name || "Unnamed patient"}
                          </div>
                          <div className="eq-data text-[11px] mt-0.5" style={{ color: C.textFaint }}>
                            {r.id} · {r.barangay || "San Pablo City"} · {fmtStamp(r.lastEditedAt || r.createdAt)}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 ml-4">
                        <Badge tone={severityTone(r.severity)}>{r.severity}</Badge>
                        <Badge tone={statusTone(r.status)}>{r.status}</Badge>
                        <ChevronRight size={14} style={{ color: C.textFaint }} className="opacity-0 group-hover:opacity-100 transition-opacity" />
                      </div>
                    </button>
                    );
                  })}
                </div>
              )}
            </SectionCard>
          </div>

          <div className="space-y-4">
            <SectionCard title="Quick Modules" eyebrow="Navigation">
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { label: "New EPCR", icon: FilePlus2, k: "epcr", accent: true },
                  { label: "Records", icon: FolderOpen, k: "records" },
                  { label: "Search", icon: SearchIcon, k: "search" },
                  ...(isAdmin ? [{ label: "Users", icon: Users, k: "users" }] : []),
                ].map((s) => (
                  <button
                    key={s.k}
                    onClick={() => setScreen(s.k)}
                    className="eq-focus eq-btn flex flex-col items-start gap-2 rounded-xl p-3 text-left cursor-pointer"
                    style={{
                      border: `1px solid ${s.accent ? (isDark ? "rgba(74, 222, 128, 0.35)" : C.brand + "40") : C.line}`,
                      background: s.accent ? G.brandSoft : isDark ? "rgba(255,255,255,0.035)" : "#fafbf7",
                    }}
                  >
                    <div
                      className="flex h-8 w-8 items-center justify-center rounded-lg"
                      style={{ background: s.accent ? C.brand : isDark ? "rgba(74, 222, 128, 0.14)" : C.brand + "18" }}
                    >
                      <s.icon size={15} color={s.accent ? "#fff" : isDark ? C.brandBright : C.brand} />
                    </div>
                    <span className="eq-display text-[12.5px] font-semibold" style={{ color: C.text }}>
                      {s.label}
                    </span>
                  </button>
                ))}
              </div>
            </SectionCard>

            <SectionCard title={`Drafts Queue (${drafts.length})`} eyebrow="Needs Submission">
              {drafts.length === 0 ? (
                <div className="py-4 text-center">
                  <div className="mx-auto mb-2 flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/10">
                    <Check size={16} color={C.stable} />
                  </div>
                  <p className="eq-display text-[13px] font-semibold" style={{ color: C.text }}>Queue Clear</p>
                  <p className="eq-display text-[11.5px] mt-0.5" style={{ color: C.textFaint }}>No pending drafts.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {drafts.slice(0, 4).map((r) => (
                    <button
                      key={r.id}
                      onClick={() => open(r)}
                      className="eq-focus eq-btn w-full flex items-center justify-between rounded-xl px-3.5 py-2.5 text-left cursor-pointer"
                      style={{ border: `1px solid rgba(192,120,32,0.28)`, background: "rgba(192,120,32,0.07)" }}
                    >
                      <div className="min-w-0">
                        <div className="eq-display text-[13px] font-semibold truncate" style={{ color: C.text }}>
                          {r.name || "Unnamed patient"}
                        </div>
                        <div className="eq-data text-[11px]" style={{ color: C.textFaint }}>
                          {r.id} · continue draft
                        </div>
                      </div>
                      <AlertTriangle size={15} color={C.unstable} className="shrink-0 ml-2" />
                    </button>
                  ))}
                </div>
              )}
            </SectionCard>
          </div>
        </div>
      </div>
    </div>
  );
}
