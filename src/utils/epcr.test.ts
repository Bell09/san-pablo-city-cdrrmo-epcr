/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ageFromDob,
  canEditRecord,
  canManageRecord,
  diffEpcr,
  blankEpcr,
  initials,
  buildSeedRecords,
  fmtStamp
} from './epcr';
import { UserAccount, EpcrRecord } from '../types/epcr';

test('ageFromDob calculates age properly', () => {
  const currentYear = new Date().getFullYear();
  const dob = `${currentYear - 25}-01-01`;
  const age = ageFromDob(dob);
  assert.equal(age, '25');
  assert.equal(ageFromDob(''), '');
});

test('initials extracts 2 letters', () => {
  assert.equal(initials('Jonalyn Manalo'), 'JM');
  assert.equal(initials('Ronaldo M. Ferrer'), 'RM');
  assert.equal(initials(''), '??');
});

test('canEditRecord permissions enforce owner or admin rule and lock archived', () => {
  const user: UserAccount = {
    name: 'Jonalyn Manalo',
    role: 'User',
    email: 'j.manalo@cdrrmo.sanpablo.gov.ph',
    status: 'Active',
    last: 'Now'
  };
  const admin: UserAccount = {
    name: 'Kristoffer Torres',
    role: 'Administrator',
    email: 'k.torres@cdrrmo.sanpablo.gov.ph',
    status: 'Active',
    last: 'Now'
  };

  const myRecord: EpcrRecord = {
    ...blankEpcr(user, 100),
    ownerEmail: user.email,
    status: 'Submitted'
  };
  const otherRecord: EpcrRecord = {
    ...blankEpcr(admin, 101),
    ownerEmail: 'other@cdrrmo.gov.ph',
    status: 'Submitted'
  };
  const archivedRecord: EpcrRecord = {
    ...myRecord,
    status: 'Archived'
  };

  assert.equal(canEditRecord(myRecord, user), true);
  assert.equal(canEditRecord(otherRecord, user), false);
  assert.equal(canEditRecord(otherRecord, admin), true);
  assert.equal(canEditRecord(archivedRecord, user), false);
  assert.equal(canEditRecord(archivedRecord, admin), false);
});

test('canManageRecord permits admin or owner to restore/archive', () => {
  const user: UserAccount = {
    name: 'Jonalyn Manalo',
    role: 'User',
    email: 'j.manalo@cdrrmo.sanpablo.gov.ph',
    status: 'Active',
    last: 'Now'
  };
  const admin: UserAccount = {
    name: 'Admin',
    role: 'Administrator',
    email: 'admin@cdrrmo.gov.ph',
    status: 'Active',
    last: 'Now'
  };
  const record: EpcrRecord = {
    ...blankEpcr(user, 100),
    ownerEmail: user.email,
    status: 'Archived'
  };

  assert.equal(canManageRecord(record, user), true);
  assert.equal(canManageRecord(record, admin), true);
});

test('diffEpcr detects precise field modifications', () => {
  const user = { name: 'Jonalyn Manalo', email: 'j.manalo@cdrrmo.sanpablo.gov.ph' };
  const rec1 = blankEpcr(user, 100);
  rec1.bp = '120/80';
  rec1.severity = 'Stable';

  const rec2 = { ...rec1, bp: '150/95', severity: 'Unstable' as const };
  const diffs = diffEpcr(rec1, rec2);

  const bpDiff = diffs.find((d) => d.field === 'Blood pressure');
  assert.ok(bpDiff);
  assert.equal(bpDiff?.from, '120/80');
  assert.equal(bpDiff?.to, '150/95');

  const sevDiff = diffs.find((d) => d.field === 'Overall status');
  assert.ok(sevDiff);
  assert.equal(sevDiff?.from, 'Stable');
  assert.equal(sevDiff?.to, 'Unstable');
});

test('buildSeedRecords populates 16 records matching PRD', () => {
  const seeds = buildSeedRecords();
  assert.equal(seeds.length, 16);
  assert.equal(seeds[0].controlNo, 1296);
});

test('mechanism constants match official CDRRMO codes and expanded injury list', async () => {
  const { MECHANISMS, MECHANISMS_NEW, MECHANISM_LABELS } = await import('../constants/cdrrmo');
  assert.equal(MECHANISMS.length, 27);
  assert.ok(MECHANISMS.includes('Blunt'));
  assert.ok(MECHANISMS.includes('Pen'));
  assert.ok(MECHANISMS.includes('Lac'));
  assert.ok(MECHANISMS.includes('Fx(s)'));
  assert.ok(MECHANISMS.includes('Crush Injury'));
  assert.ok(MECHANISMS.includes('Chest Injury'));
  assert.ok(MECHANISMS.includes('Electrical Injury'));
  assert.equal(MECHANISMS[MECHANISMS.length - 2], 'None');
  assert.equal(MECHANISMS[MECHANISMS.length - 1], 'Others');
  for (const m of MECHANISMS) {
    assert.ok(MECHANISM_LABELS[m], `Missing label for mechanism ${m}`);
  }
  assert.equal(MECHANISMS_NEW.length, 14);
  assert.ok(MECHANISMS_NEW.includes('Vehicular/Road Crash (RTA)'));
  assert.ok(MECHANISMS_NEW.includes('Fall (Height)'));
  assert.ok(MECHANISMS_NEW.includes('Motorcycle Crash'));
  assert.ok(MECHANISMS_NEW.includes('Sharp Object / Stabbing'));
});

test('category filter counts match dashboard stats: 2 Fire Incidents, 6 Road Crashes, 7 Medical Assistance', () => {
  const seeds = buildSeedRecords();
  const fire = seeds.filter((r) => r.category === 'Fire Incident');
  assert.equal(fire.length, 2);
  assert.deepEqual(fire.map((r) => r.name), ['Leonora P. Aquino', 'Arnel C. Dela Cruz']);

  const crash = seeds.filter((r) => r.category === 'Road Crash');
  assert.equal(crash.length, 6);

  const medical = seeds.filter((r) => r.category === 'Medical Assistance');
  assert.equal(medical.length, 7);

  const drafts = seeds.filter((r) => r.status === 'Draft');
  assert.equal(drafts.length, 1);
});

test('fmtStamp formats record timestamps with date and time', () => {
  const formatted = fmtStamp('2026-11-24T09:30:00.000Z');
  assert.match(formatted, /Nov/);
  assert.match(formatted, /2026/);
  assert.match(formatted, /:/);
  assert.equal(fmtStamp(''), '—');

  const draft = blankEpcr({ name: 'Jonalyn Manalo', email: 'j@cdrrmo.gov.ph' }, 200);
  assert.ok(!Number.isNaN(Date.parse(draft.createdAt)));
  assert.ok(!Number.isNaN(Date.parse(draft.lastEditedAt)));
});

