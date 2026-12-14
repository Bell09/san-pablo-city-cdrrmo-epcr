/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type Role = "User" | "Administrator";

export type UserStatus = "Active" | "Inactive" | "Removed";

export interface UserAccount {
  id?: string;
  name: string;
  role: Role;
  email: string;
  status: UserStatus;
  last: string;
  mustChangePassword?: boolean;
  /** Only present on the create/reset response, shown once to the administrator. */
  temporaryPassword?: string;
}

export type Severity = "Stable" | "Unstable" | "Critical";

export type EpcrStatus = "Draft" | "Submitted" | "Archived";

export type IncidentCategory = "Road Crash" | "Fire Incident" | "Medical Assistance" | "Other";

export interface LocRecord {
  Alert: string;
  "Responds to Voice": string;
  "Responds to Pain": string;
  Unresponsive: string;
  [key: string]: string;
}

export type InjuryMarkType = "burn" | "laceration" | "bruise" | "abrasion" | "fracture" | "general";
export type BurnDegree = 1 | 2 | 3;
export type InjuryMarkSize = "sm" | "md" | "lg";

export interface InjuryMark {
  id: number;
  side: "front" | "back";
  /** 2D position in % (kept so older marks and the printed view keep working). */
  x: number;
  y: number;
  /** Position on the 3D body model (BodyDiagram3D). Absent on legacy 2D marks. */
  px?: number;
  py?: number;
  pz?: number;
  /** Surface normal captured with the 3D mark (drives decal orientation). */
  nx?: number;
  ny?: number;
  nz?: number;
  /** Injury kind; absent/`general` on legacy marks. */
  type?: InjuryMarkType;
  /** Only meaningful when type is "burn". */
  burnDegree?: BurnDegree;
  /** Approximate wound area. */
  size?: InjuryMarkSize;
  /** Human-readable body region inferred when the mark was placed. */
  region?: string;
}

export interface PhotoAttachment {
  id: number;
  name: string;
  /** Display URL: a local data: URL before saving, a short-lived signed URL after loading. */
  url: string;
  /** Storage object path in the private epcr-photos bucket (persisted). */
  path?: string;
}

export interface RefusalWaiver {
  signeeName: string;
  relationship: string;
  address: string;
  contact: string;
  signature: string;
  at: string;
  witnessName: string;
  witnessAddress: string;
  witnessContact: string;
  witnessSignature: string;
}

export interface ChangeRecord {
  field: string;
  from: string;
  to: string;
}

export interface HistoryEntry {
  id: string;
  at: string;
  by: string;
  action: string;
  changes: ChangeRecord[];
}

export interface EpcrRecord {
  id: string; // e.g. "SP-2026-1296"
  controlNo: number; // e.g. 1296
  status: EpcrStatus;
  ownerEmail: string;
  ownerName: string;
  createdAt: string;
  lastEditedBy: string;
  lastEditedAt: string;

  // Section I: Incident Information
  date: string; // YYYY-MM-DD
  timeCall: string;
  timeResponse: string;
  timeArrival: string;
  barangay: string;
  location: string;
  category: IncidentCategory;
  responders: string;
  mechanisms: string[];
  mechanismOther: string;
  mechanismNotes: string; // free-text description (PRD 6 & 7.2)
  natureOfIllness: string;

  // Section II: Patient Information
  name: string;
  address: string;
  contact: string;
  age: string;
  sex: "Male" | "Female";
  dob: string; // YYYY-MM-DD

  // Section III: Initial Assessment
  bp: string;
  temp: string;
  rr: string;
  pr: string;
  o2: string;
  loc: LocRecord;
  gcs: string;
  severity: Severity;
  airway: string;
  breathing: string;
  circulation: string;

  // Section IV: Initial Injury Assessment
  dcap: string[];
  dcapNotes: string;
  marks: InjuryMark[];
  photos: PhotoAttachment[];

  // Section V: Care Provided
  care: string[];
  careOther: string;

  // Section VI: Patient Disposition
  disposition: string;
  facility: string;
  waiver: RefusalWaiver;

  // Section VII: Remarks
  remarks: string;

  // Section VIII: Responders Certification
  certName: string;
  certSignature: string;
  certAt: string;

  history: HistoryEntry[];
}

export interface AuditEvent {
  id: string;
  at: string;
  actor: string;
  action: string;
  detail: string;
}

export type ReportPeriod = "Monthly" | "Quarterly" | "Yearly";

export interface ReportStats {
  series: { period: string; crash: number; fire: number; medical: number }[];
  barangays: { barangay: string; count: number; flag: boolean }[];
  severity: { stable: number; unstable: number; critical: number };
  totals: { crash: number; fire: number; medical: number; all: number };
}
