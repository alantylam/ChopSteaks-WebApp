import assert from 'node:assert/strict';
import { describe, it } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { HomeScreen } from './HomeScreen.tsx';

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

function makeSplit(overrides = {}) {
  return {
    id: 'spl_1',
    ownerUid: 'u1',
    title: 'Lunch Split',
    currency: 'C$',
    status: 'open',
    participants: [
      { id: 'p1', name: 'Alan', colorIndex: 0, linkedMemberId: '' },
      { id: 'p2', name: 'Bob', colorIndex: 1, linkedMemberId: '' },
    ],
    items: [
      { id: 'itm_1', name: 'Ramen', quantity: 1, unitPriceCents: 2000, claimedBy: ['p1'] },
    ],
    taxCents: 200,
    tipCents: 300,
    feesCents: 0,
    tipPercent: 15,
    paidById: 'p1',
    totalCents: 2500,
    groupId: '',
    createdAtMs: 1000,
    updatedAtMs: 2000,
    ...overrides,
  };
}

function renderHome(splits, overrides = {}) {
  return renderToStaticMarkup(
    React.createElement(HomeScreen, {
      profile: makeProfile(),
      splits,
      groups: [],
      loading: false,
      onOpenQuickSplit: () => {},
      onOpenGroups: () => {},
      onOpenGroupDetail: () => {},
      onOpenCreateGroup: () => {},
      onOpenSettings: () => {},
      onToggleSplitStatus: () => {},
      onDeleteSplit: () => {},
      ...overrides,
    }),
  );
}

describe('HomeScreen Recent Splits badges', () => {
  it('renders Quick badge and interactive Pending button for open standalone quick split', () => {
    const html = renderHome([makeSplit({ id: 'spl_q_open', groupId: '', status: 'open' })]);

    assert.match(html, /data-split-kind="quick"[^>]*>Quick<\/span>/);
    assert.doesNotMatch(html, /data-split-kind="group"/);
    assert.match(html, /<button[^>]*>Pending<\/button>/);
    assert.doesNotMatch(html, /data-status-readonly="true"/);
  });

  it('renders Quick badge and interactive Settled button for settled standalone quick split', () => {
    const html = renderHome([makeSplit({ id: 'spl_q_settled', groupId: '', status: 'settled' })]);

    assert.match(html, /data-split-kind="quick"[^>]*>Quick<\/span>/);
    assert.match(html, /<button[^>]*>Settled<\/button>/);
    assert.doesNotMatch(html, /data-status-readonly="true"/);
  });

  it('renders Group badge and read-only Pending span for open group-linked split', () => {
    const html = renderHome([makeSplit({ id: 'spl_g_open', groupId: 'g1', status: 'open' })]);

    assert.match(html, /data-split-kind="group"[^>]*>Group<\/span>/);
    assert.doesNotMatch(html, /data-split-kind="quick"/);
    assert.match(html, /<span[^>]*data-status-readonly="true"[^>]*>Pending<\/span>/);
    assert.doesNotMatch(html, /<button[^>]*>Pending<\/button>/);
  });

  it('renders Group badge and read-only Settled span for settled group-linked split', () => {
    const html = renderHome([makeSplit({ id: 'spl_g_settled', groupId: 'g1', status: 'settled' })]);

    assert.match(html, /data-split-kind="group"[^>]*>Group<\/span>/);
    assert.match(html, /<span[^>]*data-status-readonly="true"[^>]*>Settled<\/span>/);
    assert.doesNotMatch(html, /<button[^>]*>Settled<\/button>/);
  });

  it('renders both Quick and Group splits accurately in a mixed list', () => {
    const html = renderHome([
      makeSplit({ id: 'spl_1', title: 'Coffee Run', groupId: '', status: 'open' }),
      makeSplit({ id: 'spl_2', title: 'Cabin Groceries', groupId: 'g1', status: 'settled' }),
    ]);

    assert.match(html, /Coffee Run/);
    assert.match(html, /Cabin Groceries/);
    assert.match(html, /data-split-kind="quick"[^>]*>Quick<\/span>/);
    assert.match(html, /data-split-kind="group"[^>]*>Group<\/span>/);
    assert.match(html, /<button[^>]*>Pending<\/button>/);
    assert.match(html, /<span[^>]*data-status-readonly="true"[^>]*>Settled<\/span>/);
  });

  it('shows partial per-person settlement progress on open standalone quick split', () => {
    const html = renderHome([
      makeSplit({
        id: 'spl_partial',
        groupId: '',
        status: 'open',
        paidById: 'p1',
        participants: [
          { id: 'p1', name: 'Alan', colorIndex: 0, linkedMemberId: '' },
          { id: 'p2', name: 'Bob', colorIndex: 1, linkedMemberId: '' },
          { id: 'p3', name: 'Cara', colorIndex: 2, linkedMemberId: '' },
        ],
        items: [
          { id: 'itm_1', name: 'Platter', quantity: 1, unitPriceCents: 3000, claimedBy: ['p1', 'p2', 'p3'] },
        ],
        taxCents: 0,
        tipCents: 0,
        totalCents: 3000,
        settledParticipantIds: ['p2'],
      }),
    ]);

    assert.match(html, /1\/2 paid/);
    assert.match(html, /<button[^>]*>Pending<\/button>/);
  });

  it('overrides group-linked split status and hero summary using groupSplitStatuses', () => {
    const html = renderHome(
      [
        makeSplit({
          id: 'spl_g_synced',
          title: 'Whistler Dinner',
          groupId: 'g1',
          status: 'open',
          totalCents: 6500,
        }),
      ],
      { groupSplitStatuses: { spl_g_synced: 'settled' } },
    );

    assert.match(html, /data-split-kind="group"[^>]*>Group<\/span>/);
    assert.match(html, /<span[^>]*data-status-readonly="true"[^>]*>Settled<\/span>/);
    assert.match(html, /0 open/);
    assert.match(html, /C\$0\.00/);
    assert.match(html, /1 settled/);
  });

  it('ignores groupSplitStatuses for standalone quick splits', () => {
    const html = renderHome(
      [
        makeSplit({
          id: 'spl_q_ignore',
          title: 'Coffee Run',
          groupId: '',
          status: 'open',
          totalCents: 1200,
        }),
      ],
      { groupSplitStatuses: { spl_q_ignore: 'settled' } },
    );

    assert.match(html, /data-split-kind="quick"[^>]*>Quick<\/span>/);
    assert.match(html, /<button[^>]*>Pending<\/button>/);
    assert.match(html, /1 open/);
    assert.match(html, /C\$12\.00/);
  });

  it('shows Group · <Group Name> badge and group-detail action when matching group exists', () => {
    const html = renderHome(
      [makeSplit({ id: 'spl_g_linked', title: 'Bistro Dinner', groupId: 'g1', status: 'open' })],
      {
        groups: [
          {
            id: 'g1',
            name: 'Ski Trip',
            category: 'Trip',
            currency: 'C$',
            ownerUid: 'u1',
            memberUids: ['u1'],
            members: [{ id: 'm1', name: 'Alan', uid: 'u1', colorIndex: 0 }],
            inviteCode: 'SKI123',
            createdAtMs: 1,
            updatedAtMs: 1,
          },
        ],
      },
    );

    assert.match(html, /data-split-kind="group"[^>]*>Group · Ski Trip<\/span>/);
    assert.match(html, /data-split-action="group-detail"/);
  });

  it('falls back to quick-split action when matching group is not present', () => {
    const html = renderHome(
      [makeSplit({ id: 'spl_g_orphan', title: 'Old Trip Dinner', groupId: 'g_missing', status: 'open' })],
      { groups: [] },
    );

    assert.match(html, /data-split-kind="group"[^>]*>Group<\/span>/);
    assert.match(html, /data-split-action="quick-split"/);
  });
});

describe('HomeScreen Recent Splits delete button', () => {
  it('renders delete button without spacer for standalone quick splits', () => {
    const html = renderHome([
      makeSplit({ id: 'spl_q_del', title: 'Lunch Split', groupId: '', status: 'open' }),
    ]);

    assert.match(html, /aria-label="Delete Lunch Split"/);
    assert.doesNotMatch(html, /data-delete-spacer="true"/);
  });

  it('renders alignment spacer instead of delete button for open or settled group-linked splits', () => {
    const html = renderHome([
      makeSplit({ id: 'spl_g_open_del', title: 'Cabin Dinner', groupId: 'g1', status: 'open' }),
      makeSplit({ id: 'spl_g_settled_del', title: 'Ski Pass', groupId: 'g1', status: 'settled' }),
    ]);

    assert.doesNotMatch(html, /aria-label="Delete Cabin Dinner"/);
    assert.doesNotMatch(html, /aria-label="Delete Ski Pass"/);
    const spacers = html.match(/<span[^>]*data-delete-spacer="true"[^>]*class="[^"]*w-8 h-8[^"]*"[^>]*><\/span>/g) || [];
    assert.equal(spacers.length, 2);
  });

  it('renders delete button for quick splits and alignment spacer for group splits in a mixed list', () => {
    const html = renderHome([
      makeSplit({ id: 'spl_mix_q', title: 'Coffee Run', groupId: '', status: 'open' }),
      makeSplit({ id: 'spl_mix_g', title: 'Cabin Groceries', groupId: 'g1', status: 'settled' }),
    ]);

    assert.match(html, /aria-label="Delete Coffee Run"/);
    assert.doesNotMatch(html, /aria-label="Delete Cabin Groceries"/);
    const spacers = html.match(/<span[^>]*data-delete-spacer="true"[^>]*class="[^"]*w-8 h-8[^"]*"[^>]*><\/span>/g) || [];
    assert.equal(spacers.length, 1);
  });
});
