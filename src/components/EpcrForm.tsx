/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from "react";
import {
  ChevronRight,
  ChevronLeft,
  Check,
  Save,
  X,
  Plus,
  Trash2,
  ShieldAlert,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { useColors } from "./ThemeContext";
import {
  BARANGAYS,
  CATEGORIES,
  MECHANISMS,
  MECHANISM_LABELS,
  MECHANISMS_NEW,
  DCAP_ITEMS,
  CARE_ITEMS,
  DISPOSITION_OPTIONS,
  FACILITIES,
  LOC_OPTIONS,
  STEPS,
  WAIVER_TEXT,
  CERT_TEXT,
} from "../constants/cdrrmo";
import { EpcrRecord, InjuryMarkType, UserAccount } from "../types/epcr";
import { blankEpcr, ageFromDob, nowLocalInput, fmtStamp } from "../utils/epcr";
import { TopBar } from "./Shell";
import {
  Badge,
  Field,
  TextInput,
  TextArea,
  SelectInput,
  Toggle,
  PrimaryButton,
  GhostButton,
  SignaturePad,
  BodyDiagram,
  PhotoUploader,
  ErrorBox,
  SubLabel,
  statusTone,
  severityTone,
} from "./Primitives";

export function EpcrForm({
  initial,
  user,
  nextControlNo,
  onSave,
  onAutoSave,
  onCancel,
  toast,
}: {
  initial: EpcrRecord | null;
  user: UserAccount;
  nextControlNo: number;
  onSave: (record: EpcrRecord, mode: "draft" | "submit" | "edit") => void;
  onAutoSave?: (record: EpcrRecord) => void;
  onCancel: () => void;
  toast: (msg: string, t?: "success" | "warn" | "info") => void;
}) {
  const { C, G, isDark } = useColors();
  const [step, setStep] = useState(0);
  const [f, setF] = useState<EpcrRecord>(() => initial ?? blankEpcr(user, nextControlNo));
  const [bodyInjuryType, setBodyInjuryType] = useState<InjuryMarkType>("burn");
  const [errors, setErrors] = useState<Array<{ step: number; msg: string }>>([]);
  const [autoSavedAt, setAutoSavedAt] = useState<string>("");
  const baselineRef = useRef<string>(JSON.stringify(f));
  const lastSavedRef = useRef<string>(baselineRef.current);

  const isEdit = !!initial && initial.status !== "Draft";
  const isNew = !initial;

  useEffect(() => {
    if (isEdit || !onAutoSave) return;
    const serialized = JSON.stringify(f);
    if (serialized === lastSavedRef.current) return;
    const timer = setTimeout(() => {
      lastSavedRef.current = serialized;
      onAutoSave(f);
      setAutoSavedAt(
        new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
      );
    }, 1500);
    return () => clearTimeout(timer);
  }, [f, isEdit, onAutoSave]);

  const set = (k: keyof EpcrRecord, v: unknown) => setF((p) => ({ ...p, [k]: v }));
  const setWaiver = (k: string, v: string) =>
    setF((p) => ({ ...p, waiver: { ...p.waiver, [k]: v } }));

  const toggleArr = (k: "mechanisms" | "dcap" | "care", v: string) =>
    setF((p) => ({
      ...p,
      [k]: p[k].includes(v) ? p[k].filter((x) => x !== v) : [...p[k], v],
    }));

  const syncDcapFromBodyType = (type: InjuryMarkType) => {
    setBodyInjuryType(type);
    const dcapMatch: Partial<Record<InjuryMarkType, string>> = {
      burn: "Burns",
      laceration: "Laceration",
    };
    const item = dcapMatch[type];
    if (!item) return;
    setF((p) => (p.dcap.includes(item) ? p : { ...p, dcap: [...p.dcap, item] }));
  };

  const toggleDcap = (item: string) => {
    const turningOn = !f.dcap.includes(item);
    toggleArr("dcap", item);
    if (turningOn) {
      const dcapToBody: Record<string, InjuryMarkType> = {
        Burns: "burn",
        Laceration: "laceration",
        Abrasions: "abrasion",
        Contusions: "bruise",
        Deformities: "fracture",
      };
      const nextType = dcapToBody[item];
      if (nextType) setBodyInjuryType(nextType);
    }
  };

  const refused = f.disposition === "Refused Assessment / Care / Transport";

  const validate = (requireSig: boolean) => {
    const e: Array<{ step: number; msg: string }> = [];
    if (!f.date) e.push({ step: 0, msg: "Incident date is required." });
    if (!f.barangay) e.push({ step: 0, msg: "Location / barangay is required." });
    if (!f.name.trim()) e.push({ step: 1, msg: "Patient name is required." });

    const g = Number(f.gcs);
    if (!f.gcs || isNaN(g) || g < 1 || g > 15) {
      e.push({ step: 2, msg: "GCS score must be a number between 1 and 15." });
    }

    if (!f.disposition) e.push({ step: 5, msg: "Select a patient disposition." });
    if (f.disposition === "Transported to Hospital" && !f.facility) {
      e.push({ step: 5, msg: "Select the receiving hospital/facility." });
    }
    if (refused && (!f.waiver.signeeName.trim() || !f.waiver.signature)) {
      e.push({ step: 5, msg: "Refusal waiver requires the signee's name and signature." });
    }
    if (requireSig && !f.certSignature) {
      e.push({ step: 7, msg: "Responder certification signature is required to submit." });
    }
    return e;
  };

  const validateStep = (targetStep: number) => {
    const all = validate(false);
    return all.filter((item) => item.step === targetStep);
  };

  const handleContinue = () => {
    const currentErrors = validateStep(step);
    setErrors((prev) => [...prev.filter((item) => item.step !== step), ...currentErrors]);
    if (currentErrors.length > 0) {
      toast(currentErrors[0].msg, "warn");
      return;
    }
    setStep(step + 1);
  };

  const attempt = (mode: "draft" | "submit" | "edit") => {
    const e = validate(mode === "submit");
    setErrors(e);
    if (e.length > 0) {
      setStep(e[0].step);
      toast(e[0].msg, "warn");
      return;
    }
    onSave(
      {
        ...f,
        certAt: f.certAt && mode === "edit" ? f.certAt : new Date().toISOString(),
      },
      mode
    );
  };

  const stepErrors = errors.filter((e) => e.step === step).map((e) => e.msg);
  const last = step === STEPS.length - 1;

  return (
    <div>
      <TopBar
        eyebrow={
          isEdit
            ? `Editing Record · ${f.id}`
            : isNew
            ? "New Emergency Patient Care Report"
            : `Draft · ${f.id}`
        }
        title={`${isEdit ? "Edit Emergency Patient Care Report" : "Emergency Patient Care Report Form"} — Section ${STEPS[step].n} of VIII`}
        right={
          <>
            <Badge tone={statusTone(f.status)}>{isNew && !autoSavedAt ? "New · Unsaved" : f.status}</Badge>
            {!isEdit && autoSavedAt && (
              <span className="hidden sm:inline eq-data text-[11px]" style={{ color: C.textFaint }}>
                Auto-saved {autoSavedAt}
              </span>
            )}
            {!isEdit && (
              <GhostButton icon={Save} onClick={() => onSave(f, "draft")}>
                Save Draft
              </GhostButton>
            )}
            {isEdit && (
              <PrimaryButton icon={Save} onClick={() => attempt("edit")}>
                Save Changes
              </PrimaryButton>
            )}
            <GhostButton icon={X} onClick={onCancel}>
              {isEdit ? "Cancel Edit" : "Close"}
            </GhostButton>
          </>
        }
      />

      {/* Minimal stepper */}
      <div className="relative isolate px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 pb-3 sm:pb-4">
        <div className="flex items-start justify-between overflow-x-auto eq-scroll py-1">
          {STEPS.map((s, i) => {
            const done = i < step;
            const active = i === step;
            const hasErr = errors.some((e) => e.step === i);
            const nodeBg = hasErr
              ? C.critical
              : done || active
              ? C.brand
              : isDark
              ? "#0b0f0c"
              : "#eef2e8";
            const nodeFg =
              hasErr || done || active
                ? "#ffffff"
                : C.textFaint;

            return (
              <button
                key={s.n}
                type="button"
                title={s.t}
                aria-current={active ? "step" : undefined}
                onClick={() => setStep(i)}
                className="eq-focus group relative flex-1 min-w-[74px] sm:min-w-[84px] flex flex-col items-center px-1.5 py-1 cursor-pointer transition-opacity"
              >
                {i > 0 && (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute left-0 right-1/2 top-[18px] h-[2px] transition-colors duration-300"
                    style={{ background: i <= step ? C.brand : C.line }}
                  />
                )}
                {i < STEPS.length - 1 && (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute left-1/2 right-0 top-[18px] h-[2px] transition-colors duration-300"
                    style={{ background: i < step ? C.brand : C.line }}
                  />
                )}

                <span
                  className="eq-data relative z-10 flex h-7 w-7 items-center justify-center rounded-full text-[10.5px] font-bold transition-all duration-200 group-hover:scale-105"
                  style={{
                    background: nodeBg,
                    color: nodeFg,
                    border: done || active || hasErr ? "none" : `1.5px solid ${C.lineStrong}`,
                    boxShadow: active
                      ? `0 0 0 4px ${isDark ? "rgba(74, 222, 128, 0.22)" : "rgba(61,107,30,0.14)"}`
                      : "none",
                  }}
                >
                  {done ? <Check size={12} strokeWidth={3} /> : s.n}
                </span>

                <span
                  className="eq-display mt-2 text-[11px] leading-tight text-center truncate max-w-full transition-colors"
                  style={{
                    color: hasErr
                      ? C.critical
                      : active
                      ? C.text
                      : done
                      ? C.textSoft
                      : C.textFaint,
                    fontWeight: active ? 700 : done ? 500 : 400,
                  }}
                >
                  {s.t}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="px-4 sm:px-6 lg:px-8 pb-6 sm:pb-8">
        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -14 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="eq-card p-4 sm:p-6 lg:p-8"
          >
          <h2 className="eq-display text-[15.5px] sm:text-[17px] font-bold mb-5 sm:mb-6 pb-4 sm:pb-5 border-b flex items-center" style={{ color: C.text, borderColor: C.line }}>
            <span className="eq-data mr-2.5 font-extrabold" style={{ color: isDark ? C.brandBright : C.brand }}>{STEPS[step].n}.</span>
            <span>{STEPS[step].t}</span>
          </h2>

          <ErrorBox items={stepErrors} />

          {/* Section I */}
          {step === 0 && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <Field label="Incident Number" hint="Official unique ID">
                  <TextInput disabled value={f.id} className="eq-data opacity-75" />
                </Field>
                <Field label="Control Number" hint="Assigned sequence">
                  <TextInput disabled value={`#${f.controlNo}`} className="eq-data opacity-75" />
                </Field>
                <Field label="Incident Category">
                  <SelectInput value={f.category} onChange={(e) => set("category", e.target.value)}>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </SelectInput>
                </Field>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <Field label="Incident Date">
                  <TextInput type="date" value={f.date} onChange={(e) => set("date", e.target.value)} />
                </Field>
                <Field label="Barangay">
                  <SelectInput value={f.barangay} onChange={(e) => set("barangay", e.target.value)}>
                    <option value="">Select barangay…</option>
                    {BARANGAYS.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </SelectInput>
                </Field>
                <Field label="Street / Landmark">
                  <TextInput
                    value={f.location}
                    onChange={(e) => set("location", e.target.value)}
                    placeholder="e.g., Maharlika Highway near Shell station"
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <Field label="Time of Call">
                  <TextInput type="time" value={f.timeCall} onChange={(e) => set("timeCall", e.target.value)} className="eq-data" />
                </Field>
                <Field label="Time of Response">
                  <TextInput type="time" value={f.timeResponse} onChange={(e) => set("timeResponse", e.target.value)} className="eq-data" />
                </Field>
                <Field label="Arrival at POI / Scene">
                  <TextInput type="time" value={f.timeArrival} onChange={(e) => set("timeArrival", e.target.value)} className="eq-data" />
                </Field>
              </div>

              <Field label="Emergency Responders" hint="Include crew members dispatched to the scene">
                <TextInput value={f.responders} onChange={(e) => set("responders", e.target.value)} placeholder="e.g., J. Manalo, A. Reyes" />
              </Field>

              <Field label="Mechanism of injury">
                <div className="flex flex-wrap gap-2 pt-0.5">
                  {MECHANISMS.map((m) => (
                    <Toggle
                      key={m}
                      label={MECHANISM_LABELS[m] ?? m}
                      active={f.mechanisms.includes(m)}
                      onClick={() => toggleArr("mechanisms", m)}
                    />
                  ))}
                </div>
              </Field>

              {f.mechanisms.includes("Others") && (
                <Field label="Others (specify)">
                  <TextInput
                    value={f.mechanismOther}
                    onChange={(e) => set("mechanismOther", e.target.value)}
                  />
                </Field>
              )}

              <div>
                <p className="eq-display text-[11.5px] font-semibold mb-2" style={{ color: C.textFaint }}>
                  Added at CDRRMO&apos;s request <Badge tone="gold">Draft list</Badge>
                </p>
                <div className="flex flex-wrap gap-2">
                  {MECHANISMS_NEW.map((m) => (
                    <Toggle
                      key={m}
                      label={m}
                      active={f.mechanisms.includes(m)}
                      onClick={() => toggleArr("mechanisms", m)}
                    />
                  ))}
                </div>
              </div>

              <Field
                label="Describe the injury / incident"
                hint="In your own words — what happened, vehicles or parties involved."
              >
                <TextArea
                  rows={3}
                  value={f.mechanismNotes}
                  onChange={(e) => set("mechanismNotes", e.target.value)}
                />
              </Field>

              <Field label="Nature of Illness (if Medical Assistance)">
                <TextInput
                  value={f.natureOfIllness}
                  onChange={(e) => set("natureOfIllness", e.target.value)}
                  placeholder="e.g., Acute chest pain, shortness of breath, sudden seizure"
                />
              </Field>
            </div>
          )}

          {/* Section II */}
          {step === 1 && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <Field label="Patient Full Name">
                  <TextInput value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Last Name, First Name, Middle Initial" />
                </Field>
                <Field label="Contact Number">
                  <TextInput value={f.contact} onChange={(e) => set("contact", e.target.value)} placeholder="09xx xxx xxxx" />
                </Field>
              </div>

              <Field label="Patient Home Address">
                <TextInput value={f.address} onChange={(e) => set("address", e.target.value)} placeholder="House No., Street, Barangay, City/Municipality" />
              </Field>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <Field label="Date of Birth">
                  <TextInput
                    type="date"
                    value={f.dob}
                    onChange={(e) =>
                      setF((p) => ({
                        ...p,
                        dob: e.target.value,
                        age: ageFromDob(e.target.value) || p.age,
                      }))
                    }
                  />
                </Field>
                <Field label="Age">
                  <TextInput type="number" min={0} value={f.age} onChange={(e) => set("age", e.target.value)} className="eq-data" />
                </Field>
                <Field label="Sex">
                  <SelectInput value={f.sex} onChange={(e) => set("sex", e.target.value as "Male" | "Female")}>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                  </SelectInput>
                </Field>
              </div>
            </div>
          )}

          {/* Section III */}
          {step === 2 && (
            <div className="space-y-6">
              <div>
                <SubLabel>Vital Signs</SubLabel>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 sm:gap-4">
                  <Field label="Blood Pressure">
                    <TextInput value={f.bp} onChange={(e) => set("bp", e.target.value)} placeholder="120/80" className="eq-data" />
                  </Field>
                  <Field label="Temp (°C)">
                    <TextInput value={f.temp} onChange={(e) => set("temp", e.target.value)} placeholder="36.5" className="eq-data" />
                  </Field>
                  <Field label="Resp. Rate">
                    <TextInput value={f.rr} onChange={(e) => set("rr", e.target.value)} placeholder="18" className="eq-data" />
                  </Field>
                  <Field label="Pulse Rate (bpm)">
                    <TextInput value={f.pr} onChange={(e) => set("pr", e.target.value)} placeholder="75" className="eq-data" />
                  </Field>
                  <div className="col-span-2 sm:col-span-1">
                    <Field label="O2 Saturation (%)">
                      <TextInput value={f.o2} onChange={(e) => set("o2", e.target.value)} placeholder="98" className="eq-data" />
                    </Field>
                  </div>
                </div>
              </div>

              <div>
                <SubLabel>Level of Consciousness (AVPU Assessment)</SubLabel>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {LOC_OPTIONS.map((l) => (
                    <div key={l} className="flex items-center justify-between gap-2 rounded-xl border px-3.5 sm:px-4 py-2.5" style={{ borderColor: C.line }}>
                      <span className="eq-display text-[13px] font-medium" style={{ color: C.text }}>{l}</span>
                      <div className="inline-flex rounded-lg border overflow-hidden shrink-0" style={{ borderColor: C.lineStrong }}>
                        {["Y", "N"].map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => set("loc", { ...f.loc, [l]: f.loc[l] === v ? "" : v })}
                            className="eq-data eq-focus w-10 py-1.5 sm:w-9 sm:py-1 text-[12px] font-bold cursor-pointer"
                            style={{
                              background: f.loc[l] === v ? (v === "Y" ? C.brand : C.textFaint) : C.fieldBg,
                              color: f.loc[l] === v ? "#fff" : C.textSoft,
                            }}
                          >
                            {v}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-5 gap-4">
                <Field label="GCS Score (1–15)">
                  <TextInput type="number" min={1} max={15} value={f.gcs} onChange={(e) => set("gcs", e.target.value)} className="eq-data" />
                </Field>
                <Field label="Overall Status">
                  <SelectInput value={f.severity} onChange={(e) => set("severity", e.target.value as "Stable" | "Unstable" | "Critical")}>
                    <option value="Stable">Stable</option>
                    <option value="Unstable">Unstable</option>
                    <option value="Critical">Critical</option>
                  </SelectInput>
                </Field>
                <Field label="Airway">
                  <SelectInput value={f.airway} onChange={(e) => set("airway", e.target.value)}>
                    <option value="Clear">Clear</option>
                    <option value="Obstructed">Obstructed</option>
                  </SelectInput>
                </Field>
                <Field label="Breathing">
                  <SelectInput value={f.breathing} onChange={(e) => set("breathing", e.target.value)}>
                    <option value="Normal">Normal</option>
                    <option value="Labored">Labored</option>
                    <option value="Absent">Absent</option>
                  </SelectInput>
                </Field>
                <Field label="Circulation">
                  <SelectInput value={f.circulation} onChange={(e) => set("circulation", e.target.value)}>
                    <option value="Normal">Normal</option>
                    <option value="Weak">Weak</option>
                    <option value="Absent">Absent</option>
                  </SelectInput>
                </Field>
              </div>
            </div>
          )}

          {/* Section IV */}
          {step === 3 && (
            <div className="flex flex-col lg:flex-row gap-10">
              <div className="flex-1 min-w-0 space-y-5">
                {f.mechanisms.length > 0 && (
                  <div
                    className="p-3.5 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 text-xs"
                    style={{ borderColor: C.brand, background: G.brandSoft }}
                  >
                    <div className="flex items-center gap-2">
                      <ShieldAlert size={15} style={{ color: isDark ? C.brandBright : C.brand }} className="shrink-0" />
                      <span className="font-bold" style={{ color: C.text }}>
                        Mechanism Context ({f.mechanisms.length}):
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {f.mechanisms.map((m) => (
                        <span
                          key={m}
                          className="px-2 py-0.5 rounded-full text-[11px] font-semibold border"
                          style={{ borderColor: C.lineStrong, background: C.fieldBg, color: C.text }}
                        >
                          {MECHANISM_LABELS[m] ?? m}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                <div>
                  <SubLabel>DCAP-BTLS Trauma Findings</SubLabel>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-4">
                    {DCAP_ITEMS.map((d) => (
                      <Toggle key={d} label={d} active={f.dcap.includes(d)} onClick={() => toggleDcap(d)} />
                    ))}
                  </div>
                </div>

                <Field label="Injury Location Notes">
                  <TextArea
                    rows={3}
                    value={f.dcapNotes}
                    onChange={(e) => set("dcapNotes", e.target.value)}
                    placeholder="e.g., Multiple abrasions right forearm; deep laceration over left patella; swelling on right forehead"
                  />
                </Field>

                <div>
                  <SubLabel>Supporting Photographs</SubLabel>
                  <PhotoUploader photos={f.photos} setPhotos={(p) => set("photos", p)} toast={toast} />
                </div>
              </div>

              <div className="shrink-0 w-full lg:w-auto flex justify-center border-t lg:border-t-0 lg:border-l pt-6 lg:pt-0 lg:pl-10" style={{ borderColor: C.line }}>
                <div className="w-full max-w-[360px]">
                  <SubLabel>Interactive Body Diagram</SubLabel>
                  <BodyDiagram
                    marks={f.marks}
                    setMarks={(m) => set("marks", m)}
                    activeType={bodyInjuryType}
                    onSelectType={syncDcapFromBodyType}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Section V */}
          {step === 4 && (
            <div className="space-y-5">
              <SubLabel>Emergency Interventions and Care Provided</SubLabel>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {CARE_ITEMS.map((c) => (
                  <Toggle key={c} label={c} active={f.care.includes(c)} onClick={() => toggleArr("care", c)} />
                ))}
              </div>
              {f.care.includes("Other") && (
                <Field label="Other Care (Specify)">
                  <TextInput value={f.careOther} onChange={(e) => set("careOther", e.target.value)} placeholder="Specify other care given" />
                </Field>
              )}
            </div>
          )}

          {/* Section VI */}
          {step === 5 && (
            <div className="space-y-6">
              <div>
                <SubLabel>Patient Disposition</SubLabel>
                <div className="flex flex-wrap gap-2.5">
                  {DISPOSITION_OPTIONS.map((d) => (
                    <Toggle key={d} label={d} active={f.disposition === d} onClick={() => set("disposition", d)} />
                  ))}
                </div>
              </div>

              {f.disposition === "Transported to Hospital" && (
                <div className="max-w-md">
                  <Field label="Receiving Hospital / Medical Facility">
                    <SelectInput
                      value={FACILITIES.includes(f.facility) || !f.facility ? f.facility : "Other"}
                      onChange={(e) => set("facility", e.target.value === "Other" ? "Other" : e.target.value)}
                    >
                      <option value="">Select receiving facility…</option>
                      {FACILITIES.map((x) => (
                        <option key={x} value={x}>{x}</option>
                      ))}
                    </SelectInput>
                  </Field>
                </div>
              )}

              {f.disposition === "Referred / Turned Over" && (
                <div className="max-w-md">
                  <Field label="Referred / Turned Over To">
                    <TextInput
                      value={f.facility}
                      onChange={(e) => set("facility", e.target.value)}
                      placeholder="e.g., Barangay Health Center, PNP, BFP, Private Physician"
                    />
                  </Field>
                </div>
              )}

              {refused && (
                <div className="rounded-2xl border p-4 sm:p-6 space-y-5" style={{ borderColor: "rgba(192,120,32,0.3)", background: "rgba(192,120,32,0.05)" }}>
                  <div className="flex items-center gap-2 font-bold text-[14px]" style={{ color: C.unstable }}>
                    <span>Refusal of Care / Transport Waiver (Waiver for Refusal of Management)</span>
                  </div>
                  <p className="eq-display text-[13.5px] leading-relaxed italic" style={{ color: C.textSoft }}>
                    {WAIVER_TEXT}
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Field label="Pangalan ng Lumagda (Signee Name)">
                      <TextInput value={f.waiver.signeeName} onChange={(e) => setWaiver("signeeName", e.target.value)} />
                    </Field>
                    <Field label="Kaugnayan sa Pasyente (Relationship)">
                      <TextInput value={f.waiver.relationship} onChange={(e) => setWaiver("relationship", e.target.value)} placeholder="Sarili (Self), Magulang, Asawa, etc." />
                    </Field>
                    <Field label="Tirahan (Address)">
                      <TextInput value={f.waiver.address} onChange={(e) => setWaiver("address", e.target.value)} />
                    </Field>
                    <Field label="Telepono / Contact No.">
                      <TextInput value={f.waiver.contact} onChange={(e) => setWaiver("contact", e.target.value)} />
                    </Field>
                  </div>

                  <Field label="Lagda ng Pasyente o Kinatawan (Signature)">
                    <SignaturePad
                      value={f.waiver.signature}
                      label="Patient / Representative Signature"
                      onChange={(v) =>
                        setF((p) => ({
                          ...p,
                          waiver: {
                            ...p.waiver,
                            signature: v,
                            at: v && !p.waiver.at ? nowLocalInput() : p.waiver.at,
                          },
                        }))
                      }
                    />
                  </Field>

                  <div className="max-w-xs">
                    <Field label="Petsa at Oras (Date & Time)">
                      <TextInput type="datetime-local" value={f.waiver.at} onChange={(e) => setWaiver("at", e.target.value)} className="eq-data" />
                    </Field>
                  </div>

                  <div className="pt-4 border-t space-y-4" style={{ borderColor: "rgba(192,120,32,0.2)" }}>
                    <SubLabel>Saksi (Witness Details)</SubLabel>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <Field label="Pangalan ng Saksi (Witness Name)">
                        <TextInput value={f.waiver.witnessName} onChange={(e) => setWaiver("witnessName", e.target.value)} />
                      </Field>
                      <Field label="Tirahan (Address)">
                        <TextInput value={f.waiver.witnessAddress} onChange={(e) => setWaiver("witnessAddress", e.target.value)} />
                      </Field>
                      <Field label="Contact No.">
                        <TextInput value={f.waiver.witnessContact} onChange={(e) => setWaiver("witnessContact", e.target.value)} />
                      </Field>
                    </div>
                    <SignaturePad
                      value={f.waiver.witnessSignature}
                      label="Lagda ng Saksi (Witness Signature)"
                      onChange={(v) => setWaiver("witnessSignature", v)}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Section VII */}
          {step === 6 && (
            <Field label="Remarks & Clinical Narratives" hint="Detailed handover information or notes for the receiving medical team.">
              <TextArea
                rows={9}
                value={f.remarks}
                onChange={(e) => set("remarks", e.target.value)}
                placeholder="Include incident background, pre-existing conditions, belongings turned over, or special observations."
              />
            </Field>
          )}

          {/* Section VIII */}
          {step === 7 && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-3.5">
                <div className="p-3.5 rounded-xl border flex flex-wrap justify-between items-center gap-2" style={{ borderColor: C.line, background: G.brandSoft }}>
                  <span className="text-[12.5px] font-medium" style={{ color: C.textSoft }}>Incident ID</span>
                  <span className="eq-data font-bold text-[13px]" style={{ color: isDark ? C.brandBright : C.brand }}>{f.id}</span>
                </div>
                <div className="p-3.5 rounded-xl border flex flex-wrap justify-between items-center gap-2" style={{ borderColor: C.line, background: G.brandSoft }}>
                  <span className="text-[12.5px] font-medium" style={{ color: C.textSoft }}>Patient</span>
                  <span className="font-semibold text-[13px] text-right" style={{ color: C.text }}>
                    {f.name || "—"}{f.age ? `, ${f.age} y/o` : ""} ({f.sex === "Male" ? "M" : "F"})
                  </span>
                </div>
                <div className="p-3.5 rounded-xl border flex flex-wrap justify-between items-center gap-2" style={{ borderColor: C.line, background: G.brandSoft }}>
                  <span className="text-[12.5px] font-medium" style={{ color: C.textSoft }}>Category</span>
                  <span className="font-semibold text-[13px]" style={{ color: C.text }}>{f.category}</span>
                </div>
                <div className="p-3.5 rounded-xl border flex flex-wrap justify-between items-center gap-2" style={{ borderColor: C.line, background: G.brandSoft }}>
                  <span className="text-[12.5px] font-medium" style={{ color: C.textSoft }}>Overall Status</span>
                  <Badge tone={severityTone(f.severity)}>{f.severity}</Badge>
                </div>
                <div className="p-3.5 rounded-xl border flex flex-wrap justify-between items-center gap-2" style={{ borderColor: C.line, background: G.brandSoft }}>
                  <span className="text-[12.5px] font-medium" style={{ color: C.textSoft }}>Disposition</span>
                  <span className="font-semibold text-[13px] text-right" style={{ color: C.text }}>{f.disposition || "—"}</span>
                </div>
                <div className="p-3.5 rounded-xl border flex flex-wrap justify-between items-center gap-2" style={{ borderColor: C.line, background: G.brandSoft }}>
                  <span className="text-[12.5px] font-medium" style={{ color: C.textSoft }}>Injury Marks & Photos</span>
                  <span className="font-semibold text-[13px]" style={{ color: C.text }}>
                    {f.marks.length} mark(s) · {f.photos.length} photo(s)
                  </span>
                </div>
              </div>

              <div className="rounded-xl border p-4" style={{ borderColor: C.line, background: G.brandSoft }}>
                <p className="eq-display text-[13.5px] leading-relaxed italic" style={{ color: C.textSoft }}>
                  &ldquo;{CERT_TEXT}&rdquo;
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                <Field label="Certifying Responder Name">
                  <TextInput value={f.certName} onChange={(e) => set("certName", e.target.value)} />
                </Field>
                <Field label="Certification Timestamp" hint="Auto-stamped on submission">
                  <TextInput
                    disabled
                    value={f.certAt ? fmtStamp(f.certAt) : fmtStamp(new Date().toISOString())}
                    className="eq-data opacity-75"
                  />
                </Field>
              </div>

              <Field label="Responder Signature">
                <SignaturePad
                  value={f.certSignature}
                  label="Responder Digital Signature"
                  onChange={(v) => set("certSignature", v)}
                />
              </Field>
            </div>
          )}

          {/* Stepper controls */}
          <div className="flex items-center justify-between gap-3 pt-5 sm:pt-6 mt-6 sm:mt-8 border-t" style={{ borderColor: C.line }}>
            <GhostButton icon={ChevronLeft} onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0}>
              Previous
            </GhostButton>

            <div className="hidden sm:flex items-center gap-1.5">
              {STEPS.map((_, i) => (
                <div
                  key={i}
                  className="h-1.5 rounded-full transition-all"
                  style={{
                    width: i === step ? 24 : 8,
                    background: i <= step ? C.brand : C.lineStrong,
                  }}
                />
              ))}
            </div>

            {!last ? (
              <PrimaryButton onClick={handleContinue}>
                Continue <ChevronRight size={14} />
              </PrimaryButton>
            ) : isEdit ? (
              <PrimaryButton icon={Check} onClick={() => attempt("edit")}>
                Save Changes
              </PrimaryButton>
            ) : (
              <PrimaryButton icon={Check} onClick={() => attempt("submit")}>
                Submit EPCR
              </PrimaryButton>
            )}
          </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
