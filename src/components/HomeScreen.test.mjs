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

function makeGroup(overrides = {}) {
  return {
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

describe('HomeScreen title-less segmented filter bar', () => {
  it('renders Open, All, and Settled tabs with counts and omits Recent Splits and Settled History', () => {
    const html = renderHome([
      makeSplit({ id: 'spl_open', title: 'Dinner', status: 'open' }),
      makeSplit({ id: 'spl_settled', title: 'Coffee', status: 'settled' }),
    ]);

    assert.doesNotMatch(html, /Recent Splits/);
    assert.doesNotMatch(html, /Settled History/);
    assert.match(html, /role="tablist"[^>]*aria-label="Filter splits"/);
    assert.match(html, /aria-selected="true"[^>]*data-filter-tab="open"/);
    assert.match(html, /aria-selected="false"[^>]*data-filter-tab="all"/);
    assert.match(html, /aria-selected="false"[^>]*data-filter-tab="settled"/);
    // Sliding active pill renders exactly once, inside the active Open tab
    assert.equal((html.match(/data-filter-pill="active"/g) || []).length, 1);
    assert.match(
      html,
      /data-filter-tab="open"[^>]*>[\s\S]*?data-filter-pill="active"[\s\S]*?<\/button>/,
    );
    // Default Open tab shows only open splits
    assert.match(html, /Dinner/);
    assert.doesNotMatch(html, /Coffee/);
  });

  it('shows All caught up empty state on Open tab when every split is settled', () => {
    const html = renderHome([
      makeSplit({ id: 'spl_done', title: 'Coffee Run', status: 'settled' }),
    ]);

    assert.match(html, /All caught up!/);
    assert.match(html, /Switch to All or Settled to review past bills\./);
    assert.doesNotMatch(html, /Settled History/);
    assert.doesNotMatch(html, /Coffee Run/);
  });

  it('renders No settled splits yet on Settled tab when none are settled', () => {
    const html = renderHome(
      [makeSplit({ id: 'spl_open', title: 'Dinner', status: 'open' })],
      { initialFilter: 'settled' },
    );

    assert.match(html, /aria-selected="true"[^>]*data-filter-tab="settled"/);
    assert.equal((html.match(/data-filter-pill="active"/g) || []).length, 1);
    assert.match(
      html,
      /data-filter-tab="settled"[^>]*>[\s\S]*?data-filter-pill="active"[\s\S]*?<\/button>/,
    );
    assert.match(html, /No settled splits yet/);
    assert.doesNotMatch(html, /Dinner/);
  });
});

describe('HomeScreen splits action cards', () => {
  it('renders Quick badge, remaining owed amount, progress bar, chips, Mark Paid, Remind, and delete for open quick split', () => {
    const html = renderHome([
      makeSplit({
        id: 'spl_partial',
        title: 'Izakaya Night',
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

    assert.match(html, /data-split-kind="quick"[^>]*>Quick<\/span>/);
    assert.doesNotMatch(html, /data-split-kind="group"/);
    assert.match(html, /1\/2 paid/);
    assert.match(html, /\+C\$10\.00 left/);
    assert.match(html, /of C\$30\.00/);
    assert.match(html, /width:50%/);
    assert.match(html, /Bob/);
    assert.match(html, /Cara · /);
    assert.match(html, /Mark Cara Paid/);
    assert.match(html, />Remind</);
    assert.match(html, /aria-label="Delete Izakaya Night"/);
    assert.doesNotMatch(html, /data-status-readonly="true"/);
  });

  it('renders Pending button and Mark Settled CTA when an open quick split has no owing participants yet', () => {
    const html = renderHome([makeSplit({ id: 'spl_q_open', title: 'Lunch Split', groupId: '', status: 'open' })]);

    assert.match(html, /data-split-kind="quick"[^>]*>Quick<\/span>/);
    assert.match(html, /<button[^>]*>Pending<\/button>/);
    assert.match(html, />Mark Settled</);
    assert.match(html, /aria-label="Delete Lunch Split"/);
  });

  it('renders Quick badge, interactive Settled button, and delete button for settled quick split under Settled tab', () => {
    const html = renderHome(
      [makeSplit({ id: 'spl_q_settled', title: 'Coffee Run', groupId: '', status: 'settled' })],
      { initialFilter: 'settled' },
    );

    assert.match(html, /data-split-kind="quick"[^>]*>Quick<\/span>/);
    assert.match(html, /<button[^>]*>Settled<\/button>/);
    assert.match(html, /aria-label="Delete Coffee Run"/);
    assert.doesNotMatch(html, /data-status-readonly="true"/);
  });

  it('renders Group badge, read-only Pending status, Open in Group CTA, and no delete button for open group-linked split', () => {
    const html = renderHome([makeSplit({ id: 'spl_g_open', title: 'Cabin Dinner', groupId: 'g1', status: 'open' })]);

    assert.match(html, /data-split-kind="group"[^>]*>Group<\/span>/);
    assert.doesNotMatch(html, /data-split-kind="quick"/);
    assert.match(html, /<span[^>]*data-status-readonly="true"[^>]*>Pending<\/span>/);
    assert.match(html, /data-open-group-cta="true"/);
    assert.match(html, /Open in Group/);
    assert.doesNotMatch(html, /aria-label="Delete Cabin Dinner"/);
  });

  it('renders Group · <Name> badge, Open in <Name> CTA, and group-detail action when matching group exists', () => {
    const html = renderHome(
      [makeSplit({ id: 'spl_g_linked', title: 'Bistro Dinner', groupId: 'g1', status: 'open' })],
      { groups: [makeGroup()] },
    );

    assert.match(html, /data-split-kind="group"[^>]*>Group · Ski Trip<\/span>/);
    assert.match(html, /data-split-action="group-detail"/);
    assert.match(html, /Open in Ski Trip/);
    assert.doesNotMatch(html, /aria-label="Delete Bistro Dinner"/);
  });

  it('falls back to quick-split action when matching group is not present', () => {
    const html = renderHome(
      [makeSplit({ id: 'spl_g_orphan', title: 'Old Trip Dinner', groupId: 'g_missing', status: 'open' })],
      { groups: [] },
    );

    assert.match(html, /data-split-kind="group"[^>]*>Group<\/span>/);
    assert.match(html, /data-split-action="quick-split"/);
    assert.match(html, /Open in Group/);
  });

  it('renders both Quick and Group splits accurately in All tab', () => {
    const html = renderHome(
      [
        makeSplit({ id: 'spl_1', title: 'Coffee Run', groupId: '', status: 'open' }),
        makeSplit({ id: 'spl_2', title: 'Cabin Groceries', groupId: 'g1', status: 'settled' }),
      ],
      { initialFilter: 'all' },
    );

    assert.match(html, /Coffee Run/);
    assert.match(html, /Cabin Groceries/);
    assert.match(html, /data-split-kind="quick"[^>]*>Quick<\/span>/);
    assert.match(html, /data-split-kind="group"[^>]*>Group<\/span>/);
    assert.match(html, /<button[^>]*>Pending<\/button>/);
    assert.match(html, /<span[^>]*data-status-readonly="true"[^>]*>Settled<\/span>/);
    assert.match(html, /aria-label="Delete Coffee Run"/);
    assert.doesNotMatch(html, /aria-label="Delete Cabin Groceries"/);
  });

  it('overrides group-linked split status using groupSplitStatuses', () => {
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
      { groupSplitStatuses: { spl_g_synced: 'settled' }, initialFilter: 'all' },
    );

    assert.match(html, /data-split-kind="group"[^>]*>Group<\/span>/);
    assert.match(html, /<span[^>]*data-status-readonly="true"[^>]*>Settled<\/span>/);
    assert.match(html, /0 open/);
    assert.match(html, /C\$0\.00/);
    assert.match(html, /All Settled Up/);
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

  it('keeps delete split buttons always visible without hover or breakpoint opacity classes', () => {
    const html = renderHome(
      [
        makeSplit({ id: 'spl_open_del', title: 'Open Dinner', groupId: '', status: 'open' }),
        makeSplit({ id: 'spl_settled_del', title: 'Settled Coffee', groupId: '', status: 'settled' }),
      ],
      { initialFilter: 'all' },
    );

    const openBtn = html.match(/<button[^>]*aria-label="Delete Open Dinner"[^>]*>/);
    const settledBtn = html.match(/<button[^>]*aria-label="Delete Settled Coffee"[^>]*>/);

    assert.ok(openBtn, 'Expected delete button for open split');
    assert.ok(settledBtn, 'Expected delete button for settled split');

    for (const btn of [openBtn[0], settledBtn[0]]) {
      assert.doesNotMatch(btn, /\bopacity-0\b/);
      assert.doesNotMatch(btn, /\bsm:opacity-0\b/);
      assert.doesNotMatch(btn, /\bsm:group-hover:opacity-100\b/);
    }
  });

  it('aligns group-linked and quick split cards with matching trailing slot, padding, and top alignment', () => {
    const html = renderHome(
      [
        makeSplit({ id: 'spl_open_align', title: 'Open Dinner', groupId: '', status: 'open' }),
        makeSplit({ id: 'spl_group_align', title: 'Cabin Groceries', groupId: 'g1', status: 'open' }),
        makeSplit({ id: 'spl_settled_align', title: 'Settled Coffee', groupId: '', status: 'settled' }),
      ],
      { groups: [makeGroup()], initialFilter: 'all' },
    );

    // Group-linked card includes trailing w-8 h-8 chevron slot inside flex items-start gap-2 shrink-0
    assert.match(
      html,
      /<div class="flex items-start gap-2 shrink-0">[\s\S]*?data-status-readonly="true"[\s\S]*?data-split-trailing="group-chevron"[^>]*class="[^"]*\bw-8 h-8\b[^"]*"/,
    );

    // Settled quick split card matches p-4 sm:p-5 padding and items-start alignment
    assert.doesNotMatch(html, /px-4 py-3\.5 sm:px-5 sm:py-4/);
    const settledCard = html.match(
      /<div[^>]*data-split-action="quick-split"[^>]*class="([^"]*)"[^>]*>[\s\S]*?Settled Coffee/,
    );
    assert.ok(settledCard, 'Expected settled quick split card');
    assert.match(settledCard[1], /\bp-4 sm:p-5\b/);
  });
});

describe('HomeScreen Net Position hero card (Sculpted Glass Capsule)', () => {
  it('renders positive net balance, Owed to you badge, glass capsule bar, and directional tiles', () => {
    const html = renderHome(
      [
        makeSplit({
          id: 'spl_pos',
          title: 'Steakhouse',
          paidById: 'p1',
          participants: [
            { id: 'p1', name: 'Alan', colorIndex: 0, linkedMemberId: '' },
            { id: 'p2', name: 'Bob', colorIndex: 1, linkedMemberId: '' },
          ],
          items: [
            { id: 'i1', name: 'Steak', quantity: 1, unitPriceCents: 6000, claimedBy: ['p1', 'p2'] },
          ],
          taxCents: 0,
          tipCents: 0,
          totalCents: 6000,
        }),
      ],
      {
        groups: [
          makeGroup({
            id: 'g1',
            name: 'Ski Trip',
            members: [
              { id: 'm1', name: 'Alan', uid: 'u1', colorIndex: 0 },
              { id: 'm2', name: 'Jordan', uid: 'u2', colorIndex: 1 },
            ],
          }),
        ],
        groupExpensesByGroupId: {
          g1: [
            {
              id: 'e1',
              groupId: 'g1',
              description: 'Gas',
              amountCents: 2000,
              paidByMemberId: 'm2',
              isSettlement: false,
              splitMode: 'equal',
              shares: { m1: 1000, m2: 1000 },
              createdByUid: 'u2',
              linkedSplitId: '',
              createdAtMs: 1,
            },
          ],
        },
      },
    );

    assert.match(html, /data-hero-balance-bar="sculpted-capsule"/);
    assert.match(html, /data-balance-display="split-weight"/);
    assert.match(html, /data-balance-currency="true"[^>]*>CAD<\/span>/);
    assert.match(html, /data-tone="positive"/);
    assert.match(html, /Net Balance/);
    assert.match(html, /\+C\$20\.00/);
    assert.match(html, /data-hero-net-badge="true"[^>]*>Owed to you</);
    assert.match(html, /75% coming in/);
    assert.match(html, /25% going out/);
    assert.match(html, /data-balance-tile="owed"/);
    assert.match(html, /data-balance-tile="owe"/);
    assert.match(html, /C\$30\.00/);
    assert.match(html, /C\$10\.00/);
  });

  it('renders negative net balance and You owe badge when group balance is negative', () => {
    const html = renderHome([], {
      groups: [
        makeGroup({
          id: 'g1',
          name: 'Roommates',
          members: [
            { id: 'm1', name: 'Alan', uid: 'u1', colorIndex: 0 },
            { id: 'm2', name: 'Jordan', uid: 'u2', colorIndex: 1 },
          ],
        }),
      ],
      groupExpensesByGroupId: {
        g1: [
          {
            id: 'e1',
            groupId: 'g1',
            description: 'Rent',
            amountCents: 12000,
            paidByMemberId: 'm2',
            isSettlement: false,
            splitMode: 'equal',
            shares: { m1: 6000, m2: 6000 },
            createdByUid: 'u2',
            linkedSplitId: '',
            createdAtMs: 1,
          },
        ],
      },
    });

    assert.match(html, /data-balance-display="split-weight"/);
    assert.match(html, /data-tone="negative"/);
    assert.match(html, /−C\$60\.00/);
    assert.match(html, /data-hero-net-badge="true"[^>]*>You owe</);
    assert.match(html, /0% coming in/);
    assert.match(html, /100% going out/);
  });

  it('renders Even balance when owed and owing amounts cancel out', () => {
    const html = renderHome(
      [
        makeSplit({
          id: 'spl_even',
          title: 'Brunch',
          paidById: 'p1',
          participants: [
            { id: 'p1', name: 'Alan', colorIndex: 0, linkedMemberId: '' },
            { id: 'p2', name: 'Maya', colorIndex: 1, linkedMemberId: '' },
          ],
          items: [
            { id: 'i1', name: 'Food', quantity: 1, unitPriceCents: 4000, claimedBy: ['p1', 'p2'] },
          ],
          taxCents: 0,
          tipCents: 0,
          totalCents: 4000,
        }),
      ],
      {
        groups: [
          makeGroup({
            id: 'g1',
            name: 'Apt 4B',
            members: [
              { id: 'm1', name: 'Alan', uid: 'u1', colorIndex: 0 },
              { id: 'm2', name: 'Jordan', uid: 'u2', colorIndex: 1 },
            ],
          }),
        ],
        groupExpensesByGroupId: {
          g1: [
            {
              id: 'e1',
              groupId: 'g1',
              description: 'WiFi',
              amountCents: 4000,
              paidByMemberId: 'm2',
              isSettlement: false,
              splitMode: 'equal',
              shares: { m1: 2000, m2: 2000 },
              createdByUid: 'u2',
              linkedSplitId: '',
              createdAtMs: 1,
            },
          ],
        },
      },
    );

    assert.match(
      html,
      /data-hero-net-amount="true"[^>]*data-balance-display="split-weight"[^>]*data-tone="zero"[^>]*><span class="sr-only">C\$0\.00<\/span>/,
    );
    assert.match(html, /data-hero-net-badge="true"[^>]*>Even balance</);
    assert.match(html, /50% coming in/);
    assert.match(html, /50% going out/);
  });

  it('renders All Settled Up and All clear when there are no open balances', () => {
    const html = renderHome([]);
    assert.match(html, /All Settled Up/);
    assert.match(html, /data-hero-net-badge="true"[^>]*>All clear</);
    assert.match(html, /100% settled/);
    assert.match(html, /C\$0\.00 pending/);
  });
});

describe('HomeScreen overflow fade-out edges', () => {
  it('renders horizontal overflow fade attributes on the Your Groups pill strip', () => {
    const html = renderHome([], { groups: [makeGroup()] });
    assert.match(html, /data-groups-overflow-container="true"/);
    assert.match(html, /home-horizontal-fade/);
    assert.match(html, /data-fade-left="false"/);
    assert.match(html, /data-fade-right="false"/);
  });

  it('renders a non-interactive bottom fade scrim when splits are visible', () => {
    const html = renderHome([makeSplit({ id: 'spl_fade', title: 'Dinner', status: 'open' })]);
    assert.match(html, /data-splits-bottom-fade="true"/);
    assert.match(html, /aria-hidden="true"[^>]*data-splits-bottom-fade="true"/);
    assert.match(html, /pointer-events-none/);
    assert.match(html, /home-bottom-fade/);
  });

  it('omits the bottom fade scrim when splits are empty or loading', () => {
    const emptyHtml = renderHome([]);
    assert.doesNotMatch(emptyHtml, /data-splits-bottom-fade/);

    const loadingHtml = renderHome([makeSplit()], { loading: true });
    assert.doesNotMatch(loadingHtml, /data-splits-bottom-fade/);
  });
});


