import type {
  CurrencySymbol,
  ExpenseGroup,
  GroupExpense,
  GroupMember,
  MemberBalance,
  PersonSplitBreakdown,
  ReceiptItem,
  ReceiptSplit,
  SettlementTransfer,
  SplitCalculationResult,
  SplitParticipant,
} from '../types/chopsteaks';

export function generateId(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-4);
  return `${prefix}_${rand}`;
}

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateInviteCode(length = 7): string {
  let code = '';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
    for (let i = 0; i < length; i++) {
      code += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
    }
  } else {
    for (let i = 0; i < length; i++) {
      code += INVITE_ALPHABET[Math.floor(Math.random() * INVITE_ALPHABET.length)];
    }
  }
  return code;
}

export function hashToColorIndex(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % 8;
}

export function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return '?';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export function getFirstName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'there';
  return trimmed.split(/\s+/)[0] || trimmed;
}

export function formatCents(cents: number, currency: CurrencySymbol | string = '$'): string {
  const safeCents = Math.round(Number.isFinite(cents) ? cents : 0);
  const sign = safeCents < 0 ? '-' : '';
  const abs = Math.abs(safeCents);
  if (currency === '¥') {
    const whole = Math.round(abs / 100);
    return `${sign}${currency}${whole.toLocaleString('en-US')}`;
  }
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${sign}${currency}${dollars.toLocaleString('en-US')}.${String(rem).padStart(2, '0')}`;
}

export function parseCurrencyToCents(raw: string): number {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) return 0;
  const parts = cleaned.split('.');
  const normalized =
    parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.min(100_000_000, Math.round(parsed * 100));
}

export function centsToInputString(cents: number): string {
  const safe = Math.max(0, Math.round(cents));
  if (safe === 0) return '';
  return (safe / 100).toFixed(2);
}

export function normalizeTipPercent(
  value: number,
  options?: { allowManual?: boolean },
): number {
  if (!Number.isFinite(value)) return options?.allowManual ? -1 : 18;
  if (options?.allowManual && value < 0) return -1;
  const clamped = Math.max(0, Math.min(100, value));
  return Math.round(clamped * 100) / 100;
}

export function parseTipPercentInput(raw: string): {
  status: 'empty' | 'valid' | 'invalid';
  value: number | null;
} {
  const trimmed = raw.trim();
  if (trimmed === '') return { status: 'empty', value: null };
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmed)) {
    return { status: 'invalid', value: null };
  }
  const num = Number.parseFloat(trimmed);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    return { status: 'invalid', value: null };
  }
  return { status: 'valid', value: Math.round(num * 100) / 100 };
}

export function formatTipPercent(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/**
 * Allocates an integer `totalCents` across `weights` using the largest-remainder method
 * (Hamilton method) so the sum of returned integers ALWAYS equals `totalCents` with zero penny drift.
 */
export function allocateByWeights(totalCents: number, weights: number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  const safeTotal = Math.round(totalCents);
  if (safeTotal === 0) return new Array<number>(n).fill(0);

  const sanitizedWeights = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 0));
  const weightSum = sanitizedWeights.reduce((acc, w) => acc + w, 0);

  if (weightSum <= 0) {
    return splitEvenly(safeTotal, n);
  }

  const sign = safeTotal < 0 ? -1 : 1;
  const absTotal = Math.abs(safeTotal);

  const exactShares = sanitizedWeights.map((w) => (absTotal * w) / weightSum);
  const floors = exactShares.map((val) => Math.floor(val));
  const remainder = absTotal - floors.reduce((acc, v) => acc + v, 0);

  const ranked = exactShares
    .map((val, idx) => ({ idx, frac: val - floors[idx], weight: sanitizedWeights[idx] }))
    .sort((a, b) => {
      if (Math.abs(b.frac - a.frac) > 1e-12) return b.frac - a.frac;
      if (b.weight !== a.weight) return b.weight - a.weight;
      return a.idx - b.idx;
    });

  for (let i = 0; i < remainder; i++) {
    floors[ranked[i % n].idx] += 1;
  }

  return floors.map((v) => v * sign);
}

export function splitEvenly(totalCents: number, count: number): number[] {
  if (count <= 0) return [];
  const sign = totalCents < 0 ? -1 : 1;
  const absTotal = Math.abs(Math.round(totalCents));
  const base = Math.floor(absTotal / count);
  const rem = absTotal % count;
  return Array.from({ length: count }, (_, idx) => (base + (idx < rem ? 1 : 0)) * sign);
}

export function computeSplitBreakdown(params: {
  participants: SplitParticipant[];
  items: ReceiptItem[];
  taxCents: number;
  tipCents: number;
  feesCents?: number;
  paidById: string;
}): SplitCalculationResult {
  const { participants, items, taxCents, tipCents, feesCents = 0, paidById } = params;
  const safeTax = Math.max(0, Math.round(taxCents));
  const safeTip = Math.max(0, Math.round(tipCents));
  const safeFees = Math.max(0, Math.round(feesCents));

  const participantIndex = new Map<string, number>();
  participants.forEach((p, idx) => participantIndex.set(p.id, idx));

  const itemTotalsByPerson = new Array<number>(participants.length).fill(0);
  const itemCountsByPerson = new Array<number>(participants.length).fill(0);

  let itemsSubtotalCents = 0;
  let assignedSubtotalCents = 0;
  let unassignedCount = 0;
  let unassignedCents = 0;

  for (const item of items) {
    const lineCents = Math.max(0, Math.round(item.unitPriceCents * Math.max(1, item.quantity)));
    itemsSubtotalCents += lineCents;

    const validClaimers = item.claimedBy.filter((pid) => participantIndex.has(pid));
    if (validClaimers.length === 0) {
      unassignedCount += 1;
      unassignedCents += lineCents;
      continue;
    }

    assignedSubtotalCents += lineCents;
    const shares = splitEvenly(lineCents, validClaimers.length);
    validClaimers.forEach((pid, idx) => {
      const pIdx = participantIndex.get(pid)!;
      itemTotalsByPerson[pIdx] += shares[idx];
      itemCountsByPerson[pIdx] += 1;
    });
  }

  // Distribute tax, tip, and fees proportionally based on each person's item subtotal
  // If nobody has claimed any items yet, distribute evenly across participants so totals stay exact
  const hasAssignedSubtotals = itemTotalsByPerson.some((v) => v > 0);
  const weights = hasAssignedSubtotals
    ? itemTotalsByPerson
    : participants.map(() => 1);

  const taxAllocations =
    participants.length > 0 ? allocateByWeights(safeTax, weights) : [];
  const tipAllocations =
    participants.length > 0 ? allocateByWeights(safeTip, weights) : [];
  const feeAllocations =
    participants.length > 0 ? allocateByWeights(safeFees, weights) : [];

  const perPerson: PersonSplitBreakdown[] = participants.map((participant, idx) => {
    const itemsSub = itemTotalsByPerson[idx] ?? 0;
    const personTax = taxAllocations[idx] ?? 0;
    const personTip = tipAllocations[idx] ?? 0;
    const personFees = feeAllocations[idx] ?? 0;
    return {
      participant,
      itemCount: itemCountsByPerson[idx] ?? 0,
      itemsSubtotalCents: itemsSub,
      taxCents: personTax,
      tipCents: personTip,
      feesCents: personFees,
      totalCents: itemsSub + personTax + personTip + personFees,
      isPayer: participant.id === paidById,
    };
  });

  const grandTotalCents = itemsSubtotalCents + safeTax + safeTip + safeFees;

  return {
    itemsSubtotalCents,
    assignedSubtotalCents,
    unassignedCount,
    unassignedCents,
    taxCents: safeTax,
    tipCents: safeTip,
    feesCents: safeFees,
    grandTotalCents,
    perPerson,
  };
}

export function computeGroupBalances(
  members: GroupMember[],
  expenses: GroupExpense[],
): { totalSpendCents: number; balances: MemberBalance[] } {
  const netMap = new Map<string, number>();
  members.forEach((m) => netMap.set(m.id, 0));

  let totalSpendCents = 0;

  for (const exp of expenses) {
    if (!exp.isSettlement) {
      totalSpendCents += exp.amountCents;
    }
    if (netMap.has(exp.paidByMemberId)) {
      netMap.set(exp.paidByMemberId, (netMap.get(exp.paidByMemberId) ?? 0) + exp.amountCents);
    }
    for (const [memberId, shareCents] of Object.entries(exp.shares || {})) {
      if (netMap.has(memberId)) {
        netMap.set(memberId, (netMap.get(memberId) ?? 0) - Math.round(shareCents));
      }
    }
  }

  const balances: MemberBalance[] = members.map((member) => ({
    member,
    netCents: netMap.get(member.id) ?? 0,
  }));

  return { totalSpendCents, balances };
}

export function computeGroupExpenseStatuses(
  members: ReadonlyArray<Pick<GroupMember, 'id'>>,
  expenses: ReadonlyArray<GroupExpense>,
): Map<string, 'open' | 'settled'> {
  const netMap = new Map<string, number>();
  members.forEach((m) => netMap.set(m.id, 0));

  const sorted = [...expenses].sort((a, b) => {
    if (a.createdAtMs !== b.createdAtMs) return a.createdAtMs - b.createdAtMs;
    const settlementDiff = Number(a.isSettlement) - Number(b.isSettlement);
    if (settlementDiff !== 0) return settlementDiff;
    return a.id.localeCompare(b.id);
  });

  const statuses = new Map<string, 'open' | 'settled'>();
  const pending: Array<{ id: string; involvedIds: string[] }> = [];

  for (const exp of sorted) {
    if (netMap.has(exp.paidByMemberId)) {
      netMap.set(exp.paidByMemberId, (netMap.get(exp.paidByMemberId) ?? 0) + exp.amountCents);
    }
    for (const [memberId, shareCents] of Object.entries(exp.shares || {})) {
      if (netMap.has(memberId)) {
        netMap.set(memberId, (netMap.get(memberId) ?? 0) - Math.round(shareCents));
      }
    }

    if (!exp.isSettlement) {
      const involvedSet = new Set<string>();
      if (netMap.has(exp.paidByMemberId)) {
        involvedSet.add(exp.paidByMemberId);
      }
      for (const [memberId, shareCents] of Object.entries(exp.shares || {})) {
        if (Math.round(shareCents) > 0 && netMap.has(memberId)) {
          involvedSet.add(memberId);
        }
      }
      pending.push({ id: exp.id, involvedIds: Array.from(involvedSet) });
      statuses.set(exp.id, 'open');
    }

    if (pending.length > 0) {
      let allZeroCached: boolean | null = null;
      const isAllZero = () => {
        if (allZeroCached === null) {
          allZeroCached = true;
          for (const bal of netMap.values()) {
            if (bal !== 0) {
              allZeroCached = false;
              break;
            }
          }
        }
        return allZeroCached;
      };

      for (let i = pending.length - 1; i >= 0; i--) {
        const item = pending[i];
        const settled =
          item.involvedIds.length > 0
            ? item.involvedIds.every((id) => (netMap.get(id) ?? 0) === 0)
            : isAllZero();
        if (settled) {
          statuses.set(item.id, 'settled');
          pending.splice(i, 1);
        }
      }
    }
  }

  return statuses;
}

export function computeLinkedSplitStatuses(
  splits: ReadonlyArray<Pick<ReceiptSplit, 'id' | 'groupId'>>,
  groups: ReadonlyArray<Pick<ExpenseGroup, 'id' | 'members'>>,
  groupExpensesByGroupId: Readonly<Record<string, ReadonlyArray<GroupExpense>>>,
): Record<string, 'open' | 'settled'> {
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const splitsByGroupId = new Map<string, Array<Pick<ReceiptSplit, 'id' | 'groupId'>>>();

  for (const split of splits) {
    const gid = split.groupId?.trim();
    if (!gid) continue;
    let bucket = splitsByGroupId.get(gid);
    if (!bucket) {
      bucket = [];
      splitsByGroupId.set(gid, bucket);
    }
    bucket.push(split);
  }

  const result: Record<string, 'open' | 'settled'> = {};
  for (const [groupId, groupSplits] of splitsByGroupId.entries()) {
    const group = groupById.get(groupId);
    const expenses = groupExpensesByGroupId[groupId];
    if (!group || !expenses) continue;

    const statusByExpenseId = computeGroupExpenseStatuses(group.members, expenses);
    const expenseByLinkedSplitId = new Map<string, GroupExpense>();
    for (const exp of expenses) {
      if (!exp.isSettlement && exp.linkedSplitId) {
        expenseByLinkedSplitId.set(exp.linkedSplitId, exp);
      }
    }

    for (const split of groupSplits) {
      const matched = expenseByLinkedSplitId.get(split.id);
      if (matched) {
        result[split.id] = statusByExpenseId.get(matched.id) ?? 'open';
      }
    }
  }

  return result;
}

/**
 * Greedy minimum-transfer debt simplification:
 * Repeatedly settles the largest debtor against the largest creditor to produce
 * the fewest possible payments while keeping totals exact to the cent.
 */
export function simplifyDebts(balances: MemberBalance[]): SettlementTransfer[] {
  const debtors = balances
    .filter((b) => b.netCents < 0)
    .map((b) => ({ member: b.member, amount: -b.netCents }));

  const creditors = balances
    .filter((b) => b.netCents > 0)
    .map((b) => ({ member: b.member, amount: b.netCents }));

  const transfers: SettlementTransfer[] = [];

  while (debtors.length > 0 && creditors.length > 0) {
    debtors.sort((a, b) => b.amount - a.amount);
    creditors.sort((a, b) => b.amount - a.amount);

    const debtor = debtors[0];
    const creditor = creditors[0];
    const transferAmount = Math.min(debtor.amount, creditor.amount);

    if (transferAmount > 0) {
      transfers.push({
        from: debtor.member,
        to: creditor.member,
        amountCents: transferAmount,
      });
    }

    debtor.amount -= transferAmount;
    creditor.amount -= transferAmount;

    if (debtor.amount <= 0) debtors.shift();
    if (creditor.amount <= 0) creditors.shift();
  }

  return transfers;
}

export function formatRelativeTime(timestampMs: number): string {
  if (!timestampMs) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return 'Yesterday';
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(timestampMs).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

const E_TRANSFER_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeETransferEmail(raw: string): string {
  return raw.trim().toLowerCase().slice(0, 254);
}

export function isValidETransferEmail(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed === '') return true;
  return trimmed.length <= 254 && E_TRANSFER_EMAIL_REGEX.test(trimmed);
}

export function formatSplitShareText(
  split: Pick<ReceiptSplit, 'title' | 'currency' | 'paidById'>,
  calc: SplitCalculationResult,
  options?: { payerETransferEmail?: string },
): string {
  const payer = calc.perPerson.find((p) => p.isPayer)?.participant.name;
  const payerEmail = options?.payerETransferEmail?.trim() || '';
  const lines: string[] = [
    `${split.title || 'Receipt Split'} — Total: ${formatCents(calc.grandTotalCents, split.currency)}`,
  ];
  if (payer) {
    lines.push(`Paid by: ${payer}`);
    if (payerEmail) {
      lines.push(`Interac e-Transfer: ${payerEmail}`);
    }
  }
  lines.push('');
  for (const row of calc.perPerson) {
    const tag = row.isPayer ? ' (Paid)' : '';
    const feesPart =
      calc.feesCents > 0 ? `, fees ${formatCents(row.feesCents, split.currency)}` : '';
    lines.push(
      `${row.participant.name}${tag}: ${formatCents(row.totalCents, split.currency)} (${row.itemCount} item${row.itemCount === 1 ? '' : 's'}, tax ${formatCents(row.taxCents, split.currency)}, tip ${formatCents(row.tipCents, split.currency)}${feesPart})`,
    );
  }
  lines.push('');
  lines.push('Split with ChopSteaks');
  return lines.join('\n');
}

export function formatGroupSettleUpText(
  group: ExpenseGroup,
  totalSpendCents: number,
  transfers: SettlementTransfer[],
  options?: { includeETransferEmails?: boolean },
): string {
  const includeETransferEmails = options?.includeETransferEmails ?? true;
  const lines: string[] = [
    `${group.name} (${group.category}) — Total Spend: ${formatCents(totalSpendCents, group.currency)}`,
    `Invite Code: ${group.inviteCode}`,
    '',
  ];
  if (transfers.length === 0) {
    lines.push('Everyone is settled up!');
  } else {
    lines.push('Settle-Up Plan:');
    for (const t of transfers) {
      const recipientEmail = t.to.eTransferEmail?.trim() || '';
      const emailSuffix =
        includeETransferEmails && recipientEmail ? ` (e-Transfer: ${recipientEmail})` : '';
      lines.push(
        `• ${t.from.name} → ${t.to.name}: ${formatCents(t.amountCents, group.currency)}${emailSuffix}`,
      );
    }
  }
  lines.push('');
  lines.push('Tracked with ChopSteaks');
  return lines.join('\n');
}

export function computeExactAllocation(
  members: Pick<GroupMember, 'id'>[],
  exactInputs: Record<string, string>,
  totalExpCents: number,
): { map: Record<string, number>; sum: number; remaining: number } {
  const map: Record<string, number> = {};
  let sum = 0;
  members.forEach((m) => {
    const c = parseCurrencyToCents(exactInputs[m.id] || '');
    map[m.id] = c;
    sum += c;
  });
  return { map, sum, remaining: totalExpCents - sum };
}

export function computePercentAllocation(
  members: Pick<GroupMember, 'id'>[],
  percentInputs: Record<string, string>,
  totalExpCents: number,
): { map: Record<string, number>; pctSum: number; remainingPct: number } {
  const weights: number[] = [];
  let pctSum = 0;
  members.forEach((m) => {
    const val = Number.parseFloat(percentInputs[m.id] || '0');
    const safe = Number.isFinite(val) && val > 0 ? val : 0;
    weights.push(safe);
    pctSum += safe;
  });
  const centsList =
    totalExpCents > 0 && pctSum > 0
      ? allocateByWeights(totalExpCents, weights)
      : members.map(() => 0);
  const map: Record<string, number> = {};
  members.forEach((m, idx) => {
    map[m.id] = centsList[idx] ?? 0;
  });
  return { map, pctSum, remainingPct: Math.round((100 - pctSum) * 100) / 100 };
}

export function buildItemizedGroupShares(params: {
  calc: SplitCalculationResult;
  participants: SplitParticipant[];
  paidById: string;
  groupMembers: Pick<GroupMember, 'id' | 'uid'>[];
  currentUid: string;
}): { payerMemberId: string | undefined; shares: Record<string, number> } {
  const { calc, participants, paidById, groupMembers, currentUid } = params;
  const shares: Record<string, number> = {};
  let allocatedSum = 0;

  for (const row of calc.perPerson) {
    const memberId = row.participant.linkedMemberId || row.participant.id;
    if (row.totalCents > 0 && groupMembers.some((m) => m.id === memberId)) {
      shares[memberId] = (shares[memberId] || 0) + row.totalCents;
      allocatedSum += row.totalCents;
    }
  }

  // If unassigned items remain, assign remainder to payer so group expense balances to exact total
  const payerParticipant = participants.find((p) => p.id === paidById) || participants[0];
  const payerMemberId =
    payerParticipant?.linkedMemberId ||
    groupMembers.find((m) => m.uid === currentUid)?.id ||
    groupMembers[0]?.id;

  if (payerMemberId) {
    const diff = calc.grandTotalCents - allocatedSum;
    if (diff > 0) {
      shares[payerMemberId] = (shares[payerMemberId] || 0) + diff;
    }
  }

  return { payerMemberId, shares };
}

export function buildQuickGroupExpenseShares(params: {
  mode: 'equal' | 'exact' | 'percent';
  totalCents: number;
  currency: CurrencySymbol;
  members: Pick<GroupMember, 'id'>[];
  includedIds: string[];
  exactInputs: Record<string, string>;
  percentInputs: Record<string, string>;
}): { ok: true; shares: Record<string, number> } | { ok: false; error: string } {
  const { mode, totalCents, currency, members, includedIds, exactInputs, percentInputs } = params;
  if (totalCents <= 0) {
    return { ok: false, error: 'Enter a valid amount greater than 0.' };
  }

  if (mode === 'equal') {
    const validIds = new Set(members.map((m) => m.id));
    const validIncluded = includedIds.filter((id) => validIds.has(id));
    if (validIncluded.length === 0) {
      return { ok: false, error: 'Select at least one member to split this expense.' };
    }
    const splitCents = splitEvenly(totalCents, validIncluded.length);
    const shares: Record<string, number> = {};
    validIncluded.forEach((id, idx) => {
      shares[id] = splitCents[idx];
    });
    return { ok: true, shares };
  }

  if (mode === 'exact') {
    const { map, remaining } = computeExactAllocation(members, exactInputs, totalCents);
    if (remaining !== 0) {
      return {
        ok: false,
        error: `Exact shares must add up to ${formatCents(totalCents, currency)} (${formatCents(
          Math.abs(remaining),
          currency,
        )} ${remaining > 0 ? 'remaining' : 'over'}).`,
      };
    }
    return { ok: true, shares: map };
  }

  const { map, pctSum } = computePercentAllocation(members, percentInputs, totalCents);
  if (Math.abs(pctSum - 100) > 0.05) {
    return {
      ok: false,
      error: `Percentages must total 100% (currently ${pctSum.toFixed(1)}%).`,
    };
  }
  return { ok: true, shares: map };
}

export function resolveGroupMemberPayerId(params: {
  paidById: string;
  participants: Pick<SplitParticipant, 'id' | 'linkedMemberId'>[];
  groupMembers: Pick<GroupMember, 'id' | 'uid'>[];
  currentUid: string;
}): string {
  const { paidById, participants, groupMembers, currentUid } = params;
  if (groupMembers.some((m) => m.id === paidById)) {
    return paidById;
  }
  const participant = participants.find((p) => p.id === paidById);
  if (participant?.linkedMemberId && groupMembers.some((m) => m.id === participant.linkedMemberId)) {
    return participant.linkedMemberId;
  }
  return groupMembers.find((m) => m.uid === currentUid)?.id || groupMembers[0]?.id || '';
}

export function deriveQuickExpenseEditState(
  expense: Pick<GroupExpense, 'amountCents' | 'splitMode' | 'shares'>,
  members: Pick<GroupMember, 'id'>[],
): {
  splitMode: 'equal' | 'exact' | 'percent';
  includedIds: string[];
  exactInputs: Record<string, string>;
  percentInputs: Record<string, string>;
} {
  const splitMode: 'equal' | 'exact' | 'percent' =
    expense.splitMode === 'equal' ||
    expense.splitMode === 'exact' ||
    expense.splitMode === 'percent'
      ? expense.splitMode
      : 'exact';

  const matchingIds = members
    .filter((m) => (expense.shares?.[m.id] ?? 0) > 0)
    .map((m) => m.id);
  const includedIds =
    matchingIds.length > 0 ? matchingIds : members.map((m) => m.id);

  const exactInputs: Record<string, string> = {};
  for (const m of members) {
    const share = expense.shares?.[m.id] ?? 0;
    exactInputs[m.id] = share > 0 ? centsToInputString(share) : '';
  }

  const percentInputs: Record<string, string> = {};
  if (expense.amountCents > 0 && matchingIds.length > 0) {
    let largestId = matchingIds[0];
    let largestShare = -1;
    let sumTenths = 0;

    for (const m of members) {
      const share = expense.shares?.[m.id] ?? 0;
      if (share > 0) {
        const tenths = Math.round((share / expense.amountCents) * 1000);
        percentInputs[m.id] = (tenths / 10).toFixed(1);
        sumTenths += tenths;
        if (share > largestShare) {
          largestShare = share;
          largestId = m.id;
        }
      } else {
        percentInputs[m.id] = '0';
      }
    }

    const diffTenths = 1000 - sumTenths;
    if (diffTenths !== 0) {
      const adjustedTenths =
        Math.round(Number(percentInputs[largestId]) * 10) + diffTenths;
      percentInputs[largestId] = (adjustedTenths / 10).toFixed(1);
    }
  } else {
    const evenPct = members.length > 0 ? (100 / members.length).toFixed(1) : '0';
    for (const m of members) {
      percentInputs[m.id] = evenPct;
    }
  }

  return { splitMode, includedIds, exactInputs, percentInputs };
}

export function isCurrentUserParticipant(
  participant: Pick<SplitParticipant, 'id' | 'linkedMemberId'>,
  uid: string,
  groupMembers?: ReadonlyArray<Pick<GroupMember, 'id' | 'uid'>>,
): boolean {
  if (!uid) return false;
  const selfId = `u_${uid.slice(0, 14)}`;
  if (participant.id === selfId || participant.id === 'me') {
    return true;
  }
  if (groupMembers && groupMembers.length > 0) {
    const me = groupMembers.find((m) => m.uid === uid);
    if (me && (participant.id === me.id || participant.linkedMemberId === me.id)) {
      return true;
    }
  }
  return false;
}

export function sanitizeSettledParticipantIds(
  settledIds: ReadonlyArray<string> | undefined,
  participants: ReadonlyArray<Pick<SplitParticipant, 'id'>>,
  paidById: string,
): string[] {
  if (!Array.isArray(settledIds) || settledIds.length === 0) return [];
  const validParticipantIds = new Set(participants.map((p) => p.id));
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of settledIds) {
    if (typeof id !== 'string') continue;
    if (!id || id === paidById || !validParticipantIds.has(id) || seen.has(id)) {
      continue;
    }
    seen.add(id);
    result.push(id);
    if (result.length >= 20) break;
  }
  return result;
}

export function computeSplitSettlementSummary(params: {
  participants: ReadonlyArray<Pick<SplitParticipant, 'id'>>;
  paidById: string;
  status: 'open' | 'settled';
  settledParticipantIds?: ReadonlyArray<string>;
  calc: Pick<SplitCalculationResult, 'perPerson'>;
}): {
  owingIds: string[];
  settledIds: string[];
  settledSet: Set<string>;
  owingCount: number;
  settledCount: number;
  settledCents: number;
  remainingCents: number;
  allSettled: boolean;
} {
  const { participants, paidById, status, settledParticipantIds, calc } = params;
  const owingRows = calc.perPerson.filter((r) => !r.isPayer && r.totalCents > 0);
  const owingIds = owingRows.map((r) => r.participant.id);
  const owingSet = new Set(owingIds);

  const sanitized = sanitizeSettledParticipantIds(settledParticipantIds, participants, paidById);
  const settledIds = sanitized.filter((id) => owingSet.has(id));
  const settledSet = new Set(settledIds);

  let settledCents = 0;
  let remainingCents = 0;
  for (const row of owingRows) {
    if (settledSet.has(row.participant.id)) {
      settledCents += row.totalCents;
    } else {
      remainingCents += row.totalCents;
    }
  }

  const owingCount = owingIds.length;
  const settledCount = settledIds.length;
  const allSettled = owingCount > 0 ? settledCount === owingCount : status === 'settled';

  return {
    owingIds,
    settledIds,
    settledSet,
    owingCount,
    settledCount,
    settledCents,
    remainingCents,
    allSettled,
  };
}

export function toggleParticipantSettlement(params: {
  participantId: string;
  currentSettledIds: ReadonlyArray<string>;
  owingIds: ReadonlyArray<string>;
  paidById: string;
}): { settledParticipantIds: string[]; status: 'open' | 'settled' } {
  const { participantId, currentSettledIds, owingIds, paidById } = params;
  const owingSet = new Set(owingIds);
  const normalizedCurrent: string[] = [];
  const nextSet = new Set<string>();
  for (const id of currentSettledIds) {
    if (id !== paidById && owingSet.has(id) && !nextSet.has(id)) {
      nextSet.add(id);
      normalizedCurrent.push(id);
    }
  }

  if (participantId === paidById || !owingSet.has(participantId)) {
    const status =
      owingIds.length > 0 && owingIds.every((id) => nextSet.has(id)) ? 'settled' : 'open';
    return { settledParticipantIds: normalizedCurrent, status };
  }

  let nextList: string[];
  if (nextSet.has(participantId)) {
    nextSet.delete(participantId);
    nextList = normalizedCurrent.filter((id) => id !== participantId);
  } else {
    nextSet.add(participantId);
    nextList = [...normalizedCurrent, participantId];
  }

  const status =
    owingIds.length > 0 && owingIds.every((id) => nextSet.has(id)) ? 'settled' : 'open';
  return { settledParticipantIds: nextList, status };
}

export interface HomeBalanceItem {
  id: string;
  label: string;
  sublabel?: string;
  amountCents: number;
  kind: 'split' | 'group';
  splitId?: string;
  groupId?: string;
}

export interface HomeNetBalanceSummary {
  owedToYouCents: number;
  youOweCents: number;
  netCents: number;
  owedPercent: number;
  owePercent: number;
  owedItems: HomeBalanceItem[];
  oweItems: HomeBalanceItem[];
}

/**
 * Computes the signed net balance summary for the Home hero card across
 * standalone open quick splits and active groups (avoiding double-counting
 * group-linked receipt splits).
 */
export function computeHomeNetBalanceSummary(params: {
  uid: string;
  splits: ReadonlyArray<ReceiptSplit>;
  groups: ReadonlyArray<ExpenseGroup>;
  groupExpensesByGroupId?: Readonly<Record<string, ReadonlyArray<GroupExpense>>>;
}): HomeNetBalanceSummary {
  const { uid, splits, groups, groupExpensesByGroupId } = params;
  let owedToYouCents = 0;
  let youOweCents = 0;
  const owedItems: HomeBalanceItem[] = [];
  const oweItems: HomeBalanceItem[] = [];

  for (const split of splits) {
    if (split.groupId?.trim() || split.status !== 'open') continue;

    const calc = computeSplitBreakdown({
      participants: split.participants,
      items: split.items,
      taxCents: split.taxCents,
      tipCents: split.tipCents,
      feesCents: split.feesCents ?? 0,
      paidById: split.paidById,
    });
    const summary = computeSplitSettlementSummary({
      participants: split.participants,
      paidById: split.paidById,
      status: split.status,
      settledParticipantIds: split.settledParticipantIds,
      calc,
    });
    const meParticipant = split.participants.find((p) =>
      isCurrentUserParticipant(p, uid),
    );

    if (!meParticipant || split.paidById === meParticipant.id) {
      for (const row of calc.perPerson) {
        if (
          !row.isPayer &&
          row.totalCents > 0 &&
          !summary.settledSet.has(row.participant.id)
        ) {
          owedToYouCents += row.totalCents;
          owedItems.push({
            id: `${split.id}:${row.participant.id}`,
            label: row.participant.name,
            sublabel: split.title,
            amountCents: row.totalCents,
            kind: 'split',
            splitId: split.id,
          });
        }
      }
    } else {
      const meRow = calc.perPerson.find(
        (r) => r.participant.id === meParticipant.id,
      );
      if (
        meRow &&
        meRow.totalCents > 0 &&
        !summary.settledSet.has(meParticipant.id)
      ) {
        const payerName =
          split.participants.find((p) => p.id === split.paidById)?.name || 'Payer';
        youOweCents += meRow.totalCents;
        oweItems.push({
          id: `${split.id}:${meParticipant.id}`,
          label: payerName,
          sublabel: split.title,
          amountCents: meRow.totalCents,
          kind: 'split',
          splitId: split.id,
        });
      }
    }
  }

  for (const group of groups) {
    const expenses = groupExpensesByGroupId?.[group.id] || [];
    const myMember = group.members.find((m) => m.uid === uid);
    if (!myMember) continue;

    const { balances } = computeGroupBalances(
      group.members,
      expenses as GroupExpense[],
    );
    const myNet = balances.find((b) => b.member.id === myMember.id)?.netCents ?? 0;

    if (myNet > 0) {
      owedToYouCents += myNet;
      owedItems.push({
        id: `group:${group.id}`,
        label: group.name,
        amountCents: myNet,
        kind: 'group',
        groupId: group.id,
      });
    } else if (myNet < 0) {
      const absAmount = Math.abs(myNet);
      youOweCents += absAmount;
      oweItems.push({
        id: `group:${group.id}`,
        label: group.name,
        amountCents: absAmount,
        kind: 'group',
        groupId: group.id,
      });
    }
  }

  owedItems.sort((a, b) => b.amountCents - a.amountCents);
  oweItems.sort((a, b) => b.amountCents - a.amountCents);

  const netCents = owedToYouCents - youOweCents;
  const total = owedToYouCents + youOweCents;
  const owedPercent = total === 0 ? 100 : Math.round((owedToYouCents / total) * 100);
  const owePercent = total === 0 ? 0 : 100 - owedPercent;

  return {
    owedToYouCents,
    youOweCents,
    netCents,
    owedPercent,
    owePercent,
    owedItems,
    oweItems,
  };
}

