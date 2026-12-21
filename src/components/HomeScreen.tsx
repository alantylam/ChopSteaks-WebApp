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
import appIcon from '../assets/app-icon.png';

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
    <div className="space-y-6 pb-24 md:pb-12">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <img
              src={appIcon}
              alt="ChopSteaks"
              className="w-8 h-8 rounded-xl shadow-sm object-cover shrink-0"
            />
            <span className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
              ChopSteaks
            </span>
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1 truncate">
            Welcome back, {firstName}
          </h1>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open Settings"
          className="rounded-full p-0.5 hover:ring-2 hover:ring-emerald-500/50 transition-all cursor-pointer shrink-0"
        >
          <AvatarBadge
            name={profile.displayName}
            colorIndex={hashToColorIndex(profile.uid)}
            photoURL={profile.photoURL}
            size="md"
          />
        </button>
      </header>

      {/* Pastel-Mint Gradient Hero Card */}
      <section className="rounded-3xl bg-gradient-to-br from-emerald-100/95 via-[#E4F7EE] to-teal-50/90 dark:from-emerald-950/80 dark:via-[#122620] dark:to-[#132126] border border-emerald-200/70 dark:border-emerald-800/50 shadow-[0_10px_30px_-14px_rgba(5,150,105,0.22)] p-6">
        <p className="text-sm font-medium text-emerald-900/80 dark:text-emerald-200/80">
          Open Receipt Splits
        </p>
        <div className="font-money text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white mt-1.5">
          {formatCents(openTotalCents, profile.defaultCurrency)}
        </div>

        {/* Summary Pills */}
        <div className="flex flex-wrap items-center gap-2 mt-5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/85 dark:bg-slate-900/60 border border-emerald-200/60 dark:border-emerald-800/50 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            <Clock className="w-3.5 h-3.5" />
            <span className="font-money">{openSplits.length}</span> open
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/85 dark:bg-slate-900/60 border border-emerald-200/60 dark:border-emerald-800/50 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span className="font-money">{settledSplits.length}</span> settled
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/85 dark:bg-slate-900/60 border border-emerald-200/60 dark:border-emerald-800/50 text-xs font-semibold text-blue-700 dark:text-blue-300">
            <Users className="w-3.5 h-3.5" />
            <span className="font-money">{groups.length}</span> active group{groups.length === 1 ? '' : 's'}
          </span>
        </div>
      </section>

      {/* Two Quick-Action Tiles */}
      <section className="grid grid-cols-2 gap-3.5">
        <button
          type="button"
          onClick={() => onOpenQuickSplit({ autoScan: true })}
          className="group text-left bg-white dark:bg-[#151E1B] hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-[0_6px_22px_-12px_rgba(15,23,42,0.12)] p-4 sm:p-5 transition-all active:scale-[0.98] cursor-pointer"
        >
          <span className="w-11 h-11 rounded-2xl bg-emerald-100 dark:bg-emerald-950/80 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
            <Camera className="w-5 h-5" />
          </span>
          <div className="font-display font-bold text-base text-slate-900 dark:text-white">
            Scan Receipt
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            AI photo or upload
          </p>
        </button>

        <button
          type="button"
          onClick={() => onOpenQuickSplit({ autoScan: false })}
          className="group text-left bg-white dark:bg-[#151E1B] hover:bg-blue-50/40 dark:hover:bg-blue-950/30 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-[0_6px_22px_-12px_rgba(15,23,42,0.12)] p-4 sm:p-5 transition-all active:scale-[0.98] cursor-pointer"
        >
          <span className="w-11 h-11 rounded-2xl bg-blue-100 dark:bg-blue-950/80 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
            <Scissors className="w-5 h-5" />
          </span>
          <div className="font-display font-bold text-base text-slate-900 dark:text-white">
            Quick Split
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Start manual bill
          </p>
        </button>
      </section>

      {/* Horizontal Your Groups Carousel */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            Your Groups
          </h2>
          <button
            type="button"
            onClick={onOpenGroups}
            className="inline-flex items-center gap-0.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
          >
            See all
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
          {groups.map((group) => (
            <button
              key={group.id}
              type="button"
              onClick={() => onOpenGroupDetail(group.id)}
              className="w-[164px] shrink-0 text-left bg-white dark:bg-[#151E1B] hover:border-emerald-300 dark:hover:border-emerald-700 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-[0_4px_16px_-10px_rgba(15,23,42,0.1)] p-3.5 transition-all active:scale-[0.98] cursor-pointer"
            >
              <div className="flex items-center justify-between mb-3">
                <GroupCategoryBadge category={group.category} size="sm" />
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 font-money">
                  {group.members.length} {group.members.length === 1 ? 'member' : 'members'}
                </span>
              </div>
              <div className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {group.name}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {group.category} · {group.currency}
              </div>
            </button>
          ))}

          {/* New Group Card */}
          <button
            type="button"
            onClick={onOpenCreateGroup}
            className="w-[144px] shrink-0 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-emerald-300/80 dark:border-emerald-800/70 bg-emerald-50/40 dark:bg-emerald-950/20 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 p-4 transition-colors cursor-pointer min-h-[118px]"
          >
            <span className="w-9 h-9 rounded-full bg-emerald-100 dark:bg-emerald-900/70 flex items-center justify-center">
              <Plus className="w-5 h-5" />
            </span>
            <span className="font-display text-xs font-bold">New Group</span>
          </button>
        </div>
      </section>

      {/* Recent Splits History List */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            Recent Splits
          </h2>
          {splits.length > 0 && (
            <span className="text-xs text-slate-500 dark:text-slate-400 font-money">
              {splits.length} total
            </span>
          )}
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-24 rounded-3xl bg-white/70 dark:bg-[#151E1B]/70 border border-slate-200/60 dark:border-slate-800 animate-pulse"
              />
            ))}
          </div>
        ) : splits.length === 0 ? (
          <div className="bg-white dark:bg-[#151E1B] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-8 text-center">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-100/80 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-3">
              <Receipt className="w-6 h-6" />
            </div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              No receipt splits yet
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-xs mx-auto">
              Scan a restaurant receipt or start a quick manual split to keep every penny fair.
            </p>
            <button
              type="button"
              onClick={() => onOpenQuickSplit({ autoScan: true })}
              className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              Scan your first receipt
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {splits.map((split) => {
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
                  className="bg-white dark:bg-[#151E1B] hover:border-emerald-300 dark:hover:border-emerald-700 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-[0_6px_22px_-14px_rgba(15,23,42,0.12)] p-4 transition-all cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                        {split.title}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {split.items.length} item{split.items.length === 1 ? '' : 's'} ·{' '}
                        {formatRelativeTime(split.updatedAtMs)}
                      </p>
                    </div>

                    <div className="font-money text-base font-bold text-slate-900 dark:text-white shrink-0">
                      {formatCents(split.totalCents, split.currency)}
                    </div>
                  </div>

                  <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3">
                    <AvatarStack people={split.participants} maxVisible={5} size="xs" />

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleSplitStatus(split);
                        }}
                        className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer min-h-[30px] ${
                          isSettled
                            ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-200/80'
                            : 'bg-rose-100/90 dark:bg-rose-950/70 text-[#E85D4A] dark:text-rose-300 hover:bg-rose-200/80'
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
                        className="w-8 h-8 rounded-full inline-flex items-center justify-center text-slate-400 hover:text-[#E85D4A] hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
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
