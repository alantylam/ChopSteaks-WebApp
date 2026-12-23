import assert from 'node:assert/strict';
import { describe, it, mock } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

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
  handleFirestoreError: (error) => {
    throw error;
  },
  signOutUser: async () => {},
});

mock.module('../lib/firebase', () => ({
  ...firebaseState,
  signOutUser: async () => {},
}));

const { QuickSplitScreen } = await import('./QuickSplitScreen.tsx');

function makeProfile(overrides = {}) {
  return {
    uid: 'u1',
    displayName: 'Alan Lam',
    email: 'alan@example.com',
    photoURL: '',
    darkMode: false,
    billDisplayName: 'Alan',
    defaultCurrency: 'C$',
    defaultTipPercent: 18,
    eTransferEmail: '',
    createdAtMs: 1,
    updatedAtMs: 1,
    ...overrides,
  };
}

function makeGroup(overrides = {}) {
  return {
    id: 'g1',
    name: 'Weekend Trip',
    category: 'Trip',
    currency: 'C$',
    ownerUid: 'u1',
    memberUids: ['u1', 'u2'],
    members: [
      { id: 'm1', name: 'Alan', uid: 'u1', colorIndex: 0 },
      { id: 'm2', name: 'Bob', uid: 'u2', colorIndex: 1 },
    ],
    inviteCode: 'TRIP26',
    createdAtMs: 1,
    updatedAtMs: 1,
    ...overrides,
  };
}

function makeExpense(overrides = {}) {
  return {
    id: 'exp_1',
    groupId: 'g1',
    description: 'Airbnb Cabin',
    amountCents: 24000,
    paidByMemberId: 'm2',
    isSettlement: false,
    splitMode: 'equal',
    shares: { m1: 12000, m2: 12000 },
    createdByUid: 'u2',
    linkedSplitId: '',
    createdAtMs: 1000,
    ...overrides,
  };
}

function makeSplit(overrides = {}) {
  return {
    id: 'spl_1',
    ownerUid: 'u2',
    title: 'Steakhouse Dinner',
    currency: 'C$',
    status: 'open',
    participants: [
      { id: 'm1', name: 'Alan', colorIndex: 0, linkedMemberId: 'm1' },
      { id: 'm2', name: 'Bob', colorIndex: 1, linkedMemberId: 'm2' },
    ],
    items: [
      { id: 'itm_1', name: 'Ribeye', quantity: 1, unitPriceCents: 4500, claimedBy: ['m1'] },
    ],
    taxCents: 500,
    tipCents: 800,
    feesCents: 0,
    tipPercent: 18,
    paidById: 'm2',
    totalCents: 5800,
    groupId: 'g1',
    createdAtMs: 1000,
    updatedAtMs: 2000,
    ...overrides,
  };
}

describe('QuickSplitScreen group expense editing', () => {
  it('renders Edit Group Expense with pre-populated quick expense values and Save Changes', () => {
    const html = renderToStaticMarkup(
      React.createElement(QuickSplitScreen, {
        profile: makeProfile(),
        editingGroupExpense: makeExpense(),
        groups: [makeGroup()],
        preselectedGroupId: 'g1',
        initialEntryMode: 'quick',
        onBack: () => {},
        onSaved: () => {},
        onToast: () => {},
      }),
    );

    assert.match(html, /Edit Group Expense/);
    assert.match(html, /Airbnb Cabin/);
    assert.match(html, /240\.00/);
    assert.match(html, /Save Changes/);
    assert.doesNotMatch(html, /Add to Group Ledger/);
  });

  it('renders Edit Group Expense in itemized mode when a linked receipt split is provided', () => {
    const html = renderToStaticMarkup(
      React.createElement(QuickSplitScreen, {
        profile: makeProfile(),
        existingSplit: makeSplit(),
        editingGroupExpense: makeExpense({
          description: 'Steakhouse Dinner (Itemized Receipt)',
          splitMode: 'itemized',
          linkedSplitId: 'spl_1',
          amountCents: 5800,
        }),
        groups: [makeGroup()],
        preselectedGroupId: 'g1',
        onBack: () => {},
        onSaved: () => {},
        onToast: () => {},
      }),
    );

    assert.match(html, /Edit Group Expense/);
    assert.match(html, /Steakhouse Dinner/);
    assert.match(html, /Ribeye/);
    assert.match(html, /Save Changes/);
  });
});
