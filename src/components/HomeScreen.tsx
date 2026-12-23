import { motion } from 'framer-motion';
import {
  Camera,
  ChevronRight,
  Plus,
  Receipt,
  ScanLine,
  Trash2,
} from 'lucide-react';
import type {
  ExpenseGroup,
  ReceiptSplit,
  UserProfile,
} from '../types/chopsteaks';
import {
  computeSplitBreakdown,
  computeSplitSettlementSummary,
  formatCents,
  formatRelativeTime,
  getFirstName,
} from '../lib/math';
import { AvatarStack, GroupCategoryBadge } from './AvatarBadge';
import {
  APPLE_EASE,
  APPLE_SPRING,
  SettlementRing,
  TiltHeroCard,
} from './MotionPrimitives';

interface HomeScreenProps {
  profile: UserProfile;
  splits: ReceiptSplit[];
  groups: ExpenseGroup[];
  groupSplitStatuses?: Readonly<Record<string, 'open' | 'settled'>>;
  loading: boolean;
  onOpenQuickSplit: (opts?: { splitId?: string; autoScan?: boolean }) => void;
  onOpenGroupSplit?: (split: ReceiptSplit) => void;
  onOpenGroups: () => void;
  onOpenGroupDetail: (groupId: string) => void;
  onOpenCreateGroup: () => void;
  onOpenSettings: () => void;
  onToggleSplitStatus: (split: ReceiptSplit) => void;
  onDeleteSplit: (split: ReceiptSplit) => void;
}

export function HomeScreen({
  profile,
  splits,
  groups,
  groupSplitStatuses,
  loading,
  onOpenQuickSplit,
  onOpenGroupSplit,
  onOpenGroups,
  onOpenGroupDetail,
  onOpenCreateGroup,
  onToggleSplitStatus,
  onDeleteSplit,
}: HomeScreenProps) {
  const groupNameById = new Map(groups.map((g) => [g.id, g.name]));
  const getEffectiveStatus = (split: ReceiptSplit): 'open' | 'settled' =>
    split.groupId?.trim() && groupSplitStatuses?.[split.id]
      ? groupSplitStatuses[split.id]
      : split.status;
  const openSplits = splits.filter((s) => getEffectiveStatus(s) === 'open');
  const settledSplits = splits.filter((s) => getEffectiveStatus(s) === 'settled');
  const openTotalCents = openSplits.reduce((sum, s) => sum + s.totalCents, 0);
  const settledPercent =
    splits.length > 0 ? Math.round((settledSplits.length / splits.length) * 100) : 100;
  const firstName = getFirstName(profile.billDisplayName || profile.displayName);

  return (
    <div className="space-y-6 pb-28 md:pb-14">
      {/* Subtle Editorial Greeting */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.38, ease: APPLE_EASE }}
        className="flex items-baseline justify-between gap-3"
      >
        <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-[#1C1917] dark:text-[#F5F5F4] truncate">
          Welcome back, {firstName}
        </h1>
        <span className="text-xs font-medium text-[#78716C] dark:text-[#A8A29E] shrink-0">
          {openSplits.length} open
        </span>
      </motion.div>

      {/* Apple Card-inspired Warm Ceramic Hero Card */}
      <TiltHeroCard className="p-6 sm:p-7">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-[0.12em] uppercase text-[#57534E] dark:text-[#D6D3CD]/80">
              Open Splits
            </p>
            <div className="font-money text-4xl sm:text-[44px] font-bold tracking-tight text-[#1C1917] dark:text-[#FAF9F6] mt-1.5 leading-none">
              {formatCents(openTotalCents, profile.defaultCurrency)}
            </div>
            <p className="text-xs sm:text-sm font-medium text-[#57534E] dark:text-[#D6D3CD]/80 mt-3.5">
              Across {groups.length} active group{groups.length === 1 ? '' : 's'} ·{' '}
              {settledSplits.length} settled
            </p>
          </div>

          <SettlementRing
            percentage={settledPercent}
            label={splits.length === 0 ? 'all clear' : 'settled'}
            size={92}
            strokeWidth={7}
          />
        </div>
      </TiltHeroCard>

      {/* Two Primary Tactile Pill Action Buttons */}
      <section className="grid grid-cols-2 gap-3">
        <motion.button
          type="button"
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.97 }}
          transition={APPLE_SPRING}
          onClick={() => onOpenQuickSplit({ autoScan: true })}
          className="inline-flex items-center justify-center gap-2.5 py-3.5 px-5 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] font-display font-semibold text-sm sm:text-[15px] shadow-[0_10px_24px_-12px_rgba(28,25,23,0.45)] cursor-pointer min-h-[50px]"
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
          className="inline-flex items-center justify-center gap-2.5 py-3.5 px-5 rounded-full cupertino-card hover:border-[#1C1917]/20 dark:hover:border-white/20 text-[#1C1917] dark:text-[#F5F5F4] font-display font-semibold text-sm sm:text-[15px] cursor-pointer min-h-[50px]"
        >
          <Plus className="w-[18px] h-[18px] shrink-0" />
          <span>Quick Split</span>
        </motion.button>
      </section>

      {/* Horizontal Your Groups Pill Strip */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F5F4]">
            Your Groups
          </h2>
          <button
            type="button"
            onClick={onOpenGroups}
            className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#F5F5F4] transition-colors cursor-pointer"
          >
            See All
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={onOpenCreateGroup}
            className="shrink-0 inline-flex items-center gap-1.5 pl-3 pr-4 py-2 rounded-full border border-dashed border-[#1C1917]/20 dark:border-white/20 bg-transparent hover:bg-[#EFECE6]/70 dark:hover:bg-white/[0.05] text-xs font-semibold text-[#57534E] dark:text-[#D6D3CD] transition-colors cursor-pointer min-h-[40px]"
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
              className="shrink-0 inline-flex items-center gap-2 pl-1.5 pr-4 py-1.5 rounded-full cupertino-card hover:border-[#1C1917]/20 dark:hover:border-white/20 transition-colors cursor-pointer min-h-[40px]"
            >
              <GroupCategoryBadge category={group.category} size="sm" />
              <span className="font-display text-xs sm:text-[13px] font-semibold text-[#1C1917] dark:text-[#F5F5F4] max-w-[140px] truncate">
                {group.name}
              </span>
            </motion.button>
          ))}
        </div>
      </section>

      {/* Recent Splits Editorial Card Stack */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F5F4]">
            Recent Splits
          </h2>
          {splits.length > 0 && (
            <span className="text-xs font-medium text-[#78716C] dark:text-[#A8A29E] font-money">
              {splits.length} total
            </span>
          )}
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-[82px] rounded-[22px] bg-[#FFFFFF]/70 dark:bg-[#1D1B18]/70 border border-[#1C1917]/[0.06] dark:border-white/[0.06] animate-pulse"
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
            <div className="w-12 h-12 mx-auto rounded-full bg-[#F8EAE3] dark:bg-[#D96B52]/20 text-[#B8543B] dark:text-[#F09A84] flex items-center justify-center mb-3.5">
              <Receipt className="w-5 h-5" />
            </div>
            <h3 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F5F4]">
              No receipt splits yet
            </h3>
            <p className="text-sm text-[#78716C] dark:text-[#A8A29E] mt-1 max-w-xs mx-auto leading-relaxed">
              Scan a restaurant receipt or start a quick manual split to keep every penny fair.
            </p>
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => onOpenQuickSplit({ autoScan: true })}
              className="mt-5 inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] text-sm font-semibold transition-colors cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              Scan your first receipt
            </motion.button>
          </motion.div>
        ) : (
          <div className="space-y-3">
            {splits.map((split, index) => {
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
              const settlementProgressLabel = (() => {
                if (isGroupSplit || isSettled) return '';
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
                if (summary.settledCount > 0 && summary.settledCount < summary.owingCount) {
                  return ` · ${summary.settledCount}/${summary.owingCount} paid`;
                }
                return '';
              })();
              return (
                <motion.div
                  key={split.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.35,
                    delay: Math.min(index * 0.04, 0.24),
                    ease: APPLE_EASE,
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
                  className="group cupertino-card hover:border-[#1C1917]/15 dark:hover:border-white/15 rounded-[22px] px-4 py-3.5 sm:px-5 sm:py-4 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-3">
                    {/* Left: Circular Icon + Title & Metadata */}
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      <span
                        className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
                          isSettled
                            ? 'bg-[#E9F1EC] dark:bg-emerald-950/50 text-[#2D7A5E] dark:text-emerald-300'
                            : 'bg-[#F8EAE3] dark:bg-[#D96B52]/20 text-[#B8543B] dark:text-[#F09A84]'
                        }`}
                      >
                        <Receipt className="w-5 h-5" />
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <h3 className="font-display text-[15px] font-bold text-[#1C1917] dark:text-[#F5F5F4] truncate">
                            {split.title}
                          </h3>
                          <span
                            data-split-kind={isGroupSplit ? 'group' : 'quick'}
                            className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wide max-w-[150px] truncate ${
                              isGroupSplit
                                ? 'bg-[#EEF2F6] dark:bg-sky-950/50 text-[#3B5978] dark:text-sky-300 border border-[#3B5978]/15 dark:border-sky-400/20'
                                : 'bg-[#F5F3EE] dark:bg-white/[0.07] text-[#57534E] dark:text-[#D6D3CD] border border-[#1C1917]/[0.08] dark:border-white/[0.08]'
                            }`}
                          >
                            {isGroupSplit
                              ? linkedGroupName
                                ? `Group · ${linkedGroupName}`
                                : 'Group'
                              : 'Quick'}
                          </span>
                        </div>
                        <p className="text-xs text-[#78716C] dark:text-[#A8A29E] mt-0.5 truncate">
                          {split.items.length} item{split.items.length === 1 ? '' : 's'} ·{' '}
                          {formatRelativeTime(split.updatedAtMs)}
                          {settlementProgressLabel}
                        </p>
                      </div>
                    </div>

                    {/* Center: Avatar Stack (desktop & wider phones) */}
                    <div className="hidden xs:flex sm:flex items-center shrink-0">
                      <AvatarStack people={split.participants} maxVisible={4} size="xs" />
                    </div>

                    {/* Right: Amount + Status Pill + Delete */}
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div className="font-money text-[15px] font-bold text-[#1C1917] dark:text-[#F5F5F4]">
                          {formatCents(split.totalCents, split.currency)}
                        </div>
                        {isGroupSplit ? (
                          <span
                            data-status-readonly="true"
                            title="Group expense status is managed inside the group"
                            className={`mt-1 inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                              isSettled
                                ? 'bg-[#F1EFEA] dark:bg-[#2A2723] text-[#57534E] dark:text-[#D6D3CD]'
                                : 'bg-[#FDF1EC] dark:bg-[#D96B52]/20 text-[#B8543B] dark:text-[#F09A84]'
                            }`}
                          >
                            {isSettled ? 'Settled' : 'Pending'}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleSplitStatus(split);
                            }}
                            className={`mt-1 inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                              isSettled
                                ? 'bg-[#F1EFEA] dark:bg-[#2A2723] text-[#57534E] dark:text-[#D6D3CD] hover:bg-[#E7E3DC] dark:hover:bg-[#35312C]'
                                : 'bg-[#FDF1EC] dark:bg-[#D96B52]/20 text-[#B8543B] dark:text-[#F09A84] hover:bg-[#FADFD4] dark:hover:bg-[#D96B52]/30'
                            }`}
                          >
                            {isSettled ? 'Settled' : 'Pending'}
                          </button>
                        )}
                      </div>

                      {isGroupSplit ? (
                        <span
                          aria-hidden="true"
                          data-delete-spacer="true"
                          className="w-8 h-8 shrink-0"
                        />
                      ) : (
                        <button
                          type="button"
                          aria-label={`Delete ${split.title}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteSplit(split);
                          }}
                          className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#A8A29E] hover:text-[#D96B52] hover:bg-[#FDF1EC] dark:hover:bg-[#D96B52]/15 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-all cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
