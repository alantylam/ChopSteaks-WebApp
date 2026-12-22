import React, { useState } from 'react';
import {
  KeyRound,
  Loader2,
  Plus,
  Users,
  X,
} from 'lucide-react';
import {
  CURRENCY_OPTIONS,
  GROUP_CATEGORIES,
  type CurrencySymbol,
  type ExpenseGroup,
  type GroupCategory,
  type UserProfile,
} from '../types/chopsteaks';
import { formatRelativeTime } from '../lib/math';
import { createGroup, joinGroupByInviteCode } from '../lib/firestoreService';
import { AvatarStack, GroupCategoryBadge } from './AvatarBadge';

interface GroupsScreenProps {
  profile: UserProfile;
  groups: ExpenseGroup[];
  loading: boolean;
  createModalOpen: boolean;
  onSetCreateModalOpen: (open: boolean) => void;
  onOpenGroup: (groupId: string) => void;
  onToast: (message: string) => void;
}

export function GroupsScreen({
  profile,
  groups,
  loading,
  createModalOpen,
  onSetCreateModalOpen,
  onOpenGroup,
  onToast,
}: GroupsScreenProps) {
  const [joinModalOpen, setJoinModalOpen] = useState(false);

  // Create Group form state
  const [groupName, setGroupName] = useState('');
  const [category, setCategory] = useState<GroupCategory>('Trip');
  const [currency, setCurrency] = useState<CurrencySymbol>(profile.defaultCurrency || '$');
  const [manualMemberInput, setManualMemberInput] = useState('');
  const [manualMembers, setManualMembers] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Join Group form state
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const handleAddManualDraft = () => {
    const cleaned = manualMemberInput.trim();
    if (!cleaned) return;
    if (manualMembers.length >= 20) return;
    setManualMembers((prev) => [...prev, cleaned.slice(0, 60)]);
    setManualMemberInput('');
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!groupName.trim()) {
      setCreateError('Please enter a group name.');
      return;
    }
    setCreating(true);
    try {
      const pendingManual = manualMemberInput.trim()
        ? [...manualMembers, manualMemberInput.trim()]
        : manualMembers;

      const groupId = await createGroup({
        ownerUid: profile.uid,
        ownerDisplayName: profile.billDisplayName || profile.displayName,
        name: groupName.trim(),
        category,
        currency,
        manualMemberNames: pendingManual,
      });

      setGroupName('');
      setCategory('Trip');
      setManualMembers([]);
      setManualMemberInput('');
      onSetCreateModalOpen(false);
      onToast('Group created with a live invite code.');
      onOpenGroup(groupId);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to create group.');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    setJoining(true);
    try {
      const res = await joinGroupByInviteCode({
        rawCode: inviteCodeInput,
        uid: profile.uid,
        displayName: profile.billDisplayName || profile.displayName,
        existingGroupIds: groups.map((g) => g.id),
      });
      setInviteCodeInput('');
      setJoinModalOpen(false);
      onToast(
        res.alreadyMember
          ? `Opened ${res.groupName}.`
          : `Joined ${res.groupName}!`,
      );
      onOpenGroup(res.groupId);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Could not join group.');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="space-y-6 pb-32 md:pb-12">
      {/* Header */}
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Groups & Trips
          </h1>
          <p className="text-xs text-[#6C6C70] dark:text-[#98989F] mt-0.5">
            Real-time shared ledgers with instant invite codes
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setJoinError(null);
            setJoinModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-white dark:bg-[#1C1C1E] hover:bg-emerald-50 dark:hover:bg-emerald-950/40 border border-black/[0.08] dark:border-white/[0.14] text-sm font-semibold text-slate-800 dark:text-slate-100 shadow-sm transition-colors cursor-pointer min-h-[42px]"
        >
          <KeyRound className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          Join
        </button>
      </header>

      {/* Groups List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-28 rounded-2xl bg-white/70 dark:bg-[#1C1C1E]/70 border border-black/[0.06] dark:border-white/[0.10] animate-pulse"
            />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <div className="bg-white dark:bg-[#1C1C1E] rounded-2xl border border-black/[0.08] dark:border-white/[0.10] p-8 text-center">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-blue-100/90 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-3">
            <Users className="w-6 h-6" />
          </div>
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            No groups yet
          </h2>
          <p className="text-sm text-[#6C6C70] dark:text-[#98989F] mt-1 max-w-xs mx-auto">
            Start a group for a trip, dinner, or apartment—or join a friend&apos;s group using their invite code.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => onSetCreateModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#0A8F5C] hover:bg-[#087A4E] dark:bg-[#30D158] dark:hover:bg-[#28BC4D] text-white dark:text-black text-sm font-semibold transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Group
            </button>
            <button
              type="button"
              onClick={() => setJoinModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold transition-colors cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              Join with Code
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {groups.map((group, idx) => (
            <button
              key={group.id}
              type="button"
              onClick={() => onOpenGroup(group.id)}
              style={{ animationDelay: `${Math.min(idx, 6) * 35}ms` }}
              className="animate-list-item w-full text-left bg-white dark:bg-[#1C1C1E] hover:border-emerald-300 dark:hover:border-emerald-700 rounded-2xl border border-black/[0.08] dark:border-white/[0.10] shadow-[0_6px_22px_-14px_rgba(15,23,42,0.12)] p-4 sm:p-5 transition-all active:scale-[0.99] cursor-pointer"
            >
              <div className="flex items-start gap-3.5">
                <GroupCategoryBadge category={group.category} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                      {group.name}
                    </h2>
                    <span className="font-money text-xs font-bold text-slate-600 dark:text-slate-300 shrink-0">
                      {group.currency}
                    </span>
                  </div>
                  <p className="text-xs text-[#6C6C70] dark:text-[#98989F] mt-0.5">
                    {group.category} · {group.members.length} member
                    {group.members.length === 1 ? '' : 's'} · Updated{' '}
                    {formatRelativeTime(group.updatedAtMs)}
                  </p>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-white/[0.10] flex items-center justify-between gap-3">
                <AvatarStack people={group.members} maxVisible={5} size="xs" />

                <span className="font-money text-xs font-semibold tracking-wider px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800/90 text-slate-700 dark:text-slate-300 border border-slate-200/70 dark:border-white/[0.14]">
                  {group.inviteCode}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Create Group Modal */}
      {createModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-backdrop-fade"
          onClick={() => !creating && onSetCreateModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white dark:bg-[#1C1C1E] rounded-t-3xl sm:rounded-2xl border border-black/[0.08] dark:border-white/[0.10] shadow-2xl p-6 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Create New Group
              </h2>
              <button
                type="button"
                onClick={() => onSetCreateModalOpen(false)}
                aria-label="Close modal"
                className="w-9 h-9 rounded-full inline-flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateGroup} className="space-y-4">
              <div>
                <label
                  htmlFor="create-group-name"
                  className="block text-xs font-semibold text-[#6C6C70] dark:text-[#98989F] mb-1.5"
                >
                  Group Name
                </label>
                <input
                  id="create-group-name"
                  type="text"
                  autoFocus
                  maxLength={80}
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="e.g., Tahoe Ski Weekend"
                  className="w-full rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#6C6C70] dark:text-[#98989F] mb-1.5">
                  Category
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {GROUP_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`py-2 px-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer min-h-[38px] ${
                        category === cat
                          ? 'bg-[#0A8F5C] dark:bg-[#30D158] text-white dark:text-black border-[#0A8F5C] dark:border-[#30D158]'
                          : 'bg-slate-50 dark:bg-slate-900/70 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/[0.14] hover:border-emerald-300'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="create-group-currency"
                  className="block text-xs font-semibold text-[#6C6C70] dark:text-[#98989F] mb-1.5"
                >
                  Currency
                </label>
                <select
                  id="create-group-currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencySymbol)}
                  className="w-full rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c.symbol} value={c.symbol}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="create-group-manual"
                  className="block text-xs font-semibold text-[#6C6C70] dark:text-[#98989F] mb-1.5"
                >
                  Optional Manual Members (friends without an account yet)
                </label>
                <div className="flex gap-2">
                  <input
                    id="create-group-manual"
                    type="text"
                    maxLength={60}
                    value={manualMemberInput}
                    onChange={(e) => setManualMemberInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddManualDraft();
                      }
                    }}
                    placeholder="Add a name..."
                    className="flex-1 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={handleAddManualDraft}
                    className="px-3.5 py-2 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    Add
                  </button>
                </div>

                {manualMembers.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2.5">
                    {manualMembers.map((name, idx) => (
                      <span
                        key={`${name}-${idx}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 text-xs font-medium"
                      >
                        {name}
                        <button
                          type="button"
                          onClick={() =>
                            setManualMembers((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="hover:text-rose-500 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {createError && (
                <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-[#E85D4A]">
                  {createError}
                </div>
              )}

              <button
                type="submit"
                disabled={creating}
                className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-2xl bg-[#0A8F5C] hover:bg-[#087A4E] dark:bg-[#30D158] dark:hover:bg-[#28BC4D] text-white dark:text-black text-sm font-semibold shadow-md shadow-emerald-600/20 transition-all active:scale-[0.98] disabled:opacity-60 cursor-pointer min-h-[48px]"
              >
                {creating && <Loader2 className="w-4 h-4 animate-spin" />}
                {creating ? 'Creating Group...' : 'Create Group'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Join Group Modal */}
      {joinModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-backdrop-fade"
          onClick={() => !joining && setJoinModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm bg-white dark:bg-[#1C1C1E] rounded-t-3xl sm:rounded-2xl border border-black/[0.08] dark:border-white/[0.10] shadow-2xl p-6"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Join a Group
              </h2>
              <button
                type="button"
                onClick={() => setJoinModalOpen(false)}
                aria-label="Close modal"
                className="w-9 h-9 rounded-full inline-flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleJoinGroup} className="space-y-4">
              <div>
                <label
                  htmlFor="join-invite-code"
                  className="block text-xs font-semibold text-[#6C6C70] dark:text-[#98989F] mb-1.5"
                >
                  Enter 6–10 Character Invite Code
                </label>
                <input
                  id="join-invite-code"
                  type="text"
                  autoFocus
                  maxLength={10}
                  value={inviteCodeInput}
                  onChange={(e) =>
                    setInviteCodeInput(
                      e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                    )
                  }
                  placeholder="e.g., K7M9P2X"
                  className="font-money tracking-widest uppercase text-center text-lg font-bold w-full rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-white/[0.14] px-4 py-3 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {joinError && (
                <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-[#E85D4A] dark:text-rose-200">
                  {joinError}
                </div>
              )}

              <button
                type="submit"
                disabled={joining || inviteCodeInput.trim().length < 6}
                className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-2xl bg-[#0A8F5C] hover:bg-[#087A4E] dark:bg-[#30D158] dark:hover:bg-[#28BC4D] text-white dark:text-black text-sm font-semibold shadow-md shadow-emerald-600/20 transition-all active:scale-[0.98] disabled:opacity-50 cursor-pointer min-h-[48px]"
              >
                {joining && <Loader2 className="w-4 h-4 animate-spin" />}
                {joining ? 'Joining...' : 'Join Group'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
