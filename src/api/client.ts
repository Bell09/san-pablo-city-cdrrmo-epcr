/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { supabase } from "../lib/supabase";
import {
  EpcrRecord,
  UserAccount,
  AuditEvent,
  PhotoAttachment,
  ReportPeriod,
  ReportStats,
  EpcrStatus,
} from "../types/epcr";
import { fmtStamp } from "../utils/epcr";

/* -------------------------------------------------------------------------- */
/* helpers                                                                    */
/* -------------------------------------------------------------------------- */

const PHOTO_BUCKET = "epcr-photos";
const SIGNED_URL_TTL = 60 * 60; // seconds

function fail(context: string, error: { message: string } | null): never {
  throw new Error(error?.message ? `${context}: ${error.message}` : context);
}

/** Edge Function errors carry the JSON body on `error.context`; surface its message. */
async function functionError(error: unknown, fallback: string): Promise<Error> {
  try {
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === "function") {
      const body = await ctx.json();
      if (body?.error) return new Error(String(body.error));
    }
  } catch {
    /* fall through */
  }
  return new Error(fallback);
}

async function invokeAdmin<T>(body: Record<string, unknown>, fallback: string): Promise<T> {
  const { data, error } = await supabase.functions.invoke("admin-users", { body });
  if (error) throw await functionError(error, fallback);
  return data as T;
}

/* -------------------------------------------------------------------------- */
/* row <-> record mapping                                                     */
/* -------------------------------------------------------------------------- */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

function rowToRecord(r: Row): EpcrRecord {
  return {
    id: r.id,
    controlNo: r.control_no,
    status: r.status,
    ownerEmail: r.owner_email,
    ownerName: r.owner_name,
    createdAt: r.created_at,
    lastEditedBy: r.last_edited_by,
    lastEditedAt: r.last_edited_at,
    date: r.date,
    timeCall: r.time_call,
    timeResponse: r.time_response,
    timeArrival: r.time_arrival,
    barangay: r.barangay,
    location: r.location,
    category: r.category,
    responders: r.responders,
    mechanisms: r.mechanisms ?? [],
    mechanismOther: r.mechanism_other,
    mechanismNotes: r.mechanism_notes,
    natureOfIllness: r.nature_of_illness,
    name: r.name,
    address: r.address,
    contact: r.contact,
    age: r.age,
    sex: r.sex,
    dob: r.dob ?? "",
    bp: r.bp,
    temp: r.temp,
    rr: r.rr,
    pr: r.pr,
    o2: r.o2,
    loc: r.loc ?? {},
    gcs: r.gcs,
    severity: r.severity,
    airway: r.airway,
    breathing: r.breathing,
    circulation: r.circulation,
    dcap: r.dcap ?? [],
    dcapNotes: r.dcap_notes,
    marks: r.marks ?? [],
    photos: r.photos ?? [],
    care: r.care ?? [],
    careOther: r.care_other,
    disposition: r.disposition,
    facility: r.facility,
    waiver: r.waiver ?? {},
    remarks: r.remarks,
    certName: r.cert_name,
    certSignature: r.cert_signature,
    certAt: r.cert_at ?? "",
    history: r.history ?? [],
  } as EpcrRecord;
}

/** Client-writable columns only. id / control_no / owner_* / timestamps are assigned by Postgres. */
function recordToRow(e: EpcrRecord, photos: PhotoAttachment[]): Row {
  return {
    status: e.status,
    date: e.date,
    time_call: e.timeCall ?? "",
    time_response: e.timeResponse ?? "",
    time_arrival: e.timeArrival ?? "",
    barangay: e.barangay,
    location: e.location ?? "",
    category: e.category,
    responders: e.responders ?? "",
    mechanisms: e.mechanisms ?? [],
    mechanism_other: e.mechanismOther ?? "",
    mechanism_notes: e.mechanismNotes ?? "",
    nature_of_illness: e.natureOfIllness ?? "",
    name: e.name,
    address: e.address ?? "",
    contact: e.contact ?? "",
    age: e.age ?? "",
    sex: e.sex,
    dob: e.dob || null,
    bp: e.bp ?? "",
    temp: e.temp ?? "",
    rr: e.rr ?? "",
    pr: e.pr ?? "",
    o2: e.o2 ?? "",
    loc: e.loc ?? {},
    gcs: e.gcs ?? "",
    severity: e.severity,
    airway: e.airway ?? "",
    breathing: e.breathing ?? "",
    circulation: e.circulation ?? "",
    dcap: e.dcap ?? [],
    dcap_notes: e.dcapNotes ?? "",
    marks: e.marks ?? [],
    // persist only {id, name, path}; never the data: / signed display URL
    photos: photos.map((p) => ({ id: p.id, name: p.name, path: p.path })),
    care: e.care ?? [],
    care_other: e.careOther ?? "",
    disposition: e.disposition ?? "",
    facility: e.facility ?? "",
    waiver: e.waiver ?? {},
    remarks: e.remarks ?? "",
    cert_name: e.certName ?? "",
    cert_signature: e.certSignature ?? "",
    cert_at: e.certAt || null,
    history: e.history ?? [],
  };
}

/* -------------------------------------------------------------------------- */
/* photos (private Storage bucket)                                            */
/* -------------------------------------------------------------------------- */

async function currentUserId(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Not signed in");
  return data.user.id;
}

/** Upload any not-yet-stored photos (data: URLs) and return attachments that all have a path. */
async function uploadPendingPhotos(photos: PhotoAttachment[]): Promise<PhotoAttachment[]> {
  if (!photos.some((p) => !p.path && p.url?.startsWith("data:"))) return photos;
  const uid = await currentUserId();
  const out: PhotoAttachment[] = [];
  for (const p of photos) {
    if (p.path || !p.url?.startsWith("data:")) {
      out.push(p);
      continue;
    }
    const blob = await (await fetch(p.url)).blob();
    const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
    const path = `${uid}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage
      .from(PHOTO_BUCKET)
      .upload(path, blob, { contentType: blob.type, upsert: false });
    if (error) fail(`Photo upload failed (${p.name})`, error);
    out.push({ ...p, path });
  }
  return out;
}

/** Replace each stored photo's url with a short-lived signed URL for display. */
async function signPhotos(records: EpcrRecord[]): Promise<EpcrRecord[]> {
  const paths = Array.from(
    new Set(records.flatMap((r) => r.photos.map((p) => p.path).filter((x): x is string => !!x)))
  );
  if (!paths.length) return records;
  const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, SIGNED_URL_TTL);
  if (error || !data) return records; // photos simply won't render; records still load
  const byPath = new Map(data.map((d) => [d.path ?? "", d.signedUrl]));
  return records.map((r) => ({
    ...r,
    photos: r.photos.map((p) => (p.path ? { ...p, url: byPath.get(p.path) ?? "" } : p)),
  }));
}

/* -------------------------------------------------------------------------- */
/* records                                                                    */
/* -------------------------------------------------------------------------- */

/** RLS decides what comes back: administrators get everything, responders only their own. */
export async function fetchRecords(): Promise<EpcrRecord[]> {
  const PAGE = 1000; // PostgREST's default max rows per request
  const all: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("records")
      .select("*")
      .order("created_at", { ascending: false })
      .order("control_no", { ascending: false })
      .range(from, from + PAGE - 1);
    if (error) fail("Failed to fetch records", error);
    all.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return signPhotos(all.map(rowToRecord));
}

/** Insert a new record. Postgres assigns id, control_no, owner and timestamps. */
export async function createRecord(record: EpcrRecord): Promise<EpcrRecord> {
  const photos = await uploadPendingPhotos(record.photos);
  const { data, error } = await supabase
    .from("records")
    .insert(recordToRow(record, photos))
    .select("*")
    .single();
  if (error) fail("Failed to save record", error);
  return (await signPhotos([rowToRecord(data)]))[0];
}

export async function updateRecord(record: EpcrRecord): Promise<EpcrRecord> {
  const photos = await uploadPendingPhotos(record.photos);
  const { data, error } = await supabase
    .from("records")
    .update(recordToRow(record, photos))
    .eq("id", record.id)
    .select("*")
    .single();
  if (error) fail("Failed to update record", error);
  return (await signPhotos([rowToRecord(data)]))[0];
}

/**
 * Permanently delete a record (administrators only — enforced by Row Level Security).
 * Throws if nothing was deleted. Photos are removed from storage on a best-effort basis.
 */
export async function deleteRecord(record: EpcrRecord): Promise<void> {
  const { data, error } = await supabase.from("records").delete().eq("id", record.id).select("id");
  if (error) fail("Failed to delete record", error);
  if (!data || data.length === 0) {
    throw new Error("Only administrators can delete records.");
  }
  const paths = record.photos.map((p) => p.path).filter((p): p is string => !!p);
  if (paths.length > 0) {
    // The record is already gone; an orphaned photo must not turn this into a failure.
    await supabase.storage.from(PHOTO_BUCKET).remove(paths).catch(() => undefined);
  }
}

export async function setRecordStatus(
  record: EpcrRecord,
  status: Exclude<EpcrStatus, "Draft">
): Promise<EpcrRecord> {
  const { data, error } = await supabase
    .from("records")
    .update({ status, history: record.history })
    .eq("id", record.id)
    .select("*")
    .single();
  if (error) fail("Failed to update archive status", error);
  return (await signPhotos([rowToRecord(data)]))[0];
}

/* -------------------------------------------------------------------------- */
/* auth                                                                       */
/* -------------------------------------------------------------------------- */

function profileToUser(p: Row): UserAccount {
  return {
    id: p.id,
    name: p.name,
    email: p.email,
    role: p.role,
    status: p.status,
    last: p.last_login_at ? fmtStamp(p.last_login_at) : "Never",
    mustChangePassword: p.must_change_password,
  };
}

export async function fetchMyProfile(): Promise<UserAccount | null> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return null;
  const { data, error } = await supabase.from("profiles").select("*").eq("id", u.user.id).maybeSingle();
  if (error) fail("Failed to load profile", error);
  return data ? profileToUser(data) : null;
}

export async function signIn(email: string, password: string): Promise<UserAccount> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) {
    // Deactivated/removed accounts are banned at the auth layer, so they land here too.
    if (/banned/i.test(error.message)) {
      throw new Error("This account is deactivated or removed. Contact your Administrator.");
    }
    throw new Error("Incorrect credentials.");
  }
  const profile = await fetchMyProfile();
  if (!profile || profile.status !== "Active") {
    await supabase.auth.signOut();
    throw new Error(
      profile?.status === "Removed"
        ? "This account has been removed. Contact your Administrator."
        : "This account is deactivated. Contact your Administrator."
    );
  }
  // Trigger on profiles sets last_login_at server-side and writes the "Sign in" audit event.
  await supabase.from("profiles").update({ last_login_at: new Date().toISOString() }).eq("id", profile.id!);
  return (await fetchMyProfile()) ?? profile;
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}

export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: window.location.origin,
  });
  if (error) fail("Could not send reset email", error);
}

export async function changePassword(newPassword: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) fail(error.message, null);
  await supabase.functions.invoke("admin-users", { body: { action: "password-changed" } });
}

/* -------------------------------------------------------------------------- */
/* users (admin)                                                              */
/* -------------------------------------------------------------------------- */

export async function fetchUsers(): Promise<UserAccount[]> {
  const { data, error } = await supabase.from("profiles").select("*").order("created_at", { ascending: true });
  if (error) fail("Failed to fetch users", error);
  return (data ?? []).map(profileToUser);
}

async function idForEmail(email: string): Promise<string> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id")
    .ilike("email", email)
    .maybeSingle();
  if (error || !data) throw new Error("User not found");
  return data.id;
}

export async function saveUser(user: {
  name: string;
  email: string;
  role: string;
  actor?: string;
}): Promise<UserAccount> {
  const res = await invokeAdmin<Row>(
    { action: "create", name: user.name, email: user.email, role: user.role },
    "Failed to create user"
  );
  return {
    id: res.id,
    name: res.name,
    email: res.email,
    role: res.role,
    status: "Active",
    last: "Never",
    mustChangePassword: true,
    temporaryPassword: res.temporaryPassword,
  };
}

export async function updateUser(
  email: string,
  patch: Partial<UserAccount> & { actor?: string }
): Promise<UserAccount> {
  const id = await idForEmail(email);
  const res = await invokeAdmin<Row>(
    { action: "update", id, name: patch.name, role: patch.role, status: patch.status },
    "Failed to update user"
  );
  return profileToUser(res);
}

export async function removeUser(email: string, _actor?: string): Promise<void> {
  const id = await idForEmail(email);
  await invokeAdmin({ action: "remove", id }, "Failed to remove user");
}

export async function resetUserPassword(email: string): Promise<string> {
  const id = await idForEmail(email);
  const res = await invokeAdmin<{ temporaryPassword: string }>(
    { action: "reset-password", id },
    "Failed to reset password"
  );
  return res.temporaryPassword;
}

/* -------------------------------------------------------------------------- */
/* audit + reports                                                            */
/* -------------------------------------------------------------------------- */

export async function fetchAudit(): Promise<AuditEvent[]> {
  const { data, error } = await supabase
    .from("audit_events")
    .select("id, at, actor, action, detail")
    .order("at", { ascending: false })
    .limit(300);
  if (error) fail("Failed to fetch audit log", error);
  return (data ?? []) as AuditEvent[];
}

/**
 * Preview of the control number the next saved record will receive (public.next_control_no()).
 * Read-only: it does not consume a number. Postgres still assigns the real one on insert,
 * so this can differ only if someone else saves at the same moment. Returns null on any failure.
 */
export async function fetchNextControlNo(): Promise<number | null> {
  const { data, error } = await supabase.rpc("next_control_no");
  if (error || typeof data !== "number") return null;
  return data;
}

export async function fetchReportStats(period: ReportPeriod): Promise<ReportStats> {
  const { data, error } = await supabase.rpc("report_stats", { p_period: period });
  if (error) fail("Failed to load report statistics", error);
  return data as ReportStats;
}

export async function generateNarrative(
  period: ReportPeriod
): Promise<{ narrative: string; source: string; warning?: string }> {
  const { data, error } = await supabase.functions.invoke("generate-narrative", { body: { period } });
  if (error) throw await functionError(error, "Failed to generate narrative report");
  return data;
}


/** Public login-screen summary: returns aggregate counts only, never patient data. */
export interface PublicEocBoardStats {
  crash: number;
  fire: number;
  medical: number;
}

export async function fetchPublicEocBoardStats(): Promise<PublicEocBoardStats> {
  const { data, error } = await supabase.rpc("get_public_eoc_board_30_days");
  if (error) fail("Failed to load EOC Operations Board", error);
  const row = Array.isArray(data) ? data[0] : data;
  return {
    crash: Number(row?.crash ?? 0),
    fire: Number(row?.fire ?? 0),
    medical: Number(row?.medical ?? 0),
  };
}
