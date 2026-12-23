import assert from 'node:assert/strict';
import { beforeEach, describe, it, mock } from 'bun:test';

const calls = {
  setDoc: [],
  updateDoc: [],
  deleteDoc: [],
  getDoc: [],
  batchSet: [],
  batchUpdate: [],
  batchCommit: 0,
  onSnapshot: [],
};

const getDocResults = new Map();

const firebaseState = (globalThis.__chopsteaksMockFirebase ??= {
  auth: { currentUser: null },
  db: {},
  OperationType: {
    CREATE: 'create',
    UPDATE: 'update',
    DELETE: 'delete',
    LIST: 'list',
    GET: 'get',
    WRITE: 'write',
  },
  handleFirestoreError: (error, operationType, path) => {
    throw new Error(
      JSON.stringify({
        error: error instanceof Error ? error.message : String(error),
        operationType,
        path,
      }),
    );
  },
  signOutUser: async () => {},
});

mock.module('./firebase', () => firebaseState);

mock.module('firebase/firestore', () => ({
  arrayRemove: (...items) => ({ __op: 'arrayRemove', items }),
  arrayUnion: (...items) => ({ __op: 'arrayUnion', items }),
  collection: (_db, ...segs) => ({ path: segs.join('/') }),
  deleteDoc: async (ref) => {
    calls.deleteDoc.push(ref);
  },
  doc: (_db, ...segs) => ({ path: segs.join('/') }),
  getDoc: async (ref) => {
    calls.getDoc.push(ref);
    const data = getDocResults.get(ref.path);
    return {
      id: ref.path.split('/').pop(),
      exists: () => data !== undefined,
      data: () => data,
    };
  },
  limit: (n) => ({ __limit: n }),
  onSnapshot: (target, onNext, onError) => {
    calls.onSnapshot.push({ target, onNext, onError });
    return () => {};
  },
  orderBy: (f, dir) => ({ __orderBy: [f, dir] }),
  query: (...args) => ({ __query: args }),
  serverTimestamp: () => ({ __serverTimestamp: true }),
  setDoc: async (ref, data) => {
    calls.setDoc.push({ ref, data });
  },
  Timestamp: class MockTimestamp {
    constructor(ms) {
      this._ms = ms;
    }
    toMillis() {
      return this._ms;
    }
  },
  updateDoc: async (ref, data) => {
    calls.updateDoc.push({ ref, data });
  },
  where: (f, op, val) => ({ __where: [f, op, val] }),
  writeBatch: () => ({
    set: (ref, data) => calls.batchSet.push({ ref, data }),
    update: (ref, data) => calls.batchUpdate.push({ ref, data }),
    commit: async () => {
      calls.batchCommit += 1;
    },
  }),
}));

const {
  addGroupExpense,
  addManualMemberToGroup,
  createGroup,
  ensureUserProfile,
  getReceiptSplit,
  joinGroupByInviteCode,
  leaveGroup,
  removeMemberFromGroup,
  saveReceiptSplit,
  subscribeUserProfile,
  subscribeUserSplits,
  syncMemberETransferEmailAcrossGroups,
  updateGroupExpense,
  updateSplitSettlement,
  updateUserProfile,
} = await import('./firestoreService.ts');

function resetMocks() {
  calls.setDoc.length = 0;
  calls.updateDoc.length = 0;
  calls.deleteDoc.length = 0;
  calls.getDoc.length = 0;
  calls.batchSet.length = 0;
  calls.batchUpdate.length = 0;
  calls.batchCommit = 0;
  calls.onSnapshot.length = 0;
  getDocResults.clear();
}

function makeGroup(overrides = {}) {
  return {
    id: 'g1',
    name: 'Trip',
    category: 'Trip',
    currency: '$',
    ownerUid: 'u1',
    memberUids: ['u1', 'u2'],
    members: [
      { id: 'm1', name: 'Alice', uid: 'u1', colorIndex: 0 },
      { id: 'm2', name: 'Bob', uid: 'u2', colorIndex: 1 },
      { id: 'm3', name: 'Guest', uid: '', colorIndex: 2 },
    ],
    inviteCode: 'ABC2345',
    createdAtMs: 1,
    updatedAtMs: 1,
    ...overrides,
  };
}

describe('firestoreService', () => {
  beforeEach(resetMocks);

  it('saveReceiptSplit creates and updates with clamping, truncation, and paidById fallback', async () => {
    const participants = Array.from({ length: 25 }, (_, i) => ({
      id: `p${i}`,
      name: i === 0 ? '  ' : `P${i}`,
      colorIndex: -3,
      linkedMemberId: '',
    }));
    const items = Array.from({ length: 120 }, (_, i) => ({
      id: `it${i}`,
      name: '',
      quantity: 200,
      unitPriceCents: -50,
      claimedBy: Array.from({ length: 25 }, (__, j) => `p${j}`),
    }));

    const createdId = await saveReceiptSplit({
      uid: 'u1',
      title: '   ',
      currency: '$',
      status: 'open',
      participants,
      items,
      taxCents: -10,
      tipCents: 999_999_999,
      feesCents: 499.6,
      tipPercent: 150,
      paidById: 'missing',
      totalCents: 250_000_000,
      groupId: 'g1',
    });

    assert.match(createdId, /^spl_/);
    assert.equal(calls.setDoc.length, 1);
    const created = calls.setDoc[0].data;
    assert.equal(created.ownerUid, 'u1');
    assert.equal(created.title, 'Quick Split');
    assert.equal(created.participants.length, 20);
    assert.equal(created.participants[0].name, 'Person 1');
    assert.equal(created.items.length, 100);
    assert.equal(created.items[0].name, 'Item');
    assert.equal(created.items[0].quantity, 99);
    assert.equal(created.items[0].unitPriceCents, 0);
    assert.equal(created.items[0].claimedBy.length, 20);
    assert.equal(created.taxCents, 0);
    assert.equal(created.tipCents, 100_000_000);
    assert.equal(created.feesCents, 500);
    assert.equal(created.tipPercent, 100);
    assert.equal(created.paidById, 'p0');
    assert.equal(created.totalCents, 200_000_000);

    // Update existing split with decimal tipPercent
    const updatedId = await saveReceiptSplit({
      uid: 'u1',
      existingSplitId: 'spl_existing',
      title: 'Dinner',
      currency: 'C$',
      status: 'settled',
      participants: [{ id: 'p1', name: 'Alice', colorIndex: 1, linkedMemberId: '' }],
      items: [],
      taxCents: 100,
      tipCents: 200,
      tipPercent: 12.5,
      paidById: 'p1',
      totalCents: 300,
      groupId: '',
    });
    assert.equal(updatedId, 'spl_existing');
    assert.equal(calls.updateDoc.length, 1);
    assert.equal(calls.updateDoc[0].ref.path, 'splits/spl_existing');
    assert.equal(calls.updateDoc[0].data.tipPercent, 12.5);

    // Manual dollar tip (-1) is preserved
    await saveReceiptSplit({
      uid: 'u1',
      existingSplitId: 'spl_manual',
      title: 'Coffee',
      currency: '$',
      status: 'open',
      participants: [{ id: 'p1', name: 'Alice', colorIndex: 1, linkedMemberId: '' }],
      items: [],
      taxCents: 0,
      tipCents: 250,
      tipPercent: -1,
      paidById: 'p1',
      totalCents: 250,
      groupId: '',
    });
    assert.equal(calls.updateDoc[1].data.tipPercent, -1);
  });

  it('joinGroupByInviteCode normalizes codes, validates errors, short-circuits existing members, and joins', async () => {
    await assert.rejects(
      joinGroupByInviteCode({ rawCode: 'ab-1', uid: 'u2', displayName: 'Bob', existingGroupIds: [] }),
      /6 to 10/,
    );
    await assert.rejects(
      joinGroupByInviteCode({ rawCode: 'MISSING', uid: 'u2', displayName: 'Bob', existingGroupIds: [] }),
      /No group found/,
    );

    getDocResults.set('inviteCodes/BADGRP', { groupId: '', groupName: 'Broken' });
    await assert.rejects(
      joinGroupByInviteCode({ rawCode: 'bad-grp', uid: 'u2', displayName: 'Bob', existingGroupIds: [] }),
      /no longer valid/,
    );

    getDocResults.set('inviteCodes/ABC2345', { groupId: 'g1', groupName: 'Trip' });
    const already = await joinGroupByInviteCode({
      rawCode: ' abc-2345 ',
      uid: 'u2',
      displayName: 'Bob',
      existingGroupIds: ['g1'],
    });
    assert.deepEqual(already, { groupId: 'g1', alreadyMember: true, groupName: 'Trip' });
    assert.equal(calls.updateDoc.length, 0);

    const joined = await joinGroupByInviteCode({
      rawCode: 'abc 2345',
      uid: 'u3',
      displayName: 'Cara',
      existingGroupIds: [],
    });
    assert.deepEqual(joined, { groupId: 'g1', alreadyMember: false, groupName: 'Trip' });
    assert.equal(calls.updateDoc.length, 1);
    assert.equal(calls.updateDoc[0].ref.path, 'groups/g1');
  });

  it('addManualMemberToGroup skips blank names, enforces 30-member limit, and appends valid members', async () => {
    const g = makeGroup();
    await addManualMemberToGroup(g, '   ');
    assert.equal(calls.updateDoc.length, 0);

    const fullGroup = makeGroup({
      members: Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, name: `M${i}`, uid: '', colorIndex: 0 })),
    });
    await assert.rejects(addManualMemberToGroup(fullGroup, 'Extra'), /up to 30 members/);

    await addManualMemberToGroup(g, '  Dana  ');
    assert.equal(calls.updateDoc.length, 1);
    assert.equal(calls.updateDoc[0].data.members.length, 4);
    assert.equal(calls.updateDoc[0].data.members[3].name, 'Dana');
  });

  it('removeMemberFromGroup protects owner/last member and handles synced vs manual members', async () => {
    const g = makeGroup();
    await assert.rejects(removeMemberFromGroup(g, g.members[0]), /creator cannot be removed/);

    const solo = makeGroup({ members: [g.members[0]], memberUids: ['u1'] });
    await assert.rejects(removeMemberFromGroup(solo, solo.members[0]), /creator cannot be removed/);

    const soloManual = makeGroup({ ownerUid: 'other', members: [g.members[2]], memberUids: [] });
    await assert.rejects(
      removeMemberFromGroup(soloManual, soloManual.members[0]),
      /at least one member/,
    );

    // Unknown member is a no-op
    await removeMemberFromGroup(g, { id: 'nope', name: 'Nope', uid: '', colorIndex: 0 });
    assert.equal(calls.updateDoc.length, 0);

    // Remove synced member -> includes arrayRemove on memberUids
    await removeMemberFromGroup(g, g.members[1]);
    assert.equal(calls.updateDoc.length, 1);
    assert.deepEqual(calls.updateDoc[0].data.memberUids, { __op: 'arrayRemove', items: ['u2'] });
    assert.equal(calls.updateDoc[0].data.members.length, 2);

    // Remove manual member -> only updates members
    resetMocks();
    await removeMemberFromGroup(g, g.members[2]);
    assert.equal(calls.updateDoc.length, 1);
    assert.equal('memberUids' in calls.updateDoc[0].data, false);
    assert.equal(calls.updateDoc[0].data.members.length, 2);
  });

  it('leaveGroup handles last member delete, owner transfer, and non-owner leave', async () => {
    const solo = makeGroup({ memberUids: ['u1'] });
    assert.equal(await leaveGroup(solo, 'u1'), 'deleted');
    assert.equal(calls.deleteDoc.length, 2);
    assert.equal(calls.deleteDoc[0].path, 'groups/g1');
    assert.equal(calls.deleteDoc[1].path, 'inviteCodes/ABC2345');

    resetMocks();
    const g = makeGroup();
    assert.equal(await leaveGroup(g, 'u1'), 'left');
    assert.equal(calls.updateDoc.length, 1);
    assert.equal(calls.updateDoc[0].data.ownerUid, 'u2');
    assert.equal(calls.updateDoc[0].data.members[0].uid, '');

    resetMocks();
    assert.equal(await leaveGroup(g, 'u2'), 'left');
    assert.equal(calls.updateDoc.length, 1);
    assert.equal('ownerUid' in calls.updateDoc[0].data, false);
    assert.equal(calls.updateDoc[0].data.members[1].uid, '');
  });

  it('addGroupExpense filters non-positive shares, clamps amountCents, and commits batch', async () => {
    const expId = await addGroupExpense({
      groupId: 'g1',
      description: '  ',
      amountCents: 0,
      paidByMemberId: 'm1',
      isSettlement: false,
      splitMode: 'exact',
      shares: { m1: 100.4, m2: 0, m3: -50 },
      createdByUid: 'u1',
    });

    assert.match(expId, /^exp_/);
    assert.equal(calls.batchCommit, 1);
    assert.equal(calls.batchSet.length, 1);
    assert.equal(calls.batchSet[0].data.description, 'Expense');
    assert.equal(calls.batchSet[0].data.amountCents, 1);
    assert.deepEqual(calls.batchSet[0].data.shares, { m1: 100 });
    assert.equal(calls.batchUpdate.length, 1);
    assert.equal(calls.batchUpdate[0].ref.path, 'groups/g1');
  });

  it('updateGroupExpense filters non-positive shares, clamps amountCents, and commits batch', async () => {
    await updateGroupExpense({
      groupId: 'g1',
      expenseId: 'exp_123',
      description: '  Updated Dinner  ',
      amountCents: 0,
      paidByMemberId: 'm2',
      splitMode: 'exact',
      shares: { m1: 100.6, m2: 0, m3: -10 },
    });

    assert.equal(calls.batchCommit, 1);
    assert.equal(calls.batchUpdate.length, 2);
    assert.equal(calls.batchUpdate[0].ref.path, 'groups/g1/expenses/exp_123');
    assert.equal(calls.batchUpdate[0].data.description, 'Updated Dinner');
    assert.equal(calls.batchUpdate[0].data.amountCents, 1);
    assert.equal(calls.batchUpdate[0].data.paidByMemberId, 'm2');
    assert.equal(calls.batchUpdate[0].data.splitMode, 'exact');
    assert.deepEqual(calls.batchUpdate[0].data.shares, { m1: 101 });
    assert.equal(calls.batchUpdate[1].ref.path, 'groups/g1');
  });

  it('getReceiptSplit returns mapped split when found and null when missing', async () => {
    getDocResults.set('splits/spl_1', {
      ownerUid: 'u2',
      title: 'Shared Steakhouse',
      currency: 'C$',
      status: 'open',
      participants: [{ id: 'm1', name: 'Alan', colorIndex: 0, linkedMemberId: 'm1' }],
      items: [],
      taxCents: 120,
      tipCents: 300,
      feesCents: 50,
      tipPercent: 18,
      paidById: 'm1',
      totalCents: 2470,
      groupId: 'g1',
      createdAt: { toMillis: () => 1000 },
      updatedAt: { toMillis: () => 2000 },
    });

    const found = await getReceiptSplit('spl_1');
    assert.ok(found);
    assert.equal(found.id, 'spl_1');
    assert.equal(found.ownerUid, 'u2');
    assert.equal(found.title, 'Shared Steakhouse');
    assert.equal(found.feesCents, 50);
    assert.equal(found.groupId, 'g1');

    const missing = await getReceiptSplit('spl_missing');
    assert.equal(missing, null);
  });

  it('updateUserProfile skips blank billDisplayName and includes valid updates', async () => {
    await updateUserProfile('u1', {
      darkMode: true,
      billDisplayName: '   ',
      defaultCurrency: 'C$',
      defaultTipPercent: 12.5,
    });
    assert.equal(calls.updateDoc.length, 1);
    assert.equal('billDisplayName' in calls.updateDoc[0].data, false);
    assert.equal(calls.updateDoc[0].data.darkMode, true);
    assert.equal(calls.updateDoc[0].data.defaultCurrency, 'C$');
    assert.equal(calls.updateDoc[0].data.defaultTipPercent, 12.5);

    await updateUserProfile('u1', { defaultTipPercent: 150 });
    assert.equal(calls.updateDoc[1].data.defaultTipPercent, 100);

    await updateUserProfile('u1', { defaultTipPercent: -5 });
    assert.equal(calls.updateDoc[2].data.defaultTipPercent, 0);
  });

  it('ensureUserProfile preserves custom/decimal defaultTipPercent and falls back on invalid values', async () => {
    const user = { uid: 'u1', displayName: 'Alice', email: 'a@example.com', photoURL: '' };

    for (const valid of [0, 12.5, 100]) {
      getDocResults.set('users/u1', { defaultTipPercent: valid });
      const profile = await ensureUserProfile(user);
      assert.equal(profile.defaultTipPercent, valid);
    }

    for (const invalid of [-1, 150, 'bad', undefined]) {
      getDocResults.set('users/u1', { defaultTipPercent: invalid });
      const profile = await ensureUserProfile(user);
      assert.equal(profile.defaultTipPercent, 18);
    }
  });

  it('subscribeUserProfile emits custom/decimal defaultTipPercent and falls back on invalid values', () => {
    const emitted = [];
    subscribeUserProfile('u1', (p) => emitted.push(p));
    assert.equal(calls.onSnapshot.length, 1);

    const { onNext } = calls.onSnapshot[0];
    onNext({ exists: () => true, data: () => ({ defaultTipPercent: 12.5 }) });
    onNext({ exists: () => true, data: () => ({ defaultTipPercent: 150 }) });
    onNext({ exists: () => true, data: () => ({ defaultTipPercent: -2 }) });
    onNext({ exists: () => true, data: () => ({ defaultTipPercent: 'bad' }) });

    assert.deepEqual(
      emitted.map((p) => p.defaultTipPercent),
      [12.5, 18, 18, 18],
    );
  });

  it('subscribeUserSplits preserves decimal tipPercent, manual -1, and clamps out-of-range values', () => {
    let rows = [];
    subscribeUserSplits('u1', (data) => {
      rows = data;
    });
    assert.equal(calls.onSnapshot.length, 1);

    const { onNext } = calls.onSnapshot[0];
    onNext({
      docs: [
        { id: 's1', data: () => ({ tipPercent: 12.5, updatedAt: 300 }) },
        { id: 's2', data: () => ({ tipPercent: -1, updatedAt: 200 }) },
        { id: 's3', data: () => ({ tipPercent: 150, updatedAt: 100 }) },
      ],
    });

    assert.deepEqual(
      rows.map((r) => ({ id: r.id, tipPercent: r.tipPercent })),
      [
        { id: 's1', tipPercent: 12.5 },
        { id: 's2', tipPercent: -1 },
        { id: 's3', tipPercent: 100 },
      ],
    );
  });

  it('normalizes eTransferEmail on updateUserProfile, propagates on create/join, clears on leave, and syncs across groups', async () => {
    await updateUserProfile('u1', { eTransferEmail: '  Alan.Pay@Example.CA ' });
    assert.equal(calls.updateDoc[0].data.eTransferEmail, 'alan.pay@example.ca');

    await createGroup({
      ownerUid: 'u1',
      ownerDisplayName: 'Alan',
      ownerETransferEmail: '  Alan@Example.CA ',
      name: 'Whistler',
      category: 'Trip',
      currency: 'C$',
      manualMemberNames: ['Guest'],
    });
    assert.equal(calls.batchSet[0].data.members[0].eTransferEmail, 'alan@example.ca');
    assert.equal('eTransferEmail' in calls.batchSet[0].data.members[1], false);

    resetMocks();
    getDocResults.set('inviteCodes/ABC2345', { groupId: 'g1', groupName: 'Trip' });
    await joinGroupByInviteCode({
      rawCode: 'ABC2345',
      uid: 'u3',
      displayName: 'Cara',
      eTransferEmail: '  Cara@Example.CA ',
      existingGroupIds: [],
    });
    assert.equal(calls.updateDoc[0].data.members.items[0].eTransferEmail, 'cara@example.ca');

    resetMocks();
    const gWithEmail = makeGroup({
      members: [
        { id: 'm1', name: 'Alice', uid: 'u1', colorIndex: 0, eTransferEmail: 'old@example.ca' },
        { id: 'm2', name: 'Bob', uid: 'u2', colorIndex: 1, eTransferEmail: 'bob@example.ca' },
        { id: 'm3', name: 'Guest', uid: '', colorIndex: 2 },
      ],
    });
    const gAlreadySynced = makeGroup({
      id: 'g2',
      members: [
        { id: 'm1', name: 'Alice', uid: 'u1', colorIndex: 0, eTransferEmail: 'new@example.ca' },
      ],
    });
    await syncMemberETransferEmailAcrossGroups('u1', [gWithEmail, gAlreadySynced], '  New@Example.CA ');
    assert.equal(calls.batchCommit, 1);
    assert.equal(calls.batchUpdate.length, 1);
    assert.equal(calls.batchUpdate[0].ref.path, 'groups/g1');
    assert.equal(calls.batchUpdate[0].data.members[0].eTransferEmail, 'new@example.ca');
    assert.equal(calls.batchUpdate[0].data.members[1].eTransferEmail, 'bob@example.ca');

    resetMocks();
    assert.equal(await leaveGroup(gWithEmail, 'u2'), 'left');
    assert.equal(calls.updateDoc[0].data.members[1].uid, '');
    assert.equal(calls.updateDoc[0].data.members[1].eTransferEmail, '');
  });

  it('saveReceiptSplit sanitizes settledParticipantIds, updateSplitSettlement persists them, and mapSplitDoc backfills legacy settled splits', async () => {
    await saveReceiptSplit({
      uid: 'u1',
      title: 'Tacos',
      currency: 'C$',
      status: 'open',
      settledParticipantIds: ['p1', 'p2', 'p2', 'ghost'],
      participants: [
        { id: 'p1', name: 'Alan', colorIndex: 0, linkedMemberId: '' },
        { id: 'p2', name: 'Bob', colorIndex: 1, linkedMemberId: '' },
        { id: 'p3', name: 'Cara', colorIndex: 2, linkedMemberId: '' },
      ],
      items: [],
      taxCents: 0,
      tipCents: 0,
      tipPercent: 0,
      paidById: 'p1',
      totalCents: 0,
      groupId: '',
    });
    assert.deepEqual(calls.setDoc[0].data.settledParticipantIds, ['p2']);

    resetMocks();
    await updateSplitSettlement('spl_1', ['p2', 'p2', 'p3'], 'settled');
    assert.equal(calls.updateDoc.length, 1);
    assert.equal(calls.updateDoc[0].ref.path, 'splits/spl_1');
    assert.deepEqual(calls.updateDoc[0].data.settledParticipantIds, ['p2', 'p3']);
    assert.equal(calls.updateDoc[0].data.status, 'settled');
    assert.ok(calls.updateDoc[0].data.updatedAt);

    // Explicit settledParticipantIds preserved
    getDocResults.set('splits/spl_explicit', {
      ownerUid: 'u1',
      title: 'Explicit',
      currency: 'C$',
      status: 'open',
      settledParticipantIds: ['p1', 'p2', 'p2'],
      participants: [
        { id: 'p1', name: 'Alan', colorIndex: 0, linkedMemberId: '' },
        { id: 'p2', name: 'Bob', colorIndex: 1, linkedMemberId: '' },
        { id: 'p3', name: 'Cara', colorIndex: 2, linkedMemberId: '' },
      ],
      items: [],
      paidById: 'p1',
      totalCents: 0,
      groupId: '',
    });
    const explicit = await getReceiptSplit('spl_explicit');
    assert.deepEqual(explicit.settledParticipantIds, ['p2']);

    // Legacy settled split without settledParticipantIds backfills all non-payers
    getDocResults.set('splits/spl_legacy', {
      ownerUid: 'u1',
      title: 'Legacy',
      currency: 'C$',
      status: 'settled',
      participants: [
        { id: 'p1', name: 'Alan', colorIndex: 0, linkedMemberId: '' },
        { id: 'p2', name: 'Bob', colorIndex: 1, linkedMemberId: '' },
        { id: 'p3', name: 'Cara', colorIndex: 2, linkedMemberId: '' },
      ],
      items: [],
      paidById: 'p1',
      totalCents: 0,
      groupId: '',
    });
    const legacy = await getReceiptSplit('spl_legacy');
    assert.deepEqual(legacy.settledParticipantIds, ['p2', 'p3']);
  });
});

