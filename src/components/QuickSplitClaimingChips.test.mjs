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

describe('QuickSplitScreen 1-Tap Claiming chip strip', () => {
  it('gives the horizontal scroll container clearance on all sides so selection rings are not clipped', () => {
    const html = renderQuickSplit();
    const sectionStart = html.indexOf('1-Tap Claiming');
    assert.ok(sectionStart !== -1, 'Expected 1-Tap Claiming section in rendered HTML');

    const sectionHtml = html.slice(sectionStart);
    const match = sectionHtml.match(/<div class="([^"]*overflow-x-auto[^"]*)">/);
    assert.ok(match, 'Expected overflow-x-auto chip strip container in 1-Tap Claiming section');

    const classes = match[1].split(/\s+/);
    for (const required of ['overflow-x-auto', 'no-scrollbar', '-mx-1.5', 'px-1.5', '-my-1', 'py-1.5']) {
      assert.ok(
        classes.includes(required),
        `Expected chip strip container class "${required}", got: ${match[1]}`,
      );
    }
  });
});
