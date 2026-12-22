import assert from 'node:assert/strict';
import test from 'node:test';

import {
  allocateByWeights,
  centsToInputString,
  computeGroupBalances,
  computeSplitBreakdown,
  formatCents,
  formatGroupSettleUpText,
  formatSplitShareText,
  generateInviteCode,
  getFirstName,
  getInitials,
  parseCurrencyToCents,
  simplifyDebts,
  splitEvenly,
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
