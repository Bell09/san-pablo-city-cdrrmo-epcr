/**
- @license
- SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import { ChevronLeft, RotateCcw, Archive, Printer, Pencil, Lock, History, Trash2 } from "lucide-react";
import { useColors } from "./ThemeContext";
import { EpcrRecord, UserAccount } from "../types/epcr";
import { fmtDate, fmtStamp, initials, canEditRecord, canManageRecord } from "../utils/epcr";
import { WAIVER_TEXT, CERT_TEXT, LOC_OPTIONS } from "../constants/cdrrmo";
import { TopBar } from "./Shell";
import {
  GhostButton,
  PrimaryButton,
  Badge,
  SectionCard,
  BodyDiagram,
  SignatureImage,
  severityTone,
  statusTone,
} from "./Primitives";

export function RecordDetail({
  record,
  user,
  onBack,
  onEdit,
  onArchive,
  onDelete,
  toast,
}: {
  record: EpcrRecord;
  user: UserAccount;
  onBack: () => void;
  onEdit: () => void;
  onArchive: (archive: boolean) => void;
  /** Administrators only; omit to hide the delete action. */
  onDelete?: () => void;
  toast: (msg: string, t?: "success" | "warn" | "info") => void;
}) {
  const { C, G, isDark } = useColors();
  const headerBg = isDark ? "rgba(255,255,255,0.03)" : "#f8faf2";

  const editable = canEditRecord(record, user);
  const manage = canManageRecord(record, user);
  const r = record;
  const refused = r.disposition.startsWith("Refused");

  const mech = [
    ...r.mechanisms.filter((m) => m !== "Others"),
    ...(r.mechanisms.includes("Others") ? [`Others: ${r.mechanismOther || "—"}`] : []),
  ];
  const care = [
    ...r.care.filter((c) => c !== "Other"),
    ...(r.care.includes("Other") ? [`Other: ${r.careOther || "—"}`] : []),
  ];
  const history = [...r.history].reverse();

  return (
    <div>
      <TopBar
        eyebrow="Emergency Patient Care Report"
        title={r.id}
        right={
          <>
            <GhostButton icon={ChevronLeft} onClick={onBack}>
              Back
            </GhostButton>
            {manage && r.status !== "Draft" && (
              <GhostButton
                icon={r.status === "Archived" ? RotateCcw : Archive}
                onClick={() => onArchive(r.status !== "Archived")}
              >
                {r.status === "Archived" ? "Restore Record" : "Archive Record"}
              </GhostButton>
            )}
            {onDelete && user.role === "Administrator" && (
              <GhostButton icon={Trash2} onClick={onDelete}>
                Delete Record
              </GhostButton>
            )}
            <GhostButton
              icon={Printer}
              onClick={() => {
                toast("Opening print view — select Save as PDF to export.", "info");
                setTimeout(() => window.print(), 350);
              }}
            >
              Print / PDF
            </GhostButton>
            {editable && (
              <PrimaryButton icon={Pencil} onClick={onEdit}>
                {r.status === "Draft" ? "Continue Draft" : "Edit Record"}
              </PrimaryButton>
            )}
          </>
        }
      />

      <div className="p-4 sm:p-6 lg:p-8 eq-enter">
        {r.status === "Archived" && (
          <div
            className="flex items-center gap-2.5 rounded-xl border px-4 py-3 mb-5 text-[13px]"
            style={{ borderColor: C.lineStrong, background: G.brandSoft, color: C.textSoft }}
          >
            <Archive size={15} className="shrink-0" />
            <span>
              This record is archived (read-only). {manage ? "Restore it to make edits." : "Contact an administrator to restore it."}
            </span>
          </div>
        )}

        {!editable && r.status !== "Archived" && (
          <div
            className="flex items-center gap-2.5 rounded-xl border px-4 py-3 mb-5 text-[13px]"
            style={{ borderColor: C.lineStrong, background: G.brandSoft, color: C.textSoft }}
          >
            <Lock size={15} className="shrink-0" />
            <span>
              Read-only view: Only the filing responder ({r.ownerName}) or an Administrator can edit this report.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-6 items-start">
          {/* Main clinical paper view */}
          <div className="eq-card overflow-hidden shadow-lg print:border-none print:shadow-none">
            {/* Header banner */}
            <div
              className="px-4 sm:px-8 py-5 sm:py-6 border-b flex flex-col sm:flex-row sm:items-start justify-between gap-3.5"
              style={{ borderColor: C.line, background: headerBg }}
            >
              <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
                <div
                  className="flex h-11 w-11 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-xl text-[14px] font-bold text-white shadow-sm"
                  style={{ background: G.brand }}
                >
                  {initials(r.name || "?")}
                </div>
                <div className="min-w-0">
                  <h2 className="eq-display text-[18px] sm:text-[20px] font-bold leading-snug" style={{ color: C.text }}>
                    {r.name || "Unnamed Patient"}
                  </h2>
                  <p className="eq-data text-[12px] sm:text-[12.5px] mt-0.5" style={{ color: C.textFaint }}>
                    {r.age || "—"} yrs / {r.sex} · {r.barangay || "San Pablo City"} · {fmtDate(r.date)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Badge tone={severityTone(r.severity)}>{r.severity}</Badge>
                <Badge tone={statusTone(r.status)}>{r.status}</Badge>
              </div>
            </div>

            {/* Sections I to VIII content */}
            <div className="p-4 sm:p-6 lg:p-8 space-y-6 sm:space-y-8">
              {/* Sections I & II */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-6">
                <div>
                  <h3 className="eq-data text-[11px] tracking-widest uppercase font-bold mb-3 pb-1.5 border-b" style={{ color: C.textFaint, borderColor: C.line }}>
                    I. Incident Information
                  </h3>
                  <div className="space-y-1">
                    <Row label="Incident Number" value={r.id} mono />
                    <Row label="Control Number" value={`#${r.controlNo}`} mono />
                    <Row label="Incident Date" value={fmtDate(r.date)} />
                    <Row label="Record Timestamp" value={fmtStamp(r.createdAt)} mono />
                    <Row label="Category" value={r.category} />
                    <Row label="Barangay" value={r.barangay} />
                    <Row label="Location / Landmark" value={r.location} />
                    <Row
                      label="Call / Response / Arrival"
                      value={[r.timeCall, r.timeResponse, r.timeArrival].map((t) => t || "—").join(" · ")}
                      mono
                    />
                    <Row label="Responders" value={r.responders} />
                    <Row label="Nature of Illness" value={r.natureOfIllness} />
                  </div>
                </div>

                <div>
                  <h3 className="eq-data text-[11px] tracking-widest uppercase font-bold mb-3 pb-1.5 border-b" style={{ color: C.textFaint, borderColor: C.line }}>
                    II. Patient Information
                  </h3>
                  <div className="space-y-1">
                    <Row label="Full Name" value={r.name} />
                    <Row label="Age / Sex" value={`${r.age || "—"} / ${r.sex}`} />
                    <Row label="Date of Birth" value={fmtDate(r.dob)} />
                    <Row label="Home Address" value={r.address} />
                    <Row label="Contact Number" value={r.contact} mono />
                  </div>
                </div>
              </div>

              {/* Mechanism of Injury */}
              <div>
                <div className="flex items-center justify-between mb-3 pb-1.5 border-b" style={{ borderColor: C.line }}>
                  <h3 className="eq-data text-[11px] tracking-widest uppercase font-bold" style={{ color: C.textFaint }}>
                    Mechanism of Injury ({mech.length})
                  </h3>
                  {r.category && (
                    <span className="eq-data text-[11px] font-semibold" style={{ color: isDark ? C.textSoft : "#2e7d32" }}>
                      Incident: {r.category}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {mech.length > 0 ? (
                    mech.map((m) => {
                      const l = m.toLowerCase();
                      const tone: "neutral" | "brand" | "gold" | "unstable" | "critical" =
                        l.includes("gunshot") || l.includes("stab") || l.includes("impalement") || l.includes("pen")
                          ? "critical"
                          : l.includes("burn") || l.includes("flame") || l.includes("elec") || l.includes("blast")
                          ? "unstable"
                          : l.includes("motorcycle") || l.includes("vehicle") || l.includes("crash") || l.includes("pedestrian") || l.includes("rta") || l.includes("trike")
                          ? "gold"
                          : l.includes("fall") || l.includes("height")
                          ? "neutral"
                          : l.includes("assault") || l.includes("violence")
                          ? "unstable"
                          : "brand";
                      return (
                        <Badge key={m} tone={tone}>
                          {m}
                        </Badge>
                      );
                    })
                  ) : (
                    <span className="text-[13px] text-slate-400">None checked</span>
                  )}
                </div>
                {r.mechanismNotes && (
                  <p className="eq-display text-[13.5px] leading-relaxed mt-3.5 p-3.5 rounded-xl border bg-slate-50/70 dark:bg-slate-900/50" style={{ color: C.text, borderColor: C.line }}>
                    <span className="font-bold block text-[11px] uppercase tracking-wider mb-1" style={{ color: isDark ? C.textSoft : "#2e7d32" }}>
                      Clinical Dynamics / Narrative:
                    </span>
                    {r.mechanismNotes}
                  </p>
                )}
              </div>

              {/* Sections III: Initial Assessment */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-6">
                <div>
                  <h3 className="eq-data text-[11px] tracking-widest uppercase font-bold mb-3 pb-1.5 border-b" style={{ color: C.textFaint, borderColor: C.line }}>
                    III. Vital Signs
                  </h3>
                  <div className="space-y-1">
                    <Row label="Blood Pressure" value={r.bp} mono />
                    <Row label="Temperature" value={r.temp ? `${r.temp} °C` : ""} mono />
                    <Row label="Respiratory Rate" value={r.rr ? `${r.rr} cpm` : ""} mono />
                    <Row label="Pulse Rate" value={r.pr ? `${r.pr} bpm` : ""} mono />
                    <Row label="O2 Saturation" value={r.o2 ? `${r.o2}%` : ""} mono />
                    <Row label="GCS Score" value={r.gcs ? `${r.gcs} / 15` : ""} mono />
                  </div>
                </div>

                <div>
                  <h3 className="eq-data text-[11px] tracking-widest uppercase font-bold mb-3 pb-1.5 border-b" style={{ color: C.textFaint, borderColor: C.line }}>
                    Consciousness & ABC Status
                  </h3>
                  <div className="space-y-1">
                    {LOC_OPTIONS.map((l) => (
                      <Row key={l} label={l} value={r.loc && r.loc[l] === "Y" ? "Yes" : r.loc && r.loc[l] === "N" ? "No" : "—"} />
                    ))}
                    <Row label="Airway" value={r.airway} />
                    <Row label="Breathing" value={r.breathing} />
                    <Row label="Circulation" value={r.circulation} />
                  </div>
                </div>
              </div>

              {/* Section IV: Injury Assessment */}
              <div>
                <h3 className="eq-data text-[11px] tracking-widest uppercase font-bold mb-3 pb-1.5 border-b" style={{ color: C.textFaint, borderColor: C.line }}>
                  IV. Initial Injury Assessment
                </h3>
                <div className="flex flex-col lg:flex-row gap-8">
                  <div className="flex-1 space-y-3">
                    <div className="flex flex-wrap gap-1.5">
                      {r.dcap.length > 0 ? (
                        r.dcap.map((d) => <Badge key={d} tone="neutral">{d}</Badge>)
                      ) : (
                        <span className="text-[13px] text-slate-400">No DCAP-BTLS findings</span>
                      )}
                    </div>
                    {r.dcapNotes && (
                      <p className="eq-display text-[13.5px] leading-relaxed mt-2" style={{ color: C.text }}>
                        {r.dcapNotes}
                      </p>
                    )}
                    {r.photos.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2">
                        {r.photos.map((p) => (
                          <a key={p.id} href={p.url} target="_blank" rel="noreferrer">
                            <img src={p.url} alt={p.name} className="h-24 w-full rounded-xl object-cover border shadow-sm" style={{ borderColor: C.line }} />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-4 justify-center">
                    <BodyDiagram marks={r.marks} fixedSide="front" />
                    <BodyDiagram marks={r.marks} fixedSide="back" />
                  </div>
                </div>
              </div>

              {/* Sections V & VI */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-6">
                <div>
                  <h3 className="eq-data text-[11px] tracking-widest uppercase font-bold mb-3 pb-1.5 border-b" style={{ color: C.textFaint, borderColor: C.line }}>
                    V. Care Provided
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {care.length > 0 ? (
                      care.map((c) => <Badge key={c} tone="neutral">{c}</Badge>)
                    ) : (
                      <span className="text-[13px] text-slate-400">None logged</span>
                    )}
                  </div>
                </div>

                <div>
                  <h3 className="eq-data text-[11px] tracking-widest uppercase font-bold mb-3 pb-1.5 border-b" style={{ color: C.textFaint, borderColor: C.line }}>
                    VI. Patient Disposition
                  </h3>
                  <div className="space-y-1">
                    <Row label="Disposition" value={r.disposition} />
                    {r.facility && (
                      <Row label={r.disposition.startsWith("Referred") ? "Referred To" : "Receiving Facility"} value={r.facility} />
                    )}
                  </div>
                </div>
              </div>

              {/* Refusal Waiver Details if Refused */}
              {refused && (
                <div className="rounded-2xl border p-4 sm:p-5 space-y-4" style={{ borderColor: C.line, background: headerBg }}>
                  <h3 className="eq-data text-[11px] tracking-widest uppercase font-bold" style={{ color: C.unstable }}>
                    VI. Refusal of Care Waiver (Waiver for Refusal of Management)
                  </h3>
                  <p className="eq-display text-[13px] italic leading-relaxed" style={{ color: C.textSoft }}>
                    {WAIVER_TEXT}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-4 pt-2">
                    <div>
                      <Row label="Signee Name" value={r.waiver.signeeName} />
                      <Row label="Relationship" value={r.waiver.relationship} />
                      <Row label="Address" value={r.waiver.address} />
                      <Row label="Contact No." value={r.waiver.contact} mono />
                      <Row label="Date / Time Signed" value={r.waiver.at ? fmtStamp(r.waiver.at) : ""} mono />
                      <div className="pt-2">
                        <SignatureImage value={r.waiver.signature} />
                      </div>
                    </div>
                    <div>
                      <Row label="Witness Name" value={r.waiver.witnessName} />
                      <Row label="Address" value={r.waiver.witnessAddress} />
                      <Row label="Contact No." value={r.waiver.witnessContact} mono />
                      <div className="pt-4">
                        <SignatureImage value={r.waiver.witnessSignature} />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Section VII: Remarks */}
              <div>
                <h3 className="eq-data text-[11px] tracking-widest uppercase font-bold mb-3 pb-1.5 border-b" style={{ color: C.textFaint, borderColor: C.line }}>
                  VII. Remarks
                </h3>
                <p className="eq-display text-[13.5px] leading-relaxed whitespace-pre-wrap" style={{ color: r.remarks ? C.text : C.textFaint }}>
                  {r.remarks || "No additional remarks on file."}
                </p>
              </div>

              {/* Section VIII: Certification */}
              <div className="rounded-2xl p-5 border" style={{ borderColor: C.line, background: headerBg }}>
                <h3 className="eq-data text-[11px] tracking-widest uppercase font-bold mb-2" style={{ color: C.textFaint }}>
                  VIII. Responder Certification
                </h3>
                <p className="eq-display text-[13px] italic leading-relaxed" style={{ color: C.textSoft }}>
                  &ldquo;{CERT_TEXT}&rdquo;
                </p>
                <div className="flex items-end justify-between mt-4 gap-4 flex-wrap">
                  <div>
                    <p className="eq-display text-[14px] font-bold" style={{ color: C.text }}>
                      {r.certName}
                    </p>
                    <p className="eq-data text-[11.5px] mt-0.5" style={{ color: C.textFaint }}>
                      {r.certAt ? fmtStamp(r.certAt) : "Not yet certified"}
                    </p>
                  </div>
                  <SignatureImage value={r.certSignature} />
                </div>
              </div>
            </div>
          </div>

          {/* Right sidebar: Audit edit trail */}
          <div className="space-y-4 no-print">
            <SectionCard
              title="Audit & Edit Trail"
              eyebrow={`${r.history.length} Version${r.history.length === 1 ? "" : "s"}`}
              action={<History size={15} style={{ color: C.textFaint }} />}
            >
              <p className="eq-display text-[11.5px] mb-4" style={{ color: C.textFaint }}>
                Every edit preserves previous values in an immutable change trail per PRD 7.2.
              </p>
              <ol className="space-y-5">
                {history.map((h) => (
                  <li key={h.id} className="relative pl-5 border-l" style={{ borderColor: C.lineStrong }}>
                    <span className="absolute -left-[5px] top-1 h-2.5 w-2.5 rounded-full" style={{ background: C.brand }} />
                    <div className="eq-display text-[13px] font-semibold" style={{ color: C.text }}>
                      {h.action}
                    </div>
                    <div className="eq-data text-[11px] mb-1.5" style={{ color: C.textFaint }}>
                      {h.by} · {fmtStamp(h.at)}
                    </div>
                    {h.changes.length > 0 && (
                      <ul className="space-y-1.5 pt-1">
                        {h.changes.map((c) => (
                          <li key={c.field} className="eq-display text-[11.5px] leading-snug rounded-lg p-2 border bg-slate-50" style={{ borderColor: C.line }}>
                            <span className="font-semibold block" style={{ color: C.text }}>{c.field}</span>
                            <span className="line-through text-red-500 block truncate">{c.from}</span>
                            <span className="text-emerald-700 font-medium block truncate">→ {c.to}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
            </SectionCard>

            <div className="rounded-xl p-4 border" style={{ background: G.brandSoft, borderColor: C.line }}>
              <p className="eq-data text-[10px] tracking-widest uppercase font-semibold mb-1" style={{ color: C.textFaint }}>
                Filing Information
              </p>
              <p className="eq-display text-[13.5px] font-semibold" style={{ color: C.text }}>
                {r.ownerName}
              </p>
              <p className="eq-display text-[11.5px] mt-1" style={{ color: C.textFaint }}>
                Created {fmtStamp(r.createdAt)}
              </p>
              <p className="eq-display text-[11.5px] mt-0.5" style={{ color: C.textFaint }}>
                Last updated by {r.lastEditedBy} · {fmtStamp(r.lastEditedAt)}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value?: string; mono?: boolean }) {
  const { C } = useColors();
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 border-b last:border-b-0" style={{ borderColor: C.line }}>
      <span className="eq-display text-[12.5px] shrink-0 max-w-[46%] font-medium" style={{ color: C.textFaint }}>{label}</span>
      <span className={(mono ? "eq-data" : "eq-display") + " text-[13px] font-semibold text-right min-w-0 break-words"} style={{ color: C.text }}>
        {value || "—"}
      </span>
    </div>
  );
}
