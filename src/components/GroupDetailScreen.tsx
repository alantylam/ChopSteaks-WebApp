import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  LogOut,
  PartyPopper,
  Receipt,
  Share2,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  ExpenseGroup,
  GroupExpense,
  SettlementTransfer,
  UserProfile,
} from '../types/chopsteaks';
import {
  allocateByWeights,
  computeGroupBalances,
  formatCents,
  formatGroupSettleUpText,
  formatRelativeTime,
  parseCurrencyToCents,
  simplifyDebts,
  splitEvenly,
} from '../lib/math';
import {
  addGroupExpense,
  addManualMemberToGroup,
  deleteGroup,
  deleteGroupExpense,
  leaveGroup,
  subscribeGroupExpenses,
} from '../lib/firestoreService';
import { AvatarBadge, AvatarStack, GroupCategoryBadge } from './AvatarBadge';

interface GroupDetailScreenProps {
  profile: UserProfile;
  group: ExpenseGroup;
  addExpenseOpen: boolean;
  onSetAddExpenseOpen: (open: boolean) => void;
  onBack: () => void;
  onScanForGroup: (groupId: string) => void;
  onToast: (message: string) => void;
}

type GroupTab = 'expenses' | 'balances' | 'settle';
type ModalSplitMode = 'equal' | 'exact' | 'percent';

export function GroupDetailScreen({
  profile,
  group,
  addExpenseOpen,
  onSetAddExpenseOpen,
  onBack,
  onScanForGroup,
  onToast,
}: GroupDetailScreenProps) {
  const [activeTab, setActiveTab] = useState<GroupTab>('expenses');
  const [expenses, setExpenses] = useState<GroupExpense[]>([]);
  const [loadingExpenses, setLoadingExpenses] = useState(true);
  const [copiedCode, setCopiedCode] = useState(false);

  // Add manual member inline modal
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [manualName, setManualName] = useState('');
  const [addingMember, setAddingMember] = useState(false);

  // Confirm dialogs (Leave / Delete)
  const [confirmAction, setConfirmAction] = useState<'leave' | 'delete' | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [settlingKey, setSettlingKey] = useState<string | null>(null);

  // Add Expense Modal state
  const myMember = useMemo(
    () => group.members.find((m) => m.uid === profile.uid) || group.members[0],
    [group.members, profile.uid],
  );

  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expPaidBy, setExpPaidBy] = useState(myMember?.id || '');
  const [expMode, setExpMode] = useState<ModalSplitMode>('equal');
  const [includedIds, setIncludedIds] = useState<string[]>(() =>
    group.members.map((m) => m.id),
  );
  const [exactInputs, setExactInputs] = useState<Record<string, string>>({});
  const [percentInputs, setPercentInputs] = useState<Record<string, string>>({});
  const [submittingExpense, setSubmittingExpense] = useState(false);
  const [expenseError, setExpenseError] = useState<string | null>(null);

  useEffect(() => {
    setLoadingExpenses(true);
    const unsub = subscribeGroupExpenses(group.id, (list) => {
      setExpenses(list);
      setLoadingExpenses(false);
    });
    return unsub;
  }, [group.id]);

  // Keep includedIds & paidBy synced when modal opens or members change
  useEffect(() => {
    if (addExpenseOpen) {
      setExpenseError(null);
      setExpPaidBy(myMember?.id || group.members[0]?.id || '');
      const allIds = group.members.map((m) => m.id);
      setIncludedIds(allIds);
      const evenPct = allIds.length > 0 ? (100 / allIds.length).toFixed(1) : '0';
      const initPct: Record<string, string> = {};
      allIds.forEach((id) => {
        initPct[id] = evenPct;
      });
      setPercentInputs(initPct);
      setExactInputs({});
    }
  }, [addExpenseOpen, group.members, myMember?.id]);

  const { totalSpendCents, balances } = useMemo(
    () => computeGroupBalances(group.members, expenses),
    [group.members, expenses],
  );

  const transfers = useMemo(() => simplifyDebts(balances), [balances]);

  const memberById = useMemo(() => {
    const map = new Map(group.members.map((m) => [m.id, m]));
    return map;
  }, [group.members]);

  const isOwner = group.ownerUid === profile.uid;
  const isLastSyncedMember = group.memberUids.length <= 1;

  // Copy & Share invite code
  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(group.inviteCode);
      setCopiedCode(true);
      onToast(`Invite code ${group.inviteCode} copied.`);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      onToast(`Invite code: ${group.inviteCode}`);
    }
  };

  const handleShareInvite = async () => {
    const text = `Join my "${group.name}" group on ChopSteaks! Invite code: ${group.inviteCode}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `Join ${group.name} on ChopSteaks`, text });
        return;
      }
    } catch {
      // Fall back to clipboard
    }
    try {
      await navigator.clipboard.writeText(text);
      onToast('Invite message copied to clipboard.');
    } catch {
      onToast(`Invite code: ${group.inviteCode}`);
    }
  };

  const handleShareSettleUp = async () => {
    const text = formatGroupSettleUpText(group, totalSpendCents, transfers);
    try {
      if (navigator.share) {
        await navigator.share({ title: `${group.name} Settle-Up Summary`, text });
        return;
      }
    } catch {
      // Fall back to clipboard
    }
    try {
      await navigator.clipboard.writeText(text);
      onToast('Settle-up summary copied to clipboard.');
    } catch {
      onToast('Could not copy settle-up summary.');
    }
  };

  // Add manual member
  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim()) return;
    setAddingMember(true);
    try {
      await addManualMemberToGroup(group, manualName.trim());
      setManualName('');
      setAddMemberOpen(false);
      onToast('Member added to group.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to add member.');
    } finally {
      setAddingMember(false);
    }
  };

  // Mark settlement transfer as settled
  const handleMarkSettled = async (transfer: SettlementTransfer) => {
    const key = `${transfer.from.id}_${transfer.to.id}_${transfer.amountCents}`;
    setSettlingKey(key);
    try {
      await addGroupExpense({
        groupId: group.id,
        description: `${transfer.from.name} settled up with ${transfer.to.name}`,
        amountCents: transfer.amountCents,
        paidByMemberId: transfer.from.id,
        isSettlement: true,
        splitMode: 'settlement',
        shares: { [transfer.to.id]: transfer.amountCents },
        createdByUid: profile.uid,
      });
      onToast(
        `Recorded ${formatCents(transfer.amountCents, group.currency)} settlement.`,
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to record settlement.');
    } finally {
      setSettlingKey(null);
    }
  };

  // Delete expense
  const handleDeleteExpense = async (expense: GroupExpense) => {
    try {
      await deleteGroupExpense(group.id, expense.id);
      onToast('Removed from group ledger.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to delete entry.');
    }
  };

  // Leave / Delete Group
  const handleConfirmLeaveOrDelete = async () => {
    if (!confirmAction) return;
    setActionBusy(true);
    try {
      if (confirmAction === 'delete') {
        await deleteGroup(group);
        onToast(`Deleted "${group.name}".`);
        onBack();
      } else {
        const result = await leaveGroup(group, profile.uid);
        onToast(
          result === 'deleted'
            ? `Deleted "${group.name}".`
            : `You left "${group.name}".`,
        );
        onBack();
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setActionBusy(false);
      setConfirmAction(null);
    }
  };

  // Live Add Expense calculations
  const totalExpCents = useMemo(() => parseCurrencyToCents(expAmount), [expAmount]);

  const equalSharePreview = useMemo(() => {
    const map: Record<string, number> = {};
    if (includedIds.length === 0 || totalExpCents <= 0) return map;
    const shares = splitEvenly(totalExpCents, includedIds.length);
    includedIds.forEach((id, idx) => {
      map[id] = shares[idx];
    });
    return map;
  }, [includedIds, totalExpCents]);

  const exactAllocation = useMemo(() => {
    const map: Record<string, number> = {};
    let sum = 0;
    group.members.forEach((m) => {
      const c = parseCurrencyToCents(exactInputs[m.id] || '');
      map[m.id] = c;
      sum += c;
    });
    return { map, sum, remaining: totalExpCents - sum };
  }, [group.members, exactInputs, totalExpCents]);

  const percentAllocation = useMemo(() => {
    const weights: number[] = [];
    let pctSum = 0;
    group.members.forEach((m) => {
      const val = Number.parseFloat(percentInputs[m.id] || '0');
      const safe = Number.isFinite(val) && val > 0 ? val : 0;
      weights.push(safe);
      pctSum += safe;
    });
    const centsList =
      totalExpCents > 0 && pctSum > 0
        ? allocateByWeights(totalExpCents, weights)
        : group.members.map(() => 0);
    const map: Record<string, number> = {};
    group.members.forEach((m, idx) => {
      map[m.id] = centsList[idx] ?? 0;
    });
    return { map, pctSum, remainingPct: Math.round((100 - pctSum) * 100) / 100 };
  }, [group.members, percentInputs, totalExpCents]);

  const handleSubmitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setExpenseError(null);

    if (!expDesc.trim()) {
      setExpenseError('Please enter an expense description.');
      return;
    }
    if (totalExpCents <= 0) {
      setExpenseError('Enter a valid amount greater than 0.');
      return;
    }

    let shares: Record<string, number> = {};
    if (expMode === 'equal') {
      if (includedIds.length === 0) {
        setExpenseError('Select at least one member to split this expense.');
        return;
      }
      shares = equalSharePreview;
    } else if (expMode === 'exact') {
      if (exactAllocation.remaining !== 0) {
        setExpenseError(
          `Exact shares must add up to ${formatCents(totalExpCents, group.currency)} (${formatCents(
            Math.abs(exactAllocation.remaining),
            group.currency,
          )} ${exactAllocation.remaining > 0 ? 'remaining' : 'over'}).`,
        );
        return;
      }
      shares = exactAllocation.map;
    } else {
      if (Math.abs(percentAllocation.pctSum - 100) > 0.05) {
        setExpenseError(
          `Percentages must total 100% (currently ${percentAllocation.pctSum.toFixed(1)}%).`,
        );
        return;
      }
      shares = percentAllocation.map;
    }

    setSubmittingExpense(true);
    try {
      await addGroupExpense({
        groupId: group.id,
        description: expDesc.trim(),
        amountCents: totalExpCents,
        paidByMemberId: expPaidBy || group.members[0]?.id || '',
        isSettlement: false,
        splitMode: expMode,
        shares,
        createdByUid: profile.uid,
      });
      setExpDesc('');
      setExpAmount('');
      setExpMode('equal');
      onSetAddExpenseOpen(false);
      onToast('Expense added to group.');
    } catch (err) {
      setExpenseError(err instanceof Error ? err.message : 'Unable to save expense.');
    } finally {
      setSubmittingExpense(false);
    }
  };

  return (
    <div className="space-y-5 pb-28 md:pb-14">
      {/* Top Nav & Actions */}
      <header className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-400 cursor-pointer min-h-[40px]"
        >
          <span className="w-9 h-9 rounded-full bg-white dark:bg-[#1C1C1E] border border-black/[0.08] dark:border-white/[0.10] inline-flex items-center justify-center">
            <ArrowLeft className="w-4 h-4" />
          </span>
          <span className="hidden sm:inline">Groups</span>
        </button>

        <div className="flex items-center gap-1.5 flex-wrap justify-end">
          <button
            type="button"
            onClick={() => setAddMemberOpen(true)}
            title="Add manual member"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-white dark:bg-[#1C1C1E] border border-black/[0.08] dark:border-white/[0.10] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer min-h-[38px]"
          >
            <UserPlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Add Member</span>
          </button>

          <button
            type="button"
            onClick={handleShareSettleUp}
            title="Share settle-up summary"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-white dark:bg-[#1C1C1E] border border-black/[0.08] dark:border-white/[0.10] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer min-h-[38px]"
          >
            <Share2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span className="hidden sm:inline">Summary</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmAction('leave')}
            title="Leave Group"
            className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-white dark:bg-[#1C1C1E] border border-black/[0.08] dark:border-white/[0.10] text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#E85D4A] hover:border-rose-200 cursor-pointer min-h-[38px]"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Leave</span>
          </button>

          {isOwner && (
            <button
              type="button"
              onClick={() => setConfirmAction('delete')}
              title="Delete Group"
              className="w-9 h-9 rounded-full bg-white dark:bg-[#1C1C1E] border border-black/[0.08] dark:border-white/[0.10] inline-flex items-center justify-center text-slate-500 hover:text-[#E85D4A] hover:border-rose-200 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Group Hero Card */}
      <section className="rounded-2xl bg-gradient-to-br from-emerald-100/95 via-[#E7F8F0] to-blue-50/80 dark:from-emerald-950/80 dark:via-[#122620] dark:to-[#131E29] border border-emerald-200/70 dark:border-emerald-800/50 shadow-[0_10px_28px_-14px_rgba(5,150,105,0.22)] p-5 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5 min-w-0">
            <GroupCategoryBadge category={group.category} size="lg" />
            <div className="min-w-0">
              <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white truncate">
                {group.name}
              </h1>
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5">
                {group.category} · {group.members.length} member
                {group.members.length === 1 ? '' : 's'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onScanForGroup(group.id)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full bg-[#0A8F5C] hover:bg-[#087A4E] dark:bg-[#30D158] dark:hover:bg-[#28BC4D] text-white dark:text-black text-xs font-semibold shadow-sm transition-colors cursor-pointer shrink-0 min-h-[40px]"
          >
            <Camera className="w-4 h-4" />
            <span>Scan Receipt</span>
          </button>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="block text-xs font-semibold text-emerald-900/70 dark:text-emerald-200/75">
              Total Group Spend
            </span>
            <span className="font-money text-3xl font-bold text-slate-900 dark:text-white">
              {formatCents(totalSpendCents, group.currency)}
            </span>
          </div>

          <AvatarStack people={group.members} maxVisible={6} size="sm" />
        </div>

        {/* Invite Code Bar */}
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-white/85 dark:bg-slate-900/60 border border-emerald-200/70 dark:border-emerald-800/60 px-3.5 py-2.5">
          <div className="min-w-0">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#6C6C70] dark:text-[#98989F]">
              Invite Code
            </span>
            <span className="font-money text-sm font-bold tracking-widest text-slate-900 dark:text-white">
              {group.inviteCode}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleCopyInvite}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer min-h-[34px]"
            >
              {copiedCode ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedCode ? 'Copied' : 'Copy'}
            </button>

            <button
              type="button"
              onClick={handleShareInvite}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600/10 hover:bg-emerald-600/20 text-xs font-semibold text-emerald-800 dark:text-emerald-300 transition-colors cursor-pointer min-h-[34px]"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share
            </button>
          </div>
        </div>
      </section>

      {/* Three Segmented Tabs */}
      <div className="relative p-1 rounded-xl bg-[#767680]/12 dark:bg-[#767680]/28">
        <div className="relative grid grid-cols-3">
          <span
            aria-hidden="true"
            className="ios-pill-slide pointer-events-none absolute top-0 bottom-0 left-0 w-1/3 rounded-lg bg-white dark:bg-[#636366] shadow-sm"
            style={{
              transform: `translate3d(${(['expenses', 'balances', 'settle'] as const).indexOf(activeTab) * 100}%, 0, 0)`,
            }}
          />
          {(
            [
              { id: 'expenses', label: `Expenses (${expenses.length})` },
              { id: 'balances', label: 'Balances' },
              { id: 'settle', label: `Settle Up (${transfers.length})` },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative z-10 py-2 px-2 rounded-lg text-xs sm:text-[13px] font-semibold transition-colors duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap truncate min-h-[38px] ${
                  active
                    ? 'text-black dark:text-white'
                    : 'text-[#6C6C70] dark:text-[#98989F] hover:text-black dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab 1: Expenses Feed */}
      {activeTab === 'expenses' && (
        <section className="space-y-2.5">
          {loadingExpenses ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-20 rounded-2xl bg-white/70 dark:bg-[#1C1C1E]/70 border border-black/[0.06] dark:border-white/[0.10] animate-pulse"
                />
              ))}
            </div>
          ) : expenses.length === 0 ? (
            <div className="bg-white dark:bg-[#1C1C1E] rounded-2xl border border-black/[0.08] dark:border-white/[0.10] p-8 text-center">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-100/80 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-3">
                <Receipt className="w-6 h-6" />
              </div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                No expenses recorded yet
              </h2>
              <p className="text-sm text-[#6C6C70] dark:text-[#98989F] mt-1">
                Tap Add Expense or Scan Receipt to start tracking group costs.
              </p>
            </div>
          ) : (
            expenses.map((exp, idx) => {
              const payer = memberById.get(exp.paidByMemberId);
              const splitCount = Object.keys(exp.shares || {}).length;
              return (
                <div
                  key={exp.id}
                  style={{ animationDelay: `${Math.min(idx, 6) * 35}ms` }}
                  className={`animate-list-item rounded-2xl border p-4 flex items-center justify-between gap-3 transition-colors ${
                    exp.isSettlement
                      ? 'bg-emerald-50/85 dark:bg-emerald-950/40 border-emerald-200/90 dark:border-emerald-800/70'
                      : 'bg-white dark:bg-[#1C1C1E] border-black/[0.08] dark:border-white/[0.10] shadow-[0_4px_16px_-10px_rgba(15,23,42,0.1)]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {exp.isSettlement ? (
                      <span className="w-10 h-10 rounded-2xl bg-emerald-100 dark:bg-emerald-900/70 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-5 h-5" />
                      </span>
                    ) : (
                      <AvatarBadge
                        name={payer?.name || '?'}
                        colorIndex={payer?.colorIndex ?? 0}
                        size="md"
                      />
                    )}

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white truncate">
                          {exp.description}
                        </h3>
                        {exp.isSettlement && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-200/80 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200 text-[10px] font-bold shrink-0">
                            Settlement
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#6C6C70] dark:text-[#98989F] mt-0.5 truncate">
                        {exp.isSettlement
                          ? `${formatRelativeTime(exp.createdAtMs)}`
                          : `Paid by ${payer?.name || 'Member'} · ${exp.splitMode} (${splitCount}) · ${formatRelativeTime(exp.createdAtMs)}`}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`font-money text-sm sm:text-base font-bold ${
                        exp.isSettlement
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {formatCents(exp.amountCents, group.currency)}
                    </span>
                    <button
                      type="button"
                      aria-label={`Delete ${exp.description}`}
                      onClick={() => handleDeleteExpense(exp)}
                      className="w-8 h-8 rounded-full inline-flex items-center justify-center text-slate-400 hover:text-[#E85D4A] hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </section>
      )}

      {/* Tab 2: Per-Member Net Balances */}
      {activeTab === 'balances' && (
        <section className="space-y-2.5">
          {balances.map(({ member, netCents }, idx) => {
            const isPositive = netCents > 0;
            const isNegative = netCents < 0;
            return (
              <div
                key={member.id}
                style={{ animationDelay: `${Math.min(idx, 6) * 35}ms` }}
                className="animate-list-item bg-white dark:bg-[#1C1C1E] rounded-2xl border border-black/[0.08] dark:border-white/[0.10] shadow-[0_4px_16px_-10px_rgba(15,23,42,0.1)] p-4 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <AvatarBadge
                    name={member.name}
                    colorIndex={member.colorIndex}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-display text-sm font-bold text-slate-900 dark:text-white truncate">
                        {member.name}
                      </span>
                      {member.uid === profile.uid && (
                        <span className="text-[11px] font-medium text-slate-400">
                          (You)
                        </span>
                      )}
                    </div>
                    <p
                      className={`text-xs font-medium mt-0.5 ${
                        isPositive
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : isNegative
                            ? 'text-[#E85D4A] dark:text-rose-400'
                            : 'text-[#6C6C70] dark:text-[#98989F]'
                      }`}
                    >
                      {isPositive
                        ? 'Gets back'
                        : isNegative
                          ? 'Owes'
                          : 'All settled'}
                    </p>
                  </div>
                </div>

                <span
                  className={`font-money text-base font-bold shrink-0 ${
                    isPositive
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : isNegative
                        ? 'text-[#E85D4A] dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {isPositive
                    ? `+${formatCents(netCents, group.currency)}`
                    : isNegative
                      ? formatCents(netCents, group.currency)
                      : formatCents(0, group.currency)}
                </span>
              </div>
            );
          })}
        </section>
      )}

      {/* Tab 3: Smart Greedy Settle-Up */}
      {activeTab === 'settle' && (
        <section className="space-y-3">
          {transfers.length === 0 ? (
            <div className="bg-gradient-to-br from-emerald-50 to-teal-50/70 dark:from-emerald-950/50 dark:to-teal-950/30 rounded-2xl border border-emerald-200/80 dark:border-emerald-800/60 p-8 text-center">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-100 dark:bg-emerald-900/70 text-emerald-600 dark:text-emerald-300 flex items-center justify-center mb-3">
                <PartyPopper className="w-7 h-7" />
              </div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Everyone is settled up!
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                All balances in {group.name} are square to the exact cent.
              </p>
            </div>
          ) : (
            transfers.map((transfer, idx) => {
              const key = `${transfer.from.id}_${transfer.to.id}_${transfer.amountCents}`;
              const isBusy = settlingKey === key;
              return (
                <div
                  key={key}
                  style={{ animationDelay: `${Math.min(idx, 6) * 35}ms` }}
                  className="animate-list-item bg-white dark:bg-[#1C1C1E] rounded-2xl border border-black/[0.08] dark:border-white/[0.10] shadow-[0_6px_20px_-14px_rgba(15,23,42,0.12)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <AvatarBadge
                      name={transfer.from.name}
                      colorIndex={transfer.from.colorIndex}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap text-sm font-bold text-slate-900 dark:text-white">
                        <span>{transfer.from.name}</span>
                        <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                        <span>{transfer.to.name}</span>
                      </div>
                      <span className="font-money text-base font-bold text-[#E85D4A] dark:text-rose-400">
                        {formatCents(transfer.amountCents, group.currency)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleMarkSettled(transfer)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full bg-[#0A8F5C] hover:bg-[#087A4E] dark:bg-[#30D158] dark:hover:bg-[#28BC4D] text-white dark:text-black text-xs font-semibold shadow-sm transition-colors disabled:opacity-60 cursor-pointer shrink-0 min-h-[42px]"
                  >
                    {isBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                    Mark Settled
                  </button>
                </div>
              );
            })
          )}
        </section>
      )}

      {/* Add Manual Member Modal */}
      {addMemberOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-backdrop-fade"
          onClick={() => !addingMember && setAddMemberOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm bg-white dark:bg-[#1C1C1E] rounded-t-3xl sm:rounded-2xl border border-black/[0.08] dark:border-white/[0.10] shadow-2xl p-6"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Add Manual Member
              </h2>
              <button
                type="button"
                onClick={() => setAddMemberOpen(false)}
                className="w-9 h-9 rounded-full inline-flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddMember} className="space-y-4">
              <input
                type="text"
                autoFocus
                maxLength={60}
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="Member name (e.g., Jordan)"
                className="w-full rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="submit"
                disabled={addingMember || !manualName.trim()}
                className="w-full py-3 rounded-2xl bg-[#0A8F5C] hover:bg-[#087A4E] dark:bg-[#30D158] dark:hover:bg-[#28BC4D] text-white dark:text-black text-sm font-semibold disabled:opacity-50 cursor-pointer min-h-[46px]"
              >
                {addingMember ? 'Adding...' : 'Add to Group'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Leave / Delete Confirmation Modal */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 animate-backdrop-fade"
          onClick={() => !actionBusy && setConfirmAction(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-[#1C1C1E] rounded-2xl border border-black/[0.08] dark:border-white/[0.10] shadow-2xl p-6"
          >
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {confirmAction === 'delete' || isLastSyncedMember
                ? `Delete "${group.name}"?`
                : `Leave "${group.name}"?`}
            </h2>
            <p className="text-sm text-[#6C6C70] dark:text-[#98989F] mt-2">
              {confirmAction === 'delete'
                ? 'This permanently removes the group and its invite code for all members.'
                : isLastSyncedMember
                  ? 'You are the last synced member in this group. Leaving will permanently delete the group.'
                  : isOwner
                    ? 'Ownership will automatically transfer to another synced member so everyone else keeps their ledger.'
                    : 'You will no longer see this group, while your name remains on past expenses.'}
            </p>
            <div className="grid grid-cols-2 gap-2.5 mt-6">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setConfirmAction(null)}
                className="py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleConfirmLeaveOrDelete}
                className="py-2.5 rounded-2xl bg-[#E85D4A] hover:bg-rose-600 text-white text-sm font-semibold cursor-pointer"
              >
                {actionBusy
                  ? 'Working...'
                  : confirmAction === 'delete' || isLastSyncedMember
                    ? 'Delete'
                    : 'Leave'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Expense Modal (Equal / Exact / Percent) */}
      {addExpenseOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-backdrop-fade"
          onClick={() => !submittingExpense && onSetAddExpenseOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg bg-white dark:bg-[#1C1C1E] rounded-t-3xl sm:rounded-2xl border border-black/[0.08] dark:border-white/[0.10] shadow-2xl p-6 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Add Group Expense
              </h2>
              <button
                type="button"
                onClick={() => onSetAddExpenseOpen(false)}
                aria-label="Close modal"
                className="w-9 h-9 rounded-full inline-flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitExpense} className="space-y-4">
              <div>
                <label
                  htmlFor="exp-desc"
                  className="block text-xs font-semibold text-[#6C6C70] dark:text-[#98989F] mb-1.5"
                >
                  Description
                </label>
                <input
                  id="exp-desc"
                  type="text"
                  autoFocus
                  maxLength={140}
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  placeholder="e.g., Airbnb Cabin, Gas, Dinner"
                  className="w-full rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="exp-amount"
                    className="block text-xs font-semibold text-[#6C6C70] dark:text-[#98989F] mb-1.5"
                  >
                    Total Amount ({group.currency})
                  </label>
                  <input
                    id="exp-amount"
                    type="text"
                    inputMode="decimal"
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="0.00"
                    className="font-money w-full rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="exp-paid-by"
                    className="block text-xs font-semibold text-[#6C6C70] dark:text-[#98989F] mb-1.5"
                  >
                    Paid by
                  </label>
                  <select
                    id="exp-paid-by"
                    value={expPaidBy}
                    onChange={(e) => setExpPaidBy(e.target.value)}
                    className="w-full rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-white/[0.14] px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {group.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Split Mode Segmented Picker */}
              <div>
                <span className="block text-xs font-semibold text-[#6C6C70] dark:text-[#98989F] mb-1.5">
                  Split Mode
                </span>
                <div className="relative p-1 rounded-xl bg-[#767680]/12 dark:bg-[#767680]/28">
                  <div className="relative grid grid-cols-3">
                    <span
                      aria-hidden="true"
                      className="ios-pill-slide pointer-events-none absolute top-0 bottom-0 left-0 w-1/3 rounded-lg bg-white dark:bg-[#636366] shadow-sm"
                      style={{
                        transform: `translate3d(${(['equal', 'exact', 'percent'] as const).indexOf(expMode) * 100}%, 0, 0)`,
                      }}
                    />
                    {(['equal', 'exact', 'percent'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setExpMode(mode)}
                        className={`relative z-10 py-2 rounded-lg text-xs font-semibold capitalize transition-colors duration-150 active:scale-[0.98] cursor-pointer ${
                          expMode === mode
                            ? 'text-black dark:text-white'
                            : 'text-[#6C6C70] dark:text-[#98989F] hover:text-black dark:hover:text-white'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Mode Content */}
              {expMode === 'equal' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-[#6C6C70] dark:text-[#98989F]">
                    <span>Tap members to include</span>
                    <span>
                      {includedIds.length} of {group.members.length} selected
                    </span>
                  </div>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {group.members.map((m) => {
                      const checked = includedIds.includes(m.id);
                      const share = equalSharePreview[m.id] ?? 0;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            setIncludedIds((prev) =>
                              prev.includes(m.id)
                                ? prev.filter((id) => id !== m.id)
                                : [...prev, m.id],
                            )
                          }
                          className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-2xl border transition-colors cursor-pointer ${
                            checked
                              ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800'
                              : 'bg-slate-50/70 dark:bg-slate-900/50 border-slate-200 dark:border-white/[0.10] opacity-65'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <AvatarBadge name={m.name} colorIndex={m.colorIndex} size="xs" />
                            <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                              {m.name}
                            </span>
                          </div>
                          <span className="font-money text-xs font-bold text-slate-700 dark:text-slate-200">
                            {checked ? formatCents(share, group.currency) : '—'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {expMode === 'exact' && (
                <div className="space-y-2.5">
                  <div
                    className={`rounded-2xl px-3.5 py-2 text-xs font-semibold flex items-center justify-between ${
                      exactAllocation.remaining === 0 && totalExpCents > 0
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
                    }`}
                  >
                    <span>
                      {exactAllocation.remaining === 0 && totalExpCents > 0
                        ? 'Exact match!'
                        : exactAllocation.remaining >= 0
                          ? 'Remaining to allocate'
                          : 'Over allocated'}
                    </span>
                    <span className="font-money">
                      {formatCents(Math.abs(exactAllocation.remaining), group.currency)}
                    </span>
                  </div>

                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {group.members.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-black/[0.08] dark:border-white/[0.10]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <AvatarBadge name={m.name} colorIndex={m.colorIndex} size="xs" />
                          <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                            {m.name}
                          </span>
                        </div>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={exactInputs[m.id] || ''}
                          onChange={(e) =>
                            setExactInputs((prev) => ({ ...prev, [m.id]: e.target.value }))
                          }
                          placeholder="0.00"
                          className="font-money w-28 text-right rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] px-2.5 py-1.5 text-sm text-slate-900 dark:text-white"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {expMode === 'percent' && (
                <div className="space-y-2.5">
                  <div
                    className={`rounded-2xl px-3.5 py-2 text-xs font-semibold flex items-center justify-between ${
                      Math.abs(percentAllocation.pctSum - 100) <= 0.05
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
                    }`}
                  >
                    <span>Total percentage</span>
                    <span className="font-money">
                      {percentAllocation.pctSum.toFixed(1)}% / 100%
                    </span>
                  </div>

                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {group.members.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-black/[0.08] dark:border-white/[0.10]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <AvatarBadge name={m.name} colorIndex={m.colorIndex} size="xs" />
                          <div className="min-w-0">
                            <span className="block text-sm font-medium text-slate-900 dark:text-white truncate">
                              {m.name}
                            </span>
                            <span className="font-money text-[11px] text-[#6C6C70] dark:text-[#98989F]">
                              {formatCents(percentAllocation.map[m.id] ?? 0, group.currency)}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <input
                            type="number"
                            step="0.1"
                            min={0}
                            max={100}
                            value={percentInputs[m.id] || ''}
                            onChange={(e) =>
                              setPercentInputs((prev) => ({
                                ...prev,
                                [m.id]: e.target.value,
                              }))
                            }
                            className="font-money w-20 text-right rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] px-2.5 py-1.5 text-sm text-slate-900 dark:text-white"
                          />
                          <span className="text-xs font-semibold text-slate-500">%</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {expenseError && (
                <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-[#E85D4A] dark:text-rose-200">
                  {expenseError}
                </div>
              )}

              <button
                type="submit"
                disabled={submittingExpense}
                className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-2xl bg-[#0A8F5C] hover:bg-[#087A4E] dark:bg-[#30D158] dark:hover:bg-[#28BC4D] text-white dark:text-black text-sm font-semibold shadow-md shadow-emerald-600/20 disabled:opacity-60 cursor-pointer min-h-[48px]"
              >
                {submittingExpense && <Loader2 className="w-4 h-4 animate-spin" />}
                {submittingExpense ? 'Saving Expense...' : 'Save Expense'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
