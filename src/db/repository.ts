/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { eq, desc } from 'drizzle-orm';
import { db, withDbRetry } from './index.ts';
import { users, records, auditEvents } from './schema.ts';
import { EpcrRecord, UserAccount, AuditEvent } from '../types/epcr.ts';
import { INITIAL_USERS } from '../constants/cdrrmo.ts';
import { buildSeedRecords, uid } from '../utils/epcr.ts';

export async function seedInitialDataIfNeeded() {
  try {
    const existingUsers = await withDbRetry(() => db.select().from(users).limit(1));
    if (existingUsers.length === 0) {
      console.log('Seeding initial CDRRMO user accounts into PostgreSQL...');
      for (const u of INITIAL_USERS) {
        await db.insert(users).values({
          name: u.name,
          email: u.email,
          role: u.role,
          status: u.status,
          last: u.last,
          password: u.password || 'Responder@2026',
        }).onConflictDoNothing();
      }
    }

    const existingRecords = await db.select().from(records).limit(1);
    if (existingRecords.length === 0) {
      console.log('Seeding initial CDRRMO EPCR records into PostgreSQL...');
      const seedRecs = buildSeedRecords();
      for (const r of seedRecs) {
        await db.insert(records).values({
          id: r.id,
          controlNo: r.controlNo,
          status: r.status,
          ownerEmail: r.ownerEmail,
          ownerName: r.ownerName,
          createdAt: r.createdAt,
          lastEditedBy: r.lastEditedBy,
          lastEditedAt: r.lastEditedAt,
          date: r.date,
          timeCall: r.timeCall || '',
          timeResponse: r.timeResponse || '',
          timeArrival: r.timeArrival || '',
          barangay: r.barangay,
          location: r.location || '',
          category: r.category,
          responders: r.responders || '',
          mechanisms: r.mechanisms || [],
          mechanismOther: r.mechanismOther || '',
          mechanismNotes: r.mechanismNotes || '',
          natureOfIllness: r.natureOfIllness || '',
          name: r.name,
          address: r.address || '',
          contact: r.contact || '',
          age: r.age || '',
          sex: r.sex || 'Male',
          dob: r.dob || '',
          bp: r.bp || '',
          temp: r.temp || '',
          rr: r.rr || '',
          pr: r.pr || '',
          o2: r.o2 || '',
          loc: r.loc || {},
          gcs: r.gcs || '',
          severity: r.severity || 'Stable',
          airway: r.airway || '',
          breathing: r.breathing || '',
          circulation: r.circulation || '',
          dcap: r.dcap || [],
          dcapNotes: r.dcapNotes || '',
          marks: r.marks || [],
          photos: r.photos || [],
          care: r.care || [],
          careOther: r.careOther || '',
          disposition: r.disposition || '',
          facility: r.facility || '',
          waiver: r.waiver || {},
          remarks: r.remarks || '',
          certName: r.certName || '',
          certSignature: r.certSignature || '',
          certAt: r.certAt || '',
          history: r.history || [],
        }).onConflictDoNothing();
      }

      await db.insert(auditEvents).values({
        id: uid(),
        at: new Date().toISOString(),
        actor: 'System',
        action: 'System initialized',
        detail: 'Cloud SQL PostgreSQL database populated with verified CDRRMO seed records and user accounts.'
      }).onConflictDoNothing();
    }
  } catch (error) {
    console.error('Error during initial PostgreSQL database seed check:', error);
  }
}

export async function getAllRecords(): Promise<EpcrRecord[]> {
  try {
    const rows = await withDbRetry(() => db.select().from(records));
    return rows.map((r) => ({
      id: r.id,
      controlNo: r.controlNo,
      status: r.status as any,
      ownerEmail: r.ownerEmail,
      ownerName: r.ownerName,
      createdAt: r.createdAt,
      lastEditedBy: r.lastEditedBy,
      lastEditedAt: r.lastEditedAt,
      date: r.date,
      timeCall: r.timeCall || '',
      timeResponse: r.timeResponse || '',
      timeArrival: r.timeArrival || '',
      barangay: r.barangay,
      location: r.location || '',
      category: r.category as any,
      responders: r.responders || '',
      mechanisms: (r.mechanisms as string[]) || [],
      mechanismOther: r.mechanismOther || '',
      mechanismNotes: r.mechanismNotes || '',
      natureOfIllness: r.natureOfIllness || '',
      name: r.name,
      address: r.address || '',
      contact: r.contact || '',
      age: r.age || '',
      sex: r.sex as any,
      dob: r.dob || '',
      bp: r.bp || '',
      temp: r.temp || '',
      rr: r.rr || '',
      pr: r.pr || '',
      o2: r.o2 || '',
      loc: (r.loc as any) || {},
      gcs: r.gcs || '',
      severity: r.severity as any,
      airway: r.airway || '',
      breathing: r.breathing || '',
      circulation: r.circulation || '',
      dcap: (r.dcap as string[]) || [],
      dcapNotes: r.dcapNotes || '',
      marks: (r.marks as any[]) || [],
      photos: (r.photos as any[]) || [],
      care: (r.care as string[]) || [],
      careOther: r.careOther || '',
      disposition: r.disposition || '',
      facility: r.facility || '',
      waiver: (r.waiver as any) || {},
      remarks: r.remarks || '',
      certName: r.certName || '',
      certSignature: r.certSignature || '',
      certAt: r.certAt || '',
      history: (r.history as any[]) || [],
    }));
  } catch (error) {
    console.error('Failed to get records from PostgreSQL:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getRecordById(id: string): Promise<EpcrRecord | null> {
  try {
    const rows = await withDbRetry(() => db.select().from(records).where(eq(records.id, id)));
    if (rows.length === 0) return null;
    const r = rows[0];
    return {
      id: r.id,
      controlNo: r.controlNo,
      status: r.status as any,
      ownerEmail: r.ownerEmail,
      ownerName: r.ownerName,
      createdAt: r.createdAt,
      lastEditedBy: r.lastEditedBy,
      lastEditedAt: r.lastEditedAt,
      date: r.date,
      timeCall: r.timeCall || '',
      timeResponse: r.timeResponse || '',
      timeArrival: r.timeArrival || '',
      barangay: r.barangay,
      location: r.location || '',
      category: r.category as any,
      responders: r.responders || '',
      mechanisms: (r.mechanisms as string[]) || [],
      mechanismOther: r.mechanismOther || '',
      mechanismNotes: r.mechanismNotes || '',
      natureOfIllness: r.natureOfIllness || '',
      name: r.name,
      address: r.address || '',
      contact: r.contact || '',
      age: r.age || '',
      sex: r.sex as any,
      dob: r.dob || '',
      bp: r.bp || '',
      temp: r.temp || '',
      rr: r.rr || '',
      pr: r.pr || '',
      o2: r.o2 || '',
      loc: (r.loc as any) || {},
      gcs: r.gcs || '',
      severity: r.severity as any,
      airway: r.airway || '',
      breathing: r.breathing || '',
      circulation: r.circulation || '',
      dcap: (r.dcap as string[]) || [],
      dcapNotes: r.dcapNotes || '',
      marks: (r.marks as any[]) || [],
      photos: (r.photos as any[]) || [],
      care: (r.care as string[]) || [],
      careOther: r.careOther || '',
      disposition: r.disposition || '',
      facility: r.facility || '',
      waiver: (r.waiver as any) || {},
      remarks: r.remarks || '',
      certName: r.certName || '',
      certSignature: r.certSignature || '',
      certAt: r.certAt || '',
      history: (r.history as any[]) || [],
    };
  } catch (error) {
    console.error('Failed to get record by id from PostgreSQL:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function upsertRecord(r: EpcrRecord): Promise<EpcrRecord> {
  try {
    await withDbRetry(() => db.insert(records).values({
      id: r.id,
      controlNo: r.controlNo,
      status: r.status,
      ownerEmail: r.ownerEmail,
      ownerName: r.ownerName,
      createdAt: r.createdAt,
      lastEditedBy: r.lastEditedBy,
      lastEditedAt: r.lastEditedAt,
      date: r.date,
      timeCall: r.timeCall || '',
      timeResponse: r.timeResponse || '',
      timeArrival: r.timeArrival || '',
      barangay: r.barangay,
      location: r.location || '',
      category: r.category,
      responders: r.responders || '',
      mechanisms: r.mechanisms || [],
      mechanismOther: r.mechanismOther || '',
      mechanismNotes: r.mechanismNotes || '',
      natureOfIllness: r.natureOfIllness || '',
      name: r.name,
      address: r.address || '',
      contact: r.contact || '',
      age: r.age || '',
      sex: r.sex || 'Male',
      dob: r.dob || '',
      bp: r.bp || '',
      temp: r.temp || '',
      rr: r.rr || '',
      pr: r.pr || '',
      o2: r.o2 || '',
      loc: r.loc || {},
      gcs: r.gcs || '',
      severity: r.severity || 'Stable',
      airway: r.airway || '',
      breathing: r.breathing || '',
      circulation: r.circulation || '',
      dcap: r.dcap || [],
      dcapNotes: r.dcapNotes || '',
      marks: r.marks || [],
      photos: r.photos || [],
      care: r.care || [],
      careOther: r.careOther || '',
      disposition: r.disposition || '',
      facility: r.facility || '',
      waiver: r.waiver || {},
      remarks: r.remarks || '',
      certName: r.certName || '',
      certSignature: r.certSignature || '',
      certAt: r.certAt || '',
      history: r.history || [],
    }).onConflictDoUpdate({
      target: records.id,
      set: {
        controlNo: r.controlNo,
        status: r.status,
        lastEditedBy: r.lastEditedBy,
        lastEditedAt: r.lastEditedAt,
        date: r.date,
        timeCall: r.timeCall || '',
        timeResponse: r.timeResponse || '',
        timeArrival: r.timeArrival || '',
        barangay: r.barangay,
        location: r.location || '',
        category: r.category,
        responders: r.responders || '',
        mechanisms: r.mechanisms || [],
        mechanismOther: r.mechanismOther || '',
        mechanismNotes: r.mechanismNotes || '',
        natureOfIllness: r.natureOfIllness || '',
        name: r.name,
        address: r.address || '',
        contact: r.contact || '',
        age: r.age || '',
        sex: r.sex || 'Male',
        dob: r.dob || '',
        bp: r.bp || '',
        temp: r.temp || '',
        rr: r.rr || '',
        pr: r.pr || '',
        o2: r.o2 || '',
        loc: r.loc || {},
        gcs: r.gcs || '',
        severity: r.severity || 'Stable',
        airway: r.airway || '',
        breathing: r.breathing || '',
        circulation: r.circulation || '',
        dcap: r.dcap || [],
        dcapNotes: r.dcapNotes || '',
        marks: r.marks || [],
        photos: r.photos || [],
        care: r.care || [],
        careOther: r.careOther || '',
        disposition: r.disposition || '',
        facility: r.facility || '',
        waiver: r.waiver || {},
        remarks: r.remarks || '',
        certName: r.certName || '',
        certSignature: r.certSignature || '',
        certAt: r.certAt || '',
        history: r.history || [],
      }
    }));

    return r;
  } catch (error) {
    console.error('Failed to upsert record in PostgreSQL:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

export async function archiveRecordInDb(id: string, archived: boolean, actor: string): Promise<EpcrRecord | null> {
  try {
    const existing = await getRecordById(id);
    if (!existing) return null;

    const nextStatus = archived ? 'Archived' : 'Submitted';
    const now = new Date().toISOString();
    const updatedHistory = [
      ...existing.history,
      {
        id: uid(),
        at: now,
        by: actor || 'User',
        action: archived ? 'Archived' : 'Restored',
        changes: [{ field: 'Status', from: archived ? 'Submitted' : 'Archived', to: nextStatus }]
      }
    ];

    existing.status = nextStatus as any;
    existing.lastEditedAt = now;
    existing.lastEditedBy = actor || 'User';
    existing.history = updatedHistory;

    await db.update(records).set({
      status: nextStatus,
      lastEditedAt: now,
      lastEditedBy: actor || 'User',
      history: updatedHistory
    }).where(eq(records.id, id));

    return existing;
  } catch (error) {
    console.error('Failed to archive record in PostgreSQL:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

export async function getAllUsers(): Promise<UserAccount[]> {
  try {
    const rows = await withDbRetry(() => db.select().from(users));
    return rows.map((u) => ({
      id: String(u.id),
      name: u.name,
      email: u.email,
      role: u.role as any,
      status: u.status as any,
      last: u.last,
      password: u.password || 'Responder@2026',
    }));
  } catch (error) {
    console.error('Failed to get users from PostgreSQL:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function insertUser(u: UserAccount): Promise<UserAccount> {
  try {
    const [inserted] = await db.insert(users).values({
      name: u.name,
      email: u.email,
      role: u.role || 'User',
      status: u.status || 'Active',
      last: u.last || 'Never',
      password: u.password || 'Welcome@2026',
    }).returning();

    return {
      id: String(inserted.id),
      name: inserted.name,
      email: inserted.email,
      role: inserted.role as any,
      status: inserted.status as any,
      last: inserted.last,
      password: inserted.password || '',
    };
  } catch (error) {
    console.error('Failed to insert user into PostgreSQL:', error);
    throw new Error('Database operation failed.', { cause: error });
  }
}

export async function patchUser(email: string, patch: Partial<UserAccount>): Promise<UserAccount | null> {
  try {
    const values: Record<string, any> = {};
    if (patch.name !== undefined) values.name = patch.name;
    if (patch.email !== undefined) values.email = patch.email;
    if (patch.role !== undefined) values.role = patch.role;
    if (patch.status !== undefined) values.status = patch.status;
    if (patch.last !== undefined) values.last = patch.last;
    if (patch.password !== undefined) values.password = patch.password;

    const [updated] = await withDbRetry(() => db.update(users).set(values).where(eq(users.email, email)).returning());
    if (!updated) return null;

    return {
      id: String(updated.id),
      name: updated.name,
      email: updated.email,
      role: updated.role as any,
      status: updated.status as any,
      last: updated.last,
      password: updated.password || '',
    };
  } catch (error) {
    console.error('Failed to update user in PostgreSQL:', error);
    throw new Error('Database operation failed.', { cause: error });
  }
}

export async function softDeleteUser(email: string): Promise<UserAccount | null> {
  try {
    const [updated] = await withDbRetry(() => db.update(users).set({ status: 'Removed' }).where(eq(users.email, email)).returning());
    if (!updated) return null;
    return {
      id: String(updated.id),
      name: updated.name,
      email: updated.email,
      role: updated.role as any,
      status: updated.status as any,
      last: updated.last,
      password: updated.password || '',
    };
  } catch (error) {
    console.error('Failed to soft delete user in PostgreSQL:', error);
    throw new Error('Database operation failed.', { cause: error });
  }
}

export async function getAllAuditEvents(): Promise<AuditEvent[]> {
  try {
    const rows = await withDbRetry(() => db.select().from(auditEvents).orderBy(desc(auditEvents.at)).limit(300));
    return rows.map((a) => ({
      id: a.id,
      at: a.at,
      actor: a.actor,
      action: a.action,
      detail: a.detail,
    }));
  } catch (error) {
    console.error('Failed to get audit events from PostgreSQL:', error);
    return [];
  }
}

export async function recordAuditEvent(actor: string, action: string, detail: string): Promise<AuditEvent | null> {
  const event: AuditEvent = {
    id: uid(),
    at: new Date().toISOString(),
    actor: actor || 'System',
    action,
    detail,
  };
  try {
    await db.insert(auditEvents).values(event);
    return event;
  } catch (error) {
    console.error('Failed to record audit event in PostgreSQL:', error);
    return null;
  }
}
