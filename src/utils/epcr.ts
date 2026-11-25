/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ChangeRecord, EpcrRecord, RefusalWaiver, UserAccount } from "../types/epcr";
import { LOC_OPTIONS, SIG_SEED } from "../constants/cdrrmo";

export function toIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function isoDaysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return toIso(d);
}

export function fmtDate(iso: string): string {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric"
  });
}

export function fmtStamp(ts: string): string {
  if (!ts) return "—";
  const parsed = new Date(ts);
  if (isNaN(parsed.getTime())) return ts;
  return parsed.toLocaleString("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}

export function nowLocalInput(): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

export function ageFromDob(dob: string): string {
  if (!dob) return "";
  const b = new Date(dob);
  const t = new Date();
  let a = t.getFullYear() - b.getFullYear();
  if (t < new Date(t.getFullYear(), b.getMonth(), b.getDate())) {
    a -= 1;
  }
  return a >= 0 ? String(a) : "";
}

export function initials(name: string): string {
  if (!name) return "??";
  return name
    .split(" ")
    .map((n) => n[0])
    .filter(Boolean)
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export const EMPTY_WAIVER: RefusalWaiver = {
  signeeName: "",
  relationship: "",
  address: "",
  contact: "",
  signature: "",
  at: "",
  witnessName: "",
  witnessAddress: "",
  witnessContact: "",
  witnessSignature: ""
};

/** Placeholder id of a record that has not been saved yet. Postgres assigns the real id + control number. */
export const NEW_RECORD_ID = "NEW";

/** Human label for a record id/control number, accounting for unsaved records. */
export function displayId(r: { id: string }): string {
  return r.id === NEW_RECORD_ID ? "Assigned on save" : r.id;
}
export function displayControlNo(r: { id: string; controlNo: number }): string {
  return r.id === NEW_RECORD_ID ? "Assigned on save" : `#${r.controlNo}`;
}

export function blankEpcr(owner: { name: string; email: string }, controlNo = 0): EpcrRecord {
  const now = new Date().toISOString();
  return {
    id: controlNo ? `SP-${new Date().getFullYear()}-${controlNo}` : NEW_RECORD_ID,
    controlNo,
    status: "Draft",
    ownerEmail: owner.email,
    ownerName: owner.name,
    createdAt: now,
    lastEditedBy: owner.name,
    lastEditedAt: now,
    date: toIso(new Date()),
    timeCall: "",
    timeResponse: "",
    timeArrival: "",
    barangay: "",
    location: "",
    category: "Medical Assistance",
    responders: owner.name,
    mechanisms: [],
    mechanismOther: "",
    mechanismNotes: "",
    natureOfIllness: "",
    name: "",
    address: "",
    contact: "",
    age: "",
    sex: "Male",
    dob: "",
    bp: "",
    temp: "",
    rr: "",
    pr: "",
    o2: "",
    loc: { Alert: "", "Responds to Voice": "", "Responds to Pain": "", Unresponsive: "" },
    gcs: "15",
    severity: "Stable",
    airway: "Clear",
    breathing: "Normal",
    circulation: "Normal",
    dcap: [],
    dcapNotes: "",
    marks: [],
    photos: [],
    care: [],
    careOther: "",
    disposition: "",
    facility: "",
    waiver: { ...EMPTY_WAIVER },
    remarks: "",
    certName: owner.name,
    certSignature: "",
    certAt: "",
    history: []
  };
}

export function canEditRecord(record: EpcrRecord, user: UserAccount): boolean {
  if (record.status === "Archived") return false;
  return user.role === "Administrator" || record.ownerEmail === user.email;
}

export function canManageRecord(record: EpcrRecord, user: UserAccount): boolean {
  return user.role === "Administrator" || record.ownerEmail === user.email;
}

export function flattenEpcr(e: EpcrRecord): Record<string, string> {
  const o: Record<string, string> = {};
  const put = (l: string, v: unknown) => {
    o[l] = v === undefined || v === null || v === "" ? "—" : String(v);
  };
  const list = (a: string[]) => (a && a.length ? a.join(", ") : "—");

  put("Date", fmtDate(e.date));
  put("Time of call", e.timeCall);
  put("Time of response", e.timeResponse);
  put("Arrival at scene", e.timeArrival);
  put("Barangay", e.barangay);
  put("Location / landmark", e.location);
  put("Incident category", e.category);
  put("Responders", e.responders);
  put("Mechanism of injury", list(e.mechanisms));
  put("Mechanism (others)", e.mechanismOther);
  put("Mechanism description", e.mechanismNotes);
  put("Nature of illness", e.natureOfIllness);
  put("Patient name", e.name);
  put("Address", e.address);
  put("Contact no.", e.contact);
  put("Age", e.age);
  put("Sex", e.sex);
  put("Date of birth", fmtDate(e.dob));
  put("Blood pressure", e.bp);
  put("Temperature", e.temp);
  put("Respiratory rate", e.rr);
  put("Pulse rate", e.pr);
  put("O2 saturation", e.o2);
  LOC_OPTIONS.forEach((l) => put(`LOC · ${l}`, e.loc ? e.loc[l] : ""));
  put("GCS score", e.gcs);
  put("Overall status", e.severity);
  put("Airway", e.airway);
  put("Breathing", e.breathing);
  put("Circulation", e.circulation);
  put("DCAP-BTLS", list(e.dcap));
  put("Injury location notes", e.dcapNotes);
  put("Body diagram marks", e.marks && e.marks.length ? `${e.marks.length} marked` : "—");
  put("Photos", e.photos && e.photos.length ? e.photos.map((p) => p.name).join(", ") : "—");
  put("Care provided", list(e.care));
  put("Care (other)", e.careOther);
  put("Disposition", e.disposition);
  put("Facility / referred to", e.facility);
  put("Waiver · signee", e.waiver?.signeeName);
  put("Waiver · relationship", e.waiver?.relationship);
  put("Waiver · address", e.waiver?.address);
  put("Waiver · contact", e.waiver?.contact);
  put("Waiver · signature", e.waiver?.signature ? "Signed" : "");
  put("Waiver · date/time", e.waiver?.at);
  put("Witness · name", e.waiver?.witnessName);
  put("Witness · address", e.waiver?.witnessAddress);
  put("Witness · contact", e.waiver?.witnessContact);
  put("Witness · signature", e.waiver?.witnessSignature ? "Signed" : "");
  put("Remarks", e.remarks);
  put("Certifying responder", e.certName);
  put("Responder signature", e.certSignature ? "Signed" : "");

  return o;
}

export function diffEpcr(a: EpcrRecord, b: EpcrRecord): ChangeRecord[] {
  const fa = flattenEpcr(a);
  const fb = flattenEpcr(b);
  return Object.keys(fb)
    .filter((k) => fa[k] !== fb[k])
    .map((k) => ({
      field: k,
      from: fa[k] ?? "—",
      to: fb[k]
    }));
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function buildSeedRecords(): EpcrRecord[] {
  const U_MANALO = { name: "Jonalyn Manalo", email: "j.manalo@cdrrmo.sanpablo.gov.ph" };
  const U_REYES = { name: "Aldrin Reyes", email: "a.reyes@cdrrmo.sanpablo.gov.ph" };
  const U_BAUTISTA = { name: "Carmela Bautista", email: "c.bautista@cdrrmo.sanpablo.gov.ph" };
  const U_DIZON = { name: "Rowena Dizon", email: "r.dizon@cdrrmo.sanpablo.gov.ph" };

  const rows: Array<[
    number, string, number, "Male" | "Female", string, EpcrRecord["category"],
    number, { name: string; email: string }, EpcrRecord["severity"], string, string, string, string,
    string[], string, string, string[], EpcrRecord["status"], string
  ]> = [
    [1296, "Ronaldo M. Ferrer", 34, "Male", "San Roque", "Road Crash", 0, U_MANALO, "Unstable", "110/70", "98", "96", "14", ["Basic First Aid", "Wound Dressing", "Vital Signs Monitored"], "Transported to Hospital", "SPCGH", ["Vehicular/Road Crash (RTA)", "Blunt", "Con"], "Submitted", ""],
    [1295, "Grace T. Villanueva", 61, "Female", "Concepcion", "Medical Assistance", 0, U_REYES, "Stable", "130/85", "72", "98", "15", ["O2 via NC/FM", "Vital Signs Monitored"], "Transported to Hospital", "SPCMC", ["Med"], "Submitted", "Chest pain, shortness of breath"],
    [1294, "Mark Anthony S. Cruz", 8, "Male", "Sto. Angel", "Medical Assistance", 1, U_MANALO, "Stable", "100/60", "88", "99", "15", ["Basic First Aid"], "", "", ["Med"], "Draft", "Fever, vomiting"],
    [1293, "Leonora P. Aquino", 45, "Female", "Del Remedio", "Fire Incident", 2, U_BAUTISTA, "Critical", "90/60", "120", "88", "10", ["O2 via NC/FM", "Wound Dressing", "Assisted Transport"], "Transported to Hospital", "SPCGH", ["Burn"], "Submitted", ""],
    [1292, "Dennis R. Ocampo", 27, "Male", "San Lucas 1", "Road Crash", 3, U_REYES, "Stable", "120/80", "76", "97", "15", ["Wound Dressing", "Immobilization"], "Transported to Hospital", "CGH", ["Vehicular/Road Crash (RTA)", "Abr", "Lac"], "Submitted", ""],
    [1291, "Baby Girl Santos", 0, "Female", "San Antonio 1", "Medical Assistance", 4, U_BAUTISTA, "Unstable", "70/40", "140", "92", "12", ["O2 via NC/FM", "Assisted Transport"], "Transported to Hospital", "SPCGH", ["Med"], "Submitted", "Difficulty breathing"],
    [1290, "Rolando D. Pascual", 52, "Male", "San Roque", "Road Crash", 6, U_MANALO, "Stable", "125/80", "80", "98", "15", ["Basic First Aid", "Bleeding Control"], "Treated on Scene", "", ["Vehicular/Road Crash (RTA)", "Abr"], "Submitted", ""],
    [1289, "Esperanza L. Torres", 73, "Female", "San Lucas 2", "Medical Assistance", 8, U_DIZON, "Stable", "150/90", "84", "96", "15", ["Vital Signs Monitored"], "Referred / Turned Over", "Barangay Health Center", ["Med"], "Submitted", "Dizziness, elevated BP"],
    [1288, "Jericho B. Mendoza", 19, "Male", "Bautista", "Road Crash", 10, U_REYES, "Unstable", "105/65", "104", "95", "14", ["Immobilization", "Bleeding Control", "Assisted Transport"], "Transported to Hospital", "SPCGH", ["Vehicular/Road Crash (RTA)", "Fx(s)", "Head(s)"], "Submitted", ""],
    [1287, "Liza M. Navarro", 38, "Female", "Concepcion", "Medical Assistance", 12, U_MANALO, "Stable", "118/76", "90", "99", "15", ["Basic First Aid"], "Refused Assessment / Care / Transport", "", ["Med"], "Submitted", "Abdominal pain"],
    [1286, "Arnel C. Dela Cruz", 41, "Male", "San Roque", "Fire Incident", 14, U_BAUTISTA, "Stable", "122/80", "86", "97", "15", ["Wound Dressing", "Vital Signs Monitored"], "Transported to Hospital", "SPCMC", ["Burn"], "Submitted", ""],
    [1285, "Felicidad R. Santos", 67, "Female", "San Rafael", "Medical Assistance", 17, U_REYES, "Unstable", "160/100", "110", "93", "13", ["O2 via NC/FM", "CPR/AED"], "Transported to Hospital", "SPCGH", ["Med"], "Submitted", "Seizure"],
    [1284, "Carlo J. Ramos", 24, "Male", "San Lucas 1", "Road Crash", 20, U_MANALO, "Stable", "118/74", "78", "99", "15", ["Wound Dressing"], "Treated on Scene", "", ["Vehicular/Road Crash (RTA)", "Abr"], "Submitted", ""],
    [1283, "Amelia V. Garcia", 55, "Female", "Sto. Angel", "Medical Assistance", 23, U_DIZON, "Stable", "128/82", "74", "98", "15", ["Vital Signs Monitored"], "Transported to Hospital", "SPCDH", ["Med"], "Submitted", "Hyperglycemia"],
    [1282, "Benjie T. Lopez", 31, "Male", "Del Remedio", "Road Crash", 25, U_BAUTISTA, "Critical", "85/50", "126", "89", "9", ["CPR/AED", "Bleeding Control", "Immobilization", "Assisted Transport"], "Transported to Hospital", "SPCGH", ["Vehicular/Road Crash (RTA)", "Multi"], "Submitted", ""],
    [1281, "Teresita O. Bueno", 80, "Female", "San Antonio 2", "Other", 28, U_REYES, "Stable", "140/85", "70", "97", "15", ["Basic First Aid"], "Treated on Scene", "", ["Fall (Height)", "Con"], "Archived", ""]
  ];

  return rows.map(
    ([controlNo, name, age, sex, barangay, category, ago, owner, severity, bp, pr, o2, gcs, care, disposition, facility, mechanisms, status, nature]) => {
      const base = blankEpcr(owner, controlNo);
      const iso = isoDaysAgo(ago);
      const stamp = new Date(`${iso}T09:30:00`).toISOString();
      const loc = { ...base.loc, Alert: gcs === "15" ? "Y" : "N" };
      return {
        ...base,
        status,
        createdAt: stamp,
        lastEditedAt: stamp,
        date: iso,
        timeCall: "08:52",
        timeResponse: "08:55",
        timeArrival: "09:04",
        barangay,
        category,
        name,
        age: String(age),
        sex,
        address: `${barangay}, San Pablo City`,
        contact: "0917 555 0100",
        natureOfIllness: nature,
        mechanisms,
        bp,
        temp: "36.8",
        rr: "20",
        pr,
        o2,
        gcs,
        loc,
        severity,
        care,
        disposition,
        facility,
        certName: owner.name,
        certSignature: status === "Draft" ? "" : SIG_SEED,
        certAt: status === "Draft" ? "" : stamp,
        waiver: disposition.startsWith("Refused")
          ? {
              ...EMPTY_WAIVER,
              signeeName: name,
              relationship: "Self",
              address: `${barangay}, San Pablo City`,
              contact: "0917 555 0100",
              signature: SIG_SEED,
              at: `${iso}T09:41`,
              witnessName: "Bystander (name on file)",
              witnessSignature: SIG_SEED
            }
          : { ...EMPTY_WAIVER },
        history: [
          {
            id: `h-${controlNo}`,
            at: stamp,
            by: owner.name,
            action: status === "Draft" ? "Created (draft)" : "Created & submitted",
            changes: []
          }
        ]
      };
    }
  );
}
