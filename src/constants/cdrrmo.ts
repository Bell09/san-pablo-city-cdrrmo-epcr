/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { EpcrRecord } from "../types/epcr";

export const CDRRMO_LOGO = "/assets/cdrrmo/logo__2__b2676fe8.png";

export const BARANGAYS = [
  "San Roque", "San Lucas 1", "San Lucas 2", "San Antonio 1", "San Antonio 2",
  "Del Remedio", "Sto. Angel", "San Rafael", "Concepcion", "Bautista",
  "San Gabriel", "San Jose", "Bagong Bayan", "Santa Filomena", "Santa Maria"
];

export const CATEGORIES = ["Road Crash", "Fire Incident", "Medical Assistance", "Other"] as const;

export const MECHANISMS = [
  "Blunt", "Pen", "Lac", "Abr", "Con", "Fx(s)", "Dis(s)",
  "Spr", "Burn", "Head(s)", "Spine(s)", "Multi", "Med",
  "Crush Injury", "Avulsion", "Amputation", "Chest Injury",
  "Abdominal Injury", "Pelvic Injury", "Eye Injury", "Puncture Wound",
  "Bite / Sting", "Electrical Injury", "Smoke / Inhalation", "Internal Bleeding",
  "None", "Others"
];

export const MECHANISM_LABELS: Record<string, string> = {
  Blunt: "Blunt Trauma",
  Pen: "Penetrating Trauma",
  Lac: "Laceration",
  Abr: "Abrasion",
  Con: "Contusion",
  "Fx(s)": "Fracture(s)",
  "Dis(s)": "Dislocation(s)",
  Spr: "Sprain / Strain",
  Burn: "Burn Injury",
  "Head(s)": "Head Injury",
  "Spine(s)": "Spinal Injury",
  Multi: "Multiple Trauma",
  Med: "Medical",
  "Crush Injury": "Crush Injury",
  Avulsion: "Avulsion",
  Amputation: "Amputation",
  "Chest Injury": "Chest Injury",
  "Abdominal Injury": "Abdominal Injury",
  "Pelvic Injury": "Pelvic Injury",
  "Eye Injury": "Eye Injury",
  "Puncture Wound": "Puncture Wound",
  "Bite / Sting": "Bite / Sting",
  "Electrical Injury": "Electrical Injury",
  "Smoke / Inhalation": "Smoke / Inhalation",
  "Internal Bleeding": "Internal Bleeding",
  None: "None",
  Others: "Others",
};

export const MECHANISMS_NEW = [
  "Vehicular/Road Crash (RTA)", "Fall (Height)", "Assault/Violence",
  "Drowning", "Poisoning/Ingestion", "Animal Bite",
  "Motorcycle Crash", "Pedestrian Struck", "Slip / Trip (Ground Level)",
  "Electrocution", "Smoke / Fire Exposure", "Crush / Entrapment",
  "Sharp Object / Stabbing", "Heatstroke / Environmental"
];

export const DCAP_ITEMS = [
  "Deformities", "Contusions", "Abrasions", "Puncture", "Burns",
  "Tenderness", "Laceration", "Swelling", "Others"
];

export const CARE_ITEMS = [
  "Basic First Aid", "Bleeding Control", "Immobilization", "Wound Dressing",
  "CPR/AED", "Assisted Transport", "O2 via NC/FM", "GCS Checked",
  "Vital Signs Monitored", "Patient Extraction", "Other"
];

export const DISPOSITION_OPTIONS = [
  "Transported to Hospital",
  "Treated on Scene",
  "Referred / Turned Over",
  "Refused Assessment / Care / Transport"
];

export const FACILITIES = ["SPCGH", "SPCMC", "SPCDH", "LPH SPCDH", "CGH", "Other"];

export const LOC_OPTIONS = ["Alert", "Responds to Voice", "Responds to Pain", "Unresponsive"];

export const STEPS = [
  { n: "I", t: "Incident Information" },
  { n: "II", t: "Patient Information" },
  { n: "III", t: "Initial Assessment" },
  { n: "IV", t: "Injury Assessment" },
  { n: "V", t: "Care Provided" },
  { n: "VI", t: "Patient Disposition" },
  { n: "VII", t: "Remarks" },
  { n: "VIII", t: "Certification & Review" },
];

export const WAIVER_TEXT =
  "Ako ay kusang-loob na tumatanggi sa pagsusuri, paggamot, at/o pagdadala sa pagamutan na iniaalok ng mga tauhan ng CDRRMO. Nauunawaan ko ang maaaring maging kahihinatnan ng aking pasya, at pinapawalang-sala ko ang CDRRMO at ang Pamahalaang Lungsod ng San Pablo sa anumang pananagutan.";

export const CERT_TEXT =
  "I certify that the information recorded in this report is true and correct, and that care provided was within my training and CDRRMO protocols.";

export const SESSION_TIMEOUT_MS = 15 * 60 * 1000;
export const MAX_ATTEMPTS = 5;
export const LOCK_SECONDS = 60;

export const SIG_SEED =
  "data:image/svg+xml;utf8," +
  encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='560' height='140'><path d='M30 95 C60 20 90 130 120 60 S180 115 215 70 S280 100 330 52 S400 100 450 70' fill='none' stroke='#1c2914' stroke-width='3' stroke-linecap='round'/></svg>");
