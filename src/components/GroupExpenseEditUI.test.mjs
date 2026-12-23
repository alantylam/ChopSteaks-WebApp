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
    assert.match(html, /aria-label="Delete group expense"/);
  });

  it('renders Delete group expense button in quick edit mode', () => {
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

    assert.match(html, /aria-label="Delete group expense"/);
  });

  it('renders Delete receipt split button when editing an owned personal split', () => {
    const html = renderToStaticMarkup(
      React.createElement(QuickSplitScreen, {
        profile: makeProfile({ uid: 'u1' }),
        existingSplit: makeSplit({ ownerUid: 'u1', groupId: '' }),
        initialViewMode: 'edit',
        groups: [],
        onBack: () => {},
        onSaved: () => {},
        onToast: () => {},
      }),
    );

    assert.match(html, /Edit Receipt Split/);
    assert.match(html, /aria-label="Delete receipt split"/);
  });

  it('defaults existing personal Quick Split to view/settlement mode with Edit button and per-person toggles', () => {
    const html = renderToStaticMarkup(
      React.createElement(QuickSplitScreen, {
        profile: makeProfile({ uid: 'u1' }),
        existingSplit: makeSplit({
          ownerUid: 'u1',
          groupId: '',
          paidById: 'm1',
          participants: [
            { id: 'm1', name: 'Alan', colorIndex: 0, linkedMemberId: '' },
            { id: 'm2', name: 'Bob', colorIndex: 1, linkedMemberId: '' },
            { id: 'm3', name: 'Cara', colorIndex: 2, linkedMemberId: '' },
          ],
          items: [
            { id: 'itm_1', name: 'Steak', quantity: 1, unitPriceCents: 3000, claimedBy: ['m1', 'm2', 'm3'] },
          ],
          taxCents: 0,
          tipCents: 0,
          totalCents: 3000,
          settledParticipantIds: ['m2'],
        }),
        groups: [],
        onBack: () => {},
        onSaved: () => {},
        onToast: () => {},
      }),
    );

    assert.match(html, /Steakhouse Dinner/);
    assert.match(html, /Per-Person Settlement/);
    assert.match(html, /aria-label="Edit split"/);
    assert.match(html, /aria-label="Delete receipt split"/);
    assert.match(html, /1 of 2 settled/);
    assert.match(html, /Mark Bob as unpaid/);
    assert.match(html, /Mark Cara as settled/);
    assert.match(html, /Mark Paid/);
    assert.doesNotMatch(html, /Save Split/);
    assert.doesNotMatch(html, /Edit Receipt Split/);
  });

  it('defaults existing group-linked split without editingGroupExpense to read-only view mode', () => {
    const html = renderToStaticMarkup(
      React.createElement(QuickSplitScreen, {
        profile: makeProfile({ uid: 'u1' }),
        existingSplit: makeSplit({ ownerUid: 'u1', groupId: 'g1' }),
        groups: [makeGroup()],
        onBack: () => {},
        onSaved: () => {},
        onToast: () => {},
      }),
    );

    assert.match(html, /Steakhouse Dinner/);
    assert.match(html, /Settlement for group splits is managed in the group ledger\./);
    assert.match(html, /aria-label="Edit split"/);
    assert.doesNotMatch(html, /Mark Paid/);
    assert.doesNotMatch(html, /Save Split/);
  });

  it('hides Delete button for new splits, new group expenses, and non-owner splits without group expense context', () => {
    const newPersonalHtml = renderToStaticMarkup(
      React.createElement(QuickSplitScreen, {
        profile: makeProfile({ uid: 'u1' }),
        groups: [makeGroup()],
        onBack: () => {},
        onSaved: () => {},
        onToast: () => {},
      }),
    );
    assert.doesNotMatch(newPersonalHtml, /aria-label="Delete (receipt split|group expense)"/);

    const newGroupHtml = renderToStaticMarkup(
      React.createElement(QuickSplitScreen, {
        profile: makeProfile({ uid: 'u1' }),
        groups: [makeGroup()],
        preselectedGroupId: 'g1',
        initialEntryMode: 'quick',
        onBack: () => {},
        onSaved: () => {},
        onToast: () => {},
      }),
    );
    assert.doesNotMatch(newGroupHtml, /aria-label="Delete (receipt split|group expense)"/);

    const nonOwnerSplitHtml = renderToStaticMarkup(
      React.createElement(QuickSplitScreen, {
        profile: makeProfile({ uid: 'u1' }),
        existingSplit: makeSplit({ ownerUid: 'u2', groupId: '' }),
        groups: [],
        onBack: () => {},
        onSaved: () => {},
        onToast: () => {},
      }),
    );
    assert.doesNotMatch(nonOwnerSplitHtml, /aria-label="Delete (receipt split|group expense)"/);
  });
});
