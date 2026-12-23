import React, { useState } from 'react';
import { motion } from 'framer-motion';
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
import { APPLE_EASE, AppleModal } from './MotionPrimitives';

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
        ownerETransferEmail: profile.eTransferEmail,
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
        eTransferEmail: profile.eTransferEmail,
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
    <div className="space-y-6 pb-28 md:pb-14">
      {/* Header */}
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-[#1C1917] dark:text-[#F5F5F4]">
            Groups &amp; Trips
          </h1>
          <p className="text-xs text-[#78716C] dark:text-[#A8A29E] mt-0.5">
            Real-time shared ledgers with instant invite codes
          </p>
        </div>

        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={() => {
            setJoinError(null);
            setJoinModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full cupertino-card hover:border-[#1C1917]/20 dark:hover:border-white/20 text-xs sm:text-sm font-semibold text-[#1C1917] dark:text-[#F5F5F4] transition-colors cursor-pointer min-h-[40px]"
        >
          <KeyRound className="w-4 h-4 text-[#D96B52]" />
          Join
        </motion.button>
      </header>

      {/* Groups List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-28 rounded-[24px] bg-[#FFFFFF]/70 dark:bg-[#1D1B18]/70 border border-[#1C1917]/[0.06] dark:border-white/[0.06] animate-pulse"
            />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: APPLE_EASE }}
          className="cupertino-card rounded-[28px] p-9 text-center"
        >
          <div className="w-12 h-12 mx-auto rounded-full bg-[#EEF2F7] dark:bg-sky-950/50 text-[#3B6B9B] dark:text-sky-300 flex items-center justify-center mb-3.5">
            <Users className="w-5 h-5" />
          </div>
          <h2 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F5F4]">
            No groups yet
          </h2>
          <p className="text-sm text-[#78716C] dark:text-[#A8A29E] mt-1 max-w-xs mx-auto leading-relaxed">
            Start a group for a trip, dinner, or apartment—or join a friend&apos;s group using their invite code.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => onSetCreateModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] text-sm font-semibold transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Group
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => setJoinModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#F1EFEA] hover:bg-[#E7E3DC] dark:bg-[#2A2723] dark:hover:bg-[#34302B] text-[#1C1917] dark:text-[#F5F5F4] text-sm font-semibold transition-colors cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              Join with Code
            </motion.button>
          </div>
        </motion.div>
      ) : (
        <div className="space-y-3">
          {groups.map((group, index) => (
            <motion.button
              key={group.id}
              type="button"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.35,
                delay: Math.min(index * 0.04, 0.24),
                ease: APPLE_EASE,
              }}
              whileHover={{ y: -1.5 }}
              whileTap={{ scale: 0.99 }}
              onClick={() => onOpenGroup(group.id)}
              className="w-full text-left cupertino-card hover:border-[#1C1917]/15 dark:hover:border-white/15 rounded-[24px] p-4 sm:p-5 transition-colors cursor-pointer"
            >
              <div className="flex items-start gap-3.5">
                <GroupCategoryBadge category={group.category} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F5F4] truncate">
                      {group.name}
                    </h2>
                    <span className="font-money text-xs font-bold text-[#78716C] dark:text-[#A8A29E] shrink-0">
                      {group.currency}
                    </span>
                  </div>
                  <p className="text-xs text-[#78716C] dark:text-[#A8A29E] mt-0.5">
                    {group.category} · {group.members.length} member
                    {group.members.length === 1 ? '' : 's'} · Updated{' '}
                    {formatRelativeTime(group.updatedAtMs)}
                  </p>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-[#1C1917]/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-3">
                <AvatarStack people={group.members} maxVisible={5} size="xs" />

                <span className="font-money text-xs font-semibold tracking-wider px-3 py-1 rounded-full bg-[#F1EFEA] dark:bg-[#2A2723] text-[#57534E] dark:text-[#D6D3CD]">
                  {group.inviteCode}
                </span>
              </div>
            </motion.button>
          ))}
        </div>
      )}

      {/* Create Group Modal */}
      <AppleModal
        open={createModalOpen}
        onClose={() => !creating && onSetCreateModalOpen(false)}
        maxWidthClass="sm:max-w-md"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-lg font-bold text-[#1C1917] dark:text-[#F5F5F4]">
            Create New Group
          </h2>
          <button
            type="button"
            onClick={() => onSetCreateModalOpen(false)}
            aria-label="Close modal"
            className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[#78716C] hover:bg-[#F1EFEA] dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleCreateGroup} className="space-y-4">
          <div>
            <label
              htmlFor="create-group-name"
              className="block text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] mb-1.5"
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
              className="w-full rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/10 dark:border-white/10 px-4 py-2.5 text-sm text-[#1C1917] dark:text-[#F5F5F4] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/20 dark:focus:ring-white/25"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] mb-1.5">
              Category
            </span>
            <div className="grid grid-cols-3 gap-2">
              {GROUP_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`py-2 px-2 rounded-full text-xs font-semibold border transition-colors cursor-pointer min-h-[38px] ${
                    category === cat
                      ? 'bg-[#1C1917] dark:bg-[#F5F5F4] text-[#FAF9F6] dark:text-[#141311] border-[#1C1917] dark:border-[#F5F5F4]'
                      : 'bg-[#FAF9F6] dark:bg-[#141311] text-[#57534E] dark:text-[#D6D3CD] border-[#1C1917]/10 dark:border-white/10 hover:border-[#1C1917]/25'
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
              className="block text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] mb-1.5"
            >
              Currency
            </label>
            <select
              id="create-group-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencySymbol)}
              className="w-full rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/10 dark:border-white/10 px-4 py-2.5 text-sm text-[#1C1917] dark:text-[#F5F5F4] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/20 dark:focus:ring-white/25"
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
              className="block text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] mb-1.5"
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
                className="flex-1 rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/10 dark:border-white/10 px-4 py-2 text-sm text-[#1C1917] dark:text-[#F5F5F4] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/20 dark:focus:ring-white/25"
              />
              <button
                type="button"
                onClick={handleAddManualDraft}
                className="px-4 py-2 rounded-full bg-[#F1EFEA] hover:bg-[#E7E3DC] dark:bg-[#2A2723] dark:hover:bg-[#34302B] text-xs font-semibold text-[#1C1917] dark:text-[#F5F5F4] cursor-pointer"
              >
                Add
              </button>
            </div>

            {manualMembers.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2.5">
                {manualMembers.map((name, idx) => (
                  <span
                    key={`${name}-${idx}`}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#F1EFEA] dark:bg-[#2A2723] text-[#1C1917] dark:text-[#F5F5F4] text-xs font-medium"
                  >
                    {name}
                    <button
                      type="button"
                      onClick={() =>
                        setManualMembers((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="hover:text-[#D96B52] cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {createError && (
            <div className="rounded-2xl bg-[#FDF1EC] dark:bg-[#D96B52]/15 border border-[#D96B52]/30 px-3.5 py-2.5 text-xs text-[#B8543B] dark:text-[#F09A84]">
              {createError}
            </div>
          )}

          <button
            type="submit"
            disabled={creating}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] text-sm font-semibold shadow-sm transition-colors disabled:opacity-60 cursor-pointer min-h-[48px]"
          >
            {creating && <Loader2 className="w-4 h-4 animate-spin" />}
            {creating ? 'Creating Group...' : 'Create Group'}
          </button>
        </form>
      </AppleModal>

      {/* Join Group Modal */}
      <AppleModal
        open={joinModalOpen}
        onClose={() => !joining && setJoinModalOpen(false)}
        maxWidthClass="sm:max-w-sm"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-lg font-bold text-[#1C1917] dark:text-[#F5F5F4]">
            Join a Group
          </h2>
          <button
            type="button"
            onClick={() => setJoinModalOpen(false)}
            aria-label="Close modal"
            className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[#78716C] hover:bg-[#F1EFEA] dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleJoinGroup} className="space-y-4">
          <div>
            <label
              htmlFor="join-invite-code"
              className="block text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] mb-1.5"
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
              className="font-money tracking-widest uppercase text-center text-lg font-bold w-full rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/10 dark:border-white/10 px-4 py-3 text-[#1C1917] dark:text-[#F5F5F4] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/20 dark:focus:ring-white/25"
            />
          </div>

          {joinError && (
            <div className="rounded-2xl bg-[#FDF1EC] dark:bg-[#D96B52]/15 border border-[#D96B52]/30 px-3.5 py-2.5 text-xs text-[#B8543B] dark:text-[#F09A84]">
              {joinError}
            </div>
          )}

          <button
            type="submit"
            disabled={joining || inviteCodeInput.trim().length < 6}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] text-sm font-semibold shadow-sm transition-colors disabled:opacity-50 cursor-pointer min-h-[48px]"
          >
            {joining && <Loader2 className="w-4 h-4 animate-spin" />}
            {joining ? 'Joining...' : 'Join Group'}
          </button>
        </form>
      </AppleModal>
    </div>
  );
}
