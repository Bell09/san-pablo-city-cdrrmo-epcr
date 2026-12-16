/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Sparkles,
  Printer,
  Check,
  AlertTriangle,
  MapPin,
  Stethoscope,
  FileSpreadsheet,
  FileText,
  Loader2,
} from "lucide-react";
import * as XLSX from "xlsx";
import { motion, AnimatePresence } from "motion/react";
import { useColors } from "./ThemeContext";
import { EpcrRecord, UserAccount, ReportPeriod, ReportStats } from "../types/epcr";
import { BARANGAYS, CATEGORIES } from "../constants/cdrrmo";
import { computeOperationalMetrics } from "../utils/reports";
import { fmtDate } from "../utils/epcr";
import { fetchReportStats, generateNarrative } from "../api/client";
import { TopBar } from "./Shell";
import {
  Badge,
  Field,
  GhostButton,
  PrimaryButton,
  SectionCard,
  SelectInput,
  TextInput,
  severityTone,
  statusTone,
} from "./Primitives";

/** Date range (Manila time) for the current month, quarter, or year. */
function currentPeriodRange(period: ReportPeriod): { start: string; end: string } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "numeric",
  }).formatToParts(new Date());
  const year = Number(parts.find((p) => p.type === "year")?.value ?? "0");
  const month = Number(parts.find((p) => p.type === "month")?.value ?? "1");
  const startMonth =
    period === "Yearly" ? 1 : period === "Quarterly" ? Math.floor((month - 1) / 3) * 3 + 1 : month;
  const spanMonths = period === "Yearly" ? 12 : period === "Quarterly" ? 3 : 1;
  const endIndex = startMonth - 1 + spanMonths;
  const endYear = year + Math.floor(endIndex / 12);
  const endMonth = (endIndex % 12) + 1;
  return {
    start: `${year}-${String(startMonth).padStart(2, "0")}-01`,
    end: `${endYear}-${String(endMonth).padStart(2, "0")}-01`,
  };
}

/** Tweens a displayed integer toward its new value for smooth live updates. */
function AnimatedNumber({
  value,
  suffix = "",
  duration = 500,
}: {
  value: number;
  suffix?: string;
  duration?: number;
}) {
  const [display, setDisplay] = useState(value);
  const displayRef = useRef(value);

  useEffect(() => {
    const from = displayRef.current;
    const to = value;
    if (from === to) return;
    const reduceMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) {
      displayRef.current = to;
      setDisplay(to);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(from + (to - from) * eased);
      displayRef.current = next;
      setDisplay(next);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  return (
    <>
      {display}
      {suffix}
    </>
  );
}

export function ReportsScreen({
  records = [],
  toast,
  user,
  onFilterCategory,
  onNavigateToRecords,
}: {
  records?: EpcrRecord[];
  toast: (msg: string, t?: "success" | "warn" | "info") => void;
  user: UserAccount;
  onFilterCategory?: (category: string) => void;
  onNavigateToRecords?: (filters: {
    category?: string;
    status?: string;
    severity?: string;
    search?: string;
  }) => void;
}) {
  const { C, G, isDark } = useColors();
  const [period, setPeriod] = useState<ReportPeriod>("Monthly");
  const [stats, setStats] = useState<ReportStats | null>(null);
  // Which period the currently rendered stats belong to. It lags `period`
  // while a new period loads so the previous view can stay visible.
  const [statsPeriod, setStatsPeriod] = useState<ReportPeriod>("Monthly");
  const [statsLoading, setStatsLoading] = useState(true);
  const statsCacheRef = useRef<Partial<Record<ReportPeriod, ReportStats>>>({});
  const statsReqRef = useRef(0);

  // Aggregates are computed in Postgres (public.report_stats); RLS scopes them to what this user may see.
  useEffect(() => {
    const reqId = ++statsReqRef.current;
    let alive = true;
    const cached = statsCacheRef.current[period];
    if (cached) {
      setStats(cached);
      setStatsPeriod(period);
      setStatsLoading(false);
      return () => {
        alive = false;
      };
    }
    setStatsLoading(true);
    fetchReportStats(period)
      .then((r) => {
        if (!alive || reqId !== statsReqRef.current) return;
        statsCacheRef.current[period] = r;
        setStats(r);
        setStatsPeriod(period);
        setStatsLoading(false);
      })
      .catch(() => {
        if (!alive || reqId !== statsReqRef.current) return;
        // Keep the last successful stats visible instead of blanking the page.
        setStatsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [period]);

  // Warm the other period views in the background so switching feels instant.
  useEffect(() => {
    let alive = true;
    (["Quarterly", "Yearly"] as ReportPeriod[]).forEach((p) => {
      if (statsCacheRef.current[p]) return;
      fetchReportStats(p)
        .then((r) => {
          if (alive) statsCacheRef.current[p] = r;
        })
        .catch(() => {
          // Prefetch is best-effort; selecting the period will fetch it again.
        });
    });
    return () => {
      alive = false;
    };
  }, []);

  const [aiState, setAiState] = useState<"idle" | "loading" | "ready" | "approved" | "failed">("idle");
  const [approvedBy, setApprovedBy] = useState("");
  const [narrative, setNarrative] = useState("");
  const [aiWarning, setAiWarning] = useState("");
  const [narrativeSource, setNarrativeSource] = useState("");

  // Summary Report Generator & Preview state
  const [repFrom, setRepFrom] = useState("");
  const [repTo, setRepTo] = useState("");
  const [repCategory, setRepCategory] = useState("All");
  const [repBarangay, setRepBarangay] = useState("All");
  const [generatedReport, setGeneratedReport] = useState<{
    generatedAt: string;
    from: string;
    to: string;
    category: string;
    barangay: string;
    items: EpcrRecord[];
  } | null>(() => ({
    generatedAt: new Date().toLocaleString(),
    from: "",
    to: "",
    category: "All",
    barangay: "All",
    items: records,
  }));

  const filterForReport = (from: string, to: string, cat: string, brgy: string) =>
    records.filter((r) => {
      if (from && r.date < from) return false;
      if (to && r.date > to) return false;
      if (cat !== "All" && r.category !== cat) return false;
      if (brgy !== "All" && r.barangay !== brgy) return false;
      return true;
    });

  const handleGenerateSummaryReport = () => {
    const items = filterForReport(repFrom, repTo, repCategory, repBarangay);
    setGeneratedReport({
      generatedAt: new Date().toLocaleString(),
      from: repFrom,
      to: repTo,
      category: repCategory,
      barangay: repBarangay,
      items,
    });
    toast(`Generated summary report (${items.length} matching record${items.length === 1 ? "" : "s"}).`, "success");
  };

  const handleExportExcel = () => {
    const scope = generatedReport ?? {
      generatedAt: new Date().toLocaleString(),
      from: repFrom,
      to: repTo,
      category: repCategory,
      barangay: repBarangay,
      items: filterForReport(repFrom, repTo, repCategory, repBarangay),
    };
    const scopeMetrics = computeOperationalMetrics(scope.items);
    const summaryRows = [
      { Metric: "Generated At", Value: scope.generatedAt },
      { Metric: "Generated By", Value: user.name },
      { Metric: "Date From", Value: scope.from || "All dates" },
      { Metric: "Date To", Value: scope.to || "All dates" },
      { Metric: "Incident Category", Value: scope.category },
      { Metric: "Barangay", Value: scope.barangay },
      { Metric: "Total Matching Records", Value: scope.items.length },
      { Metric: "Submitted / Active EPCRs", Value: scopeMetrics.filedCount },
      { Metric: "Pending Drafts", Value: scopeMetrics.draftCount },
      { Metric: "Hospital Transport Rate (%)", Value: `${scopeMetrics.transportRatePct}%` },
      { Metric: "Critical Cases", Value: scopeMetrics.severity.critical },
      { Metric: "Unstable Cases", Value: scopeMetrics.severity.unstable },
      { Metric: "Stable Cases", Value: scopeMetrics.severity.stable },
      { Metric: "Executive Narrative", Value: narrative },
    ];
    const recordRows = scope.items.map((r) => ({
      "Incident ID": r.id,
      "Incident Date": r.date,
      "Patient Name": r.name || "Unnamed patient",
      Barangay: r.barangay || "—",
      Category: r.category,
      Severity: r.severity,
      Status: r.status,
      Disposition: r.disposition || "—",
      Facility: r.facility || "—",
      Responders: r.responders || r.ownerName,
    }));

    const wb = XLSX.utils.book_new();
    const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
    const wsRecords = XLSX.utils.json_to_sheet(
      recordRows.length > 0 ? recordRows : [{ Message: "No records matched the selected filters." }]
    );
    XLSX.utils.book_append_sheet(wb, wsSummary, "Summary");
    XLSX.utils.book_append_sheet(wb, wsRecords, "Incident Records");
    const stamp = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `CDRRMO-EPCR-Report-${stamp}.xlsx`);
    toast("Excel report (.xlsx) exported successfully.", "success");
  };

  const chartData = stats?.series ?? [];

  // Barangay frequency follows the same current month/quarter/year scope as
  // Category Distribution instead of the entire 6-bucket backend window.
  const byBarangay = useMemo(() => {
    const { start, end } = currentPeriodRange(statsPeriod);
    const counts = new Map<string, number>();
    for (const r of records) {
      if (r.status === "Draft") continue;
      if (!r.date || r.date < start || r.date >= end) continue;
      const name = r.barangay?.trim() || "Unspecified";
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return Array.from(counts, ([barangay, count]) => ({ barangay, count }))
      .sort((a, b) => b.count - a.count || a.barangay.localeCompare(b.barangay))
      .slice(0, 6)
      .map((b, i) => ({ ...b, flag: i < 2 }));
  }, [records, statsPeriod]);
  const hotspots = byBarangay.filter((b) => b.flag);

  // Category Distribution reflects the current month/quarter/year (the latest
  // bucket in the trend series), while the bar chart shows the 6-bucket trend.
  const currentScope = chartData[chartData.length - 1];
  const scopeTotals = {
    crash: currentScope?.crash ?? 0,
    fire: currentScope?.fire ?? 0,
    medical: currentScope?.medical ?? 0,
  };
  const scopeLabel =
    statsPeriod === "Monthly" ? "This Month" : statsPeriod === "Quarterly" ? "This Quarter" : "This Year";
  const periodTotal = scopeTotals.crash + scopeTotals.fire + scopeTotals.medical;

  const metrics = useMemo(() => computeOperationalMetrics(records), [records]);

  const dist = [
    { label: "Road Crash", value: scopeTotals.crash, color: C.unstable },
    { label: "Fire Incident", value: scopeTotals.fire, color: C.critical },
    { label: "Medical Assistance", value: scopeTotals.medical, color: C.stable },
  ];
  const distTotal = dist.reduce((s, d) => s + d.value, 0) || 1;

  const handleGenerateNarrative = async () => {
    setAiState("loading");
    try {
      // The edge function recomputes aggregates server-side for this period.
      const res = await generateNarrative(period);

      if (!res?.narrative?.trim()) throw new Error("The AI service returned an empty report.");
      setNarrative(res.narrative);
      setNarrativeSource(res.source || "fallback");
      setAiWarning(res.warning || "");
      setAiState("ready");
      if (res.source?.startsWith("gemini")) {
        toast(
          res.warning
            ? `Narrative generated with ${res.source}. ${res.warning}`
            : "Gemini AI narrative generated. Review it before approval.",
          res.warning ? "info" : "success",
        );
      } else {
        toast(
          res.warning
            ? `Template summary used. ${res.warning} Review before approving.`
            : "A statistics-based template was generated. Review it before approval.",
          "warn",
        );
      }
    } catch (error) {
      setAiState("failed");
      setAiWarning(error instanceof Error ? error.message : "Unknown AI drafting error.");
      toast("AI drafting failed. Check the message in the narrative section.", "warn");
    }
  };

  const trackBg = isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)";

  return (
    <div>
      <TopBar
        eyebrow="Periodic Analytics & Reporting"
        title="Reports & Analytics"
        right={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <AnimatePresence initial={false}>
              {statsLoading && (
                <motion.span
                  key="stats-loading"
                  role="status"
                  aria-live="polite"
                  initial={{ opacity: 0, y: -4, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.96 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="eq-display inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold"
                  style={{
                    background: G.brandSoft,
                    color: isDark ? C.brandBright : C.brand,
                    border: `1px solid ${C.line}`,
                  }}
                >
                  <Loader2 size={12} className="animate-spin" />
                  Updating
                </motion.span>
              )}
            </AnimatePresence>
            <div className="flex rounded-xl border overflow-hidden p-0.5" style={{ borderColor: C.lineStrong, background: C.fieldBg }}>
              {(["Monthly", "Quarterly", "Yearly"] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => setPeriod(p)}
                  className="eq-display eq-focus eq-btn px-2.5 sm:px-3.5 py-1.5 text-[12px] sm:text-[13px] font-semibold rounded-lg cursor-pointer"
                  style={{
                    background: period === p ? C.brand : "transparent",
                    color: period === p ? "#fff" : C.textSoft,
                    boxShadow: period === p ? "0 1px 4px rgba(0,0,0,0.12)" : "none",
                  }}
                >
                  {p}
                </button>
              ))}
            </div>
            <GhostButton
              icon={FileSpreadsheet}
              onClick={handleExportExcel}
            >
              Export Excel
            </GhostButton>
            <GhostButton
              icon={Printer}
              onClick={() => {
                toast("Opening print dialog — select 'Save as PDF' to export.", "info");
                setTimeout(() => window.print(), 350);
              }}
            >
              Export PDF
            </GhostButton>
          </div>
        }
      />

      <div className="p-4 sm:p-6 lg:p-8 space-y-5 sm:space-y-6 eq-enter">
        {/* Main Charts Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <motion.div
            className="lg:col-span-3"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          >
            <SectionCard title="Emergency Incidents by Category" eyebrow={`${statsPeriod} Statistical Breakdown`}>
              <div
                className="eq-reports-top-card-body"
                style={{ opacity: statsLoading ? 0.55 : 1, transition: "opacity 200ms ease" }}
              >
                <SvgGroupedBarChart
                  periodKey={statsPeriod}
                  data={chartData}
                  series={[
                    { dataKey: "crash", name: "Road Crash", fill: C.unstable },
                    { dataKey: "fire", name: "Fire Incident", fill: C.critical },
                    { dataKey: "medical", name: "Medical Assistance", fill: C.stable },
                  ]}
                  C={C}
                  onBarClick={onFilterCategory}
                />
              </div>
            </SectionCard>
          </motion.div>

          <motion.div
            className="lg:col-span-2"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          >
            <SectionCard title="Barangay Incident Frequency" eyebrow="High-Risk Hotspot Tracking">
              <div
                className="eq-reports-top-card-body"
                style={{ opacity: statsLoading ? 0.55 : 1, transition: "opacity 200ms ease" }}
              >
                <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden eq-scroll space-y-3 pr-0.5">
                  {byBarangay.map((b, i) => (
                    <motion.div
                      key={b.barangay}
                      layout
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.36, delay: 0.08 + i * 0.04, ease: [0.16, 1, 0.3, 1] }}
                      className="rounded-lg px-1.5 py-0.5 -mx-1.5 transition-colors hover:bg-black/[0.025] dark:hover:bg-white/[0.03]"
                    >
                      <div className="flex items-center gap-2.5 mb-1">
                        <span className="eq-data text-[11px] w-5 font-bold" style={{ color: C.textFaint }}>
                          {String(i + 1).padStart(2, "0")}
                        </span>
                        <MapPin size={13} style={{ color: b.flag ? C.critical : C.textFaint }} className="shrink-0" />
                        <span className="eq-display text-[13px] flex-1 font-medium" style={{ color: C.text }}>
                          {b.barangay}
                        </span>
                        <span className="eq-data text-[13px] font-bold" style={{ color: b.flag ? C.critical : C.textSoft }}>
                          <AnimatedNumber value={b.count} />
                        </span>
                      </div>
                      <div className="h-2 rounded-full ml-7 overflow-hidden" style={{ background: trackBg }}>
                        <motion.div
                          className="h-full rounded-full"
                          initial={{ width: "0%" }}
                          animate={{ width: `${Math.min(100, (b.count / 20) * 100)}%` }}
                          transition={{ duration: 0.65, delay: 0.14 + i * 0.06, ease: [0.16, 1, 0.3, 1] }}
                          style={{
                            background: b.flag ? C.critical : C.brand,
                          }}
                        />
                      </div>
                    </motion.div>
                  ))}

                  {byBarangay.length === 0 && (
                    <p className="eq-display text-[13px] py-6 text-center" style={{ color: C.textFaint }}>
                      No barangay statistics available for this period.
                    </p>
                  )}
                </div>

                {hotspots.length > 0 && (
                  <div
                    className="shrink-0 flex items-start gap-2.5 rounded-xl p-3 mt-3 border"
                    style={{ background: "rgba(184,48,48,0.08)", borderColor: "rgba(184,48,48,0.2)" }}
                  >
                    <AlertTriangle size={15} className="mt-0.5 shrink-0" color={C.critical} />
                    <span className="eq-display text-[12px] leading-snug" style={{ color: C.critical }}>
                      <strong>Preventive Action Threshold:</strong> {hotspots.map((h) => `${h.barangay} (${h.count})`).join(" and ")} lead incident volume this period. Targeted traffic and safety measures recommended per PRD Section 7.5.
                    </span>
                  </div>
                )}
              </div>
            </SectionCard>
          </motion.div>
        </div>

        {/* Distribution overview */}
        <SectionCard title="Category Distribution" eyebrow={`Total ${periodTotal} Incidents ${scopeLabel}`}>
          <div
            className="flex flex-col sm:flex-row items-center gap-6 sm:gap-8"
            style={{ opacity: statsLoading ? 0.55 : 1, transition: "opacity 200ms ease" }}
          >
            <div className="shrink-0">
              <SvgDonutChart
                data={dist.map((d) => ({ name: d.label, value: d.value, fill: d.color }))}
                C={C}
                onSliceClick={onFilterCategory}
              />
            </div>
            <div className="flex-1 w-full space-y-4">
              {dist.map((item) => (
                <div key={item.label}>
                  <div className="flex items-center gap-2.5 mb-1.5">
                    <div className="h-3 w-3 rounded-full shrink-0" style={{ background: item.color }} />
                    <span className="eq-display text-[13.5px] flex-1 font-semibold" style={{ color: C.text }}>
                      {item.label}
                    </span>
                    <span className="eq-data text-[12px]" style={{ color: C.textFaint }}>
                      <AnimatedNumber value={Math.round((item.value / distTotal) * 100)} suffix="%" />
                    </span>
                    <span className="eq-data text-[15px] font-bold w-12 text-right" style={{ color: C.text }}>
                      <AnimatedNumber value={item.value} />
                    </span>
                  </div>
                  <div className="h-2 rounded-full overflow-hidden" style={{ background: trackBg }}>
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.round((item.value / distTotal) * 100)}%`,
                        background: item.color,
                      }}
                    />
                  </div>
                </div>
              ))}
              <div className="pt-3 flex items-center justify-between border-t" style={{ borderColor: C.line }}>
                <span className="eq-display text-[13px] font-medium" style={{ color: C.textSoft }}>
                  Total Responses {scopeLabel}
                </span>
                <span className="eq-data text-[22px] font-bold" style={{ color: C.text }}>
                  <AnimatedNumber value={periodTotal} duration={560} />
                </span>
              </div>
            </div>
          </div>
        </SectionCard>

        {/* Clinical Acuity */}
        <SectionCard
          title="Clinical Acuity"
          eyebrow={`${metrics.filedCount} Filed EPCRs · Click a severity tier to filter records`}
          action={<Stethoscope size={16} style={{ color: C.textFaint }} />}
        >
          <div className="space-y-2">
            {[
              { tier: "Critical" as const, count: metrics.severity.critical, color: C.critical },
              { tier: "Unstable" as const, count: metrics.severity.unstable, color: C.unstable },
              { tier: "Stable" as const, count: metrics.severity.stable, color: C.stable },
            ].map((row) => {
              const pct = metrics.filedCount ? Math.round((row.count / metrics.filedCount) * 100) : 0;
              return (
                <button
                  key={row.tier}
                  type="button"
                  onClick={() => onNavigateToRecords?.({ severity: row.tier, status: "Active" })}
                  className="eq-focus w-full flex items-center gap-3 rounded-xl px-2.5 py-1.5 text-left transition-colors cursor-pointer hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
                  title={`Filter ${row.tier} records`}
                >
                  <span className="eq-display text-[12.5px] w-16 font-semibold" style={{ color: row.color }}>
                    {row.tier}
                  </span>
                  <div className="h-2 flex-1 rounded-full overflow-hidden" style={{ background: trackBg }}>
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${pct}%`, background: row.color }}
                    />
                  </div>
                  <span className="eq-data text-[12px] w-16 text-right" style={{ color: C.textSoft }}>
                    <strong style={{ color: C.text }}>{row.count}</strong> · {pct}%
                  </span>
                </button>
              );
            })}
          </div>
        </SectionCard>

        {/* Summary Report Generator & Preview */}
        <SectionCard
          title="Summary Report Generator"
          eyebrow="Filter & Preview Official EPCR Summary"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <GhostButton icon={FileSpreadsheet} onClick={handleExportExcel}>
                Export Excel
              </GhostButton>
              <PrimaryButton icon={FileText} onClick={handleGenerateSummaryReport}>
                Generate Report
              </PrimaryButton>
            </div>
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 mb-5">
            <Field label="From Date">
              <TextInput
                type="date"
                aria-label="Report start date"
                value={repFrom}
                onChange={(e) => setRepFrom(e.target.value)}
              />
            </Field>
            <Field label="To Date">
              <TextInput
                type="date"
                aria-label="Report end date"
                value={repTo}
                onChange={(e) => setRepTo(e.target.value)}
              />
            </Field>
            <Field label="Incident Type">
              <SelectInput
                aria-label="Incident type filter"
                value={repCategory}
                onChange={(e) => setRepCategory(e.target.value)}
              >
                <option value="All">All Incident Types</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </SelectInput>
            </Field>
            <Field label="Barangay">
              <SelectInput
                aria-label="Barangay filter"
                value={repBarangay}
                onChange={(e) => setRepBarangay(e.target.value)}
              >
                <option value="All">All Barangays</option>
                {BARANGAYS.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </SelectInput>
            </Field>
          </div>

          {generatedReport && (
            <div
              className="rounded-xl border p-4 sm:p-5 space-y-4"
              style={{ borderColor: C.lineStrong, background: isDark ? "rgba(255,255,255,0.025)" : "#fafbf7" }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b" style={{ borderColor: C.line }}>
                <div>
                  <p className="eq-data text-[10px] uppercase tracking-[0.12em] font-semibold" style={{ color: C.textFaint }}>
                    Report Preview
                  </p>
                  <h4 className="eq-display text-[14.5px] font-bold" style={{ color: C.text }}>
                    San Pablo City CDRRMO Incident Summary ({generatedReport.items.length} Record{generatedReport.items.length === 1 ? "" : "s"})
                  </h4>
                </div>
                <span className="eq-data text-[11px]" style={{ color: C.textFaint }}>
                  Scope: {generatedReport.from || "Start"} to {generatedReport.to || "Present"} · {generatedReport.category} · {generatedReport.barangay}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-lg p-3 border" style={{ borderColor: C.line, background: G.panel }}>
                  <div className="eq-data text-[10px] uppercase" style={{ color: C.textFaint }}>Total</div>
                  <div className="eq-data text-[20px] font-bold mt-0.5" style={{ color: C.text }}>{generatedReport.items.length}</div>
                </div>
                <div className="rounded-lg p-3 border" style={{ borderColor: C.line, background: G.panel }}>
                  <div className="eq-data text-[10px] uppercase" style={{ color: C.textFaint }}>Road Crash</div>
                  <div className="eq-data text-[20px] font-bold mt-0.5" style={{ color: C.unstable }}>
                    {generatedReport.items.filter((r) => r.category === "Road Crash").length}
                  </div>
                </div>
                <div className="rounded-lg p-3 border" style={{ borderColor: C.line, background: G.panel }}>
                  <div className="eq-data text-[10px] uppercase" style={{ color: C.textFaint }}>Fire</div>
                  <div className="eq-data text-[20px] font-bold mt-0.5" style={{ color: C.critical }}>
                    {generatedReport.items.filter((r) => r.category === "Fire Incident").length}
                  </div>
                </div>
                <div className="rounded-lg p-3 border" style={{ borderColor: C.line, background: G.panel }}>
                  <div className="eq-data text-[10px] uppercase" style={{ color: C.textFaint }}>Medical Aid</div>
                  <div className="eq-data text-[20px] font-bold mt-0.5" style={{ color: C.stable }}>
                    {generatedReport.items.filter((r) => r.category === "Medical Assistance").length}
                  </div>
                </div>
              </div>

              {generatedReport.items.length === 0 ? (
                <p className="eq-display text-[13px] py-4 text-center" style={{ color: C.textFaint }}>
                  No incidents matched the selected report filters.
                </p>
              ) : (
                <div className="overflow-x-auto eq-scroll rounded-lg border" style={{ borderColor: C.line }}>
                  <table className="w-full text-left">
                    <thead>
                      <tr style={{ background: isDark ? "rgba(255,255,255,0.03)" : "#f3f6ee", borderBottom: `1px solid ${C.line}` }}>
                        {["Incident ID", "Date", "Patient", "Barangay", "Category", "Severity", "Status"].map((h) => (
                          <th key={h} className="eq-data py-2.5 px-3 text-[10px] uppercase tracking-wider font-semibold" style={{ color: C.textFaint }}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {generatedReport.items.slice(0, 8).map((r) => (
                        <tr key={r.id} style={{ borderBottom: `1px solid ${C.line}` }}>
                          <td className="py-2.5 px-3 eq-data text-[12px] font-bold" style={{ color: isDark ? C.brandBright : C.brand }}>{r.id}</td>
                          <td className="py-2.5 px-3 eq-data text-[12px] whitespace-nowrap" style={{ color: C.textSoft }}>{fmtDate(r.date)}</td>
                          <td className="py-2.5 px-3 eq-display text-[12.5px] font-medium" style={{ color: C.text }}>{r.name || "Unnamed patient"}</td>
                          <td className="py-2.5 px-3 eq-display text-[12px]" style={{ color: C.textSoft }}>{r.barangay || "—"}</td>
                          <td className="py-2.5 px-3 eq-display text-[12px]" style={{ color: C.textSoft }}>{r.category}</td>
                          <td className="py-2.5 px-3"><Badge tone={severityTone(r.severity)}>{r.severity}</Badge></td>
                          <td className="py-2.5 px-3"><Badge tone={statusTone(r.status)}>{r.status}</Badge></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </SectionCard>

        {/* Executive Narrative Report with Gemini AI Drafting (PRD 7.5 & 11.4) */}
        <SectionCard
          title="Executive Narrative Summary"
          eyebrow={
            aiState === "approved"
              ? `Approved by ${approvedBy}`
              : aiState === "ready"
              ? (narrativeSource.startsWith("gemini")
                  ? "Generated by Google Gemini AI · Awaiting Review & Approval"
                  : "Template fallback · Awaiting Review & Approval")
              : "Generate a report from verified aggregate statistics"
          }
          action={
            <GhostButton
              icon={Sparkles}
              disabled={aiState === "loading"}
              onClick={handleGenerateNarrative}
            >
              {aiState === "loading" ? "Generating with Gemini…" : "Generate AI Draft"}
            </GhostButton>
          }
        >
          {aiWarning && (
            <div
              role="status"
              className="rounded-xl px-3.5 py-2.5 mb-3 text-[12.5px] border"
              style={{ background: "rgba(192,120,24,0.08)", color: C.unstable, borderColor: "rgba(192,120,24,0.25)" }}
            >
              <strong>{narrativeSource.startsWith("gemini") ? "Notice:" : "Gemini fallback:"}</strong> {aiWarning}
            </div>
          )}

          {aiState === "ready" && (
            <div
              className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 mb-3 text-[12.5px] border"
              style={{ background: G.brandSoft, color: isDark ? C.brandBright : C.brand, borderColor: C.lineStrong }}
            >
              <Sparkles size={14} className="shrink-0" />
              <span>
                <strong>Draft Ready:</strong> Review and adjust the generated narrative below. Click "Approve & Save" to seal it into the official report.
              </span>
            </div>
          )}

          <textarea
            value={narrative}
            placeholder="Click &quot;Generate AI Draft&quot; to create a narrative from this period's statistics, or type your own."
            disabled={aiState === "loading"}
            onChange={(e) => {
              setNarrative(e.target.value);
              if (aiState === "approved") setAiState("idle");
            }}
            rows={6}
            className="eq-display eq-input eq-narrative-white w-full p-4 text-[13.5px] leading-relaxed resize-none rounded-xl"
            style={{ opacity: aiState === "loading" ? 0.5 : 1 }}
          />

          <div className="flex items-center justify-between mt-3 gap-4 flex-wrap">
            <p className="eq-display text-[12px]" style={{ color: C.textFaint }}>
              {narrativeSource.startsWith("gemini")
                ? "Generated by Gemini using aggregate incident statistics only. Review all figures and recommendations before approval."
                : "Only aggregate incident statistics are used. Template output is not AI-generated; review all figures before approval."}
            </p>
            <PrimaryButton
              icon={Check}
              disabled={aiState === "loading" || !narrative.trim()}
              onClick={() => {
                setAiState("approved");
                setApprovedBy(user.name);
                toast("Executive narrative approved and saved to report.");
              }}
            >
              Approve & Save Narrative
            </PrimaryButton>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}

function SvgGroupedBarChart({
  periodKey,
  data,
  series,
  C,
  onBarClick,
}: {
  periodKey: string;
  data: Array<{ period: string; crash: number; fire: number; medical: number }>;
  series: Array<{ dataKey: string; name: string; fill: string }>;
  C: { line: string; textFaint: string; textSoft: string; text: string; fieldBg: string; lineStrong: string };
  onBarClick?: (category: string) => void;
}) {
  const [hoveredGroup, setHoveredGroup] = useState<number | null>(null);
  const [hoveredSeries, setHoveredSeries] = useState<string | null>(null);
  const uid = React.useId().replace(/:/g, "");

  if (data.length === 0) {
    return (
      <div
        className="eq-reports-chart-empty eq-display text-[13px] flex items-center justify-center text-center"
        style={{ color: C.textFaint, minHeight: 320, padding: "24px 0" }}
      >
        No statistics available for this period.
      </div>
    );
  }

  const W = 640;
  const H = 320;
  const padL = 42;
  const padR = 16;
  const padT = 28;
  const padB = 38;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;

  const maxVal = Math.max(
    0,
    ...data.flatMap((d) => series.map((s) => Number((d as unknown as Record<string, number>)[s.dataKey]) || 0))
  );
  const stepUnit = maxVal > 120 ? 50 : maxVal > 60 ? 20 : 10;
  const yMax = Math.ceil((maxVal * 1.08) / stepUnit) * stepUnit || 10;
  const gridVals = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * yMax));

  const groupW = chartW / data.length;
  const groupPad = groupW * 0.2;
  const totalBarW = groupW - groupPad * 2;
  const barGap = 5;
  const barW = Math.max(8, (totalBarW - barGap * (series.length - 1)) / series.length);
  const baseY = padT + chartH;

  const topRoundedBarPath = (x: number, y: number, w: number, h: number, radius: number) => {
    if (h <= 0) return "";
    const r = Math.min(radius, w / 2, h);
    return [
      `M ${x} ${y + h}`,
      `L ${x} ${y + r}`,
      `Q ${x} ${y} ${x + r} ${y}`,
      `L ${x + w - r} ${y}`,
      `Q ${x + w} ${y} ${x + w} ${y + r}`,
      `L ${x + w} ${y + h}`,
      "Z",
    ].join(" ");
  };

  const activeData = hoveredGroup !== null ? data[hoveredGroup] : null;
  const activeTotal = activeData
    ? series.reduce((sum, s) => sum + (Number((activeData as unknown as Record<string, number>)[s.dataKey]) || 0), 0)
    : 0;
  const placeLeft = hoveredGroup !== null && hoveredGroup >= Math.floor(data.length / 2);
  const tipX =
    hoveredGroup === null
      ? 0
      : placeLeft
      ? padL + hoveredGroup * groupW - 6
      : padL + (hoveredGroup + 1) * groupW + 6;
  const tipAlign = placeLeft ? "-100%" : "0%";

  return (
    <div className="eq-reports-chart-root" style={{ position: "relative", width: "100%", display: "flex", flexDirection: "column" }}>
      <svg
        className="eq-reports-bar-svg"
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: "100%", height: "auto", maxHeight: H, display: "block", overflow: "visible" }}
        onMouseLeave={() => setHoveredGroup(null)}
      >
        <defs>
          {series.map((s, si) => (
            <linearGradient key={s.dataKey} id={`${uid}-grad-${si}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.fill} stopOpacity={1} />
              <stop offset="100%" stopColor={s.fill} stopOpacity={0.72} />
            </linearGradient>
          ))}
        </defs>

        {/* Horizontal gridlines & Y-axis labels */}
        {gridVals.map((v, i) => {
          const y = padT + chartH - (v / yMax) * chartH;
          const isZero = i === 0;
          return (
            <g key={i}>
              <line
                x1={padL}
                y1={y}
                x2={W - padR}
                y2={y}
                stroke={isZero ? C.lineStrong : C.line}
                strokeWidth={isZero ? 1.25 : 1}
                strokeDasharray={isZero ? undefined : "3 4"}
                opacity={isZero ? 0.9 : 0.75}
              />
              <text
                x={padL - 10}
                y={y + 4}
                textAnchor="end"
                fontSize={11}
                fontWeight={500}
                fontFamily="IBM Plex Mono, ui-monospace, monospace"
                fill={C.textFaint}
              >
                {v}
              </text>
            </g>
          );
        })}

        {/* Period columns & bars */}
        {data.map((d, gi) => {
          const colX = padL + gi * groupW;
          const groupX = colX + groupPad;
          const isGroupHovered = hoveredGroup === gi;
          const dimGroup = hoveredGroup !== null && !isGroupHovered;

          return (
            <g
              key={d.period}
              onMouseEnter={() => setHoveredGroup(gi)}
              style={{ cursor: "pointer" }}
            >
              {/* Full-column hover backdrop */}
              <rect
                x={colX + 4}
                y={padT - 6}
                width={groupW - 8}
                height={chartH + 10}
                rx={10}
                fill={isGroupHovered ? C.line : "transparent"}
                opacity={isGroupHovered ? 0.45 : 0}
                className="transition-opacity duration-150"
              />

              {series.map((s, si) => {
                const val = Number((d as unknown as Record<string, number>)[s.dataKey]) || 0;
                const rawH = (val / yMax) * chartH;
                const bH = val > 0 ? Math.max(rawH, 4) : 0;
                const bX = groupX + si * (barW + barGap);
                const bY = baseY - bH;
                const dimSeries = hoveredSeries !== null && hoveredSeries !== s.dataKey;
                const barOpacity = dimGroup || dimSeries ? 0.28 : 1;

                return (
                  <g
                    key={s.dataKey}
                    onClick={onBarClick ? () => onBarClick(s.name) : undefined}
                    style={{ cursor: onBarClick ? "pointer" : undefined }}
                  >
                    {bH > 0 ? (
                      <motion.path
                        key={`${periodKey}-${d.period}-${s.dataKey}`}
                        d={topRoundedBarPath(bX, bY, barW, bH, 6)}
                        fill={`url(#${uid}-grad-${si})`}
                        initial={{ scaleY: 0, opacity: 0.35 }}
                        animate={{ scaleY: 1, opacity: barOpacity }}
                        transition={{
                          scaleY: {
                            duration: 0.52,
                            delay: gi * 0.045 + si * 0.025,
                            ease: [0.16, 1, 0.3, 1],
                          },
                          opacity: { duration: 0.2 },
                        }}
                        role={onBarClick ? "button" : undefined}
                        tabIndex={onBarClick ? 0 : undefined}
                        aria-label={onBarClick ? `Filter Search & Retrieval by ${s.name} (${d.period})` : undefined}
                        style={{
                          outline: "none",
                          transformOrigin: `${bX + barW / 2}px ${baseY}px`,
                          transformBox: "view-box",
                        }}
                        onKeyDown={(e) => {
                          if (onBarClick && (e.key === "Enter" || e.key === " ")) {
                            e.preventDefault();
                            onBarClick(s.name);
                          }
                        }}
                      >
                        {onBarClick && <title>{`Filter ${s.name} in Search & Retrieval`}</title>}
                      </motion.path>
                    ) : (
                      <line
                        x1={bX + 2}
                        y1={baseY - 1}
                        x2={bX + barW - 2}
                        y2={baseY - 1}
                        stroke={s.fill}
                        strokeWidth={2}
                        strokeLinecap="round"
                        opacity={barOpacity * 0.45}
                      />
                    )}

                    {/* Value readout directly above bars on hovered column */}
                    {isGroupHovered && (
                      <motion.text
                        x={bX + barW / 2}
                        y={Math.max(padT - 8, bY - 6)}
                        textAnchor="middle"
                        fontSize={10}
                        fontWeight={700}
                        fontFamily="IBM Plex Mono, ui-monospace, monospace"
                        fill={s.fill}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: dimSeries ? 0.35 : 1, y: 0 }}
                        transition={{ duration: 0.16, ease: "easeOut" }}
                      >
                        {val}
                      </motion.text>
                    )}
                  </g>
                );
              })}

              {/* X-axis period label */}
              <text
                x={colX + groupW / 2}
                y={H - padB + 22}
                textAnchor="middle"
                fontSize={12}
                fontWeight={isGroupHovered ? 700 : 500}
                fill={isGroupHovered ? C.text : C.textFaint}
                className="transition-colors duration-150"
              >
                {d.period}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Floating summary tooltip */}
      <AnimatePresence>
        {activeData && (
          <div
            style={{
              position: "absolute",
              pointerEvents: "none",
              left: `${(tipX / W) * 100}%`,
              top: 8,
              transform: `translate(${tipAlign}, 0)`,
              zIndex: 10,
            }}
          >
            <motion.div
              key={activeData.period}
              initial={{ opacity: 0, y: 6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.96 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              style={{
                background: C.fieldBg,
                border: `1px solid ${C.lineStrong}`,
                borderRadius: 10,
                padding: "8px 12px",
                fontSize: 12,
                boxShadow: "0 10px 24px rgba(0,0,0,0.18)",
                whiteSpace: "nowrap",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 16,
                  paddingBottom: 5,
                  marginBottom: 5,
                  borderBottom: `1px solid ${C.line}`,
                }}
              >
                <span style={{ fontWeight: 700, color: C.text }}>{activeData.period}</span>
                <span style={{ fontWeight: 700, fontFamily: "IBM Plex Mono, monospace", color: C.textSoft }}>
                  {activeTotal} total
                </span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                {series.map((s) => (
                  <div key={s.dataKey} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: s.fill }} />
                    <span style={{ color: C.textSoft, flex: 1 }}>{s.name}</span>
                    <span style={{ fontWeight: 700, fontFamily: "IBM Plex Mono, monospace", color: C.text }}>
                      {String((activeData as unknown as Record<string, number>)[s.dataKey])}
                    </span>
                  </div>
                ))}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Interactive series legend */}
      <div style={{ display: "flex", justifyContent: "center", gap: 18, marginTop: 10, flexWrap: "wrap", flexShrink: 0 }}>
        {series.map((s) => {
          const isDimmed = hoveredSeries !== null && hoveredSeries !== s.dataKey;
          return (
            <div
              key={s.dataKey}
              onMouseEnter={() => setHoveredSeries(s.dataKey)}
              onMouseLeave={() => setHoveredSeries(null)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 7,
                fontSize: 12.5,
                fontWeight: 600,
                color: hoveredSeries === s.dataKey ? C.text : C.textSoft,
                opacity: isDimmed ? 0.45 : 1,
                cursor: "pointer",
                transition: "opacity 150ms ease, color 150ms ease",
              }}
            >
              <span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: s.fill }} />
              {s.name}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SvgDonutChart({
  data,
  C,
  onSliceClick,
}: {
  data: Array<{ name: string; value: number; fill: string }>;
  C: { text: string; textFaint: string };
  onSliceClick?: (category: string) => void;
}) {
  const [hovered, setHovered] = useState<string | null>(null);
  const size = 200;
  const cx = 100;
  const cy = 100;
  const R = 85;
  const ir = 55;
  const gap = 0.04;
  const total = data.reduce((s, d) => s + d.value, 0) || 1;

  let angle = -Math.PI / 2;
  const slices = data.map((d) => {
    const sweep = (d.value / total) * (2 * Math.PI) - gap;
    const start = angle;
    angle += sweep + gap;
    const end = start + sweep;
    const large = sweep > Math.PI ? 1 : 0;
    const path = [
      `M ${cx + R * Math.cos(start)} ${cy + R * Math.sin(start)}`,
      `A ${R} ${R} 0 ${large} 1 ${cx + R * Math.cos(end)} ${cy + R * Math.sin(end)}`,
      `L ${cx + ir * Math.cos(end)} ${cy + ir * Math.sin(end)}`,
      `A ${ir} ${ir} 0 ${large} 0 ${cx + ir * Math.cos(start)} ${cy + ir * Math.sin(start)}`,
      "Z",
    ].join(" ");
    return { ...d, path };
  });

  const hoveredSlice = hovered ? slices.find((s) => s.name === hovered) : null;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} onMouseLeave={() => setHovered(null)}>
      {slices.map((s, i) => {
        const isHovered = hovered === s.name;
        const isDimmed = hovered !== null && !isHovered;
        return (
          <path
            key={i}
            d={s.path}
            fill={s.fill}
            role={onSliceClick ? "button" : undefined}
            tabIndex={onSliceClick ? 0 : undefined}
            aria-label={onSliceClick ? `Filter Search & Retrieval by ${s.name}` : s.name}
            opacity={isDimmed ? 0.38 : 1}
            style={{
              cursor: onSliceClick ? "pointer" : "default",
              transformOrigin: `${cx}px ${cy}px`,
              transform: isHovered ? "scale(1.035)" : "scale(1)",
              transition: "opacity 150ms ease, transform 150ms ease",
              outline: "none",
            }}
            onMouseEnter={() => setHovered(s.name)}
            onClick={() => onSliceClick?.(s.name)}
            onKeyDown={(e) => {
              if (onSliceClick && (e.key === "Enter" || e.key === " ")) {
                e.preventDefault();
                onSliceClick(s.name);
              }
            }}
          >
            {onSliceClick && <title>{`Filter ${s.name} in Search & Retrieval`}</title>}
          </path>
        );
      })}
      <text x={cx} y={cy - 4} textAnchor="middle" fontSize={22} fontWeight={800} fill={C.text}>
        {hoveredSlice ? hoveredSlice.value : total}
      </text>
      <text x={cx} y={cy + 14} textAnchor="middle" fontSize={11} fontWeight={500} fill={C.textFaint}>
        {hoveredSlice ? hoveredSlice.name : "incidents"}
      </text>
    </svg>
  );
}
