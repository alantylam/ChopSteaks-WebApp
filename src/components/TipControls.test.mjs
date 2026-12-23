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
});

mock.module('../lib/firebase', () => ({
  ...firebaseState,
  signOutUser: async () => {},
}));

const { QuickSplitScreen } = await import('./QuickSplitScreen.tsx');
const { SettingsScreen } = await import('./SettingsScreen.tsx');

function makeProfile(overrides = {}) {
  return {
    uid: 'u1',
    displayName: 'Alice Lam',
    email: 'alice@example.com',
    photoURL: '',
    darkMode: false,
    billDisplayName: 'Alice',
    defaultCurrency: '$',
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
    title: 'Dinner',
    currency: '$',
    status: 'open',
    participants: [
      { id: 'p1', name: 'Alice', colorIndex: 0, linkedMemberId: '' },
      { id: 'p2', name: 'Bob', colorIndex: 1, linkedMemberId: '' },
    ],
    items: [
      { id: 'i1', name: 'Steak', quantity: 1, unitPriceCents: 5000, claimedBy: ['p1'] },
    ],
    taxCents: 500,
    tipCents: 600,
    feesCents: 0,
    tipPercent: 12,
    paidById: 'p1',
    totalCents: 6100,
    groupId: '',
    createdAtMs: 1,
    updatedAtMs: 1,
    ...overrides,
  };
}

function renderQuickSplit(props = {}) {
  return renderToStaticMarkup(
    React.createElement(QuickSplitScreen, {
      profile: makeProfile(),
      groups: [],
      onBack: () => {},
      onSaved: () => {},
      onToast: () => {},
      ...props,
    }),
  );
}

function renderSettings(profileOverrides = {}) {
  return renderToStaticMarkup(
    React.createElement(SettingsScreen, {
      profile: makeProfile(profileOverrides),
      groups: [],
      onToast: () => {},
    }),
  );
}

function getInputTagByAriaLabel(html, label) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = html.match(new RegExp(`<input[^>]*aria-label="${escaped}"[^>]*>`));
  assert.ok(match, `Expected input with aria-label="${label}" in rendered HTML`);
  return match[0];
}

function getInputTagById(html, id) {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = html.match(new RegExp(`<input[^>]*id="${escaped}"[^>]*>`));
  assert.ok(match, `Expected input with id="${id}" in rendered HTML`);
  return match[0];
}

describe('QuickSplitScreen tip controls', () => {
  it('renders 0%, 10%, 12%, 15%, 18% presets and the custom tip percentage input', () => {
    const html = renderQuickSplit();
    for (const pct of ['0%', '10%', '12%', '15%', '18%']) {
      assert.ok(html.includes(`>${pct}</button>`), `Expected preset button ${pct}`);
    }
    assert.ok(!html.includes('>20%</button>'), 'Should not render old 20% preset button');
    assert.ok(!html.includes('>25%</button>'), 'Should not render old 25% preset button');

    const customInput = getInputTagByAriaLabel(html, 'Custom tip percentage');
    assert.ok(customInput.includes('inputMode="decimal"'));
    assert.ok(customInput.includes('placeholder="Custom"'));
  });

  it('pre-populates custom tip input when profile defaultTipPercent is custom', () => {
    const html = renderQuickSplit({ profile: makeProfile({ defaultTipPercent: 12.5 }) });
    const customInput = getInputTagByAriaLabel(html, 'Custom tip percentage');
    assert.ok(customInput.includes('value="12.5"'));
    assert.ok(html.includes('Tip ($) · 12.5%'));
  });

  it('leaves custom tip input empty when existing split uses a preset percentage', () => {
    const html = renderQuickSplit({
      existingSplit: makeSplit({ tipPercent: 12 }),
      initialViewMode: 'edit',
    });
    const customInput = getInputTagByAriaLabel(html, 'Custom tip percentage');
    assert.ok(customInput.includes('value=""'));
    assert.ok(html.includes('Tip ($) · 12%'));
  });

  it('preserves manual dollar tip mode when existing split has tipPercent -1', () => {
    const html = renderQuickSplit({
      existingSplit: makeSplit({ tipPercent: -1, tipCents: 750 }),
      initialViewMode: 'edit',
    });
    const customInput = getInputTagByAriaLabel(html, 'Custom tip percentage');
    assert.ok(customInput.includes('value=""'));
    assert.ok(html.includes('Tip ($) · Custom'));

    const manualInput = getInputTagById(html, 'split-tip-manual');
    assert.ok(manualInput.includes('value="7.50"'));
  });
});

describe('SettingsScreen tip controls', () => {
  it('renders Default Tip Percentage presets and custom input', () => {
    const html = renderSettings({ defaultTipPercent: 15 });
    assert.ok(html.includes('Default Tip Percentage'));
    for (const pct of ['0%', '10%', '12%', '15%', '18%']) {
      assert.ok(html.includes(`>${pct}</button>`), `Expected preset button ${pct}`);
    }
    const customInput = getInputTagByAriaLabel(html, 'Custom default tip percentage');
    assert.ok(customInput.includes('inputMode="decimal"'));
    assert.ok(customInput.includes('value=""'));
  });

  it('pre-populates custom default tip input when profile defaultTipPercent is custom', () => {
    const html = renderSettings({ defaultTipPercent: 12.5 });
    const customInput = getInputTagByAriaLabel(html, 'Custom default tip percentage');
    assert.ok(customInput.includes('value="12.5"'));
  });
});
