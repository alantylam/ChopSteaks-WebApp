import assert from 'node:assert/strict';
import test from 'node:test';

import {
  allocateByWeights,
  buildItemizedGroupShares,
  buildQuickGroupExpenseShares,
  centsToInputString,
  computeExactAllocation,
  computeGroupBalances,
  computeGroupExpenseStatuses,
  computeHomeNetBalanceSummary,
  computeLinkedSplitStatuses,
  computePercentAllocation,
  computeSplitBreakdown,
  computeSplitSettlementSummary,
  deriveQuickExpenseEditState,
  formatCents,
  formatGroupSettleUpText,
  formatRelativeTime,
  formatSplitShareText,
  formatTipPercent,
  generateId,
  generateInviteCode,
  getFirstName,
  getInitials,
  hashToColorIndex,
  isCurrentUserParticipant,
  isValidETransferEmail,
  normalizeETransferEmail,
  normalizeTipPercent,
  parseCurrencyToCents,
  parseTipPercentInput,
  resolveGroupMemberPayerId,
  sanitizeSettledParticipantIds,
  simplifyDebts,
  splitEvenly,
  toggleParticipantSettlement,
} from './math.ts';

test('formatCents and parseCurrencyToCents handle standard, negative, and JPY amounts', () => {
  assert.equal(formatCents(1250, '$'), '$12.50');
  assert.equal(formatCents(0, 'C$'), 'C$0.00');
  assert.equal(formatCents(-305, '€'), '-€3.05');
  assert.equal(formatCents(123456, '$'), '$1,234.56');
  assert.equal(formatCents(150000, '¥'), '¥1,500');

  assert.equal(parseCurrencyToCents('$12.50'), 1250);
  assert.equal(parseCurrencyToCents('1,234.56'), 123456);
  assert.equal(parseCurrencyToCents(''), 0);
  assert.equal(parseCurrencyToCents('abc'), 0);
  assert.equal(centsToInputString(0), '');
  assert.equal(centsToInputString(1205), '12.05');
});

test('name helpers and invite code generator return expected formats', () => {
  assert.equal(getInitials('Alan Lam'), 'AL');
  assert.equal(getInitials('Maya'), 'MA');
  assert.equal(getInitials('  '), '?');
  assert.equal(getFirstName('  Alan Lam  '), 'Alan');
  assert.equal(getFirstName(''), 'there');

  const code = generateInviteCode(7);
  assert.equal(code.length, 7);
  assert.match(code, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{7}$/);
});

test('splitEvenly and allocateByWeights preserve exact cent totals with zero drift', () => {
  assert.deepEqual(splitEvenly(100, 3), [34, 33, 33]);
  assert.deepEqual(splitEvenly(-100, 3), [-34, -33, -33]);
  assert.deepEqual(splitEvenly(100, 0), []);

  const proportional = allocateByWeights(1000, [1, 2, 3]);
  assert.equal(
    proportional.reduce((sum, v) => sum + v, 0),
    1000,
  );
  assert.deepEqual(proportional, [167, 333, 500]);

  // Zero weights fall back to even split
  assert.deepEqual(allocateByWeights(100, [0, 0, 0]), [34, 33, 33]);
});

test('computeSplitBreakdown allocates shared items, tax, and tip proportionally', () => {
  const participants = [
    { id: 'p1', name: 'Alice', colorIndex: 0, linkedMemberId: '' },
    { id: 'p2', name: 'Bob', colorIndex: 1, linkedMemberId: '' },
    { id: 'p3', name: 'Cara', colorIndex: 2, linkedMemberId: '' },
  ];
  const items = [
    { id: 'i1', name: 'Steak', quantity: 1, unitPriceCents: 3000, claimedBy: ['p1'] },
    { id: 'i2', name: 'Fries', quantity: 2, unitPriceCents: 500, claimedBy: ['p1', 'p2'] },
    { id: 'i3', name: 'Mystery', quantity: 1, unitPriceCents: 1000, claimedBy: [] },
  ];

  const calc = computeSplitBreakdown({
    participants,
    items,
    taxCents: 400,
    tipCents: 800,
    paidById: 'p1',
  });

  assert.equal(calc.itemsSubtotalCents, 5000);
  assert.equal(calc.assignedSubtotalCents, 4000);
  assert.equal(calc.unassignedCount, 1);
  assert.equal(calc.unassignedCents, 1000);
  assert.equal(calc.grandTotalCents, 6200);

  // Alice claimed 3000 + 500 = 3500; Bob claimed 500; Cara claimed 0
  assert.equal(calc.perPerson[0].itemsSubtotalCents, 3500);
  assert.equal(calc.perPerson[0].isPayer, true);
  assert.equal(calc.perPerson[1].itemsSubtotalCents, 500);
  assert.equal(calc.perPerson[2].itemsSubtotalCents, 0);

  const taxSum = calc.perPerson.reduce((sum, p) => sum + p.taxCents, 0);
  const tipSum = calc.perPerson.reduce((sum, p) => sum + p.tipCents, 0);
  const totalSum = calc.perPerson.reduce((sum, p) => sum + p.totalCents, 0);
  assert.equal(taxSum, 400);
  assert.equal(tipSum, 800);
  assert.equal(totalSum, calc.assignedSubtotalCents + 400 + 800);
});

test('computeSplitBreakdown distributes tax and tip evenly when nothing is claimed yet', () => {
  const participants = [
    { id: 'p1', name: 'Alice', colorIndex: 0, linkedMemberId: '' },
    { id: 'p2', name: 'Bob', colorIndex: 1, linkedMemberId: '' },
  ];
  const calc = computeSplitBreakdown({
    participants,
    items: [{ id: 'i1', name: 'Pizza', quantity: 1, unitPriceCents: 2000, claimedBy: [] }],
    taxCents: 201,
    tipCents: 300,
    paidById: 'p2',
  });

  assert.equal(calc.perPerson[0].taxCents, 101);
  assert.equal(calc.perPerson[1].taxCents, 100);
  assert.equal(calc.perPerson[0].tipCents, 150);
  assert.equal(calc.perPerson[1].tipCents, 150);
});

test('computeGroupBalances and simplifyDebts settle expenses with minimal transfers', () => {
  const members = [
    { id: 'm1', name: 'Alice', uid: 'u1', colorIndex: 0 },
    { id: 'm2', name: 'Bob', uid: 'u2', colorIndex: 1 },
    { id: 'm3', name: 'Cara', uid: 'u3', colorIndex: 2 },
  ];
  const expenses = [
    {
      id: 'e1',
      groupId: 'g1',
      description: 'Dinner',
      amountCents: 9000,
      paidByMemberId: 'm1',
      isSettlement: false,
      splitMode: 'equal',
      shares: { m1: 3000, m2: 3000, m3: 3000 },
      createdByUid: 'u1',
      linkedSplitId: '',
      createdAtMs: 1,
    },
    {
      id: 'e2',
      groupId: 'g1',
      description: 'Settlement',
      amountCents: 3000,
      paidByMemberId: 'm2',
      isSettlement: true,
      splitMode: 'settlement',
      shares: { m1: 3000 },
      createdByUid: 'u2',
      linkedSplitId: '',
      createdAtMs: 2,
    },
  ];

  const { totalSpendCents, balances } = computeGroupBalances(members, expenses);
  assert.equal(totalSpendCents, 9000); // settlements excluded from total spend
  assert.deepEqual(
    balances.map((b) => b.netCents),
    [3000, 0, -3000],
  );

  const transfers = simplifyDebts(balances);
  assert.equal(transfers.length, 1);
  assert.equal(transfers[0].from.id, 'm3');
  assert.equal(transfers[0].to.id, 'm1');
  assert.equal(transfers[0].amountCents, 3000);

  const text = formatGroupSettleUpText(
    {
      id: 'g1',
      name: 'Montreal Trip',
      category: 'Trip',
      currency: 'C$',
      ownerUid: 'u1',
      memberUids: ['u1', 'u2', 'u3'],
      members,
      inviteCode: 'ABC2345',
      createdAtMs: 1,
      updatedAtMs: 1,
    },
    totalSpendCents,
    transfers,
  );
  assert.match(text, /Montreal Trip \(Trip\) — Total Spend: C\$90\.00/);
  assert.match(text, /Cara → Alice: C\$30\.00/);
});

test('formatSplitShareText summarizes payer and per-person breakdowns', () => {
  const calc = computeSplitBreakdown({
    participants: [{ id: 'p1', name: 'Alice', colorIndex: 0, linkedMemberId: '' }],
    items: [{ id: 'i1', name: 'Pasta', quantity: 1, unitPriceCents: 2000, claimedBy: ['p1'] }],
    taxCents: 200,
    tipCents: 300,
    paidById: 'p1',
  });
  const text = formatSplitShareText({ title: 'Bistro', currency: '$', paidById: 'p1' }, calc);
  assert.match(text, /Bistro — Total: \$25\.00/);
  assert.match(text, /Paid by: Alice/);
  assert.match(text, /Alice \(Paid\): \$25\.00 \(1 item, tax \$2\.00, tip \$3\.00\)/);
});

test('computeSplitBreakdown allocates feesCents proportionally with zero drift and includes in share text', () => {
  const participants = [
    { id: 'p1', name: 'Alice', colorIndex: 0, linkedMemberId: '' },
    { id: 'p2', name: 'Bob', colorIndex: 1, linkedMemberId: '' },
  ];
  const items = [
    { id: 'i1', name: 'Entree A', quantity: 1, unitPriceCents: 3000, claimedBy: ['p1'] },
    { id: 'i2', name: 'Entree B', quantity: 1, unitPriceCents: 1000, claimedBy: ['p2'] },
  ];

  const calc = computeSplitBreakdown({
    participants,
    items,
    taxCents: 400,
    tipCents: 400,
    feesCents: 200,
    paidById: 'p1',
  });

  assert.equal(calc.feesCents, 200);
  assert.equal(calc.grandTotalCents, 5000);
  assert.equal(calc.perPerson[0].feesCents, 150);
  assert.equal(calc.perPerson[1].feesCents, 50);
  assert.equal(
    calc.perPerson.reduce((sum, p) => sum + p.totalCents, 0),
    calc.grandTotalCents,
  );

  const text = formatSplitShareText({ title: 'Delivery', currency: '$', paidById: 'p1' }, calc);
  assert.match(text, /fees \$1\.50/);
  assert.match(text, /fees \$0\.50/);
});

test('generateId, hashToColorIndex, and formatRelativeTime handle expected formats and boundaries', () => {
  const id = generateId('spl');
  assert.match(id, /^spl_[a-z0-9]+$/);
  const defaultId = generateId();
  assert.match(defaultId, /^id_[a-z0-9]+$/);

  const c1 = hashToColorIndex('alice@example.com');
  const c2 = hashToColorIndex('alice@example.com');
  assert.equal(c1, c2);
  assert.ok(c1 >= 0 && c1 <= 7);

  const now = Date.now();
  assert.equal(formatRelativeTime(0), 'Just now');
  assert.equal(formatRelativeTime(now + 10_000), 'Just now');
  assert.equal(formatRelativeTime(now - 20_000), 'Just now');
  assert.equal(formatRelativeTime(now - 5 * 60_000), '5m ago');
  assert.equal(formatRelativeTime(now - 3 * 3600_000), '3h ago');
  assert.equal(formatRelativeTime(now - 26 * 3600_000), 'Yesterday');
  assert.equal(formatRelativeTime(now - 4 * 86_400_000), '4d ago');
  const old = formatRelativeTime(now - 20 * 86_400_000);
  assert.match(old, /^[A-Z][a-z]{2} \d{1,2}$/);
});

test('parseCurrencyToCents and allocateByWeights handle edge cases', () => {
  assert.equal(parseCurrencyToCents('12.3.4'), 1234);
  assert.equal(parseCurrencyToCents('999999999'), 100_000_000);
  assert.equal(parseCurrencyToCents('-12.50'), 1250);

  assert.deepEqual(allocateByWeights(100, []), []);
  assert.deepEqual(allocateByWeights(-100, [1, 2, 3]), [-17, -33, -50]);
  assert.deepEqual(allocateByWeights(100, [Number.NaN, -5, 2]), [0, 0, 100]);

  // Tie-breaking: larger weight wins equal fractional remainder; then lower index
  assert.deepEqual(allocateByWeights(101, [1, 3]), [25, 76]);
  assert.deepEqual(allocateByWeights(101, [1, 1]), [51, 50]);
});

test('computeSplitBreakdown handles empty participants, stale claimers, and invalid numbers', () => {
  const empty = computeSplitBreakdown({
    participants: [],
    items: [{ id: 'i1', name: 'Dish', quantity: 0, unitPriceCents: 1000, claimedBy: ['ghost'] }],
    taxCents: -50,
    tipCents: -10,
    feesCents: -5,
    paidById: 'ghost',
  });
  assert.equal(empty.itemsSubtotalCents, 1000);
  assert.equal(empty.unassignedCount, 1);
  assert.equal(empty.taxCents, 0);
  assert.equal(empty.tipCents, 0);
  assert.equal(empty.feesCents, 0);
  assert.equal(empty.grandTotalCents, 1000);
  assert.deepEqual(empty.perPerson, []);

  const withStaleClaimer = computeSplitBreakdown({
    participants: [{ id: 'p1', name: 'Alice', colorIndex: 0, linkedMemberId: '' }],
    items: [{ id: 'i1', name: 'Soup', quantity: 1, unitPriceCents: 1000, claimedBy: ['ghost'] }],
    taxCents: 100,
    tipCents: 200,
    paidById: 'p1',
  });
  assert.equal(withStaleClaimer.unassignedCount, 1);
  assert.equal(withStaleClaimer.perPerson[0].itemsSubtotalCents, 0);
  assert.equal(withStaleClaimer.perPerson[0].taxCents, 100);
  assert.equal(withStaleClaimer.perPerson[0].tipCents, 200);
});

test('simplifyDebts handles multi-debtor/creditor graphs and settled groups', () => {
  const members = [
    { id: 'm1', name: 'Alice', uid: 'u1', colorIndex: 0 },
    { id: 'm2', name: 'Bob', uid: 'u2', colorIndex: 1 },
    { id: 'm3', name: 'Cara', uid: 'u3', colorIndex: 2 },
    { id: 'm4', name: 'Dan', uid: 'u4', colorIndex: 3 },
  ];

  // All zero balances
  const settled = simplifyDebts(members.map((member) => ({ member, netCents: 0 })));
  assert.deepEqual(settled, []);

  const groupText = formatGroupSettleUpText(
    {
      id: 'g1',
      name: 'House',
      category: 'Home',
      currency: '$',
      ownerUid: 'u1',
      memberUids: ['u1'],
      members,
      inviteCode: 'HOME123',
      createdAtMs: 1,
      updatedAtMs: 1,
    },
    0,
    settled,
  );
  assert.match(groupText, /Everyone is settled up!/);

  // Complex 4-person graph: net sums to 0
  const balances = [
    { member: members[0], netCents: 5000 },
    { member: members[1], netCents: 2000 },
    { member: members[2], netCents: -4000 },
    { member: members[3], netCents: -3000 },
  ];
  const transfers = simplifyDebts(balances);
  assert.equal(transfers.length, 3);
  assert.equal(
    transfers.reduce((sum, t) => sum + t.amountCents, 0),
    7000,
  );
  // Apply transfers and verify every member ends at 0
  const net = new Map(balances.map((b) => [b.member.id, b.netCents]));
  for (const t of transfers) {
    net.set(t.from.id, (net.get(t.from.id) ?? 0) + t.amountCents);
    net.set(t.to.id, (net.get(t.to.id) ?? 0) - t.amountCents);
  }
  assert.deepEqual([...net.values()], [0, 0, 0, 0]);
});

test('computeExactAllocation and computePercentAllocation compute sums and remainders', () => {
  const members = [{ id: 'm1' }, { id: 'm2' }, { id: 'm3' }];

  const exact = computeExactAllocation(
    members,
    { m1: '$12.50', m2: '7.50', m3: '' },
    2500,
  );
  assert.deepEqual(exact.map, { m1: 1250, m2: 750, m3: 0 });
  assert.equal(exact.sum, 2000);
  assert.equal(exact.remaining, 500);

  const pct = computePercentAllocation(
    members,
    { m1: '50', m2: '30', m3: '20' },
    1000,
  );
  assert.deepEqual(pct.map, { m1: 500, m2: 300, m3: 200 });
  assert.equal(pct.pctSum, 100);
  assert.equal(pct.remainingPct, 0);

  const zeroPct = computePercentAllocation(members, { m1: '-10', m2: 'abc' }, 1000);
  assert.deepEqual(zeroPct.map, { m1: 0, m2: 0, m3: 0 });
  assert.equal(zeroPct.pctSum, 0);
  assert.equal(zeroPct.remainingPct, 100);
});

test('deriveQuickExpenseEditState hydrates equal, exact, percent, and itemized fallback modes', () => {
  const members = [{ id: 'm1' }, { id: 'm2' }, { id: 'm3' }];

  const equalState = deriveQuickExpenseEditState(
    { amountCents: 3000, splitMode: 'equal', shares: { m1: 1500, m2: 1500 } },
    members,
  );
  assert.equal(equalState.splitMode, 'equal');
  assert.deepEqual(equalState.includedIds, ['m1', 'm2']);
  assert.deepEqual(equalState.exactInputs, { m1: '15.00', m2: '15.00', m3: '' });
  assert.deepEqual(equalState.percentInputs, { m1: '50.0', m2: '50.0', m3: '0' });

  const percentState = deriveQuickExpenseEditState(
    { amountCents: 1000, splitMode: 'percent', shares: { m1: 334, m2: 333, m3: 333 } },
    members,
  );
  assert.equal(percentState.splitMode, 'percent');
  const pctTotal = Object.values(percentState.percentInputs).reduce(
    (sum, v) => sum + Number(v),
    0,
  );
  assert.equal(pctTotal.toFixed(1), '100.0');

  const itemizedFallback = deriveQuickExpenseEditState(
    { amountCents: 2500, splitMode: 'itemized', shares: { m1: 1000, m3: 1500 } },
    members,
  );
  assert.equal(itemizedFallback.splitMode, 'exact');
  assert.deepEqual(itemizedFallback.includedIds, ['m1', 'm3']);
  assert.deepEqual(itemizedFallback.exactInputs, { m1: '10.00', m2: '', m3: '15.00' });

  const emptySharesFallback = deriveQuickExpenseEditState(
    { amountCents: 0, splitMode: 'equal', shares: {} },
    members,
  );
  assert.deepEqual(emptySharesFallback.includedIds, ['m1', 'm2', 'm3']);
});

test('buildItemizedGroupShares maps linked members and assigns unassigned remainder to payer', () => {
  const groupMembers = [
    { id: 'm1', uid: 'u1' },
    { id: 'm2', uid: 'u2' },
  ];
  const participants = [
    { id: 'p1', name: 'Alice', colorIndex: 0, linkedMemberId: 'm1' },
    { id: 'p2', name: 'Guest', colorIndex: 1, linkedMemberId: '' },
  ];
  const calc = computeSplitBreakdown({
    participants,
    items: [
      { id: 'i1', name: 'Steak', quantity: 1, unitPriceCents: 2000, claimedBy: ['p1'] },
      { id: 'i2', name: 'Unassigned Wine', quantity: 1, unitPriceCents: 1000, claimedBy: [] },
    ],
    taxCents: 0,
    tipCents: 0,
    paidById: 'p2', // unlinked payer falls back to currentUid member (m1)
  });

  const result = buildItemizedGroupShares({
    calc,
    participants,
    paidById: 'p2',
    groupMembers,
    currentUid: 'u1',
  });
  assert.equal(result.payerMemberId, 'm1');
  assert.deepEqual(result.shares, { m1: 3000 });
});

test('buildQuickGroupExpenseShares validates equal, exact, percent, and non-positive totals', () => {
  const members = [{ id: 'm1' }, { id: 'm2' }, { id: 'm3' }];

  const zero = buildQuickGroupExpenseShares({
    mode: 'equal',
    totalCents: 0,
    currency: 'C$',
    members,
    includedIds: ['m1'],
    exactInputs: {},
    percentInputs: {},
  });
  assert.deepEqual(zero, { ok: false, error: 'Enter a valid amount greater than 0.' });

  const eqSubset = buildQuickGroupExpenseShares({
    mode: 'equal',
    totalCents: 1000,
    currency: 'C$',
    members,
    includedIds: ['m1', 'm3', 'ghost'],
    exactInputs: {},
    percentInputs: {},
  });
  assert.deepEqual(eqSubset, { ok: true, shares: { m1: 500, m3: 500 } });

  const eqEmpty = buildQuickGroupExpenseShares({
    mode: 'equal',
    totalCents: 1000,
    currency: 'C$',
    members,
    includedIds: ['ghost'],
    exactInputs: {},
    percentInputs: {},
  });
  assert.deepEqual(eqEmpty, {
    ok: false,
    error: 'Select at least one member to split this expense.',
  });

  const exactOk = buildQuickGroupExpenseShares({
    mode: 'exact',
    totalCents: 1000,
    currency: 'C$',
    members,
    includedIds: [],
    exactInputs: { m1: '6.00', m2: '2.50', m3: '1.50' },
    percentInputs: {},
  });
  assert.deepEqual(exactOk, { ok: true, shares: { m1: 600, m2: 250, m3: 150 } });

  const exactRem = buildQuickGroupExpenseShares({
    mode: 'exact',
    totalCents: 1000,
    currency: 'C$',
    members,
    includedIds: [],
    exactInputs: { m1: '6.00', m2: '2.00', m3: '0.00' },
    percentInputs: {},
  });
  assert.equal(exactRem.ok, false);
  assert.match(exactRem.error, /C\$2\.00 remaining/);

  const exactOver = buildQuickGroupExpenseShares({
    mode: 'exact',
    totalCents: 1000,
    currency: 'C$',
    members,
    includedIds: [],
    exactInputs: { m1: '8.00', m2: '3.00', m3: '0.00' },
    percentInputs: {},
  });
  assert.equal(exactOver.ok, false);
  assert.match(exactOver.error, /C\$1\.00 over/);

  const pctOk = buildQuickGroupExpenseShares({
    mode: 'percent',
    totalCents: 1000,
    currency: 'C$',
    members,
    includedIds: [],
    exactInputs: {},
    percentInputs: { m1: '33.3', m2: '33.3', m3: '33.4' },
  });
  assert.equal(pctOk.ok, true);
  assert.equal(
    Object.values(pctOk.shares).reduce((a, b) => a + b, 0),
    1000,
  );

  const pctTolerance = buildQuickGroupExpenseShares({
    mode: 'percent',
    totalCents: 1000,
    currency: 'C$',
    members,
    includedIds: [],
    exactInputs: {},
    percentInputs: { m1: '33.33', m2: '33.33', m3: '33.33' },
  });
  assert.equal(pctTolerance.ok, true);

  const pctBad = buildQuickGroupExpenseShares({
    mode: 'percent',
    totalCents: 1000,
    currency: 'C$',
    members,
    includedIds: [],
    exactInputs: {},
    percentInputs: { m1: '50', m2: '30', m3: '10' },
  });
  assert.deepEqual(pctBad, {
    ok: false,
    error: 'Percentages must total 100% (currently 90.0%).',
  });
});

test('resolveGroupMemberPayerId resolves direct, linked, currentUid, and first member fallbacks', () => {
  const groupMembers = [
    { id: 'm1', uid: 'u1' },
    { id: 'm2', uid: 'u2' },
  ];
  const participants = [
    { id: 'p1', linkedMemberId: 'm2' },
    { id: 'p2', linkedMemberId: 'stale' },
  ];

  assert.equal(
    resolveGroupMemberPayerId({ paidById: 'm2', participants, groupMembers, currentUid: 'u1' }),
    'm2',
  );
  assert.equal(
    resolveGroupMemberPayerId({ paidById: 'p1', participants, groupMembers, currentUid: 'u1' }),
    'm2',
  );
  assert.equal(
    resolveGroupMemberPayerId({ paidById: 'p2', participants, groupMembers, currentUid: 'u2' }),
    'm2',
  );
  assert.equal(
    resolveGroupMemberPayerId({ paidById: 'unknown', participants, groupMembers, currentUid: 'u3' }),
    'm1',
  );
});

test('tip percentage helpers normalize, parse, and format whole and decimal values', () => {
  assert.equal(normalizeTipPercent(12.5), 12.5);
  assert.equal(normalizeTipPercent(12.567), 12.57);
  assert.equal(normalizeTipPercent(150), 100);
  assert.equal(normalizeTipPercent(-5), 0);
  assert.equal(normalizeTipPercent(-1, { allowManual: true }), -1);
  assert.equal(normalizeTipPercent(-20, { allowManual: true }), -1);
  assert.equal(normalizeTipPercent(Number.NaN), 18);
  assert.equal(normalizeTipPercent(Number.NaN, { allowManual: true }), -1);

  assert.deepEqual(parseTipPercentInput(''), { status: 'empty', value: null });
  assert.deepEqual(parseTipPercentInput('   '), { status: 'empty', value: null });
  assert.deepEqual(parseTipPercentInput('12'), { status: 'valid', value: 12 });
  assert.deepEqual(parseTipPercentInput('12.5'), { status: 'valid', value: 12.5 });
  assert.deepEqual(parseTipPercentInput('.5'), { status: 'valid', value: 0.5 });
  assert.deepEqual(parseTipPercentInput('12.'), { status: 'valid', value: 12 });
  assert.deepEqual(parseTipPercentInput('0'), { status: 'valid', value: 0 });
  assert.deepEqual(parseTipPercentInput('100'), { status: 'valid', value: 100 });
  assert.deepEqual(parseTipPercentInput('12.345'), { status: 'valid', value: 12.35 });
  assert.deepEqual(parseTipPercentInput('101'), { status: 'invalid', value: null });
  assert.deepEqual(parseTipPercentInput('-5'), { status: 'invalid', value: null });
  assert.deepEqual(parseTipPercentInput('abc'), { status: 'invalid', value: null });
  assert.deepEqual(parseTipPercentInput('12.3.4'), { status: 'invalid', value: null });

  assert.equal(formatTipPercent(18), '18');
  assert.equal(formatTipPercent(12.5), '12.5');
  assert.equal(formatTipPercent(12.567), '12.57');
  assert.equal(formatTipPercent(0), '0');
});

test('e-Transfer email helpers validate, normalize, and format share summaries', () => {
  assert.equal(normalizeETransferEmail('  Alan.Lam@Example.CA  '), 'alan.lam@example.ca');
  assert.equal(normalizeETransferEmail('   '), '');
  assert.equal(normalizeETransferEmail(`${'a'.repeat(260)}@example.ca`).length, 254);

  assert.equal(isValidETransferEmail(''), true);
  assert.equal(isValidETransferEmail('   '), true);
  assert.equal(isValidETransferEmail('alan@example.ca'), true);
  assert.equal(isValidETransferEmail('not-an-email'), false);
  assert.equal(isValidETransferEmail('missing@tld'), false);
  assert.equal(isValidETransferEmail(`${'a'.repeat(250)}@example.ca`), false);

  const members = [
    { id: 'm1', name: 'Alan', uid: 'u1', colorIndex: 0, eTransferEmail: 'alan@example.ca' },
    { id: 'm2', name: 'Maya', uid: 'u2', colorIndex: 1 },
    { id: 'm3', name: 'Sam', uid: 'u3', colorIndex: 2 },
  ];
  const group = {
    id: 'g1',
    name: 'Whistler',
    category: 'Trip',
    currency: 'C$',
    ownerUid: 'u1',
    memberUids: ['u1', 'u2', 'u3'],
    members,
    inviteCode: 'WHIS26',
    createdAtMs: 1,
    updatedAtMs: 1,
  };
  const transfers = [
    { from: members[1], to: members[0], amountCents: 4850 },
    { from: members[1], to: members[2], amountCents: 1425 },
  ];

  const withEmail = formatGroupSettleUpText(group, 10000, transfers);
  assert.match(withEmail, /• Maya → Alan: C\$48\.50 \(e-Transfer: alan@example\.ca\)/);
  assert.match(withEmail, /• Maya → Sam: C\$14\.25$/m);

  const withoutEmail = formatGroupSettleUpText(group, 10000, transfers, {
    includeETransferEmails: false,
  });
  assert.doesNotMatch(withoutEmail, /e-Transfer/);

  const participants = [
    { id: 'p1', name: 'Alan', colorIndex: 0, linkedMemberId: 'm1' },
    { id: 'p2', name: 'Maya', colorIndex: 1, linkedMemberId: 'm2' },
  ];
  const calc = computeSplitBreakdown({
    participants,
    items: [{ id: 'i1', name: 'Steak', quantity: 1, unitPriceCents: 4000, claimedBy: ['p1', 'p2'] }],
    taxCents: 0,
    tipCents: 0,
    paidById: 'p1',
  });
  const splitTextWithEmail = formatSplitShareText(
    { title: 'Dinner', currency: 'C$', paidById: 'p1' },
    calc,
    { payerETransferEmail: 'alan@example.ca' },
  );
  assert.match(splitTextWithEmail, /Interac e-Transfer: alan@example\.ca/);

  const splitTextNoEmail = formatSplitShareText(
    { title: 'Dinner', currency: 'C$', paidById: 'p1' },
    calc,
  );
  assert.doesNotMatch(splitTextNoEmail, /Interac e-Transfer/);
});

test('isCurrentUserParticipant identifies personal, legacy, and group-linked current user participants', () => {
  const uid = 'user_1234567890abcdef';
  const groupMembers = [
    { id: 'm_me', uid },
    { id: 'm_friend', uid: 'other_uid_999' },
  ];

  // Personal participant ID (`u_${uid.slice(0, 14)}`)
  assert.equal(
    isCurrentUserParticipant({ id: `u_${uid.slice(0, 14)}`, linkedMemberId: '' }, uid),
    true,
  );
  // Legacy 'me' participant ID
  assert.equal(isCurrentUserParticipant({ id: 'me', linkedMemberId: '' }, uid), true);
  // Group member matched by id
  assert.equal(
    isCurrentUserParticipant({ id: 'm_me', linkedMemberId: '' }, uid, groupMembers),
    true,
  );
  // Group member matched by linkedMemberId
  assert.equal(
    isCurrentUserParticipant({ id: 'p_custom', linkedMemberId: 'm_me' }, uid, groupMembers),
    true,
  );
  // Non-self participants
  assert.equal(
    isCurrentUserParticipant({ id: 'p_friend', linkedMemberId: '' }, uid, groupMembers),
    false,
  );
  assert.equal(
    isCurrentUserParticipant({ id: 'm_friend', linkedMemberId: 'm_friend' }, uid, groupMembers),
    false,
  );
  // Empty uid never matches
  assert.equal(isCurrentUserParticipant({ id: 'me', linkedMemberId: 'm_me' }, '', groupMembers), false);
});

test('sanitizeSettledParticipantIds deduplicates, removes payer and unknown IDs, and caps at 20', () => {
  const participants = Array.from({ length: 25 }, (_, i) => ({ id: `p${i}` }));
  const input = [
    'p0', // payer -> removed
    'p1',
    'p1', // duplicate -> removed
    'unknown', // not in participants -> removed
    '', // empty -> removed
    ...Array.from({ length: 24 }, (_, i) => `p${i + 1}`),
  ];
  const result = sanitizeSettledParticipantIds(input, participants, 'p0');
  assert.equal(result.length, 20);
  assert.equal(result[0], 'p1');
  assert.equal(result.includes('p0'), false);
  assert.equal(result.includes('unknown'), false);
  assert.deepEqual(sanitizeSettledParticipantIds(undefined, participants, 'p0'), []);
});

test('computeSplitSettlementSummary computes owing/settled counts, cents, and excludes zero-share non-payers', () => {
  const participants = [
    { id: 'p1', name: 'Alan', colorIndex: 0, linkedMemberId: '' },
    { id: 'p2', name: 'Bob', colorIndex: 1, linkedMemberId: '' },
    { id: 'p3', name: 'Cara', colorIndex: 2, linkedMemberId: '' },
    { id: 'p4', name: 'Dana', colorIndex: 3, linkedMemberId: '' },
  ];
  const calc = computeSplitBreakdown({
    participants,
    items: [
      { id: 'i1', name: 'Steak', quantity: 1, unitPriceCents: 3000, claimedBy: ['p1'] },
      { id: 'i2', name: 'Pasta', quantity: 1, unitPriceCents: 2000, claimedBy: ['p2'] },
      { id: 'i3', name: 'Salad', quantity: 1, unitPriceCents: 1000, claimedBy: ['p3'] },
    ],
    taxCents: 0,
    tipCents: 0,
    paidById: 'p1',
  });

  // Partially settled: p2 paid, p3 unpaid, p4 has $0 share, p1 is payer
  const partial = computeSplitSettlementSummary({
    participants,
    paidById: 'p1',
    status: 'open',
    settledParticipantIds: ['p1', 'p2', 'p4', 'ghost'],
    calc,
  });
  assert.deepEqual(partial.owingIds, ['p2', 'p3']);
  assert.deepEqual(partial.settledIds, ['p2']);
  assert.equal(partial.owingCount, 2);
  assert.equal(partial.settledCount, 1);
  assert.equal(partial.settledCents, 2000);
  assert.equal(partial.remainingCents, 1000);
  assert.equal(partial.allSettled, false);

  // All owing participants settled
  const complete = computeSplitSettlementSummary({
    participants,
    paidById: 'p1',
    status: 'open',
    settledParticipantIds: ['p2', 'p3'],
    calc,
  });
  assert.equal(complete.settledCount, 2);
  assert.equal(complete.remainingCents, 0);
  assert.equal(complete.allSettled, true);
});

test('toggleParticipantSettlement auto-settles when last debtor pays, reopens when unmarked, and ignores payer/non-owing', () => {
  const owingIds = ['p2', 'p3'];

  // Ignore payer
  assert.deepEqual(
    toggleParticipantSettlement({
      participantId: 'p1',
      currentSettledIds: ['p2'],
      owingIds,
      paidById: 'p1',
    }),
    { settledParticipantIds: ['p2'], status: 'open' },
  );

  // Ignore non-owing participant
  assert.deepEqual(
    toggleParticipantSettlement({
      participantId: 'p4',
      currentSettledIds: ['p2'],
      owingIds,
      paidById: 'p1',
    }),
    { settledParticipantIds: ['p2'], status: 'open' },
  );

  // Mark final owing participant settled -> status becomes 'settled'
  const settledResult = toggleParticipantSettlement({
    participantId: 'p3',
    currentSettledIds: ['p2'],
    owingIds,
    paidById: 'p1',
  });
  assert.deepEqual(settledResult, { settledParticipantIds: ['p2', 'p3'], status: 'settled' });

  // Unmark one -> status reopens to 'open'
  const reopenedResult = toggleParticipantSettlement({
    participantId: 'p2',
    currentSettledIds: ['p2', 'p3'],
    owingIds,
    paidById: 'p1',
  });
  assert.deepEqual(reopenedResult, { settledParticipantIds: ['p3'], status: 'open' });
});

test('computeGroupExpenseStatuses derives open/settled accurately across single, multi-cycle, partial, sub-debt, self-only, and descending order cases', () => {
  const members2 = [{ id: 'm1' }, { id: 'm2' }];
  const makeExp = (overrides) => ({
    id: 'e1',
    groupId: 'g1',
    description: 'Expense',
    amountCents: 1000,
    paidByMemberId: 'm1',
    isSettlement: false,
    splitMode: 'equal',
    shares: { m1: 500, m2: 500 },
    createdByUid: 'u1',
    linkedSplitId: '',
    createdAtMs: 1000,
    ...overrides,
  });

  // Unsettled single expense
  const singleOpen = computeGroupExpenseStatuses(members2, [makeExp({ id: 'e1' })]);
  assert.equal(singleOpen.get('e1'), 'open');

  // Settled single expense after settlement
  const e1 = makeExp({ id: 'e1', createdAtMs: 1000 });
  const s1 = makeExp({
    id: 's1',
    paidByMemberId: 'm2',
    amountCents: 500,
    isSettlement: true,
    splitMode: 'settlement',
    shares: { m1: 500 },
    createdAtMs: 2000,
  });
  assert.equal(computeGroupExpenseStatuses(members2, [e1, s1]).get('e1'), 'settled');

  // Multi-cycle: e1 settled, then e2 added later -> e1 stays settled, e2 is open
  const e2 = makeExp({ id: 'e2', createdAtMs: 3000 });
  const multiAsc = computeGroupExpenseStatuses(members2, [e1, s1, e2]);
  assert.equal(multiAsc.get('e1'), 'settled');
  assert.equal(multiAsc.get('e2'), 'open');

  // Descending order (as returned by Firestore orderBy createdAt desc) matches ascending
  const multiDesc = computeGroupExpenseStatuses(members2, [e2, s1, e1]);
  assert.equal(multiDesc.get('e1'), 'settled');
  assert.equal(multiDesc.get('e2'), 'open');

  // Deleting settlement reverts prior expenses back to open
  const reverted = computeGroupExpenseStatuses(members2, [e1, e2]);
  assert.equal(reverted.get('e1'), 'open');
  assert.equal(reverted.get('e2'), 'open');

  // Self-only expense is immediately settled
  const selfOnly = computeGroupExpenseStatuses(members2, [
    makeExp({ id: 'self', amountCents: 1200, paidByMemberId: 'm1', shares: { m1: 1200 } }),
  ]);
  assert.equal(selfOnly.get('self'), 'settled');

  // Partial settlement in 3-person group stays open until all involved members settle
  const members3 = [{ id: 'm1' }, { id: 'm2' }, { id: 'm3' }];
  const e3 = makeExp({
    id: 'e3',
    amountCents: 3000,
    paidByMemberId: 'm1',
    shares: { m1: 1000, m2: 1000, m3: 1000 },
    createdAtMs: 1000,
  });
  const s3a = makeExp({
    id: 's3a',
    amountCents: 1000,
    paidByMemberId: 'm2',
    isSettlement: true,
    splitMode: 'settlement',
    shares: { m1: 1000 },
    createdAtMs: 2000,
  });
  const s3b = makeExp({
    id: 's3b',
    amountCents: 1000,
    paidByMemberId: 'm3',
    isSettlement: true,
    splitMode: 'settlement',
    shares: { m1: 1000 },
    createdAtMs: 3000,
  });
  assert.equal(computeGroupExpenseStatuses(members3, [e3, s3a]).get('e3'), 'open');
  assert.equal(computeGroupExpenseStatuses(members3, [e3, s3a, s3b]).get('e3'), 'settled');

  // Independent sub-debts in 4-person group: A/B settled, C/D still open
  const members4 = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const eAB = makeExp({
    id: 'eAB',
    amountCents: 2000,
    paidByMemberId: 'a',
    shares: { a: 1000, b: 1000 },
    createdAtMs: 1000,
  });
  const eCD = makeExp({
    id: 'eCD',
    amountCents: 4000,
    paidByMemberId: 'c',
    shares: { c: 2000, d: 2000 },
    createdAtMs: 1500,
  });
  const sAB = makeExp({
    id: 'sAB',
    amountCents: 1000,
    paidByMemberId: 'b',
    isSettlement: true,
    splitMode: 'settlement',
    shares: { a: 1000 },
    createdAtMs: 2000,
  });
  const subDebts = computeGroupExpenseStatuses(members4, [eAB, eCD, sAB]);
  assert.equal(subDebts.get('eAB'), 'settled');
  assert.equal(subDebts.get('eCD'), 'open');
});

test('computeLinkedSplitStatuses maps linkedSplitId to derived status and omits unloaded/deleted expenses', () => {
  const groups = [
    { id: 'g1', members: [{ id: 'm1' }, { id: 'm2' }] },
    { id: 'g2', members: [{ id: 'm3' }, { id: 'm4' }] },
  ];
  const splits = [
    { id: 'spl_personal', groupId: '' },
    { id: 'spl_settled', groupId: 'g1' },
    { id: 'spl_open', groupId: 'g1' },
    { id: 'spl_deleted_exp', groupId: 'g1' },
    { id: 'spl_unloaded_grp', groupId: 'g2' },
  ];
  const groupExpensesByGroupId = {
    g1: [
      {
        id: 'e_open',
        groupId: 'g1',
        description: 'Brunch',
        amountCents: 2000,
        paidByMemberId: 'm1',
        isSettlement: false,
        splitMode: 'itemized',
        shares: { m1: 1000, m2: 1000 },
        createdByUid: 'u1',
        linkedSplitId: 'spl_open',
        createdAtMs: 3000,
      },
      {
        id: 's1',
        groupId: 'g1',
        description: 'Settlement',
        amountCents: 500,
        paidByMemberId: 'm2',
        isSettlement: true,
        splitMode: 'settlement',
        shares: { m1: 500 },
        createdByUid: 'u2',
        linkedSplitId: '',
        createdAtMs: 2000,
      },
      {
        id: 'e_settled',
        groupId: 'g1',
        description: 'Dinner',
        amountCents: 1000,
        paidByMemberId: 'm1',
        isSettlement: false,
        splitMode: 'itemized',
        shares: { m1: 500, m2: 500 },
        createdByUid: 'u1',
        linkedSplitId: 'spl_settled',
        createdAtMs: 1000,
      },
    ],
  };

  assert.deepEqual(computeLinkedSplitStatuses(splits, groups, groupExpensesByGroupId), {
    spl_settled: 'settled',
    spl_open: 'open',
  });
});

test('computeHomeNetBalanceSummary combines quick splits and groups with partial settlements and avoids double counting', () => {
  const uid = 'user_1234567890';
  const selfId = `u_${uid.slice(0, 14)}`;

  const splits = [
    // Standalone open split paid by current user; Bob already paid, Cara still owes 1000
    {
      id: 'spl_owed',
      ownerUid: uid,
      title: 'Izakaya',
      currency: 'C$',
      status: 'open',
      participants: [
        { id: selfId, name: 'Alan', colorIndex: 0, linkedMemberId: '' },
        { id: 'p2', name: 'Bob', colorIndex: 1, linkedMemberId: '' },
        { id: 'p3', name: 'Cara', colorIndex: 2, linkedMemberId: '' },
      ],
      items: [
        { id: 'i1', name: 'Shared', quantity: 1, unitPriceCents: 3000, claimedBy: [selfId, 'p2', 'p3'] },
      ],
      taxCents: 0,
      tipCents: 0,
      feesCents: 0,
      tipPercent: 0,
      paidById: selfId,
      totalCents: 3000,
      settledParticipantIds: ['p2'],
      groupId: '',
      createdAtMs: 1,
      updatedAtMs: 1,
    },
    // Standalone open split paid by Bob; current user owes 500
    {
      id: 'spl_owe',
      ownerUid: uid,
      title: 'Coffee',
      currency: 'C$',
      status: 'open',
      participants: [
        { id: selfId, name: 'Alan', colorIndex: 0, linkedMemberId: '' },
        { id: 'p2', name: 'Bob', colorIndex: 1, linkedMemberId: '' },
      ],
      items: [
        { id: 'i2', name: 'Latte', quantity: 1, unitPriceCents: 1000, claimedBy: [selfId, 'p2'] },
      ],
      taxCents: 0,
      tipCents: 0,
      feesCents: 0,
      tipPercent: 0,
      paidById: 'p2',
      totalCents: 1000,
      settledParticipantIds: [],
      groupId: '',
      createdAtMs: 2,
      updatedAtMs: 2,
    },
    // Group-linked split MUST be ignored to avoid double counting with groupExpensesByGroupId
    {
      id: 'spl_group_linked',
      ownerUid: uid,
      title: 'Cabin Dinner',
      currency: 'C$',
      status: 'open',
      participants: [
        { id: selfId, name: 'Alan', colorIndex: 0, linkedMemberId: '' },
        { id: 'p2', name: 'Bob', colorIndex: 1, linkedMemberId: '' },
      ],
      items: [
        { id: 'i3', name: 'Steak', quantity: 1, unitPriceCents: 5000, claimedBy: [selfId, 'p2'] },
      ],
      taxCents: 0,
      tipCents: 0,
      feesCents: 0,
      tipPercent: 0,
      paidById: selfId,
      totalCents: 5000,
      settledParticipantIds: [],
      groupId: 'g1',
      createdAtMs: 3,
      updatedAtMs: 3,
    },
  ];

  const groups = [
    {
      id: 'g1',
      name: 'Ski Trip',
      category: 'Trip',
      currency: 'C$',
      ownerUid: uid,
      memberUids: [uid],
      members: [
        { id: 'm1', name: 'Alan', uid, colorIndex: 0 },
        { id: 'm2', name: 'Bob', uid: '', colorIndex: 1 },
      ],
      inviteCode: 'SKI123',
      createdAtMs: 1,
      updatedAtMs: 1,
    },
    {
      id: 'g2',
      name: 'Apt 4B',
      category: 'Home',
      currency: 'C$',
      ownerUid: uid,
      memberUids: [uid],
      members: [
        { id: 'm1', name: 'Alan', uid, colorIndex: 0 },
        { id: 'm2', name: 'Devon', uid: '', colorIndex: 2 },
      ],
      inviteCode: 'APT4B1',
      createdAtMs: 1,
      updatedAtMs: 1,
    },
  ];

  const groupExpensesByGroupId = {
    g1: [
      {
        id: 'e1',
        groupId: 'g1',
        description: 'Lift passes',
        amountCents: 4000,
        paidByMemberId: 'm1',
        isSettlement: false,
        splitMode: 'equal',
        shares: { m1: 2000, m2: 2000 },
        createdByUid: uid,
        linkedSplitId: 'spl_group_linked',
        createdAtMs: 1,
      },
    ],
    g2: [
      {
        id: 'e2',
        groupId: 'g2',
        description: 'Utilities',
        amountCents: 2000,
        paidByMemberId: 'm2',
        isSettlement: false,
        splitMode: 'equal',
        shares: { m1: 1000, m2: 1000 },
        createdByUid: 'u2',
        linkedSplitId: '',
        createdAtMs: 2,
      },
    ],
  };

  // Owed: Cara (1000) + Ski Trip (2000) = 3000
  // Owe: Bob on Coffee (500) + Apt 4B (1000) = 1500
  // Net: +1500, Total: 4500, owedPercent: 67%, owePercent: 33%
  const summary = computeHomeNetBalanceSummary({
    uid,
    splits,
    groups,
    groupExpensesByGroupId,
  });

  assert.equal(summary.owedToYouCents, 3000);
  assert.equal(summary.youOweCents, 1500);
  assert.equal(summary.netCents, 1500);
  assert.equal(summary.owedPercent, 67);
  assert.equal(summary.owePercent, 33);
  assert.deepEqual(
    summary.owedItems.map((i) => ({ label: i.label, amountCents: i.amountCents, kind: i.kind })),
    [
      { label: 'Ski Trip', amountCents: 2000, kind: 'group' },
      { label: 'Cara', amountCents: 1000, kind: 'split' },
    ],
  );
  assert.deepEqual(
    summary.oweItems.map((i) => ({ label: i.label, amountCents: i.amountCents, kind: i.kind })),
    [
      { label: 'Apt 4B', amountCents: 1000, kind: 'group' },
      { label: 'Bob', amountCents: 500, kind: 'split' },
    ],
  );
});

test('computeHomeNetBalanceSummary handles balanced and all-settled states', () => {
  const uid = 'u1';
  const settled = computeHomeNetBalanceSummary({ uid, splits: [], groups: [] });
  assert.equal(settled.owedToYouCents, 0);
  assert.equal(settled.youOweCents, 0);
  assert.equal(settled.netCents, 0);
  assert.equal(settled.owedPercent, 100);
  assert.equal(settled.owePercent, 0);

  const balanced = computeHomeNetBalanceSummary({
    uid,
    splits: [
      {
        id: 'spl_1',
        ownerUid: uid,
        title: 'Brunch',
        currency: 'C$',
        status: 'open',
        participants: [
          { id: 'me', name: 'Alan', colorIndex: 0, linkedMemberId: '' },
          { id: 'p2', name: 'Maya', colorIndex: 1, linkedMemberId: '' },
        ],
        items: [
          { id: 'i1', name: 'Food', quantity: 1, unitPriceCents: 2000, claimedBy: ['me', 'p2'] },
        ],
        taxCents: 0,
        tipCents: 0,
        feesCents: 0,
        tipPercent: 0,
        paidById: 'me',
        totalCents: 2000,
        groupId: '',
        createdAtMs: 1,
        updatedAtMs: 1,
      },
    ],
    groups: [
      {
        id: 'g1',
        name: 'Roommates',
        category: 'Home',
        currency: 'C$',
        ownerUid: uid,
        memberUids: [uid],
        members: [
          { id: 'm1', name: 'Alan', uid, colorIndex: 0 },
          { id: 'm2', name: 'Jordan', uid: '', colorIndex: 1 },
        ],
        inviteCode: 'RM1234',
        createdAtMs: 1,
        updatedAtMs: 1,
      },
    ],
    groupExpensesByGroupId: {
      g1: [
        {
          id: 'e1',
          groupId: 'g1',
          description: 'Internet',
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
  });

  assert.equal(balanced.owedToYouCents, 1000);
  assert.equal(balanced.youOweCents, 1000);
  assert.equal(balanced.netCents, 0);
  assert.equal(balanced.owedPercent, 50);
  assert.equal(balanced.owePercent, 50);
});

