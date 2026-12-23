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

const { GroupDetailScreen } = await import('./GroupDetailScreen.tsx');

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
    description: 'Cabin Groceries',
    amountCents: 10000,
    paidByMemberId: 'm1',
    isSettlement: false,
    splitMode: 'equal',
    shares: { m1: 5000, m2: 5000 },
    createdByUid: 'u1',
    linkedSplitId: '',
    createdAtMs: 1000,
    ...overrides,
  };
}

function renderGroupDetail(initialExpenses, overrides = {}) {
  return renderToStaticMarkup(
    React.createElement(GroupDetailScreen, {
      profile: makeProfile(),
      group: makeGroup(),
      initialExpenses,
      onBack: () => {},
      onScanForGroup: () => {},
      onEditExpense: () => {},
      onToast: () => {},
      ...overrides,
    }),
  );
}

describe('GroupDetailScreen expense status badges', () => {
  it('renders Pending badge for an unsettled expense', () => {
    const html = renderGroupDetail([
      makeExpense({ id: 'exp_open', description: 'Ski Lift Tickets' }),
    ]);

    assert.match(html, /Ski Lift Tickets/);
    assert.match(html, /data-expense-status="open"[^>]*>Pending<\/span>/);
    assert.doesNotMatch(html, /data-expense-status="settled"/);
  });

  it('renders Settled badge for a settled expense and keeps Settlement badge without status pill', () => {
    const html = renderGroupDetail([
      makeExpense({
        id: 'set_1',
        description: 'Bob settled up with Alan',
        amountCents: 5000,
        paidByMemberId: 'm2',
        isSettlement: true,
        splitMode: 'settlement',
        shares: { m1: 5000 },
        createdAtMs: 2000,
      }),
      makeExpense({
        id: 'exp_settled',
        description: 'Friday Dinner',
        amountCents: 10000,
        paidByMemberId: 'm1',
        shares: { m1: 5000, m2: 5000 },
        createdAtMs: 1000,
      }),
    ]);

    assert.match(html, /Friday Dinner/);
    assert.match(html, /data-expense-status="settled"[^>]*>Settled<\/span>/);
    assert.match(html, /Settlement<\/span>/);
    const statusBadgeCount = (html.match(/data-expense-status=/g) || []).length;
    assert.equal(statusBadgeCount, 1);
  });

  it('keeps historical settled expense Settled while new expense shows Pending', () => {
    const html = renderGroupDetail([
      makeExpense({
        id: 'exp_new',
        description: 'Sunday Brunch',
        amountCents: 4000,
        paidByMemberId: 'm1',
        shares: { m1: 2000, m2: 2000 },
        createdAtMs: 3000,
      }),
      makeExpense({
        id: 'set_1',
        description: 'Bob settled up with Alan',
        amountCents: 5000,
        paidByMemberId: 'm2',
        isSettlement: true,
        splitMode: 'settlement',
        shares: { m1: 5000 },
        createdAtMs: 2000,
      }),
      makeExpense({
        id: 'exp_old',
        description: 'Friday Dinner',
        amountCents: 10000,
        paidByMemberId: 'm1',
        shares: { m1: 5000, m2: 5000 },
        createdAtMs: 1000,
      }),
    ]);

    assert.match(html, /Sunday Brunch/);
    assert.match(html, /Friday Dinner/);
    assert.match(html, /data-expense-status="open"[^>]*>Pending<\/span>/);
    assert.match(html, /data-expense-status="settled"[^>]*>Settled<\/span>/);
  });

  it('highlights only the matching expense when highlightExpenseId is provided', () => {
    const html = renderGroupDetail(
      [
        makeExpense({ id: 'exp_1', description: 'Lift Tickets' }),
        makeExpense({ id: 'exp_2', description: 'Bistro Verde Dinner' }),
      ],
      { highlightExpenseId: 'exp_2' },
    );

    const highlightedCount = (html.match(/data-expense-highlighted="true"/g) || []).length;
    assert.equal(highlightedCount, 1);
    assert.match(html, /expense-highlight-pulse/);
    assert.match(html, /From Recent Splits/);
  });

  it('resolves and highlights the matching expense when highlightSplitId is provided', () => {
    const html = renderGroupDetail(
      [
        makeExpense({ id: 'exp_1', description: 'Lift Tickets', linkedSplitId: '' }),
        makeExpense({ id: 'exp_2', description: 'Cabin Groceries', linkedSplitId: 'spl_abc' }),
      ],
      { highlightSplitId: 'spl_abc' },
    );

    const highlightedCount = (html.match(/data-expense-highlighted="true"/g) || []).length;
    assert.equal(highlightedCount, 1);
    assert.match(html, /expense-highlight-pulse/);
    assert.match(html, /From Recent Splits/);
  });

  it('renders custom backLabel when provided', () => {
    const html = renderGroupDetail(
      [makeExpense({ id: 'exp_1', description: 'Lift Tickets' })],
      { backLabel: 'Home' },
    );

    assert.match(html, />Home<\/span>/);
  });
});
