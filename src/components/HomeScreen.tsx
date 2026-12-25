import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Camera,
  Check,
  ChevronRight,
  Copy,
  Plus,
  Receipt,
  ScanLine,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  ExpenseGroup,
  GroupExpense,
  ReceiptSplit,
  UserProfile,
} from '../types/chopsteaks';
import {
  computeHomeNetBalanceSummary,
  computeSplitBreakdown,
  computeSplitSettlementSummary,
  formatCents,
  formatRelativeTime,
  getFirstName,
  isCurrentUserParticipant,
} from '../lib/math';
import {
  computeHorizontalOverflowState,
  computeVerticalBottomOverflow,
  type HorizontalOverflowState,
} from '../lib/overflowFade';
import { GroupCategoryBadge } from './AvatarBadge';
import {
  APPLE_EASE,
  APPLE_SPRING,
  TiltHeroCard,
} from './MotionPrimitives';
import { EditorialBalance } from './EditorialBalance';

type HomeSplitFilter = 'open' | 'all' | 'settled';

interface HomeScreenProps {
  profile: UserProfile;
  splits: ReceiptSplit[];
  groups: ExpenseGroup[];
  groupExpensesByGroupId?: Readonly<Record<string, GroupExpense[]>>;
  groupSplitStatuses?: Readonly<Record<string, 'open' | 'settled'>>;
  loading: boolean;
  initialFilter?: HomeSplitFilter;
  onOpenQuickSplit: (opts?: { splitId?: string; autoScan?: boolean }) => void;
  onOpenGroupSplit?: (split: ReceiptSplit) => void;
  onOpenGroups: () => void;
  onOpenGroupDetail: (groupId: string) => void;
  onOpenCreateGroup: () => void;
  onOpenSettings: () => void;
  onToggleSplitStatus: (split: ReceiptSplit) => void;
  onToggleParticipantSettled?: (split: ReceiptSplit, participantId: string) => void;
  onDeleteSplit: (split: ReceiptSplit) => void;
  onToast?: (message: string) => void;
}

export function HomeScreen({
  profile,
  splits,
  groups,
  groupExpensesByGroupId,
  groupSplitStatuses,
  loading,
  initialFilter = 'open',
  onOpenQuickSplit,
  onOpenGroupSplit,
  onOpenGroups,
  onOpenGroupDetail,
  onOpenCreateGroup,
  onToggleSplitStatus,
  onToggleParticipantSettled,
  onDeleteSplit,
  onToast,
}: HomeScreenProps) {
  const [filter, setFilter] = useState<HomeSplitFilter>(initialFilter);
  const [selectedBalanceSide, setSelectedBalanceSide] = useState<'owed' | 'owe' | null>(null);
  const groupsScrollRef = useRef<HTMLDivElement | null>(null);
  const splitsListRef = useRef<HTMLDivElement | null>(null);
  const [groupsFade, setGroupsFade] = useState<HorizontalOverflowState>({
    canScrollLeft: false,
    canScrollRight: false,
  });
  const [showBottomFade, setShowBottomFade] = useState(false);

  const groupNameById = new Map(groups.map((g) => [g.id, g.name]));
  const getEffectiveStatus = (split: ReceiptSplit): 'open' | 'settled' =>
    split.groupId?.trim() && groupSplitStatuses?.[split.id]
      ? groupSplitStatuses[split.id]
      : split.status;
  const openSplits = splits.filter((s) => getEffectiveStatus(s) === 'open');
  const settledSplits = splits.filter((s) => getEffectiveStatus(s) === 'settled');
  const visibleSplits =
    filter === 'open' ? openSplits : filter === 'settled' ? settledSplits : splits;
  const balanceSummary = computeHomeNetBalanceSummary({
    uid: profile.uid,
    splits,
    groups,
    groupExpensesByGroupId,
  });
  const firstName = getFirstName(profile.billDisplayName || profile.displayName);

  const updateGroupsFade = useCallback(() => {
    const el = groupsScrollRef.current;
    if (!el) return;
    const next = computeHorizontalOverflowState({
      scrollLeft: el.scrollLeft,
      clientWidth: el.clientWidth,
      scrollWidth: el.scrollWidth,
    });
    setGroupsFade((prev) =>
      prev.canScrollLeft === next.canScrollLeft &&
      prev.canScrollRight === next.canScrollRight
        ? prev
        : next,
    );
  }, []);

  useEffect(() => {
    updateGroupsFade();
    const rafId =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame(updateGroupsFade)
        : null;
    const el = groupsScrollRef.current;
    let observer: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateGroupsFade);
      observer.observe(el);
    }
    window.addEventListener('resize', updateGroupsFade, { passive: true });
    return () => {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      observer?.disconnect();
      window.removeEventListener('resize', updateGroupsFade);
    };
  }, [groups.length, updateGroupsFade]);

  const updateSplitsBottomFade = useCallback(() => {
    if (loading || visibleSplits.length === 0 || typeof window === 'undefined') {
      setShowBottomFade(false);
      return;
    }
    const el = splitsListRef.current;
    if (!el) {
      setShowBottomFade(false);
      return;
    }
    const bottomInset = window.innerWidth < 768 ? 56 : 0;
    const next = computeVerticalBottomOverflow({
      contentBottom: el.getBoundingClientRect().bottom,
      viewportHeight: window.innerHeight,
      bottomInset,
      scrollY: window.scrollY,
      scrollHeight: document.documentElement.scrollHeight,
    });
    setShowBottomFade((prev) => (prev === next ? prev : next));
  }, [loading, visibleSplits.length]);

  useEffect(() => {
    updateSplitsBottomFade();
    const rafId =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame(updateSplitsBottomFade)
        : null;
    const el = splitsListRef.current;
    let observer: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateSplitsBottomFade);
      observer.observe(el);
    }
    window.addEventListener('scroll', updateSplitsBottomFade, { passive: true });
    window.addEventListener('resize', updateSplitsBottomFade, { passive: true });
    return () => {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      observer?.disconnect();
      window.removeEventListener('scroll', updateSplitsBottomFade);
      window.removeEventListener('resize', updateSplitsBottomFade);
    };
  }, [loading, visibleSplits.length, filter, selectedBalanceSide, updateSplitsBottomFade]);

  const handleCopyReminder = async (
    split: ReceiptSplit,
    recipientName: string,
    amountCents: number,
  ) => {
    const payer = split.participants.find((p) => p.id === split.paidById);
    const payerIsCurrentUser = payer
      ? isCurrentUserParticipant(payer, profile.uid)
      : false;
    const payerEmail = payerIsCurrentUser ? profile.eTransferEmail?.trim() || '' : '';
    const amountLabel = formatCents(amountCents, split.currency);
    const message = `Hi ${recipientName}, quick reminder for ${split.title}: ${amountLabel}${
      payerEmail ? ` via Interac e-Transfer to ${payerEmail}` : ''
    }.`;

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(message);
        onToast?.(`Copied reminder for ${recipientName} (${amountLabel})`);
      } else {
        onToast?.(`Reminder: ${recipientName} owes ${amountLabel}`);
      }
    } catch {
      onToast?.(`Reminder: ${recipientName} owes ${amountLabel}`);
    }
  };

  return (
    <div className="space-y-6 pb-28 md:pb-14">
      {/* Subtle Editorial Greeting */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.38, ease: APPLE_EASE }}
        className="flex items-baseline justify-between gap-3"
      >
        <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-[#3F1C16] dark:text-[#F7F2EC] truncate">
          Welcome back, {firstName}
        </h1>
        <span className="text-xs font-medium text-[#846A63] dark:text-[#A9978E] shrink-0">
          {openSplits.length} open
        </span>
      </motion.div>

      {/* Apple Card-inspired Warm Ceramic Hero Card — Net Position & Sculpted Glass Capsule */}
      {(() => {
        const {
          owedToYouCents,
          youOweCents,
          netCents,
          owedPercent,
          owePercent,
          owedItems,
          oweItems,
        } = balanceSummary;
        const totalMovementCents = owedToYouCents + youOweCents;
        const isAllClear = totalMovementCents === 0;
        const isPositive = netCents > 0;
        const isNegative = netCents < 0;

        const signedNetLabel = isPositive
          ? `+${formatCents(netCents, profile.defaultCurrency)}`
          : isNegative
            ? `−${formatCents(Math.abs(netCents), profile.defaultCurrency)}`
            : formatCents(0, profile.defaultCurrency);

        const badgeLabel = isPositive
          ? 'Owed to you'
          : isNegative
            ? 'You owe'
            : isAllClear
              ? 'All clear'
              : 'Even balance';

        const owedMeta =
          owedItems.length === 0
            ? 'No pending shares'
            : owedItems.every((i) => i.kind === 'group')
              ? `${owedItems.length} group${owedItems.length === 1 ? '' : 's'}`
              : `${owedItems.length} pending`;

        const oweMeta =
          oweItems.length === 0
            ? 'Nothing owed'
            : oweItems.every((i) => i.kind === 'group')
              ? `${oweItems.length} group${oweItems.length === 1 ? '' : 's'}`
              : `${oweItems.length} item${oweItems.length === 1 ? '' : 's'}`;

        const activeItems =
          selectedBalanceSide === 'owed'
            ? owedItems
            : selectedBalanceSide === 'owe'
              ? oweItems
              : [];

        return (
          <TiltHeroCard className="p-5 sm:p-6">
            <div className="space-y-4">
              {/* Top Net Balance Header */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[11px] font-semibold tracking-[0.12em] uppercase text-[#6C4D46] dark:text-[#D7CBC2]/80">
                    {isAllClear ? 'All Settled Up' : 'Net Balance'}
                  </p>

                  <span
                    data-hero-net-badge="true"
                    className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 ${
                      isPositive || isAllClear
                        ? 'bg-[#E9F1EC] dark:bg-emerald-950/60 text-[#2D7A5E] dark:text-emerald-300'
                        : isNegative
                          ? 'bg-[#F9EBEB] dark:bg-[#B63E42]/20 text-[#9C3236] dark:text-[#F2A0A3]'
                          : 'bg-white/85 dark:bg-[#2A2622] text-[#3F1C16] dark:text-[#F7F2EC] border border-[#3F1C16]/[0.08] dark:border-white/[0.12]'
                    }`}
                  >
                    {badgeLabel}
                  </span>
                </div>

                <EditorialBalance
                  value={signedNetLabel}
                  tone={isPositive ? 'positive' : isNegative ? 'negative' : 'zero'}
                  currencyCode={profile.defaultCurrency}
                />
              </div>

              {/* Sculpted Glass Capsule Balance Bar */}
              <div className="space-y-2" data-hero-balance-bar="sculpted-capsule">
                <div
                  className="cupertino-glass-track h-4 rounded-full p-[3px] flex items-center gap-[3px]"
                  role="img"
                  aria-label={
                    isAllClear
                      ? '100% settled'
                      : `${owedPercent}% coming in, ${owePercent}% going out`
                  }
                >
                  {owedPercent > 0 && (
                    <motion.div
                      initial={false}
                      animate={{
                        width: `${owedPercent}%`,
                        opacity: selectedBalanceSide === 'owe' ? 0.35 : 1,
                      }}
                      transition={{ duration: 0.45, ease: APPLE_EASE }}
                      className={`cupertino-seg-sage cupertino-seg-specular h-full rounded-full ${
                        selectedBalanceSide !== 'owe' &&
                        (isAllClear || owedPercent >= owePercent || selectedBalanceSide === 'owed')
                          ? 'cupertino-glow-sage'
                          : ''
                      }`}
                    />
                  )}
                  {owedPercent > 0 && owePercent > 0 && (
                    <div
                      aria-hidden="true"
                      className="w-[3px] h-full rounded-full shrink-0 bg-[#F8F6F1] dark:bg-[#2A2622] opacity-90"
                    />
                  )}
                  {owePercent > 0 && (
                    <motion.div
                      initial={false}
                      animate={{
                        width: `${owePercent}%`,
                        opacity: selectedBalanceSide === 'owed' ? 0.35 : 1,
                      }}
                      transition={{ duration: 0.45, ease: APPLE_EASE }}
                      className={`cupertino-seg-coral cupertino-seg-specular h-full rounded-full ${
                        selectedBalanceSide !== 'owed' &&
                        (owePercent > owedPercent || selectedBalanceSide === 'owe')
                          ? 'cupertino-glow-coral'
                          : ''
                      }`}
                    />
                  )}
                </div>

                <div className="flex items-center justify-between text-xs font-medium text-[#6C4D46] dark:text-[#A9978E]">
                  <span>{isAllClear ? '100% settled' : `${owedPercent}% coming in`}</span>
                  <span>
                    {isAllClear
                      ? `${formatCents(0, profile.defaultCurrency)} pending`
                      : `${owePercent}% going out`}
                  </span>
                </div>
              </div>

              {/* Two Interactive Directional Stat Tiles */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  data-balance-tile="owed"
                  aria-pressed={selectedBalanceSide === 'owed'}
                  onClick={() =>
                    setSelectedBalanceSide((prev) => (prev === 'owed' ? null : 'owed'))
                  }
                  className={`rounded-2xl p-3 text-left cursor-pointer cupertino-hero-tile ${
                    selectedBalanceSide === 'owed' ? 'cupertino-hero-tile-active' : ''
                  }`}
                >
                  <div className="flex items-center gap-1 text-xs font-semibold text-[#2D7A5E] dark:text-emerald-300">
                    <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                    <span>You&apos;re owed</span>
                  </div>
                  <div className="font-money text-lg font-bold text-[#3F1C16] dark:text-[#F8F6F1] mt-1 leading-tight">
                    {formatCents(owedToYouCents, profile.defaultCurrency)}
                  </div>
                  <div className="text-xs text-[#846A63] dark:text-[#A9978E] mt-0.5 truncate">
                    {owedMeta}
                  </div>
                </button>

                <button
                  type="button"
                  data-balance-tile="owe"
                  aria-pressed={selectedBalanceSide === 'owe'}
                  onClick={() =>
                    setSelectedBalanceSide((prev) => (prev === 'owe' ? null : 'owe'))
                  }
                  className={`rounded-2xl p-3 text-left cursor-pointer cupertino-hero-tile ${
                    selectedBalanceSide === 'owe' ? 'cupertino-hero-tile-active' : ''
                  }`}
                >
                  <div className="flex items-center gap-1 text-xs font-semibold text-[#9C3236] dark:text-[#F2A0A3]">
                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                    <span>You owe</span>
                  </div>
                  <div className="font-money text-lg font-bold text-[#3F1C16] dark:text-[#F8F6F1] mt-1 leading-tight">
                    {formatCents(youOweCents, profile.defaultCurrency)}
                  </div>
                  <div className="text-xs text-[#846A63] dark:text-[#A9978E] mt-0.5 truncate">
                    {oweMeta}
                  </div>
                </button>
              </div>

              {/* Expandable Breakdown Strip */}
              <AnimatePresence initial={false}>
                {selectedBalanceSide !== null && (
                  <motion.div
                    key={selectedBalanceSide}
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18, ease: APPLE_EASE }}
                    data-hero-breakdown={selectedBalanceSide}
                    className="rounded-2xl p-2.5 bg-white/85 dark:bg-[#26221E]/90 border border-[#3F1C16]/[0.08] dark:border-white/[0.1] space-y-1.5"
                  >
                    {activeItems.length === 0 ? (
                      <p className="text-xs text-[#6C4D46] dark:text-[#D7CBC2] px-1.5 py-1">
                        {selectedBalanceSide === 'owed'
                          ? 'No one owes you anything right now.'
                          : 'You don\u2019t owe anything right now.'}
                      </p>
                    ) : (
                      activeItems.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            if (item.kind === 'group' && item.groupId) {
                              onOpenGroupDetail(item.groupId);
                            } else if (item.kind === 'split' && item.splitId) {
                              onOpenQuickSplit({ splitId: item.splitId });
                            }
                          }}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-left hover:bg-[#3F1C16]/[0.04] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#3F1C16] dark:text-[#F7F2EC] truncate">
                              {item.label}
                            </div>
                            <div className="text-[11px] text-[#846A63] dark:text-[#A9978E] truncate">
                              {item.kind === 'group' ? 'Group balance' : item.sublabel || 'Quick Split'}
                            </div>
                          </div>
                          <span className="font-money text-xs font-bold text-[#3F1C16] dark:text-[#F8F6F1] shrink-0">
                            {formatCents(item.amountCents, profile.defaultCurrency)}
                          </span>
                        </button>
                      ))
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </TiltHeroCard>
        );
      })()}

      {/* Two Primary Tactile Pill Action Buttons */}
      <section className="grid grid-cols-2 gap-3">
        <motion.button
          type="button"
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.97 }}
          transition={APPLE_SPRING}
          onClick={() => onOpenQuickSplit({ autoScan: true })}
          className="inline-flex items-center justify-center gap-2.5 py-3.5 px-5 rounded-full bg-[#3F1C16] hover:bg-[#53261E] dark:bg-[#F7F2EC] dark:hover:bg-white text-[#F8F6F1] dark:text-[#171211] font-display font-semibold text-sm sm:text-[15px] shadow-[0_10px_24px_-12px_rgba(63, 28, 22,0.45)] cursor-pointer min-h-[50px]"
        >
          <ScanLine className="w-[18px] h-[18px] shrink-0" />
          <span>Scan Receipt</span>
        </motion.button>

        <motion.button
          type="button"
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.97 }}
          transition={APPLE_SPRING}
          onClick={() => onOpenQuickSplit({ autoScan: false })}
          className="inline-flex items-center justify-center gap-2.5 py-3.5 px-5 rounded-full cupertino-card hover:border-[#3F1C16]/20 dark:hover:border-white/20 text-[#3F1C16] dark:text-[#F7F2EC] font-display font-semibold text-sm sm:text-[15px] cursor-pointer min-h-[50px]"
        >
          <Plus className="w-[18px] h-[18px] shrink-0" />
          <span>Quick Split</span>
        </motion.button>
      </section>

      {/* Horizontal Your Groups Pill Strip */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-base font-bold text-[#3F1C16] dark:text-[#F7F2EC]">
            Your Groups
          </h2>
          <button
            type="button"
            onClick={onOpenGroups}
            className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#846A63] dark:text-[#A9978E] hover:text-[#3F1C16] dark:hover:text-[#F7F2EC] transition-colors cursor-pointer"
          >
            See All
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div
          ref={groupsScrollRef}
          onScroll={updateGroupsFade}
          data-groups-overflow-container="true"
          data-fade-left={groupsFade.canScrollLeft ? 'true' : 'false'}
          data-fade-right={groupsFade.canScrollRight ? 'true' : 'false'}
          className="flex items-center gap-2.5 overflow-x-auto no-scrollbar home-horizontal-fade py-1 -my-1 -mx-1 px-1"
        >
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={onOpenCreateGroup}
            className="shrink-0 inline-flex items-center gap-1.5 pl-3 pr-4 py-2 rounded-full border border-dashed border-[#3F1C16]/20 dark:border-white/20 bg-transparent hover:bg-[#EFEBE4]/70 dark:hover:bg-white/[0.05] text-xs font-semibold text-[#6C4D46] dark:text-[#D7CBC2] transition-colors cursor-pointer min-h-[40px]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Group</span>
          </motion.button>

          {groups.map((group) => (
            <motion.button
              key={group.id}
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              transition={APPLE_SPRING}
              onClick={() => onOpenGroupDetail(group.id)}
              className="shrink-0 inline-flex items-center gap-2 pl-1.5 pr-4 py-1.5 rounded-full cupertino-card hover:border-[#3F1C16]/20 dark:hover:border-white/20 transition-colors cursor-pointer min-h-[40px]"
            >
              <GroupCategoryBadge category={group.category} size="sm" />
              <span className="font-display text-xs sm:text-[13px] font-semibold text-[#3F1C16] dark:text-[#F7F2EC] max-w-[140px] truncate">
                {group.name}
              </span>
            </motion.button>
          ))}
        </div>
      </section>

      {/* Splits Action Queue (Title-less Segmented Control) */}
      <section>
        {!loading && splits.length > 0 && (
          <div
            role="tablist"
            aria-label="Filter splits"
            className="grid grid-cols-3 p-1 rounded-full bg-[#EFEBE4] dark:bg-[#2B221F] border border-[#3F1C16]/[0.07] dark:border-white/[0.08] mb-3.5"
          >
            {(
              [
                { key: 'open', label: 'Open', count: openSplits.length, showDot: true },
                { key: 'all', label: 'All', count: splits.length, showDot: false },
                { key: 'settled', label: 'Settled', count: settledSplits.length, showDot: false },
              ] as const
            ).map((tab) => {
              const active = filter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-filter-tab={tab.key}
                  onClick={() => setFilter(tab.key)}
                  className={`relative flex items-center justify-center py-2 px-3 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'text-[#3F1C16] dark:text-[#F7F2EC]'
                      : 'text-[#846A63] dark:text-[#A9978E] hover:text-[#3F1C16] dark:hover:text-[#F7F2EC]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="home-splits-filter-pill"
                      data-filter-pill="active"
                      transition={APPLE_SPRING}
                      className="absolute inset-0 rounded-full bg-[#FFFFFF] dark:bg-[#221B19] shadow-[0_1px_3px_rgba(63, 28, 22,0.1)] dark:shadow-[0_1px_4px_rgba(0,0,0,0.45)] border border-[#3F1C16]/[0.06] dark:border-white/[0.08]"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center justify-center gap-1.5">
                    {tab.showDot && tab.count > 0 && (
                      <span
                        aria-hidden="true"
                        className="w-1.5 h-1.5 rounded-full bg-[#B63E42] shrink-0"
                      />
                    )}
                    <span>{tab.label}</span>
                    <span className={`font-money text-[11px] ${active ? 'opacity-70' : 'opacity-60'}`}>
                      {tab.count}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-[82px] rounded-[22px] bg-[#FFFFFF]/70 dark:bg-[#221B19]/70 border border-[#3F1C16]/[0.06] dark:border-white/[0.06] animate-pulse"
              />
            ))}
          </div>
        ) : splits.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: APPLE_EASE }}
            className="cupertino-card rounded-[28px] p-9 text-center"
          >
            <div className="w-12 h-12 mx-auto rounded-full bg-[#F6E2E2] dark:bg-[#B63E42]/20 text-[#9C3236] dark:text-[#F2A0A3] flex items-center justify-center mb-3.5">
              <Receipt className="w-5 h-5" />
            </div>
            <h3 className="font-display text-base font-bold text-[#3F1C16] dark:text-[#F7F2EC]">
              No receipt splits yet
            </h3>
            <p className="text-sm text-[#846A63] dark:text-[#A9978E] mt-1 max-w-xs mx-auto leading-relaxed">
              Scan a restaurant receipt or start a quick manual split to keep every penny fair.
            </p>
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => onOpenQuickSplit({ autoScan: true })}
              className="mt-5 inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#3F1C16] hover:bg-[#53261E] dark:bg-[#F7F2EC] dark:hover:bg-white text-[#F8F6F1] dark:text-[#171211] text-sm font-semibold transition-colors cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              Scan your first receipt
            </motion.button>
          </motion.div>
        ) : (
          <AnimatePresence mode="wait" initial={false}>
            {visibleSplits.length === 0 ? (
              <motion.div
                key={`empty-${filter}`}
                initial={{ opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.98 }}
                transition={{ duration: 0.24, ease: APPLE_EASE }}
                className="cupertino-card rounded-[24px] p-7 text-center"
              >
                <motion.div
                  initial={{ scale: 0.7, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={APPLE_SPRING}
                  className="w-11 h-11 mx-auto rounded-full bg-[#E9F1EC] dark:bg-emerald-950/50 text-[#2D7A5E] dark:text-emerald-300 flex items-center justify-center mb-2.5"
                >
                  <Check className="w-5 h-5" />
                </motion.div>
                <h3 className="font-display text-sm font-bold text-[#3F1C16] dark:text-[#F7F2EC]">
                  {filter === 'open' ? 'All caught up!' : 'No settled splits yet'}
                </h3>
                <p className="text-xs text-[#846A63] dark:text-[#A9978E] mt-1 max-w-xs mx-auto leading-relaxed">
                  {filter === 'open'
                    ? 'Every split is settled. Switch to All or Settled to review past bills.'
                    : 'Once everyone pays up on a split, it will appear here.'}
                </p>
              </motion.div>
            ) : (
              <motion.div
                ref={splitsListRef}
                key={`list-${filter}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: APPLE_EASE }}
                className="space-y-3"
              >
                <AnimatePresence initial={false} mode="popLayout">
                  {visibleSplits.map((split, index) => {
                    const isSettled = getEffectiveStatus(split) === 'settled';
                    const isGroupSplit = Boolean(split.groupId?.trim());
                    const linkedGroupName = isGroupSplit
                      ? groupNameById.get(split.groupId.trim()) || ''
                      : '';
                    const opensGroupDetail = isGroupSplit && Boolean(linkedGroupName);
                    const handleOpenSplit = () => {
                      if (opensGroupDetail && onOpenGroupSplit) {
                        onOpenGroupSplit(split);
                      } else {
                        onOpenQuickSplit({ splitId: split.id });
                      }
                    };

                    if (isGroupSplit) {
                      return (
                        <motion.div
                          key={split.id}
                          layout="position"
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.96, y: -8 }}
                          transition={{
                            duration: 0.3,
                            delay: Math.min(index * 0.035, 0.2),
                            ease: APPLE_EASE,
                            layout: APPLE_SPRING,
                          }}
                          whileHover={{ y: -1.5 }}
                          data-split-action={opensGroupDetail ? 'group-detail' : 'quick-split'}
                          onClick={handleOpenSplit}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleOpenSplit();
                            }
                          }}
                          className="group cupertino-card hover:border-[#3F1C16]/15 dark:hover:border-white/15 rounded-[22px] p-4 sm:p-5 space-y-3 transition-colors cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <span className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 bg-[#EEF2F6] dark:bg-sky-950/50 text-[#3B5978] dark:text-sky-300">
                                <Users className="w-[18px] h-[18px]" />
                              </span>

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                  <h3 className="font-display text-[15px] font-bold text-[#3F1C16] dark:text-[#F7F2EC] truncate">
                                    {split.title}
                                  </h3>
                                  <span
                                    data-split-kind="group"
                                    className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wide max-w-[150px] truncate bg-[#EEF2F6] dark:bg-sky-950/50 text-[#3B5978] dark:text-sky-300 border border-[#3B5978]/15 dark:border-sky-400/20"
                                  >
                                    {linkedGroupName ? `Group · ${linkedGroupName}` : 'Group'}
                                  </span>
                                </div>
                                <p className="text-xs text-[#846A63] dark:text-[#A9978E] mt-0.5 truncate">
                                  {split.items.length} item{split.items.length === 1 ? '' : 's'} ·{' '}
                                  {formatRelativeTime(split.updatedAtMs)}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-start gap-2 shrink-0">
                              <div className="text-right">
                                <div className="font-money text-[15px] font-bold text-[#3F1C16] dark:text-[#F7F2EC]">
                                  {formatCents(split.totalCents, split.currency)}
                                </div>
                                <span
                                  data-status-readonly="true"
                                  title="Group expense status is managed inside the group"
                                  className={`mt-1 inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                                    isSettled
                                      ? 'bg-[#EFEBE4] dark:bg-[#302623] text-[#6C4D46] dark:text-[#D7CBC2]'
                                      : 'bg-[#F9EBEB] dark:bg-[#B63E42]/20 text-[#9C3236] dark:text-[#F2A0A3]'
                                  }`}
                                >
                                  {isSettled ? 'Settled' : 'Pending'}
                                </span>
                              </div>

                              <span
                                aria-hidden="true"
                                data-split-trailing="group-chevron"
                                className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#A9978E] group-hover:text-[#3B5978] dark:group-hover:text-sky-300 transition-colors shrink-0"
                              >
                                <ChevronRight className="w-4 h-4" />
                              </span>
                            </div>
                          </div>

                          <div className="pt-2.5 border-t border-[#3F1C16]/[0.07] dark:border-white/[0.08] flex items-center justify-between gap-2">
                            <span className="text-xs text-[#846A63] dark:text-[#A9978E]">
                              Managed in group
                            </span>
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.96 }}
                              transition={APPLE_SPRING}
                              data-open-group-cta="true"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenSplit();
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#EEF2F6] hover:bg-[#E2E8F0] dark:bg-sky-950/50 dark:hover:bg-sky-900/50 text-[#3B5978] dark:text-sky-300 transition-colors cursor-pointer"
                            >
                              <span>Open in {linkedGroupName || 'Group'}</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </motion.button>
                          </div>
                        </motion.div>
                      );
                    }

                    if (isSettled) {
                      return (
                        <motion.div
                          key={split.id}
                          layout="position"
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.96, y: -8 }}
                          transition={{
                            duration: 0.3,
                            delay: Math.min(index * 0.035, 0.2),
                            ease: APPLE_EASE,
                            layout: APPLE_SPRING,
                          }}
                          whileHover={{ y: -1.5 }}
                          data-split-action="quick-split"
                          onClick={handleOpenSplit}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleOpenSplit();
                            }
                          }}
                          className="group cupertino-card hover:border-[#3F1C16]/15 dark:hover:border-white/15 rounded-[22px] p-4 sm:p-5 transition-colors cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <span className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 bg-[#E9F1EC] dark:bg-emerald-950/50 text-[#2D7A5E] dark:text-emerald-300">
                                <Check className="w-[18px] h-[18px]" />
                              </span>

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <h3 className="font-display text-[15px] font-bold text-[#3F1C16] dark:text-[#F7F2EC] truncate">
                                    {split.title}
                                  </h3>
                                  <span
                                    data-split-kind="quick"
                                    className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wide bg-[#F5F3EE] dark:bg-white/[0.07] text-[#6C4D46] dark:text-[#D7CBC2] border border-[#3F1C16]/[0.08] dark:border-white/[0.08]"
                                  >
                                    Quick
                                  </span>
                                </div>
                                <p className="text-xs text-[#846A63] dark:text-[#A9978E] mt-0.5 truncate">
                                  {split.items.length} item{split.items.length === 1 ? '' : 's'} ·{' '}
                                  {formatRelativeTime(split.updatedAtMs)}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-start gap-2 shrink-0">
                              <div className="text-right">
                                <div className="font-money text-[15px] font-bold text-[#3F1C16] dark:text-[#F7F2EC]">
                                  {formatCents(split.totalCents, split.currency)}
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleSplitStatus(split);
                                  }}
                                  className="mt-1 inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold transition-colors cursor-pointer bg-[#EFEBE4] dark:bg-[#302623] text-[#6C4D46] dark:text-[#D7CBC2] hover:bg-[#E5DFD6] dark:hover:bg-[#35312C]"
                                >
                                  Settled
                                </button>
                              </div>

                              <button
                                type="button"
                                aria-label={`Delete ${split.title}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteSplit(split);
                                }}
                                className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#A9978E] hover:text-[#B63E42] hover:bg-[#F9EBEB] dark:hover:bg-[#B63E42]/15 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </motion.div>
                      );
                    }

                    const splitCalc = computeSplitBreakdown({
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
                      calc: splitCalc,
                    });
                    const owingRows = splitCalc.perPerson.filter(
                      (r) => !r.isPayer && r.totalCents > 0,
                    );
                    const unpaidRows = owingRows.filter(
                      (r) => !summary.settledSet.has(r.participant.id),
                    );
                    const firstUnpaid = unpaidRows[0];
                    const progressPct =
                      summary.owingCount > 0
                        ? Math.round((summary.settledCount / summary.owingCount) * 100)
                        : 0;

                    return (
                      <motion.div
                        key={split.id}
                        layout="position"
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.96, y: -8 }}
                        transition={{
                          duration: 0.3,
                          delay: Math.min(index * 0.035, 0.2),
                          ease: APPLE_EASE,
                          layout: APPLE_SPRING,
                        }}
                        whileHover={{ y: -1.5 }}
                        data-split-action="quick-split"
                        onClick={handleOpenSplit}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleOpenSplit();
                          }
                        }}
                        className="group cupertino-card hover:border-[#3F1C16]/15 dark:hover:border-white/15 rounded-[22px] p-4 sm:p-5 space-y-3 transition-colors cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <span className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 bg-[#F6E2E2] dark:bg-[#B63E42]/20 text-[#9C3236] dark:text-[#F2A0A3]">
                              <Receipt className="w-[18px] h-[18px]" />
                            </span>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <h3 className="font-display text-[15px] font-bold text-[#3F1C16] dark:text-[#F7F2EC] truncate">
                                  {split.title}
                                </h3>
                                <span
                                  data-split-kind="quick"
                                  className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wide bg-[#F5F3EE] dark:bg-white/[0.07] text-[#6C4D46] dark:text-[#D7CBC2] border border-[#3F1C16]/[0.08] dark:border-white/[0.08]"
                                >
                                  Quick
                                </span>
                              </div>
                              <p className="text-xs text-[#846A63] dark:text-[#A9978E] mt-0.5 truncate">
                                {summary.owingCount > 0
                                  ? `${summary.settledCount}/${summary.owingCount} paid · ${formatRelativeTime(split.updatedAtMs)}`
                                  : `${split.items.length} item${split.items.length === 1 ? '' : 's'} · ${formatRelativeTime(split.updatedAtMs)}`}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-start gap-2 shrink-0">
                            <div className="text-right">
                              {summary.remainingCents > 0 ? (
                                <>
                                  <div className="font-money text-[15px] font-bold text-[#2D7A5E] dark:text-emerald-300">
                                    +{formatCents(summary.remainingCents, split.currency)} left
                                  </div>
                                  <div className="font-money text-xs text-[#846A63] dark:text-[#A9978E] mt-0.5">
                                    of {formatCents(split.totalCents, split.currency)}
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div className="font-money text-[15px] font-bold text-[#3F1C16] dark:text-[#F7F2EC]">
                                    {formatCents(split.totalCents, split.currency)}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onToggleSplitStatus(split);
                                    }}
                                    className="mt-1 inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold transition-colors cursor-pointer bg-[#F9EBEB] dark:bg-[#B63E42]/20 text-[#9C3236] dark:text-[#F2A0A3] hover:bg-[#F3D5D6] dark:hover:bg-[#B63E42]/30"
                                  >
                                    Pending
                                  </button>
                                </>
                              )}
                            </div>

                            <button
                              type="button"
                              aria-label={`Delete ${split.title}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteSplit(split);
                              }}
                              className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#A9978E] hover:text-[#B63E42] hover:bg-[#F9EBEB] dark:hover:bg-[#B63E42]/15 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {summary.owingCount > 0 && (
                          <div className="h-1.5 rounded-full bg-[#EFEBE4] dark:bg-[#2B221F] overflow-hidden">
                            <motion.div
                              initial={false}
                              animate={{ width: `${progressPct}%` }}
                              transition={{ duration: 0.45, ease: APPLE_EASE }}
                              className="h-full rounded-full bg-[#2D7A5E] dark:bg-emerald-400"
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        )}

                        {owingRows.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {owingRows.map((row) => {
                              const paid = summary.settledSet.has(row.participant.id);
                              return paid ? (
                                <motion.button
                                  key={row.participant.id}
                                  layout
                                  whileTap={{ scale: 0.96 }}
                                  transition={APPLE_SPRING}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleParticipantSettled?.(split, row.participant.id);
                                  }}
                                  title={`Mark ${row.participant.name} as unpaid`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-[#E9F1EC] dark:bg-emerald-950/50 text-[#2D7A5E] dark:text-emerald-300 hover:bg-[#DCE9E1] dark:hover:bg-emerald-900/50 transition-colors cursor-pointer"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>{row.participant.name}</span>
                                </motion.button>
                              ) : (
                                <motion.button
                                  key={row.participant.id}
                                  layout
                                  whileTap={{ scale: 0.96 }}
                                  transition={APPLE_SPRING}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleParticipantSettled?.(split, row.participant.id);
                                  }}
                                  title={`Mark ${row.participant.name} as paid`}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#F9EBEB] dark:bg-[#B63E42]/20 text-[#9C3236] dark:text-[#F2A0A3] hover:bg-[#F3D5D6] dark:hover:bg-[#B63E42]/30 transition-colors cursor-pointer"
                                >
                                  <span
                                    aria-hidden="true"
                                    className="w-1.5 h-1.5 rounded-full bg-[#B63E42]"
                                  />
                                  <span>
                                    {row.participant.name} ·{' '}
                                    <span className="font-money">
                                      {formatCents(row.totalCents, split.currency)}
                                    </span>
                                  </span>
                                </motion.button>
                              );
                            })}
                          </div>
                        )}

                        <div className="pt-2.5 border-t border-[#3F1C16]/[0.07] dark:border-white/[0.08] flex items-center gap-2">
                          {firstUnpaid ? (
                            <>
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.96 }}
                                transition={APPLE_SPRING}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleParticipantSettled?.(split, firstUnpaid.participant.id);
                                }}
                                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-full text-xs font-semibold bg-[#E9F1EC] hover:bg-[#DCE9E1] dark:bg-emerald-950/50 dark:hover:bg-emerald-900/50 text-[#2D7A5E] dark:text-emerald-300 transition-colors cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Mark {firstUnpaid.participant.name} Paid</span>
                              </motion.button>
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.96 }}
                                transition={APPLE_SPRING}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleCopyReminder(
                                    split,
                                    firstUnpaid.participant.name,
                                    firstUnpaid.totalCents,
                                  );
                                }}
                                className="inline-flex items-center justify-center gap-1.5 py-2 px-3.5 rounded-full text-xs font-semibold border border-[#3F1C16]/[0.09] dark:border-white/[0.1] bg-[#FFFFFF] dark:bg-[#221B19] text-[#6C4D46] dark:text-[#D7CBC2] hover:border-[#3F1C16]/20 dark:hover:border-white/20 transition-colors cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5" />
                                <span>Remind</span>
                              </motion.button>
                            </>
                          ) : (
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.96 }}
                              transition={APPLE_SPRING}
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleSplitStatus(split);
                              }}
                              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-full text-xs font-semibold bg-[#E9F1EC] hover:bg-[#DCE9E1] dark:bg-emerald-950/50 dark:hover:bg-emerald-900/50 text-[#2D7A5E] dark:text-emerald-300 transition-colors cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Mark Settled</span>
                            </motion.button>
                          )}
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </motion.div>
            )}
          </AnimatePresence>
        )}

        {!loading && visibleSplits.length > 0 && (
          <div
            aria-hidden="true"
            data-splits-bottom-fade="true"
            data-visible={showBottomFade ? 'true' : 'false'}
            className={`fixed bottom-0 left-0 right-0 z-30 h-24 md:h-16 pointer-events-none home-bottom-fade transition-opacity duration-200 ${
              showBottomFade ? 'opacity-100' : 'opacity-0'
            }`}
          />
        )}
      </section>
    </div>
  );
}
