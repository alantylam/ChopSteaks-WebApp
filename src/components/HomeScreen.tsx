import {
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  Plus,
  Receipt,
  Scissors,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  ExpenseGroup,
  ReceiptSplit,
  UserProfile,
} from '../types/chopsteaks';
import {
  formatCents,
  formatRelativeTime,
  getFirstName,
  hashToColorIndex,
} from '../lib/math';
import { AvatarBadge, AvatarStack, GroupCategoryBadge } from './AvatarBadge';

interface HomeScreenProps {
  profile: UserProfile;
  splits: ReceiptSplit[];
  groups: ExpenseGroup[];
  loading: boolean;
  onOpenQuickSplit: (opts?: { splitId?: string; autoScan?: boolean }) => void;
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
  loading,
  onOpenQuickSplit,
  onOpenGroups,
  onOpenGroupDetail,
  onOpenCreateGroup,
  onOpenSettings,
  onToggleSplitStatus,
  onDeleteSplit,
}: HomeScreenProps) {
  const openSplits = splits.filter((s) => s.status === 'open');
  const settledSplits = splits.filter((s) => s.status === 'settled');
  const openTotalCents = openSplits.reduce((sum, s) => sum + s.totalCents, 0);
  const firstName = getFirstName(profile.billDisplayName || profile.displayName);

  return (
    <div className="space-y-5 pb-32 md:pb-12">
      {/* Large Title Header */}
      <header className="flex items-end justify-between gap-4 pt-1">
        <div className="min-w-0">
          <p className="text-[12px] font-medium text-[#6C6C70] dark:text-[#98989F]">
            Welcome back, {firstName}
          </p>
          <h1 className="font-display text-[28px] font-bold tracking-tight text-black dark:text-white leading-tight truncate">
            ChopSteaks
          </h1>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open Settings"
          className="rounded-full p-0.5 hover:ring-2 hover:ring-[#0A8F5C]/40 transition-all active:scale-95 cursor-pointer shrink-0"
        >
          <AvatarBadge
            name={profile.displayName}
            colorIndex={hashToColorIndex(profile.uid)}
            photoURL={profile.photoURL}
            size="md"
          />
        </button>
      </header>

      {/* Clean Mint iOS Balance Card */}
      <section className="ios-card rounded-2xl p-5">
        <p className="text-[13px] font-medium text-[#6C6C70] dark:text-[#98989F]">
          Open Receipt Splits
        </p>
        <div className="font-money text-[36px] font-bold tracking-tight text-black dark:text-white leading-tight mt-0.5">
          {formatCents(openTotalCents, profile.defaultCurrency)}
        </div>

        {/* Summary Pills */}
        <div className="flex flex-wrap items-center gap-2 mt-3.5">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0A8F5C]/10 dark:bg-[#30D158]/16 text-[12px] font-medium text-[#0A8F5C] dark:text-[#30D158]">
            <Clock className="w-3.5 h-3.5" />
            <span className="font-money">{openSplits.length}</span> open
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#E9EDF0] dark:bg-[#2C2C2E] text-[12px] font-medium text-black/80 dark:text-white/85">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#0A8F5C] dark:text-[#30D158]" />
            <span className="font-money">{settledSplits.length}</span> settled
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#E9EDF0] dark:bg-[#2C2C2E] text-[12px] font-medium text-black/80 dark:text-white/85">
            <Users className="w-3.5 h-3.5 text-[#6C6C70] dark:text-[#98989F]" />
            <span className="font-money">{groups.length}</span> group{groups.length === 1 ? '' : 's'}
          </span>
        </div>
      </section>

      {/* Two Primary Thumb-Friendly Actions */}
      <section className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onOpenQuickSplit({ autoScan: true })}
          className="text-left bg-[#0A8F5C] hover:bg-[#087A4E] dark:bg-[#30D158] dark:hover:bg-[#28BC4D] text-white dark:text-black rounded-2xl p-4 flex flex-col gap-2.5 shadow-[0_6px_20px_-8px_rgba(10,143,92,0.45)] transition-all active:scale-[0.97] cursor-pointer"
        >
          <Camera className="w-5 h-5" />
          <div>
            <div className="font-display font-semibold text-[15px] leading-tight">
              Scan Receipt
            </div>
            <p className="text-[12px] opacity-80 mt-0.5">
              AI photo or upload
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenQuickSplit({ autoScan: false })}
          className="ios-card text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] rounded-2xl p-4 flex flex-col gap-2.5 transition-all active:scale-[0.97] cursor-pointer"
        >
          <Scissors className="w-5 h-5 text-[#0A8F5C] dark:text-[#30D158]" />
          <div>
            <div className="font-display font-semibold text-[15px] text-black dark:text-white leading-tight">
              Quick Split
            </div>
            <p className="text-[12px] text-[#6C6C70] dark:text-[#98989F] mt-0.5">
              Enter bill manually
            </p>
          </div>
        </button>
      </section>

      {/* Horizontal Your Groups Carousel */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[13px] font-semibold text-[#6C6C70] dark:text-[#98989F]">
            Your Groups
          </h2>
          <button
            type="button"
            onClick={onOpenGroups}
            className="inline-flex items-center gap-0.5 text-[13px] font-medium text-[#0A8F5C] dark:text-[#30D158] hover:opacity-80 transition-opacity cursor-pointer"
          >
            See all
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
          {groups.map((group) => (
            <button
              key={group.id}
              type="button"
              onClick={() => onOpenGroupDetail(group.id)}
              className="ios-card w-[162px] shrink-0 text-left rounded-2xl p-3.5 transition-all active:scale-[0.97] cursor-pointer"
            >
              <div className="flex items-center justify-between mb-3">
                <GroupCategoryBadge category={group.category} size="sm" />
                <span className="text-[11px] font-medium text-[#6C6C70] dark:text-[#98989F] font-money">
                  {group.members.length} {group.members.length === 1 ? 'member' : 'members'}
                </span>
              </div>
              <div className="text-[14px] font-semibold text-black dark:text-white truncate">
                {group.name}
              </div>
              <div className="text-[12px] text-[#6C6C70] dark:text-[#98989F] mt-0.5">
                {group.category} · {group.currency}
              </div>
            </button>
          ))}

          {/* New Group Card */}
          <button
            type="button"
            onClick={onOpenCreateGroup}
            className="w-[140px] shrink-0 flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#0A8F5C]/40 dark:border-[#30D158]/40 bg-[#0A8F5C]/[0.04] dark:bg-[#30D158]/[0.06] hover:bg-[#0A8F5C]/[0.08] text-[#0A8F5C] dark:text-[#30D158] p-4 transition-all active:scale-[0.97] cursor-pointer min-h-[114px]"
          >
            <span className="w-8 h-8 rounded-full bg-[#0A8F5C]/12 dark:bg-[#30D158]/18 flex items-center justify-center">
              <Plus className="w-4 h-4 stroke-[2.5]" />
            </span>
            <span className="text-[12px] font-semibold">New Group</span>
          </button>
        </div>
      </section>

      {/* Inset Grouped Recent Splits List */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[13px] font-semibold text-[#6C6C70] dark:text-[#98989F]">
            Recent Splits
          </h2>
          {splits.length > 0 && (
            <span className="text-[12px] text-[#6C6C70] dark:text-[#98989F] font-money">
              {splits.length} total
            </span>
          )}
        </div>

        {loading ? (
          <div className="ios-card rounded-2xl overflow-hidden divide-y divide-black/[0.06] dark:divide-white/[0.08]">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-20 p-4 animate-pulse" />
            ))}
          </div>
        ) : splits.length === 0 ? (
          <div className="ios-card rounded-2xl p-8 text-center">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#0A8F5C]/10 dark:bg-[#30D158]/16 text-[#0A8F5C] dark:text-[#30D158] flex items-center justify-center mb-3">
              <Receipt className="w-6 h-6" />
            </div>
            <h3 className="font-display text-base font-semibold text-black dark:text-white">
              No receipt splits yet
            </h3>
            <p className="text-[13px] text-[#6C6C70] dark:text-[#98989F] mt-1 max-w-xs mx-auto">
              Scan a restaurant receipt or start a quick manual split to keep every penny fair.
            </p>
            <button
              type="button"
              onClick={() => onOpenQuickSplit({ autoScan: true })}
              className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#0A8F5C] hover:bg-[#087A4E] dark:bg-[#30D158] text-white dark:text-black text-[13px] font-semibold transition-all active:scale-[0.97] cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              Scan your first receipt
            </button>
          </div>
        ) : (
          <div className="ios-card rounded-2xl overflow-hidden divide-y divide-black/[0.07] dark:divide-white/[0.10]">
            {splits.map((split, idx) => {
              const isSettled = split.status === 'settled';
              return (
                <div
                  key={split.id}
                  onClick={() => onOpenQuickSplit({ splitId: split.id })}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenQuickSplit({ splitId: split.id });
                    }
                  }}
                  style={{ animationDelay: `${Math.min(idx, 6) * 35}ms` }}
                  className="animate-list-item p-4 hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[15px] font-semibold text-black dark:text-white truncate">
                        {split.title}
                      </h3>
                      <p className="text-[12px] text-[#6C6C70] dark:text-[#98989F] mt-0.5">
                        {split.items.length} item{split.items.length === 1 ? '' : 's'} ·{' '}
                        {formatRelativeTime(split.updatedAtMs)}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <span className="font-money text-[15px] font-semibold text-black dark:text-white">
                        {formatCents(split.totalCents, split.currency)}
                      </span>
                      <ChevronRight className="w-4 h-4 text-[#6C6C70]/50 dark:text-[#98989F]/50" />
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-3">
                    <AvatarStack people={split.participants} maxVisible={5} size="xs" />

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleSplitStatus(split);
                        }}
                        className={`px-3 py-1 rounded-full text-[12px] font-semibold transition-all active:scale-95 cursor-pointer min-h-[28px] ${
                          isSettled
                            ? 'bg-[#0A8F5C]/12 dark:bg-[#30D158]/18 text-[#0A8F5C] dark:text-[#30D158]'
                            : 'bg-[#E9EDF0] dark:bg-[#2C2C2E] text-black/80 dark:text-white/85'
                        }`}
                      >
                        {isSettled ? 'Settled' : 'Open'}
                      </button>

                      <button
                        type="button"
                        aria-label={`Delete ${split.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteSplit(split);
                        }}
                        className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#6C6C70] hover:text-[#D70015] dark:hover:text-[#FF453A] hover:bg-[#D70015]/10 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
