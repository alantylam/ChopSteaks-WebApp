import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, it } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

const PROJECT_ID = 'demo-chopsteaks-rules-test';
const INVITE_CODE = 'CHOP1234';

let testEnv;

function verifiedDb(uid) {
  return testEnv.authenticatedContext(uid, { email_verified: true }).firestore();
}

function unverifiedDb(uid) {
  return testEnv.authenticatedContext(uid, { email_verified: false }).firestore();
}

function makeProfile(uid, overrides = {}) {
  return {
    uid,
    displayName: 'Test User',
    email: `${uid}@example.com`,
    photoURL: '',
    darkMode: false,
    billDisplayName: 'Test',
    defaultCurrency: 'C$',
    defaultTipPercent: 15,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function makeSplit(ownerUid, overrides = {}) {
  return {
    ownerUid,
    title: 'Dinner at ChopSteaks',
    currency: 'C$',
    status: 'open',
    participants: [{ id: 'p1', name: 'Alice' }],
    items: [{ id: 'i1', name: 'Steak', priceCents: 4500, assignedTo: ['p1'] }],
    taxCents: 585,
    tipCents: 675,
    tipPercent: 15,
    paidById: 'p1',
    totalCents: 5760,
    groupId: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function makeGroup(ownerUid, inviteCode = INVITE_CODE, overrides = {}) {
  return {
    name: 'Weekend Trip',
    category: 'Trip',
    currency: 'C$',
    ownerUid,
    memberUids: [ownerUid],
    members: [{ id: 'm1', name: 'Alice', uid: ownerUid }],
    inviteCode,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function makeInviteCode(groupId, createdByUid, overrides = {}) {
  return {
    groupId,
    groupName: 'Weekend Trip',
    createdByUid,
    createdAt: serverTimestamp(),
    ...overrides,
  };
}

function makeExpense(groupId, createdByUid, overrides = {}) {
  return {
    groupId,
    description: 'Steak dinner',
    amountCents: 5760,
    paidByMemberId: 'm1',
    isSettlement: false,
    splitMode: 'equal',
    shares: { m1: 2880, m2: 2880 },
    createdByUid,
    linkedSplitId: '',
    createdAt: serverTimestamp(),
    ...overrides,
  };
}

async function seedGroupWithInvite(groupId = 'g1', ownerUid = 'userA', inviteCode = INVITE_CODE) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = Timestamp.now();
    await setDoc(doc(db, 'groups', groupId), {
      ...makeGroup(ownerUid, inviteCode),
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(db, 'inviteCodes', inviteCode), {
      ...makeInviteCode(groupId, ownerUid),
      createdAt: now,
    });
  });
}

async function seedExpense(groupId = 'g1', expenseId = 'e1', createdByUid = 'userA') {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'groups', groupId, 'expenses', expenseId), {
      ...makeExpense(groupId, createdByUid),
      createdAt: Timestamp.now(),
    });
  });
}

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

after(async () => {
  await testEnv.cleanup();
});

describe('Dirty Dozen adversarial payloads (security_spec.md)', () => {
  it('1. denies cross-user PII read on /users/{userId}', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const now = Timestamp.now();
      await setDoc(doc(ctx.firestore(), 'users', 'userA'), {
        ...makeProfile('userA'),
        createdAt: now,
        updatedAt: now,
      });
    });

    await assertFails(getDoc(doc(verifiedDb('userB'), 'users', 'userA')));
  });

  it('2. denies shadow field injection on user profile', async () => {
    await assertFails(
      setDoc(
        doc(verifiedDb('userA'), 'users', 'userA'),
        makeProfile('userA', { isAdmin: true }),
      ),
    );
  });

  it('3. denies owner spoofing on split create', async () => {
    await assertFails(
      setDoc(
        doc(verifiedDb('userA'), 'splits', 's1'),
        makeSplit('userB'),
      ),
    );
  });

  it('4. denies client timestamp forgery on split create', async () => {
    await assertFails(
      setDoc(
        doc(verifiedDb('userA'), 'splits', 's1'),
        makeSplit('userA', { createdAt: Timestamp.fromDate(new Date('2020-01-01T00:00:00Z')) }),
      ),
    );
  });

  it('5. denies unbounded arrays (>20 participants or >100 items) on split create', async () => {
    const db = verifiedDb('userA');
    const tooManyParticipants = Array.from({ length: 25 }, (_, i) => ({
      id: `p${i}`,
      name: `User ${i}`,
    }));
    await assertFails(
      setDoc(doc(db, 'splits', 's-participants'), makeSplit('userA', { participants: tooManyParticipants })),
    );

    const tooManyItems = Array.from({ length: 150 }, (_, i) => ({
      id: `i${i}`,
      name: `Item ${i}`,
      priceCents: 100,
      assignedTo: ['p1'],
    }));
    await assertFails(
      setDoc(doc(db, 'splits', 's-items'), makeSplit('userA', { items: tooManyItems })),
    );
  });

  it('6. denies invalid document ID poisoning on /splits/{splitId}', async () => {
    await assertFails(
      setDoc(
        doc(verifiedDb('userA'), 'splits', 'invalid$id!with*badchars'),
        makeSplit('userA'),
      ),
    );
  });

  it('7. denies invite code scraping via list(/inviteCodes)', async () => {
    await seedGroupWithInvite('g1', 'userA', INVITE_CODE);
    await assertFails(getDocs(collection(verifiedDb('userA'), 'inviteCodes')));
  });

  it('8. denies hijacking group ownership on join', async () => {
    await seedGroupWithInvite('g1', 'userA', INVITE_CODE);
    await assertFails(
      updateDoc(doc(verifiedDb('userB'), 'groups', 'g1'), {
        ownerUid: 'userB',
        memberUids: ['userA', 'userB'],
        members: [
          { id: 'm1', name: 'Alice', uid: 'userA' },
          { id: 'm2', name: 'Bob', uid: 'userB' },
        ],
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('9. denies evicting existing member on join', async () => {
    await seedGroupWithInvite('g1', 'userA', INVITE_CODE);
    await assertFails(
      updateDoc(doc(verifiedDb('userB'), 'groups', 'g1'), {
        memberUids: ['userB'],
        members: [
          { id: 'm1', name: 'Alice', uid: 'userA' },
          { id: 'm2', name: 'Bob', uid: 'userB' },
        ],
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('10. denies non-member expense read and write', async () => {
    await seedGroupWithInvite('g1', 'userA', INVITE_CODE);
    await seedExpense('g1', 'e1', 'userA');

    const dbC = verifiedDb('userC');
    await assertFails(getDoc(doc(dbC, 'groups', 'g1', 'expenses', 'e1')));
    await assertFails(
      setDoc(doc(dbC, 'groups', 'g1', 'expenses', 'e2'), makeExpense('g1', 'userC')),
    );
  });

  it('11. denies mutating settlement entries or immutable fields on group expenses', async () => {
    await seedGroupWithInvite('g1', 'userA', INVITE_CODE);
    await seedExpense('g1', 'e1', 'userA');
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(
        doc(ctx.firestore(), 'groups', 'g1', 'expenses', 's1'),
        makeExpense('g1', 'userA', {
          description: 'Settlement',
          isSettlement: true,
          splitMode: 'settlement',
          createdAt: Timestamp.now(),
        }),
      );
    });

    const dbA = verifiedDb('userA');
    // Cannot mutate a settlement entry
    await assertFails(
      updateDoc(doc(dbA, 'groups', 'g1', 'expenses', 's1'), {
        description: 'Tampered settlement',
        amountCents: 1,
      }),
    );
    // Cannot mutate immutable fields on a regular expense
    await assertFails(
      updateDoc(doc(dbA, 'groups', 'g1', 'expenses', 'e1'), {
        createdByUid: 'userB',
      }),
    );
    await assertFails(
      updateDoc(doc(dbA, 'groups', 'g1', 'expenses', 'e1'), {
        linkedSplitId: 'spl_hijacked',
      }),
    );
    await assertFails(
      updateDoc(doc(dbA, 'groups', 'g1', 'expenses', 'e1'), {
        isSettlement: true,
      }),
    );
    await assertFails(
      updateDoc(doc(dbA, 'groups', 'g1', 'expenses', 'e1'), {
        createdAt: Timestamp.fromDate(new Date('2020-01-01T00:00:00Z')),
      }),
    );
  });

  it('12. denies writes from users with unverified email', async () => {
    const dbU = unverifiedDb('userU');

    await assertFails(setDoc(doc(dbU, 'splits', 's1'), makeSplit('userU')));

    const batch = writeBatch(dbU);
    batch.set(doc(dbU, 'groups', 'g1'), makeGroup('userU', INVITE_CODE));
    batch.set(doc(dbU, 'inviteCodes', INVITE_CODE), makeInviteCode('g1', 'userU'));
    await assertFails(batch.commit());
  });
});

describe('Happy-path CRUD operations', () => {
  it('allows owner to create, read, update, and delete their profile', async () => {
    const dbA = verifiedDb('userA');
    const ref = doc(dbA, 'users', 'userA');

    await assertSucceeds(setDoc(ref, makeProfile('userA')));
    await assertSucceeds(getDoc(ref));
    await assertSucceeds(
      updateDoc(ref, {
        displayName: 'Alice Updated',
        defaultTipPercent: 12.5,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(ref, {
        defaultTipPercent: 0,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(ref, {
        defaultTipPercent: 100,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(ref, {
        defaultTipPercent: -1,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(ref, {
        defaultTipPercent: 101,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(deleteDoc(ref));
  });

  it('allows owner to create, read, list, update (including optional feesCents), and delete splits', async () => {
    const dbA = verifiedDb('userA');
    const refWithoutFees = doc(dbA, 'splits', 's1');
    const refWithFees = doc(dbA, 'splits', 's2');

    await assertSucceeds(setDoc(refWithoutFees, makeSplit('userA')));
    await assertSucceeds(
      setDoc(refWithFees, makeSplit('userA', { feesCents: 499, totalCents: 6259, tipPercent: 12.5 })),
    );
    await assertSucceeds(
      setDoc(doc(dbA, 'splits', 's_manual'), makeSplit('userA', { tipPercent: -1 })),
    );
    await assertFails(
      setDoc(doc(dbA, 'splits', 's_bad_neg'), makeSplit('userA', { tipPercent: -0.5 })),
    );
    await assertFails(
      setDoc(doc(dbA, 'splits', 's_bad_high'), makeSplit('userA', { tipPercent: 101 })),
    );

    await assertSucceeds(getDoc(refWithFees));
    await assertSucceeds(
      getDocs(query(collection(dbA, 'splits'), where('ownerUid', '==', 'userA'))),
    );
    await assertSucceeds(
      updateDoc(refWithoutFees, {
        status: 'settled',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(refWithFees, {
        feesCents: 699,
        totalCents: 6459,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(deleteDoc(refWithoutFees));
    await assertSucceeds(deleteDoc(refWithFees));
  });

  it('allows valid settledParticipantIds on split create/update and denies invalid payloads', async () => {
    const dbA = verifiedDb('userA');
    const ref = doc(dbA, 'splits', 's_settled_ids');

    await assertSucceeds(
      setDoc(
        ref,
        makeSplit('userA', {
          settledParticipantIds: ['p2'],
        }),
      ),
    );

    // Owner Action A update: status + settledParticipantIds + updatedAt
    await assertSucceeds(
      updateDoc(ref, {
        status: 'settled',
        settledParticipantIds: ['p2', 'p3'],
        updatedAt: serverTimestamp(),
      }),
    );

    // Non-list denied
    await assertFails(
      updateDoc(ref, {
        settledParticipantIds: 'p2',
        updatedAt: serverTimestamp(),
      }),
    );

    // Over 20 entries denied
    await assertFails(
      updateDoc(ref, {
        settledParticipantIds: Array.from({ length: 21 }, (_, i) => `p${i}`),
        updatedAt: serverTimestamp(),
      }),
    );

    await assertSucceeds(deleteDoc(ref));
  });

  it('allows atomic group + inviteCode creation, lookup, join, rename, leave, and delete', async () => {
    const dbA = verifiedDb('userA');
    const dbB = verifiedDb('userB');
    const groupRefA = doc(dbA, 'groups', 'g1');
    const inviteRefA = doc(dbA, 'inviteCodes', INVITE_CODE);

    const batch = writeBatch(dbA);
    batch.set(groupRefA, makeGroup('userA', INVITE_CODE));
    batch.set(inviteRefA, makeInviteCode('g1', 'userA'));
    await assertSucceeds(batch.commit());

    await assertSucceeds(getDoc(doc(dbB, 'inviteCodes', INVITE_CODE)));
    await assertSucceeds(getDoc(groupRefA));
    await assertSucceeds(
      getDocs(query(collection(dbA, 'groups'), where('memberUids', 'array-contains', 'userA'))),
    );

    await assertSucceeds(
      updateDoc(doc(dbB, 'groups', 'g1'), {
        memberUids: ['userA', 'userB'],
        members: [
          { id: 'm1', name: 'Alice', uid: 'userA' },
          { id: 'm2', name: 'Bob', uid: 'userB' },
        ],
        updatedAt: serverTimestamp(),
      }),
    );

    await assertSucceeds(
      updateDoc(groupRefA, {
        name: 'Renamed Trip',
        updatedAt: serverTimestamp(),
      }),
    );

    // Non-owner leaves group
    await assertSucceeds(
      updateDoc(doc(dbB, 'groups', 'g1'), {
        memberUids: ['userA'],
        members: [{ id: 'm1', name: 'Alice', uid: 'userA' }],
        updatedAt: serverTimestamp(),
      }),
    );

    await assertSucceeds(deleteDoc(groupRefA));
    await assertSucceeds(deleteDoc(inviteRefA));
  });

  it('allows group members to create, read, list, and delete expenses', async () => {
    await seedGroupWithInvite('g1', 'userA', INVITE_CODE);
    const dbA = verifiedDb('userA');
    const expenseRef = doc(dbA, 'groups', 'g1', 'expenses', 'e1');

    await assertSucceeds(setDoc(expenseRef, makeExpense('g1', 'userA')));
    await assertSucceeds(getDoc(expenseRef));
    await assertSucceeds(getDocs(collection(dbA, 'groups', 'g1', 'expenses')));
    await assertSucceeds(deleteDoc(expenseRef));
  });
});

describe('Owner-only member removal', () => {
  async function seedMultiMemberGroup() {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const now = Timestamp.now();
      await setDoc(doc(db, 'groups', 'g1'), {
        ...makeGroup('userA', INVITE_CODE, {
          memberUids: ['userA', 'userB'],
          members: [
            { id: 'm1', name: 'Alice', uid: 'userA' },
            { id: 'm2', name: 'Bob', uid: 'userB' },
            { id: 'm3', name: 'Charlie', uid: '' },
          ],
        }),
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(db, 'inviteCodes', INVITE_CODE), {
        ...makeInviteCode('g1', 'userA'),
        createdAt: now,
      });
      await setDoc(doc(db, 'groups', 'g1', 'expenses', 'e1'), {
        ...makeExpense('g1', 'userA'),
        createdAt: now,
      });
    });
  }

  it('allows owner to remove a synced member and revokes their access immediately', async () => {
    await seedMultiMemberGroup();
    const dbA = verifiedDb('userA');
    const dbB = verifiedDb('userB');

    await assertSucceeds(
      updateDoc(doc(dbA, 'groups', 'g1'), {
        memberUids: ['userA'],
        members: [
          { id: 'm1', name: 'Alice', uid: 'userA' },
          { id: 'm3', name: 'Charlie', uid: '' },
        ],
        updatedAt: serverTimestamp(),
      }),
    );

    await assertFails(getDoc(doc(dbB, 'groups', 'g1')));
    await assertFails(getDoc(doc(dbB, 'groups', 'g1', 'expenses', 'e1')));
  });

  it('allows owner to remove a manual member', async () => {
    await seedMultiMemberGroup();
    const dbA = verifiedDb('userA');

    await assertSucceeds(
      updateDoc(doc(dbA, 'groups', 'g1'), {
        members: [
          { id: 'm1', name: 'Alice', uid: 'userA' },
          { id: 'm2', name: 'Bob', uid: 'userB' },
        ],
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('denies non-owner from removing another synced member or a manual member', async () => {
    await seedMultiMemberGroup();
    const dbB = verifiedDb('userB');

    // Attempt to remove synced owner
    await assertFails(
      updateDoc(doc(dbB, 'groups', 'g1'), {
        memberUids: ['userB'],
        members: [
          { id: 'm2', name: 'Bob', uid: 'userB' },
          { id: 'm3', name: 'Charlie', uid: '' },
        ],
        updatedAt: serverTimestamp(),
      }),
    );

    // Attempt to remove manual member
    await assertFails(
      updateDoc(doc(dbB, 'groups', 'g1'), {
        members: [
          { id: 'm1', name: 'Alice', uid: 'userA' },
          { id: 'm2', name: 'Bob', uid: 'userB' },
        ],
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('denies owner from removing themselves without transferring ownership', async () => {
    await seedMultiMemberGroup();
    const dbA = verifiedDb('userA');

    await assertFails(
      updateDoc(doc(dbA, 'groups', 'g1'), {
        memberUids: ['userB'],
        members: [
          { id: 'm2', name: 'Bob', uid: 'userB' },
          { id: 'm3', name: 'Charlie', uid: '' },
        ],
        updatedAt: serverTimestamp(),
      }),
    );
  });
});

describe('Additional firestore.rules coverage', () => {
  async function seedTwoMemberGroup() {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const now = Timestamp.now();
      await setDoc(doc(db, 'groups', 'g1'), {
        ...makeGroup('userA', INVITE_CODE, {
          memberUids: ['userA', 'userB'],
          members: [
            { id: 'm1', name: 'Alice', uid: 'userA' },
            { id: 'm2', name: 'Bob', uid: 'userB' },
          ],
        }),
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(db, 'inviteCodes', INVITE_CODE), {
        ...makeInviteCode('g1', 'userA'),
        createdAt: now,
      });
    });
  }

  it('Action C: allows owner to leave and transfer ownership, denies invalid transfer targets', async () => {
    await seedTwoMemberGroup();
    const dbA = verifiedDb('userA');

    // Transfer to non-member fails
    await assertFails(
      updateDoc(doc(dbA, 'groups', 'g1'), {
        ownerUid: 'userC',
        memberUids: ['userB'],
        members: [{ id: 'm2', name: 'Bob', uid: 'userB' }],
        updatedAt: serverTimestamp(),
      }),
    );

    // Transfer to valid member while keeping self in memberUids fails
    await assertFails(
      updateDoc(doc(dbA, 'groups', 'g1'), {
        ownerUid: 'userB',
        memberUids: ['userA', 'userB'],
        members: [
          { id: 'm1', name: 'Alice', uid: 'userA' },
          { id: 'm2', name: 'Bob', uid: 'userB' },
        ],
        updatedAt: serverTimestamp(),
      }),
    );

    // Valid transfer + leave succeeds
    await assertSucceeds(
      updateDoc(doc(dbA, 'groups', 'g1'), {
        ownerUid: 'userB',
        memberUids: ['userB'],
        members: [
          { id: 'm1', name: 'Alice', uid: '' },
          { id: 'm2', name: 'Bob', uid: 'userB' },
        ],
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('Action D: allows non-owner member to add manual member and touch updatedAt', async () => {
    await seedTwoMemberGroup();
    const dbB = verifiedDb('userB');

    await assertSucceeds(
      updateDoc(doc(dbB, 'groups', 'g1'), {
        members: [
          { id: 'm1', name: 'Alice', uid: 'userA' },
          { id: 'm2', name: 'Bob', uid: 'userB' },
          { id: 'm3', name: 'Dana', uid: '' },
        ],
        updatedAt: serverTimestamp(),
      }),
    );

    await assertSucceeds(
      updateDoc(doc(dbB, 'groups', 'g1'), {
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('enforces group membership for group-linked splits on create and update', async () => {
    await seedTwoMemberGroup();
    const dbA = verifiedDb('userA');
    const dbC = verifiedDb('userC');

    // Member can create and update a split linked to g1
    await assertSucceeds(setDoc(doc(dbA, 'splits', 'sg1'), makeSplit('userA', { groupId: 'g1' })));
    await assertSucceeds(
      updateDoc(doc(dbA, 'splits', 'sg1'), {
        title: 'Updated Dinner',
        updatedAt: serverTimestamp(),
      }),
    );

    // Non-member cannot create a split linked to g1
    await assertFails(setDoc(doc(dbC, 'splits', 'sg2'), makeSplit('userC', { groupId: 'g1' })));

    // Non-member cannot update their unlinked split to link to g1
    await assertSucceeds(setDoc(doc(dbC, 'splits', 'sg3'), makeSplit('userC', { groupId: '' })));
    await assertFails(
      updateDoc(doc(dbC, 'splits', 'sg3'), {
        groupId: 'g1',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('allows group members to update non-settlement expenses and denies non-members', async () => {
    await seedTwoMemberGroup();
    await seedExpense('g1', 'e_edit', 'userA');

    const dbA = verifiedDb('userA');
    const dbB = verifiedDb('userB');
    const dbC = verifiedDb('userC');

    // Creator can update editable fields
    await assertSucceeds(
      updateDoc(doc(dbA, 'groups', 'g1', 'expenses', 'e_edit'), {
        description: 'Updated by creator',
        amountCents: 3500,
        paidByMemberId: 'm_userB',
        splitMode: 'exact',
        shares: { m_userA: 1500, m_userB: 2000 },
      }),
    );

    // Another group member can also edit the expense
    await assertSucceeds(
      updateDoc(doc(dbB, 'groups', 'g1', 'expenses', 'e_edit'), {
        description: 'Updated by member B',
        amountCents: 4000,
        shares: { m_userA: 2000, m_userB: 2000 },
      }),
    );

    // Non-member is denied
    await assertFails(
      updateDoc(doc(dbC, 'groups', 'g1', 'expenses', 'e_edit'), {
        description: 'Intruder edit',
      }),
    );
  });

  it('allows group members to get and update group-linked splits while protecting ownerUid, groupId, delete, and personal splits', async () => {
    await seedTwoMemberGroup();
    const dbA = verifiedDb('userA');
    const dbB = verifiedDb('userB');
    const dbC = verifiedDb('userC');

    await assertSucceeds(setDoc(doc(dbA, 'splits', 'sg_shared'), makeSplit('userA', { groupId: 'g1' })));
    await assertSucceeds(setDoc(doc(dbA, 'splits', 'sg_personal'), makeSplit('userA', { groupId: '' })));

    // Group member B can get and edit group-linked split
    await assertSucceeds(getDoc(doc(dbB, 'splits', 'sg_shared')));
    await assertSucceeds(
      updateDoc(doc(dbB, 'splits', 'sg_shared'), {
        title: 'Edited by B',
        totalCents: 3200,
        updatedAt: serverTimestamp(),
      }),
    );

    // Group member B cannot change ownerUid or groupId or delete A's split
    await assertFails(
      updateDoc(doc(dbB, 'splits', 'sg_shared'), {
        ownerUid: 'userB',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(dbB, 'splits', 'sg_shared'), {
        groupId: '',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(deleteDoc(doc(dbB, 'splits', 'sg_shared')));

    // Group member B still cannot read or edit A's personal split
    await assertFails(getDoc(doc(dbB, 'splits', 'sg_personal')));
    await assertFails(
      updateDoc(doc(dbB, 'splits', 'sg_personal'), {
        title: 'Snooped',
        updatedAt: serverTimestamp(),
      }),
    );

    // Non-member C cannot read or edit group-linked split
    await assertFails(getDoc(doc(dbC, 'splits', 'sg_shared')));
    await assertFails(
      updateDoc(doc(dbC, 'splits', 'sg_shared'), {
        title: 'Intruder',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('rejects invalid feesCents values on splits', async () => {
    const dbA = verifiedDb('userA');
    await assertFails(setDoc(doc(dbA, 'splits', 'sf-neg'), makeSplit('userA', { feesCents: -1 })));
    await assertFails(setDoc(doc(dbA, 'splits', 'sf-float'), makeSplit('userA', { feesCents: 12.5 })));
    await assertFails(
      setDoc(doc(dbA, 'splits', 'sf-huge'), makeSplit('userA', { feesCents: 100_000_001 })),
    );
  });

  it('enforces invite code immutability, creator/owner delete, and batch group existence', async () => {
    await seedTwoMemberGroup();
    const dbB = verifiedDb('userB');
    const dbC = verifiedDb('userC');

    // Cannot update invite code
    await assertFails(
      updateDoc(doc(dbB, 'inviteCodes', INVITE_CODE), {
        groupName: 'Hijacked Name',
      }),
    );

    // Non-owner / non-creator cannot delete invite code
    await assertFails(deleteDoc(doc(dbB, 'inviteCodes', INVITE_CODE)));
    await assertFails(deleteDoc(doc(dbC, 'inviteCodes', INVITE_CODE)));

    // Standalone invite code without matching group in the batch fails
    await assertFails(setDoc(doc(dbC, 'inviteCodes', 'ORPHAN1'), makeInviteCode('g-missing', 'userC')));
  });

  it('denies listing /users and mutating immutable uid or createdAt on profile update', async () => {
    const dbA = verifiedDb('userA');
    const refA = doc(dbA, 'users', 'userA');
    await assertSucceeds(setDoc(refA, makeProfile('userA')));

    await assertFails(getDocs(collection(dbA, 'users')));
    await assertFails(
      updateDoc(refA, {
        uid: 'otherUser',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(refA, {
        createdAt: Timestamp.fromDate(new Date('2020-01-01T00:00:00Z')),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('allows owner to set, update, and clear eTransferEmail and rejects invalid values', async () => {
    const dbA = verifiedDb('userA');
    const refA = doc(dbA, 'users', 'userA');
    await assertSucceeds(setDoc(refA, makeProfile('userA', { eTransferEmail: 'alice@example.ca' })));

    await assertSucceeds(
      updateDoc(refA, {
        eTransferEmail: 'alice.pay@example.ca',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(refA, {
        eTransferEmail: '',
        updatedAt: serverTimestamp(),
      }),
    );

    // Reject oversized or non-string eTransferEmail
    await assertFails(
      updateDoc(refA, {
        eTransferEmail: `${'a'.repeat(250)}@example.ca`,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(refA, {
        eTransferEmail: 12345,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('Action D: allows group member to sync eTransferEmail on members and denies non-members', async () => {
    await seedTwoMemberGroup();
    const dbB = verifiedDb('userB');
    const dbC = verifiedDb('userC');
    const groupRefB = doc(dbB, 'groups', 'g1');

    // Non-owner member updates their own eTransferEmail
    await assertSucceeds(
      updateDoc(groupRefB, {
        members: [
          { id: 'm1', name: 'Alice', uid: 'userA' },
          { id: 'm2', name: 'Bob', uid: 'userB', eTransferEmail: 'bob.pay@example.ca' },
        ],
        updatedAt: serverTimestamp(),
      }),
    );

    // Non-owner member clears their eTransferEmail
    await assertSucceeds(
      updateDoc(groupRefB, {
        members: [
          { id: 'm1', name: 'Alice', uid: 'userA' },
          { id: 'm2', name: 'Bob', uid: 'userB', eTransferEmail: '' },
        ],
        updatedAt: serverTimestamp(),
      }),
    );

    // Non-member cannot mutate group members
    await assertFails(
      updateDoc(doc(dbC, 'groups', 'g1'), {
        members: [
          { id: 'm1', name: 'Alice', uid: 'userA' },
          { id: 'm2', name: 'Bob', uid: 'userB', eTransferEmail: 'spoof@example.ca' },
        ],
        updatedAt: serverTimestamp(),
      }),
    );
  });
});


