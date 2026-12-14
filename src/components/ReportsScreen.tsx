/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from "react";
import {
  Sparkles,
  Printer,
  Check,
  AlertTriangle,
  MapPin,
  Activity,
  Ambulance,
  Clock,
  ShieldAlert,
  Stethoscope,
  ChevronRight,
} from "lucide-react";
import { useColors } from "./ThemeContext";
import { EpcrRecord, UserAccount } from "../types/epcr";
import { MONTHLY_DATA, BY_BARANGAY } from "../constants/cdrrmo";
import { computeOperationalMetrics } from "../utils/reports";
import { generateNarrative } from "../api/client";
import { TopBar } from "./Shell";
import { GhostButton, PrimaryButton, SectionCard } from "./Primitives";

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
  const [period, setPeriod] = useState<"Monthly" | "Quarterly" | "Yearly">("Monthly");
  const [aiState, setAiState] = useState<"idle" | "loading" | "ready" | "approved" | "failed">("idle");
  const [approvedBy, setApprovedBy] = useState("");
  const [narrative, setNarrative] = useState(
    "In July 2026, San Pablo City CDRRMO responded to 88 emergency incidents — a 4% increase from June. Medical assistance calls constituted the largest share (51), while fire incidents decreased to 2. San Roque and San Lucas accounted for 35% of all road crash responses, continuing a three-month trend. Immediate safety signage, illuminated pedestrian crossings, and speed-calming enforcement along Maharlika Highway sectors are strongly recommended ahead of the upcoming festival holidays."
  );

  const chartData = MONTHLY_DATA[period];
  const totals = chartData.reduce(
    (a, d) => ({
      crash: a.crash + d.crash,
      fire: a.fire + d.fire,
      medical: a.medical + d.medical,
    }),
    { crash: 0, fire: 0, medical: 0 }
  );
  const periodTotal = totals.crash + totals.fire + totals.medical;

  const latestRow = chartData[chartData.length - 1];
  const prevRow = chartData[chartData.length - 2];
  const latestSum = latestRow ? latestRow.crash + latestRow.fire + latestRow.medical : 0;
  const prevSum = prevRow ? prevRow.crash + prevRow.fire + prevRow.medical : 0;
  const trendPct = prevSum > 0 ? Math.round(((latestSum - prevSum) / prevSum) * 100) : 0;

  const metrics = useMemo(() => computeOperationalMetrics(records), [records]);

  const dist = [
    { label: "Road Crash", value: totals.crash, color: C.unstable },
    { label: "Fire Incident", value: totals.fire, color: C.critical },
    { label: "Medical Assistance", value: totals.medical, color: C.stable },
  ];
  const distTotal = dist.reduce((s, d) => s + d.value, 0) || 1;
  const topCategory = [...dist].sort((a, b) => b.value - a.value)[0];

  const handleGenerateNarrative = async () => {
    setAiState("loading");
    try {
      const res = await generateNarrative({
        period,
        totalIncidents: periodTotal,
        crashCount: totals.crash,
        fireCount: totals.fire,
        medicalCount: totals.medical,
        topBarangays: BY_BARANGAY.map((b) => ({ barangay: b.barangay, count: b.count })),
        severityCounts: {
          stable: metrics.filedCount ? metrics.severity.stable : Math.round(periodTotal * 0.65),
          unstable: metrics.filedCount ? metrics.severity.unstable : Math.round(periodTotal * 0.25),
          critical: metrics.filedCount ? metrics.severity.critical : Math.round(periodTotal * 0.1),
        },
      });

      setNarrative(res.narrative);
      setAiState("ready");
      if (res.source === "gemini-2.5-flash") {
        toast("Narrative draft generated via Google Gemini AI. Review before approving.", "success");
      } else {
        toast("Generated executive narrative draft. Review before approving.", "info");
      }
    } catch {
      setAiState("failed");
      toast("AI drafting failed. You can write the narrative manually.", "warn");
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
            <div className="flex rounded-xl border overflow-hidden p-0.5" style={{ borderColor: C.lineStrong, background: C.fieldBg }}>
              {(["Monthly", "Quarterly", "Yearly"] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => setPeriod(p)}
                  className="eq-display eq-focus eq-btn px-2.5 sm:px-3.5 py-1.5 text-[12px] sm:text-[13px] font-semibold rounded-lg cursor-pointer"
                  style={{
                    background: period === p ? C.brand : "transparent",
                    color: period === p ? (isDark ? "#000000" : "#fff") : C.textSoft,
                    boxShadow: period === p ? "0 1px 4px rgba(0,0,0,0.12)" : "none",
                  }}
                >
                  {p}
                </button>
              ))}
            </div>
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
        {/* Operational KPI Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 eq-stagger">
          <div className="eq-card eq-card-lift p-5 min-w-0 overflow-hidden" style={{ background: G.panel }}>
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="eq-data text-[10px] tracking-[0.12em] uppercase font-semibold truncate" style={{ color: C.textFaint }}>
                {period} Incident Volume
              </span>
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                style={{ background: G.brandSoft, color: C.brand }}
              >
                <Activity size={16} />
              </span>
            </div>
            <div className="eq-data text-[28px] sm:text-[30px] font-bold leading-none tracking-tight" style={{ color: C.text }}>
              {periodTotal}
            </div>
            <p className="eq-display text-[12px] mt-2.5 leading-snug" style={{ color: C.textSoft }}>
              {topCategory.label} · {Math.round((topCategory.value / distTotal) * 100)}% share
              <span aria-hidden="true"> · </span>
              <span style={{ color: trendPct >= 0 ? C.unstable : C.stable, fontWeight: 600 }}>
                {trendPct >= 0 ? `+${trendPct}%` : `${trendPct}%`} vs {prevRow?.period ?? "prior"}
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigateToRecords?.({ status: "Active", category: "All" })}
            className="eq-focus text-left eq-card eq-card-lift p-5 min-w-0 overflow-hidden cursor-pointer group"
            style={{ background: G.panel }}
            title="View filed EPCR records"
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="eq-data text-[10px] tracking-[0.12em] uppercase font-semibold truncate" style={{ color: C.textFaint }}>
                Hospital Transport Rate
              </span>
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                style={{ background: "rgba(31,122,58,0.12)", color: C.stable }}
              >
                <Ambulance size={16} />
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="eq-data text-[28px] sm:text-[30px] font-bold leading-none tracking-tight" style={{ color: C.text }}>
                {metrics.transportRatePct}%
              </span>
              <ChevronRight
                size={14}
                style={{ color: C.textFaint }}
                className="opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all"
              />
            </div>
            <p className="eq-display text-[12px] mt-2.5 leading-snug" style={{ color: C.textSoft }}>
              {metrics.transportedCount} of {metrics.filedCount} filed EPCRs transported
            </p>
          </button>

          <div className="eq-card eq-card-lift p-5 min-w-0 overflow-hidden" style={{ background: G.panel }}>
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="eq-data text-[10px] tracking-[0.12em] uppercase font-semibold truncate" style={{ color: C.textFaint }}>
                Avg. Scene Response
              </span>
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                style={{ background: "rgba(192,120,24,0.12)", color: C.unstable }}
              >
                <Clock size={16} />
              </span>
            </div>
            <div className="eq-data text-[28px] sm:text-[30px] font-bold leading-none tracking-tight" style={{ color: C.text }}>
              {metrics.avgArrivalMinutes !== null ? `${metrics.avgArrivalMinutes} min` : "—"}
            </div>
            <p className="eq-display text-[12px] mt-2.5 leading-snug" style={{ color: C.textSoft }}>
              {metrics.avgDispatchMinutes !== null ? `${metrics.avgDispatchMinutes} min dispatch` : "No dispatch stamps"}
              <span aria-hidden="true"> · </span>
              {metrics.timedSampleCount} timed runs
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigateToRecords?.({ severity: "Critical", status: "Active" })}
            className="eq-focus text-left eq-card eq-card-lift p-5 min-w-0 overflow-hidden cursor-pointer group"
            style={{ background: G.panel }}
            title="Filter Patient Records by Critical acuity"
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="eq-data text-[10px] tracking-[0.12em] uppercase font-semibold truncate" style={{ color: C.textFaint }}>
                High-Acuity Triage
              </span>
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                style={{ background: "rgba(192,40,40,0.12)", color: C.critical }}
              >
                <ShieldAlert size={16} />
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <span
                className="eq-data text-[28px] sm:text-[30px] font-bold leading-none tracking-tight"
                style={{ color: metrics.severity.critical > 0 ? C.critical : C.text }}
              >
                {metrics.severity.highAcuityCount}
              </span>
              <span className="eq-data text-[12px] font-semibold" style={{ color: C.textFaint }}>
                ({metrics.severity.highAcuityPct}%)
              </span>
              <ChevronRight
                size={14}
                style={{ color: C.textFaint }}
                className="opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all"
              />
            </div>
            <p className="eq-display text-[12px] mt-2.5 leading-snug" style={{ color: C.textSoft }}>
              {metrics.severity.critical} Critical
              <span aria-hidden="true"> · </span>
              {metrics.severity.unstable} Unstable
              <span aria-hidden="true"> · </span>
              {metrics.draftCount} Draft
            </p>
          </button>
        </div>

        {/* Main Charts Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <div className="lg:col-span-3">
            <SectionCard title="Emergency Incidents by Category" eyebrow={`${period} Statistical Breakdown`}>
              <SvgGroupedBarChart
                data={chartData}
                series={[
                  { dataKey: "crash", name: "Road Crash", fill: C.unstable },
                  { dataKey: "fire", name: "Fire Incident", fill: C.critical },
                  { dataKey: "medical", name: "Medical Assistance", fill: C.stable },
                ]}
                C={C}
                onBarClick={onFilterCategory}
              />
            </SectionCard>
          </div>

          <div className="lg:col-span-2">
            <SectionCard title="Barangay Incident Frequency" eyebrow="High-Risk Hotspot Tracking">
              <div className="space-y-3.5">
                {BY_BARANGAY.map((b, i) => (
                  <div key={b.barangay}>
                    <div className="flex items-center gap-2.5 mb-1.5">
                      <span className="eq-data text-[11px] w-5 font-bold" style={{ color: C.textFaint }}>
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <MapPin size={13} style={{ color: b.flag ? C.critical : C.textFaint }} className="shrink-0" />
                      <span className="eq-display text-[13px] flex-1 font-medium" style={{ color: C.text }}>
                        {b.barangay}
                      </span>
                      <span className="eq-data text-[13px] font-bold" style={{ color: b.flag ? C.critical : C.textSoft }}>
                        {b.count}
                      </span>
                    </div>
                    <div className="h-2 rounded-full ml-7 overflow-hidden" style={{ background: trackBg }}>
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${(b.count / 20) * 100}%`,
                          background: b.flag ? C.critical : C.brand,
                        }}
                      />
                    </div>
                  </div>
                ))}

                <div
                  className="flex items-start gap-2.5 rounded-xl p-3.5 mt-2 border"
                  style={{ background: "rgba(184,48,48,0.08)", borderColor: "rgba(184,48,48,0.2)" }}
                >
                  <AlertTriangle size={15} className="mt-0.5 shrink-0" color={C.critical} />
                  <span className="eq-display text-[12px] leading-relaxed" style={{ color: C.critical }}>
                    <strong>Preventive Action Threshold:</strong> San Roque and San Lucas exceed 15 incidents this period. Targeted traffic and safety measures recommended per PRD Section 7.5.
                  </span>
                </div>
              </div>
            </SectionCard>
          </div>
        </div>

        {/* Distribution overview */}
        <SectionCard title="Category Distribution" eyebrow={`Total ${periodTotal} Incidents in Period`}>
          <div className="flex flex-col sm:flex-row items-center gap-6 sm:gap-8">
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
                      {Math.round((item.value / distTotal) * 100)}%
                    </span>
                    <span className="eq-data text-[15px] font-bold w-12 text-right" style={{ color: C.text }}>
                      {item.value}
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
                  Total Responses in Selected Scope
                </span>
                <span className="eq-data text-[22px] font-bold" style={{ color: C.text }}>
                  {periodTotal}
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

        {/* Executive Narrative Report with Gemini AI Drafting (PRD 7.5 & 11.4) */}
        <SectionCard
          title="Executive Narrative Summary"
          eyebrow={
            aiState === "approved"
              ? `Approved by ${approvedBy}`
              : aiState === "ready"
              ? "Draft generated via Google Gemini AI · Awaiting Review & Approval"
              : "Review & finalize for official publication"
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
          {aiState === "ready" && (
            <div
              className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 mb-3 text-[12.5px] border"
              style={{ background: G.brandSoft, color: C.brand, borderColor: C.lineStrong }}
            >
              <Sparkles size={14} className="shrink-0" />
              <span>
                <strong>Draft Ready:</strong> Review and adjust the generated narrative below. Click "Approve & Save" to seal it into the official report.
              </span>
            </div>
          )}

          <textarea
            value={narrative}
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
              Per PRD Section 7.5, only aggregate statistics are shared with the AI service. No patient identifiable data is transmitted.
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
  data,
  series,
  C,
  onBarClick,
}: {
  data: Array<{ period: string; crash: number; fire: number; medical: number }>;
  series: Array<{ dataKey: string; name: string; fill: string }>;
  C: { line: string; textFaint: string; textSoft: string; text: string; fieldBg: string; lineStrong: string };
  onBarClick?: (category: string) => void;
}) {
  const [hoveredGroup, setHoveredGroup] = useState<number | null>(null);
  const [hoveredSeries, setHoveredSeries] = useState<string | null>(null);
  const uid = React.useId().replace(/:/g, "");

  const W = 640;
  const H = 320;
  const padL = 42;
  const padR = 16;
  const padT = 28;
  const padB = 38;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;

  const maxVal = Math.max(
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
    <div style={{ position: "relative", width: "100%" }}>
      <svg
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
                      <path
                        d={topRoundedBarPath(bX, bY, barW, bH, 6)}
                        fill={`url(#${uid}-grad-${si})`}
                        opacity={barOpacity}
                        role={onBarClick ? "button" : undefined}
                        tabIndex={onBarClick ? 0 : undefined}
                        aria-label={onBarClick ? `Filter Search & Retrieval by ${s.name} (${d.period})` : undefined}
                        className="transition-opacity duration-200"
                        style={{ outline: "none" }}
                        onKeyDown={(e) => {
                          if (onBarClick && (e.key === "Enter" || e.key === " ")) {
                            e.preventDefault();
                            onBarClick(s.name);
                          }
                        }}
                      >
                        {onBarClick && <title>{`Filter ${s.name} in Search & Retrieval`}</title>}
                      </path>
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
                      <text
                        x={bX + barW / 2}
                        y={Math.max(padT - 8, bY - 6)}
                        textAnchor="middle"
                        fontSize={10}
                        fontWeight={700}
                        fontFamily="IBM Plex Mono, ui-monospace, monospace"
                        fill={s.fill}
                        opacity={dimSeries ? 0.35 : 1}
                      >
                        {val}
                      </text>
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
      {activeData && (
        <div
          style={{
            position: "absolute",
            pointerEvents: "none",
            left: `${(tipX / W) * 100}%`,
            top: 8,
            transform: `translate(${tipAlign}, 0)`,
            background: C.fieldBg,
            border: `1px solid ${C.lineStrong}`,
            borderRadius: 10,
            padding: "8px 12px",
            fontSize: 12,
            boxShadow: "0 10px 24px rgba(0,0,0,0.18)",
            whiteSpace: "nowrap",
            zIndex: 10,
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
        </div>
      )}

      {/* Interactive series legend */}
      <div style={{ display: "flex", justifyContent: "center", gap: 18, marginTop: 10, flexWrap: "wrap" }}>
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
