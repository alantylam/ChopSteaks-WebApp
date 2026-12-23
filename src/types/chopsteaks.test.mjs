import assert from 'node:assert/strict';
import test from 'node:test';

import { getActiveMainTab } from './chopsteaks.ts';

test('getActiveMainTab maps routes to the correct primary navigation tab', () => {
  assert.equal(getActiveMainTab({ view: 'home' }), 'home');
  assert.equal(getActiveMainTab({ view: 'quick-split', autoScan: false }), 'home');
  assert.equal(getActiveMainTab({ view: 'quick-split', splitId: 's1' }), 'home');
  assert.equal(getActiveMainTab({ view: 'groups' }), 'groups');
  assert.equal(getActiveMainTab({ view: 'group-detail', groupId: 'g1' }), 'groups');
  assert.equal(
    getActiveMainTab({
      view: 'group-detail',
      groupId: 'g1',
      highlightExpenseId: 'exp_1',
      fromHome: true,
    }),
    'groups',
  );
  assert.equal(
    getActiveMainTab({
      view: 'quick-split',
      preselectedGroupId: 'g1',
      initialEntryMode: 'itemized',
    }),
    'groups',
  );
  assert.equal(
    getActiveMainTab({ view: 'quick-split', autoScan: true, preselectedGroupId: 'g1' }),
    'groups',
  );
  assert.equal(getActiveMainTab({ view: 'settings' }), 'settings');
});
