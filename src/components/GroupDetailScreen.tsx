import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion, type PanInfo } from 'framer-motion';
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
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  ExpenseGroup,
  GroupExpense,
  GroupMember,
  SettlementTransfer,
  UserProfile,
} from '../types/chopsteaks';
import {
  computeExactAllocation,
  computeGroupBalances,
  computePercentAllocation,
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
  removeMemberFromGroup,
  subscribeGroupExpenses,
} from '../lib/firestoreService';
import { AvatarBadge, AvatarStack, GroupCategoryBadge } from './AvatarBadge';
import { APPLE_EASE, APPLE_SPRING, AppleModal, TiltHeroCard } from './MotionPrimitives';

interface GroupDetailScreenProps {
  profile: UserProfile;
  group: ExpenseGroup;
  addExpenseOpen: boolean;
  onSetAddExpenseOpen: (open: boolean) => void;
  onBack: () => void;
  onScanForGroup: (groupId: string) => void;
  onOpenSettings?: () => void;
  onToast: (message: string) => void;
}

type GroupTab = 'expenses' | 'balances' | 'settle';
type ModalSplitMode = 'equal' | 'exact' | 'percent';

const GROUP_TAB_ORDER: readonly GroupTab[] = ['expenses', 'balances', 'settle'] as const;

const TAB_SLIDE_VARIANTS = {
  enter: (direction: number) => ({
    x: direction >= 0 ? '100%' : '-100%',
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction >= 0 ? '-100%' : '100%',
    opacity: 0,
  }),
};

const TAB_SLIDE_TRANSITION = {
  x: { type: 'spring' as const, stiffness: 360, damping: 34, mass: 0.9 },
  opacity: { duration: 0.2, ease: APPLE_EASE },
};

export function GroupDetailScreen({
  profile,
  group,
  addExpenseOpen,
  onSetAddExpenseOpen,
  onBack,
  onScanForGroup,
  onOpenSettings,
  onToast,
}: GroupDetailScreenProps) {
  const [[activeTab, slideDirection], setTabState] = useState<[GroupTab, number]>([
    'expenses',
    0,
  ]);
  const [expenses, setExpenses] = useState<GroupExpense[]>([]);
  const [loadingExpenses, setLoadingExpenses] = useState(true);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedEmailKey, setCopiedEmailKey] = useState<string | null>(null);

  const handleSelectTab = (nextTab: GroupTab) => {
    if (nextTab === activeTab) return;
    const prevIdx = GROUP_TAB_ORDER.indexOf(activeTab);
    const nextIdx = GROUP_TAB_ORDER.indexOf(nextTab);
    setTabState([nextTab, nextIdx > prevIdx ? 1 : -1]);
  };

  const handleTabDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo,
  ) => {
    const swipeThreshold = 50;
    const velocityThreshold = 350;
    const currentIdx = GROUP_TAB_ORDER.indexOf(activeTab);

    if (
      (info.offset.x < -swipeThreshold || info.velocity.x < -velocityThreshold) &&
      currentIdx < GROUP_TAB_ORDER.length - 1
    ) {
      handleSelectTab(GROUP_TAB_ORDER[currentIdx + 1]);
    } else if (
      (info.offset.x > swipeThreshold || info.velocity.x > velocityThreshold) &&
      currentIdx > 0
    ) {
      handleSelectTab(GROUP_TAB_ORDER[currentIdx - 1]);
    }
  };

  // Add manual member inline modal
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [manualName, setManualName] = useState('');
  const [addingMember, setAddingMember] = useState(false);

  // Confirm dialogs (Leave / Delete / Remove member)
  const [confirmAction, setConfirmAction] = useState<'leave' | 'delete' | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [settlingKey, setSettlingKey] = useState<string | null>(null);
  const [memberToRemove, setMemberToRemove] = useState<{
    member: GroupMember;
    netCents: number;
  } | null>(null);
  const [removingMember, setRemovingMember] = useState(false);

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

  const handleCopyETransferEmail = async (email: string, key: string) => {
    try {
      await navigator.clipboard.writeText(email);
      setCopiedEmailKey(key);
      onToast(`Copied ${email}`);
      window.setTimeout(() => {
        setCopiedEmailKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      onToast(`e-Transfer email: ${email}`);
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

  // Remove member (owner only, settled balance required)
  const handleConfirmRemoveMember = async () => {
    if (!memberToRemove) return;
    setRemovingMember(true);
    try {
      await removeMemberFromGroup(group, memberToRemove.member);
      onToast(`Removed ${memberToRemove.member.name} from "${group.name}".`);
      setMemberToRemove(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to remove member.');
    } finally {
      setRemovingMember(false);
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

  const exactAllocation = useMemo(
    () => computeExactAllocation(group.members, exactInputs, totalExpCents),
    [group.members, exactInputs, totalExpCents],
  );

  const percentAllocation = useMemo(
    () => computePercentAllocation(group.members, percentInputs, totalExpCents),
    [group.members, percentInputs, totalExpCents],
  );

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
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#57534E] dark:text-[#D6D3CD] hover:text-[#1C1917] dark:hover:text-[#F5F5F4] transition-colors cursor-pointer min-h-[40px]"
        >
          <span className="w-9 h-9 rounded-full cupertino-card inline-flex items-center justify-center">
            <ArrowLeft className="w-4 h-4" />
          </span>
          <span className="hidden sm:inline">Groups</span>
        </button>

        <div className="flex items-center gap-1.5 flex-wrap justify-end">
          <button
            type="button"
            onClick={() => setAddMemberOpen(true)}
            title="Add manual member"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full cupertino-card text-xs font-semibold text-[#1C1917] dark:text-[#F5F5F4] hover:border-[#1C1917]/20 dark:hover:border-white/20 transition-colors cursor-pointer min-h-[38px]"
          >
            <UserPlus className="w-3.5 h-3.5 text-[#57534E] dark:text-[#A8A29E]" />
            <span>Add Member</span>
          </button>

          <button
            type="button"
            onClick={handleShareSettleUp}
            title="Share settle-up summary"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full cupertino-card text-xs font-semibold text-[#1C1917] dark:text-[#F5F5F4] hover:border-[#1C1917]/20 dark:hover:border-white/20 transition-colors cursor-pointer min-h-[38px]"
          >
            <Share2 className="w-3.5 h-3.5 text-[#2D7A5E] dark:text-emerald-400" />
            <span className="hidden sm:inline">Summary</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmAction('leave')}
            title="Leave Group"
            className="inline-flex items-center gap-1 px-3 py-2 rounded-full cupertino-card text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] hover:text-[#D96B52] hover:border-[#D96B52]/30 transition-colors cursor-pointer min-h-[38px]"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Leave</span>
          </button>

          {isOwner && (
            <button
              type="button"
              onClick={() => setConfirmAction('delete')}
              title="Delete Group"
              className="w-9 h-9 rounded-full cupertino-card inline-flex items-center justify-center text-[#78716C] hover:text-[#D96B52] hover:border-[#D96B52]/30 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Group Hero Card */}
      <TiltHeroCard className="p-5 sm:p-6">
        <div className="space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3.5 min-w-0">
              <GroupCategoryBadge category={group.category} size="lg" />
              <div className="min-w-0">
                <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[#1C1917] dark:text-[#FAF9F6] truncate">
                  {group.name}
                </h1>
                <p className="text-xs font-medium text-[#57534E] dark:text-[#D6D3CD]/80 mt-0.5">
                  {group.category} · {group.members.length} member
                  {group.members.length === 1 ? '' : 's'}
                </p>
              </div>
            </div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => onScanForGroup(group.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] text-xs font-semibold shadow-sm transition-colors cursor-pointer shrink-0 min-h-[40px]"
            >
              <Camera className="w-4 h-4" />
              <span>Scan Receipt</span>
            </motion.button>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#57534E] dark:text-[#D6D3CD]/75">
                Total Group Spend
              </span>
              <span className="font-money text-3xl sm:text-4xl font-bold text-[#1C1917] dark:text-[#FAF9F6] mt-1 block">
                {formatCents(totalSpendCents, group.currency)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => handleSelectTab('balances')}
              title="View members & balances"
              aria-label="View members and balances"
              className="rounded-full transition-opacity hover:opacity-85 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1917]/30 dark:focus-visible:ring-white/30 cursor-pointer"
            >
              <AvatarStack people={group.members} maxVisible={6} size="sm" />
            </button>
          </div>

          {/* Invite Code Bar */}
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#FFFFFF]/75 dark:bg-[#141311]/55 backdrop-blur-md border border-[#1C1917]/[0.07] dark:border-white/[0.1] px-4 py-2.5">
            <div className="min-w-0">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#78716C] dark:text-[#A8A29E]">
                Invite Code
              </span>
              <span className="font-money text-sm font-bold tracking-widest text-[#1C1917] dark:text-[#FAF9F6]">
                {group.inviteCode}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleCopyInvite}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#F1EFEA] hover:bg-[#E7E3DC] dark:bg-white/10 dark:hover:bg-white/15 text-xs font-semibold text-[#1C1917] dark:text-[#F5F5F4] transition-colors cursor-pointer min-h-[34px]"
              >
                {copiedCode ? (
                  <Check className="w-3.5 h-3.5 text-[#2D7A5E] dark:text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedCode ? 'Copied' : 'Copy'}
              </button>

              <button
                type="button"
                onClick={handleShareInvite}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-xs font-semibold text-[#FAF9F6] dark:text-[#141311] transition-colors cursor-pointer min-h-[34px]"
              >
                <Share2 className="w-3.5 h-3.5" />
                Share
              </button>
            </div>
          </div>
        </div>
      </TiltHeroCard>

      {/* Three Segmented Tabs with Sliding Pill */}
      <LayoutGroup id="group-detail-tabs">
        <div
          role="tablist"
          aria-label="Group sections"
          className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[#EFECE6]/90 dark:bg-[#221F1B] border border-[#1C1917]/[0.05] dark:border-white/[0.06]"
        >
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
                role="tab"
                aria-selected={active}
                onClick={() => handleSelectTab(tab.id)}
                className={`relative min-w-0 py-2.5 px-2 rounded-full text-xs sm:text-sm font-semibold transition-colors cursor-pointer min-h-[42px] ${
                  active
                    ? 'text-[#1C1917] dark:text-[#F5F5F4]'
                    : 'text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#F5F5F4]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="group-detail-tab"
                    transition={APPLE_SPRING}
                    className="absolute inset-0 rounded-full bg-[#FFFFFF] dark:bg-[#322E29] shadow-[0_1px_4px_rgba(28,25,23,0.1)] dark:shadow-[0_1px_6px_rgba(0,0,0,0.4)]"
                  />
                )}
                <span className="relative z-10 block truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </LayoutGroup>

      {/* Sliding Tab Panels (Expenses / Balances / Settle Up) */}
      <div className="relative overflow-x-clip -mx-1 px-1 py-1 -my-1">
        <AnimatePresence mode="popLayout" initial={false} custom={slideDirection}>
          <motion.section
            key={activeTab}
            role="tabpanel"
            custom={slideDirection}
            variants={TAB_SLIDE_VARIANTS}
            initial="enter"
            animate="center"
            exit="exit"
            transition={TAB_SLIDE_TRANSITION}
            drag="x"
            dragDirectionLock
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.18}
            onDragEnd={handleTabDragEnd}
            className="w-full touch-pan-y"
          >
            {/* Tab 1: Expenses Feed */}
            {activeTab === 'expenses' && (
              <div className="space-y-2.5">
                {loadingExpenses ? (
                  <div className="space-y-2.5">
                    {[1, 2, 3].map((n) => (
                      <div
                        key={n}
                        className="h-20 rounded-[22px] bg-[#FFFFFF]/70 dark:bg-[#1D1B18]/70 border border-[#1C1917]/[0.06] dark:border-white/[0.06] animate-pulse"
                      />
                    ))}
                  </div>
                ) : expenses.length === 0 ? (
                  <div className="cupertino-card rounded-[28px] p-9 text-center">
                    <div className="w-12 h-12 mx-auto rounded-full bg-[#F8EAE3] dark:bg-[#D96B52]/20 text-[#B8543B] dark:text-[#F09A84] flex items-center justify-center mb-3">
                      <Receipt className="w-5 h-5" />
                    </div>
                    <h2 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F5F4]">
                      No expenses recorded yet
                    </h2>
                    <p className="text-sm text-[#78716C] dark:text-[#A8A29E] mt-1">
                      Tap Add Expense or Scan Receipt to start tracking group costs.
                    </p>
                  </div>
                ) : (
                  expenses.map((exp) => {
                    const payer = memberById.get(exp.paidByMemberId);
                    const splitCount = Object.keys(exp.shares || {}).length;
                    return (
                      <div
                        key={exp.id}
                        className={`rounded-[22px] p-4 flex items-center justify-between gap-3 transition-colors ${
                          exp.isSettlement
                            ? 'bg-[#E9F1EC]/75 dark:bg-emerald-950/35 border border-[#2D7A5E]/20 dark:border-emerald-800/50'
                            : 'cupertino-card'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {exp.isSettlement ? (
                            <span className="w-10 h-10 rounded-full bg-[#DCECE2] dark:bg-emerald-900/60 text-[#2D7A5E] dark:text-emerald-300 flex items-center justify-center shrink-0">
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
                              <h3 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F5F4] truncate">
                                {exp.description}
                              </h3>
                              {exp.isSettlement && (
                                <span className="px-2 py-0.5 rounded-full bg-[#2D7A5E]/15 dark:bg-emerald-900 text-[#2D7A5E] dark:text-emerald-200 text-[10px] font-bold shrink-0">
                                  Settlement
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[#78716C] dark:text-[#A8A29E] mt-0.5 truncate">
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
                                ? 'text-[#2D7A5E] dark:text-emerald-300'
                                : 'text-[#1C1917] dark:text-[#F5F5F4]'
                            }`}
                          >
                            {formatCents(exp.amountCents, group.currency)}
                          </span>
                          <button
                            type="button"
                            aria-label={`Delete ${exp.description}`}
                            onClick={() => handleDeleteExpense(exp)}
                            className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#A8A29E] hover:text-[#D96B52] hover:bg-[#FDF1EC] dark:hover:bg-[#D96B52]/15 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Tab 2: Per-Member Net Balances */}
            {activeTab === 'balances' && (
              <div className="space-y-2.5">
                {balances.map(({ member, netCents }) => {
                  const isPositive = netCents > 0;
                  const isNegative = netCents < 0;
                  const memberEmail = member.eTransferEmail?.trim() || '';
                  const balCopyKey = `bal-${member.id}`;
                  const isBalCopied = copiedEmailKey === balCopyKey;
                  return (
                    <div
                      key={member.id}
                      className="cupertino-card rounded-[22px] p-4 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <AvatarBadge
                          name={member.name}
                          colorIndex={member.colorIndex}
                          size="md"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F5F4] truncate">
                              {member.name}
                            </span>
                            {member.uid === profile.uid && (
                              <span className="text-[11px] font-medium text-[#78716C] dark:text-[#A8A29E]">
                                (You)
                              </span>
                            )}
                          </div>
                          <p
                            className={`text-xs font-medium mt-0.5 ${
                              isPositive
                                ? 'text-[#2D7A5E] dark:text-emerald-400'
                                : isNegative
                                  ? 'text-[#D96B52] dark:text-[#F09A84]'
                                  : 'text-[#78716C] dark:text-[#A8A29E]'
                            }`}
                          >
                            {isPositive
                              ? 'Gets back'
                              : isNegative
                                ? 'Owes'
                                : 'All settled'}
                          </p>
                          {isPositive && memberEmail && (
                            <button
                              type="button"
                              onClick={() => handleCopyETransferEmail(memberEmail, balCopyKey)}
                              className={`mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer max-w-full ${
                                isBalCopied
                                  ? 'bg-emerald-100 text-[#2D7A5E] dark:bg-emerald-950/70 dark:text-emerald-300'
                                  : 'bg-[#F1EFEA] hover:bg-[#E7E4DC] text-[#57534E] dark:bg-[#25221E] dark:hover:bg-[#322E29] dark:text-[#D6D3CD]'
                              }`}
                            >
                              <span className="font-money truncate">{memberEmail}</span>
                              {isBalCopied ? (
                                <Check className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <Copy className="w-3.5 h-3.5 shrink-0" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-money text-base font-bold ${
                            isPositive
                              ? 'text-[#2D7A5E] dark:text-emerald-400'
                              : isNegative
                                ? 'text-[#D96B52] dark:text-[#F09A84]'
                                : 'text-[#2D7A5E] dark:text-emerald-400'
                          }`}
                        >
                          {isPositive
                            ? `+${formatCents(netCents, group.currency)}`
                            : isNegative
                              ? formatCents(netCents, group.currency)
                              : formatCents(0, group.currency)}
                        </span>
                        {isOwner && member.uid !== group.ownerUid && (
                          <button
                            type="button"
                            aria-label={`Remove ${member.name}`}
                            title={
                              netCents !== 0
                                ? 'Settle balance before removing'
                                : `Remove ${member.name}`
                            }
                            onClick={() => setMemberToRemove({ member, netCents })}
                            className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#A8A29E] hover:text-[#D96B52] hover:bg-[#FDF1EC] dark:hover:bg-[#D96B52]/15 transition-colors cursor-pointer"
                          >
                            <UserMinus className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Tab 3: Smart Greedy Settle-Up */}
            {activeTab === 'settle' && (
              <div className="space-y-3">
                {transfers.length === 0 ? (
                  <div className="cupertino-hero-mesh rounded-[28px] border border-[#1C1917]/[0.06] dark:border-white/[0.08] p-8 text-center">
                    <div className="w-14 h-14 mx-auto rounded-full bg-[#FFFFFF]/80 dark:bg-white/10 text-[#2D7A5E] dark:text-emerald-300 flex items-center justify-center mb-3 shadow-sm">
                      <PartyPopper className="w-7 h-7" />
                    </div>
                    <h2 className="font-display text-lg font-bold text-[#1C1917] dark:text-[#FAF9F6]">
                      Everyone is settled up!
                    </h2>
                    <p className="text-sm text-[#57534E] dark:text-[#D6D3CD] mt-1">
                      All balances in {group.name} are square to the exact cent.
                    </p>
                  </div>
                ) : (
                  transfers.map((transfer) => {
                    const key = `${transfer.from.id}_${transfer.to.id}_${transfer.amountCents}`;
                    const isBusy = settlingKey === key;
                    const recipientEmail = transfer.to.eTransferEmail?.trim() || '';
                    const isRecipientCopied = copiedEmailKey === `settle-${key}`;
                    return (
                      <div
                        key={key}
                        className="cupertino-card rounded-[24px] p-4 sm:p-5"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <AvatarBadge
                              name={transfer.from.name}
                              colorIndex={transfer.from.colorIndex}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap text-sm font-bold text-[#1C1917] dark:text-[#F5F5F4]">
                                <span>{transfer.from.name}</span>
                                <ArrowRight className="w-4 h-4 text-[#A8A29E] shrink-0" />
                                <span>{transfer.to.name}</span>
                                {transfer.to.uid === profile.uid && (
                                  <span className="text-xs font-medium text-[#78716C] dark:text-[#A8A29E]">
                                    (You)
                                  </span>
                                )}
                              </div>
                              <span className="font-money text-base font-bold text-[#D96B52] dark:text-[#F09A84]">
                                {formatCents(transfer.amountCents, group.currency)}
                              </span>
                            </div>
                          </div>

                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.96 }}
                            disabled={isBusy}
                            onClick={() => handleMarkSettled(transfer)}
                            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] text-xs font-semibold shadow-sm transition-colors disabled:opacity-60 cursor-pointer shrink-0 min-h-[42px]"
                          >
                            {isBusy ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-4 h-4" />
                            )}
                            Mark Settled
                          </motion.button>
                        </div>

                        {recipientEmail ? (
                          <div className="mt-3 pt-3 border-t border-[#1C1917]/[0.06] dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
                            <div className="inline-flex items-center gap-2 min-w-0 text-xs">
                              <span className="inline-flex items-center font-semibold px-2 py-0.5 rounded-full shrink-0 bg-[#FDF1EC] text-[#B8543B] dark:bg-[#D96B52]/15 dark:text-[#F09A84]">
                                Interac e-Transfer
                              </span>
                              <span className="font-money truncate text-[#1C1917] dark:text-[#F5F5F4]">
                                {recipientEmail}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyETransferEmail(recipientEmail, `settle-${key}`)
                              }
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                                isRecipientCopied
                                  ? 'bg-emerald-100 text-[#2D7A5E] dark:bg-emerald-950/70 dark:text-emerald-300'
                                  : 'bg-[#F1EFEA] hover:bg-[#E7E4DC] text-[#1C1917] dark:bg-[#25221E] dark:hover:bg-[#322E29] dark:text-[#F5F5F4]'
                              }`}
                            >
                              {isRecipientCopied ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{isRecipientCopied ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>
                        ) : (
                          transfer.to.uid === profile.uid &&
                          onOpenSettings && (
                            <div className="mt-3 pt-3 border-t border-[#1C1917]/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-2 text-xs">
                              <span className="text-[#78716C] dark:text-[#A8A29E]">
                                No e-Transfer email set
                              </span>
                              <button
                                type="button"
                                onClick={onOpenSettings}
                                className="font-semibold underline underline-offset-2 text-[#D96B52] dark:text-[#F09A84] cursor-pointer"
                              >
                                Add in Settings
                              </button>
                            </div>
                          )
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </motion.section>
        </AnimatePresence>
      </div>

      {/* Add Manual Member Modal */}
      <AppleModal
        open={addMemberOpen}
        onClose={() => !addingMember && setAddMemberOpen(false)}
        maxWidthClass="sm:max-w-sm"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-lg font-bold text-[#1C1917] dark:text-[#F5F5F4]">
            Add Manual Member
          </h2>
          <button
            type="button"
            onClick={() => setAddMemberOpen(false)}
            className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[#78716C] hover:bg-[#F1EFEA] dark:hover:bg-white/10 cursor-pointer"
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
            className="w-full rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/10 dark:border-white/10 px-4 py-2.5 text-sm text-[#1C1917] dark:text-[#F5F5F4] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/20 dark:focus:ring-white/25"
          />
          <button
            type="submit"
            disabled={addingMember || !manualName.trim()}
            className="w-full py-3 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] text-sm font-semibold disabled:opacity-50 cursor-pointer min-h-[46px]"
          >
            {addingMember ? 'Adding...' : 'Add to Group'}
          </button>
        </form>
      </AppleModal>

      {/* Leave / Delete Confirmation Modal */}
      <AppleModal
        open={Boolean(confirmAction)}
        onClose={() => !actionBusy && setConfirmAction(null)}
        maxWidthClass="sm:max-w-sm"
      >
        {confirmAction && (
          <>
            <h2 className="font-display text-lg font-bold text-[#1C1917] dark:text-[#F5F5F4]">
              {confirmAction === 'delete' || isLastSyncedMember
                ? `Delete "${group.name}"?`
                : `Leave "${group.name}"?`}
            </h2>
            <p className="text-sm text-[#78716C] dark:text-[#A8A29E] mt-2 leading-relaxed">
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
                className="py-2.5 rounded-full bg-[#F1EFEA] hover:bg-[#E7E3DC] dark:bg-[#2A2723] text-sm font-semibold text-[#1C1917] dark:text-[#F5F5F4] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleConfirmLeaveOrDelete}
                className="py-2.5 rounded-full bg-[#D96B52] hover:bg-[#C65A42] text-white text-sm font-semibold cursor-pointer"
              >
                {actionBusy
                  ? 'Working...'
                  : confirmAction === 'delete' || isLastSyncedMember
                    ? 'Delete'
                    : 'Leave'}
              </button>
            </div>
          </>
        )}
      </AppleModal>

      {/* Remove Member Confirmation / Unsettled Guard Modal */}
      <AppleModal
        open={Boolean(memberToRemove)}
        onClose={() => !removingMember && setMemberToRemove(null)}
        maxWidthClass="sm:max-w-sm"
      >
        {memberToRemove &&
          (() => {
            const { member, netCents } = memberToRemove;
            const hasBalance = netCents !== 0;
            const hasExpenses = expenses.some(
              (e) => e.paidByMemberId === member.id || Boolean(e.shares?.[member.id]),
            );
            const absAmount = formatCents(Math.abs(netCents), group.currency);

            if (hasBalance) {
              return (
                <>
                  <h2 className="font-display text-lg font-bold text-[#1C1917] dark:text-[#F5F5F4]">
                    Cannot remove {member.name}
                  </h2>
                  <p className="text-sm text-[#78716C] dark:text-[#A8A29E] mt-2 leading-relaxed">
                    {member.name}{' '}
                    {netCents < 0 ? `owes ${absAmount}` : `is owed ${absAmount}`} in{' '}
                    {group.name}. Settle up their balance (or delete their expenses) before
                    removing them so group totals stay accurate.
                  </p>
                  <div className="grid grid-cols-2 gap-2.5 mt-6">
                    <button
                      type="button"
                      onClick={() => setMemberToRemove(null)}
                      className="py-2.5 rounded-full bg-[#F1EFEA] hover:bg-[#E7E3DC] dark:bg-[#2A2723] text-sm font-semibold text-[#1C1917] dark:text-[#F5F5F4] cursor-pointer"
                    >
                      Got it
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMemberToRemove(null);
                        handleSelectTab('settle');
                      }}
                      className="py-2.5 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] text-sm font-semibold cursor-pointer"
                    >
                      Go to Settle Up
                    </button>
                  </div>
                </>
              );
            }

            return (
              <>
                <h2 className="font-display text-lg font-bold text-[#1C1917] dark:text-[#F5F5F4]">
                  Remove {member.name}?
                </h2>
                <p className="text-sm text-[#78716C] dark:text-[#A8A29E] mt-2 leading-relaxed">
                  {member.uid
                    ? `${member.name} will lose access to "${group.name}" and be removed from the member list.`
                    : `${member.name} will be removed from "${group.name}".`}
                  {hasExpenses
                    ? ' Past expenses they were part of will remain in the ledger.'
                    : ''}
                </p>
                <div className="grid grid-cols-2 gap-2.5 mt-6">
                  <button
                    type="button"
                    disabled={removingMember}
                    onClick={() => setMemberToRemove(null)}
                    className="py-2.5 rounded-full bg-[#F1EFEA] hover:bg-[#E7E3DC] dark:bg-[#2A2723] text-sm font-semibold text-[#1C1917] dark:text-[#F5F5F4] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={removingMember}
                    onClick={handleConfirmRemoveMember}
                    className="py-2.5 rounded-full bg-[#D96B52] hover:bg-[#C65A42] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
                  >
                    {removingMember ? 'Removing...' : 'Remove'}
                  </button>
                </div>
              </>
            );
          })()}
      </AppleModal>

      {/* Add Expense Modal (Equal / Exact / Percent) */}
      <AppleModal
        open={addExpenseOpen}
        onClose={() => !submittingExpense && onSetAddExpenseOpen(false)}
        maxWidthClass="sm:max-w-lg"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-lg font-bold text-[#1C1917] dark:text-[#F5F5F4]">
            Add Group Expense
          </h2>
          <button
            type="button"
            onClick={() => onSetAddExpenseOpen(false)}
            aria-label="Close modal"
            className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[#78716C] hover:bg-[#F1EFEA] dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmitExpense} className="space-y-4">
          <div>
            <label
              htmlFor="exp-desc"
              className="block text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] mb-1.5"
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
              className="w-full rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/10 dark:border-white/10 px-4 py-2.5 text-sm text-[#1C1917] dark:text-[#F5F5F4] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/20 dark:focus:ring-white/25"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="exp-amount"
                className="block text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] mb-1.5"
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
                className="font-money w-full rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/10 dark:border-white/10 px-4 py-2.5 text-sm text-[#1C1917] dark:text-[#F5F5F4] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/20 dark:focus:ring-white/25"
              />
            </div>

            <div>
              <label
                htmlFor="exp-paid-by"
                className="block text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] mb-1.5"
              >
                Paid by
              </label>
              <select
                id="exp-paid-by"
                value={expPaidBy}
                onChange={(e) => setExpPaidBy(e.target.value)}
                className="w-full rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/10 dark:border-white/10 px-4 py-2.5 text-sm text-[#1C1917] dark:text-[#F5F5F4] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/20 dark:focus:ring-white/25"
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
            <span className="block text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] mb-1.5">
              Split Mode
            </span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[#EFECE6] dark:bg-[#25221E]">
              {(['equal', 'exact', 'percent'] as const).map((mode) => {
                const active = expMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setExpMode(mode)}
                    className={`relative py-2 rounded-full text-xs font-semibold capitalize transition-colors cursor-pointer ${
                      active
                        ? 'text-[#1C1917] dark:text-[#F5F5F4]'
                        : 'text-[#78716C] dark:text-[#A8A29E]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="expense-split-mode"
                        transition={APPLE_SPRING}
                        className="absolute inset-0 rounded-full bg-[#FFFFFF] dark:bg-[#322E29] shadow-sm"
                      />
                    )}
                    <span className="relative z-10">{mode}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mode Content */}
          {expMode === 'equal' && (
            <div className="space-y-2.5">
              <div className="rounded-2xl px-3.5 py-2 min-h-[36px] text-xs font-medium flex items-center justify-between bg-[#F6F4EF] dark:bg-white/[0.05] text-[#78716C] dark:text-[#A8A29E]">
                <span>Tap members to include</span>
                <span>
                  {includedIds.length} of {group.members.length} selected
                </span>
              </div>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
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
                      className={`w-full flex items-center justify-between gap-3 px-3.5 py-2 min-h-[58px] rounded-2xl border transition-colors cursor-pointer ${
                        checked
                          ? 'bg-[#E9F1EC]/75 dark:bg-emerald-950/35 border-[#2D7A5E]/30 dark:border-emerald-800/70'
                          : 'bg-[#FAF9F6] dark:bg-[#141311]/60 border-[#1C1917]/[0.07] dark:border-white/[0.06] opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarBadge name={m.name} colorIndex={m.colorIndex} size="xs" />
                        <span className="text-sm font-medium text-[#1C1917] dark:text-[#F5F5F4] truncate">
                          {m.name}
                        </span>
                      </div>
                      <span className="font-money text-xs font-bold text-[#1C1917] dark:text-[#F5F5F4]">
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
                className={`rounded-2xl px-3.5 py-2 min-h-[36px] text-xs font-semibold flex items-center justify-between ${
                  exactAllocation.remaining === 0 && totalExpCents > 0
                    ? 'bg-[#E9F1EC] dark:bg-emerald-950/50 text-[#2D7A5E] dark:text-emerald-300'
                    : 'bg-[#F6EFE2] dark:bg-amber-950/40 text-[#A67128] dark:text-amber-200'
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
                    className="flex items-center justify-between gap-3 px-3 py-2 min-h-[58px] rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/[0.08] dark:border-white/[0.08]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AvatarBadge name={m.name} colorIndex={m.colorIndex} size="xs" />
                      <span className="text-sm font-medium text-[#1C1917] dark:text-[#F5F5F4] truncate">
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
                      className="font-money w-28 text-right rounded-xl bg-[#FFFFFF] dark:bg-[#1D1B18] border border-[#1C1917]/10 dark:border-white/10 px-2.5 py-1.5 text-sm text-[#1C1917] dark:text-[#F5F5F4]"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {expMode === 'percent' && (
            <div className="space-y-2.5">
              <div
                className={`rounded-2xl px-3.5 py-2 min-h-[36px] text-xs font-semibold flex items-center justify-between ${
                  Math.abs(percentAllocation.pctSum - 100) <= 0.05
                    ? 'bg-[#E9F1EC] dark:bg-emerald-950/50 text-[#2D7A5E] dark:text-emerald-300'
                    : 'bg-[#F6EFE2] dark:bg-amber-950/40 text-[#A67128] dark:text-amber-200'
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
                    className="flex items-center justify-between gap-3 px-3 py-2 min-h-[58px] rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/[0.08] dark:border-white/[0.08]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AvatarBadge name={m.name} colorIndex={m.colorIndex} size="xs" />
                      <div className="min-w-0">
                        <span className="block text-sm font-medium text-[#1C1917] dark:text-[#F5F5F4] truncate">
                          {m.name}
                        </span>
                        <span className="block leading-4 font-money text-[11px] text-[#78716C] dark:text-[#A8A29E]">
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
                        className="font-money w-20 text-right rounded-xl bg-[#FFFFFF] dark:bg-[#1D1B18] border border-[#1C1917]/10 dark:border-white/10 px-2.5 py-1.5 text-sm text-[#1C1917] dark:text-[#F5F5F4]"
                      />
                      <span className="text-xs font-semibold text-[#78716C]">%</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {expenseError && (
            <div className="rounded-2xl bg-[#FDF1EC] dark:bg-[#D96B52]/15 border border-[#D96B52]/30 px-3.5 py-2.5 text-xs text-[#B8543B] dark:text-[#F09A84]">
              {expenseError}
            </div>
          )}

          <button
            type="submit"
            disabled={submittingExpense}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] text-sm font-semibold shadow-sm disabled:opacity-60 cursor-pointer min-h-[48px]"
          >
            {submittingExpense && <Loader2 className="w-4 h-4 animate-spin" />}
            {submittingExpense ? 'Saving Expense...' : 'Save Expense'}
          </button>
        </form>
      </AppleModal>
    </div>
  );
}
