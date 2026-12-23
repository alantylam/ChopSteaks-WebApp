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

const { SettingsScreen } = await import('./SettingsScreen.tsx');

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

function renderSettings(profileOverrides = {}) {
  return renderToStaticMarkup(
    React.createElement(SettingsScreen, {
      profile: makeProfile(profileOverrides),
      groups: [],
      onToast: () => {},
    }),
  );
}

function getInputTagById(html, id) {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = html.match(new RegExp(`<input[^>]*id="${escaped}"[^>]*>`));
  assert.ok(match, `Expected input with id="${id}" in rendered HTML`);
  return match[0];
}

describe('SettingsScreen Interac e-Transfer card', () => {
  it('renders optional card, empty input, privacy notice, and hides Clear when unset', () => {
    const html = renderSettings({ eTransferEmail: '' });
    assert.ok(html.includes('Interac e-Transfer'));
    assert.ok(html.includes('Optional'));
    assert.ok(html.includes('Only visible to members in your shared groups'));

    const input = getInputTagById(html, 'settings-etransfer-email');
    assert.ok(input.includes('type="email"'));
    assert.ok(input.includes('value=""'));
    assert.ok(!html.includes('>Clear</button>'), 'Should not render Clear button when email is unset');
  });

  it('pre-populates saved e-Transfer email and renders Clear button when set', () => {
    const html = renderSettings({ eTransferEmail: 'alan@example.ca' });
    const input = getInputTagById(html, 'settings-etransfer-email');
    assert.ok(input.includes('value="alan@example.ca"'));
    assert.ok(html.includes('>Clear</button>'), 'Expected Clear button when email is set');
  });
});
