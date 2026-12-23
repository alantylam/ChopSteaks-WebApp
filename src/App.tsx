import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  Home as HomeIcon,
  Loader2,
  Plus,
  Settings as SettingsIcon,
  Users,
} from 'lucide-react';
import appIcon from './assets/app-icon.png';
import { auth } from './lib/firebase';
import {
  deleteGroupExpense,
  deleteReceiptSplit,
  ensureUserProfile,
  getReceiptSplit,
  subscribeGroupExpenses,
  subscribeUserGroups,
  subscribeUserProfile,
  subscribeUserSplits,
  updateSplitSettlement,
} from './lib/firestoreService';
import {
  computeLinkedSplitStatuses,
  computeSplitBreakdown,
  computeSplitSettlementSummary,
  hashToColorIndex,
  toggleParticipantSettlement,
} from './lib/math';
import {
  getActiveMainTab,
  type AppRoute,
  type ExpenseGroup,
  type GroupExpense,
  type ReceiptSplit,
  type UserProfile,
} from './types/chopsteaks';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AvatarBadge } from './components/AvatarBadge';
import { APPLE_EASE, APPLE_SPRING, AppleModal } from './components/MotionPrimitives';
import { LandingScreen } from './components/LandingScreen';
import { HomeScreen } from './components/HomeScreen';
import { QuickSplitScreen } from './components/QuickSplitScreen';
import { GroupsScreen } from './components/GroupsScreen';
import { GroupDetailScreen } from './components/GroupDetailScreen';
import { SettingsScreen } from './components/SettingsScreen';

function ChopSteaksApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [splits, setSplits] = useState<ReceiptSplit[]>([]);
  const [groups, setGroups] = useState<ExpenseGroup[]>([]);
  const [groupExpensesByGroupId, setGroupExpensesByGroupId] = useState<
    Record<string, GroupExpense[]>
  >({});
  const [dataLoading, setDataLoading] = useState(true);

  const [route, setRoute] = useState<AppRoute>({ view: 'home' });
  const [loadedLinkedSplit, setLoadedLinkedSplit] = useState<ReceiptSplit | null>(null);
  const [createGroupModalOpen, setCreateGroupModalOpen] = useState(false);
  const [pendingDeleteSplit, setPendingDeleteSplit] = useState<ReceiptSplit | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Listen to Firebase Authentication state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setProfile(null);
        setSplits([]);
        setGroups([]);
        setGroupExpensesByGroupId({});
        setLoadedLinkedSplit(null);
        setDataLoading(false);
        setRoute({ view: 'home' });
      }
    });
    return unsub;
  }, []);

  // Sync user profile, splits, and groups when authenticated
  const uid = user?.uid || null;
  useEffect(() => {
    if (!authReady || !user || !uid) return;

    let active = true;
    setDataLoading(true);

    let unsubProfile: (() => void) | null = null;
    let unsubSplits: (() => void) | null = null;
    let unsubGroups: (() => void) | null = null;

    void ensureUserProfile(user)
      .then((initialProfile) => {
        if (!active) return;
        setProfile(initialProfile);

        unsubProfile = subscribeUserProfile(uid, (p) => {
          if (p) setProfile(p);
        });

        let splitsLoaded = false;
        let groupsLoaded = false;
        const finishIfReady = () => {
          if (splitsLoaded && groupsLoaded) setDataLoading(false);
        };

        unsubSplits = subscribeUserSplits(uid, (list) => {
          setSplits(list);
          splitsLoaded = true;
          finishIfReady();
        });

        unsubGroups = subscribeUserGroups(uid, (list) => {
          setGroups(list);
          groupsLoaded = true;
          finishIfReady();
        });
      })
      .catch((err) => {
        console.error('Failed to bootstrap ChopSteaks profile:', err);
        setDataLoading(false);
      });

    return () => {
      active = false;
      unsubProfile?.();
      unsubSplits?.();
      unsubGroups?.();
    };
  }, [authReady, user, uid]);

  // Subscribe to expenses for groups referenced by the user's group-linked splits
  const referencedGroupIdsKey = useMemo(() => {
    const memberGroupIds = new Set(groups.map((g) => g.id));
    const ids = new Set<string>();
    for (const s of splits) {
      const gid = s.groupId?.trim();
      if (gid && memberGroupIds.has(gid)) {
        ids.add(gid);
      }
    }
    return Array.from(ids).sort().join(',');
  }, [splits, groups]);

  useEffect(() => {
    if (!uid || !referencedGroupIdsKey) {
      setGroupExpensesByGroupId({});
      return;
    }

    const groupIds = referencedGroupIdsKey.split(',');
    const validSet = new Set(groupIds);
    setGroupExpensesByGroupId((prev) => {
      let changed = false;
      const next: Record<string, GroupExpense[]> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (validSet.has(k)) {
          next[k] = v;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });

    const unsubs = groupIds.map((gid) =>
      subscribeGroupExpenses(gid, (list) => {
        setGroupExpensesByGroupId((prev) => ({ ...prev, [gid]: list }));
      }),
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [uid, referencedGroupIdsKey]);

  const groupSplitStatuses = useMemo(
    () => computeLinkedSplitStatuses(splits, groups, groupExpensesByGroupId),
    [splits, groups, groupExpensesByGroupId],
  );

  // Sync Dark Theme class on <html>
  const isDark = Boolean(profile?.darkMode);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  // Clear cached linked split when leaving quick-split view
  useEffect(() => {
    if (route.view !== 'quick-split') {
      setLoadedLinkedSplit(null);
    }
  }, [route.view]);

  // Resolve current group or editing split
  const activeGroup = useMemo(() => {
    if (route.view !== 'group-detail') return null;
    return groups.find((g) => g.id === route.groupId) || null;
  }, [route, groups]);

  const editingSplit = useMemo(() => {
    if (route.view !== 'quick-split' || !route.splitId) return undefined;
    return (
      splits.find((s) => s.id === route.splitId) ||
      (loadedLinkedSplit?.id === route.splitId ? loadedLinkedSplit : undefined)
    );
  }, [route, splits, loadedLinkedSplit]);

  const handleEditGroupExpense = useCallback(
    async (groupId: string, expense: GroupExpense) => {
      if (expense.linkedSplitId) {
        const localSplit = splits.find((s) => s.id === expense.linkedSplitId);
        if (localSplit) {
          setLoadedLinkedSplit(null);
          setRoute({
            view: 'quick-split',
            splitId: localSplit.id,
            preselectedGroupId: groupId,
            editingGroupExpense: expense,
          });
          return;
        }
        try {
          const fetched = await getReceiptSplit(expense.linkedSplitId);
          if (fetched) {
            setLoadedLinkedSplit(fetched);
            setRoute({
              view: 'quick-split',
              splitId: fetched.id,
              preselectedGroupId: groupId,
              editingGroupExpense: expense,
            });
            return;
          }
          setLoadedLinkedSplit(null);
          showToast('Original receipt details were deleted; editing as a quick expense.');
          setRoute({
            view: 'quick-split',
            preselectedGroupId: groupId,
            initialEntryMode: 'quick',
            editingGroupExpense: expense,
          });
        } catch (err) {
          showToast(
            err instanceof Error
              ? err.message
              : 'Could not load the linked receipt split.',
          );
        }
        return;
      }

      setLoadedLinkedSplit(null);
      setRoute({
        view: 'quick-split',
        preselectedGroupId: groupId,
        initialEntryMode: 'quick',
        editingGroupExpense: expense,
      });
    },
    [splits, showToast],
  );

  // If the user leaves/deletes the active group, return to Groups tab
  useEffect(() => {
    if (route.view === 'group-detail' && !dataLoading && !activeGroup) {
      setRoute({ view: 'groups' });
    }
  }, [route.view, dataLoading, activeGroup]);

  const handleToggleSplitStatus = async (split: ReceiptSplit) => {
    if (split.groupId?.trim()) return;
    const nextStatus = split.status === 'open' ? 'settled' : 'open';
    const nextSettledIds =
      nextStatus === 'settled'
        ? split.participants.filter((p) => p.id !== split.paidById).map((p) => p.id)
        : [];
    try {
      await updateSplitSettlement(split.id, nextSettledIds, nextStatus);
      showToast(
        nextStatus === 'settled'
          ? `Marked "${split.title}" as settled.`
          : `Reopened "${split.title}".`,
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update split status.');
    }
  };

  const handleToggleParticipantSettled = async (
    split: ReceiptSplit,
    participantId: string,
  ) => {
    if (split.groupId?.trim()) return;
    const participant = split.participants.find((p) => p.id === participantId);
    if (!participant || participantId === split.paidById) return;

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
    const { settledParticipantIds: nextIds, status: nextStatus } =
      toggleParticipantSettlement({
        participantId,
        currentSettledIds: summary.settledIds,
        owingIds: summary.owingIds,
        paidById: split.paidById,
      });

    try {
      await updateSplitSettlement(split.id, nextIds, nextStatus);
      if (nextStatus === 'settled' && split.status === 'open') {
        showToast(`All participants settled on "${split.title}"!`);
      } else {
        showToast(
          nextIds.includes(participantId)
            ? `Marked ${participant.name} as settled.`
            : `Marked ${participant.name} as unpaid.`,
        );
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not update settlement status.',
      );
    }
  };

  const handleOpenGroupSplitFromHome = useCallback(
    (split: ReceiptSplit) => {
      const gid = split.groupId?.trim();
      const targetGroup = gid ? groups.find((g) => g.id === gid) : undefined;
      if (!gid || !targetGroup) {
        setRoute({ view: 'quick-split', splitId: split.id });
        return;
      }
      const groupExpenses = groupExpensesByGroupId[gid];
      const linkedExpense = groupExpenses?.find(
        (e) => !e.isSettlement && e.linkedSplitId === split.id,
      );
      if (groupExpenses !== undefined && !linkedExpense) {
        setRoute({ view: 'quick-split', splitId: split.id });
        return;
      }
      setRoute({
        view: 'group-detail',
        groupId: gid,
        highlightExpenseId: linkedExpense?.id,
        highlightSplitId: split.id,
        fromHome: true,
      });
    },
    [groups, groupExpensesByGroupId],
  );

  const pendingDeleteLinkedExpense = useMemo(() => {
    const gid = pendingDeleteSplit?.groupId?.trim();
    if (!pendingDeleteSplit || !gid) return null;
    return (
      (groupExpensesByGroupId[gid] || []).find(
        (e) => !e.isSettlement && e.linkedSplitId === pendingDeleteSplit.id,
      ) || null
    );
  }, [pendingDeleteSplit, groupExpensesByGroupId]);

  const handleConfirmDeleteSplit = async () => {
    if (!pendingDeleteSplit) return;
    const target = pendingDeleteSplit;
    const linkedExpense = pendingDeleteLinkedExpense;
    setPendingDeleteSplit(null);
    try {
      if (linkedExpense) {
        await deleteGroupExpense(linkedExpense.groupId, linkedExpense.id);
      }
      await deleteReceiptSplit(target.id);
      showToast(`Deleted "${target.title}".`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete split.');
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-cupertino-canvas flex items-center justify-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4, ease: APPLE_EASE }}
          className="flex flex-col items-center gap-3.5"
        >
          <img
            src={appIcon}
            alt="ChopSteaks"
            className="w-12 h-12 rounded-2xl shadow-md shadow-[#1C1917]/10 object-cover"
          />
          <Loader2 className="w-5 h-5 text-[#78716C] dark:text-[#A8A29E] animate-spin" />
        </motion.div>
      </div>
    );
  }

  if (!user) {
    return <LandingScreen />;
  }

  if (!profile) {
    return (
      <div className="min-h-screen bg-cupertino-canvas flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm font-medium text-[#78716C] dark:text-[#A8A29E]">
          <Loader2 className="w-5 h-5 text-[#D96B52] animate-spin" />
          Syncing your ChopSteaks workspace...
        </div>
      </div>
    );
  }

  const activeMainTab = getActiveMainTab(route);

  const navItems = [
    { id: 'home' as const, label: 'Home', icon: HomeIcon },
    { id: 'groups' as const, label: 'Groups', icon: Users },
    { id: 'settings' as const, label: 'Settings', icon: SettingsIcon },
  ];

  // Contextual quick action button configuration
  const quickActionConfig =
    route.view === 'home'
      ? {
          label: 'New Split',
          onClick: () => setRoute({ view: 'quick-split', autoScan: false }),
        }
      : route.view === 'groups'
        ? {
            label: 'New Group',
            onClick: () => setCreateGroupModalOpen(true),
          }
        : route.view === 'group-detail'
          ? {
              label: 'Add Expense',
              onClick: () =>
                setRoute({
                  view: 'quick-split',
                  autoScan: false,
                  preselectedGroupId: route.groupId,
                  initialEntryMode: 'itemized',
                }),
            }
          : null;

  const routeKey =
    route.view === 'group-detail'
      ? `group-${route.groupId}`
      : route.view === 'quick-split'
        ? `split-${route.editingGroupExpense?.id || route.splitId || 'new'}`
        : route.view;

  return (
    <div className="min-h-screen bg-cupertino-canvas text-[#1C1917] dark:text-[#F5F5F4] flex flex-col">
      {/* Cupertino Editorial Top Header */}
      <header className="sticky top-0 z-30 border-b border-[#1C1917]/[0.06] dark:border-white/[0.07] bg-[#FAF9F6]/82 dark:bg-[#141311]/82 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto h-16 px-4 sm:px-6 flex items-center justify-between md:grid md:grid-cols-[1fr_auto_1fr] gap-4">
          {/* Brand Lockup */}
          <button
            type="button"
            onClick={() => setRoute({ view: 'home' })}
            className="inline-flex items-center gap-2.5 group cursor-pointer focus:outline-none justify-self-start"
          >
            <img
              src={appIcon}
              alt=""
              className="w-8 h-8 rounded-xl shadow-sm shadow-[#1C1917]/10 object-cover transition-transform duration-300 group-hover:scale-105"
            />
            <span className="font-display text-lg font-bold tracking-tight text-[#1C1917] dark:text-[#F5F5F4]">
              ChopSteaks
            </span>
          </button>

          {/* Desktop Centered Apple Segmented Pill Nav */}
          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center gap-1 p-1 rounded-full bg-[#EFECE6]/90 dark:bg-[#221F1B] border border-[#1C1917]/[0.05] dark:border-white/[0.06] justify-self-center"
          >
            {navItems.map((item) => {
              const active = activeMainTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setRoute({ view: item.id })}
                  className={`relative px-5 py-1.5 rounded-full text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? 'text-[#1C1917] dark:text-[#F5F5F4]'
                      : 'text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#F5F5F4]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="desktop-nav-pill"
                      transition={APPLE_SPRING}
                      className="absolute inset-0 rounded-full bg-[#FFFFFF] dark:bg-[#322E29] shadow-[0_1px_4px_rgba(28,25,23,0.1)] dark:shadow-[0_1px_6px_rgba(0,0,0,0.4)]"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Action Controls */}
          <div className="flex items-center gap-2 justify-self-end">
            <AnimatePresence initial={false}>
              {quickActionConfig && (
                <motion.button
                  key="header-quick-action"
                  type="button"
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.85 }}
                  transition={{ duration: 0.16, ease: APPLE_EASE }}
                  whileTap={{ scale: 0.94 }}
                  onClick={quickActionConfig.onClick}
                  title={quickActionConfig.label}
                  aria-label={quickActionConfig.label}
                  className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[#1C1917] dark:text-[#F5F5F4] hover:bg-[#EFECE6] dark:hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <Plus className="w-5 h-5" />
                </motion.button>
              )}
            </AnimatePresence>

            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={() => setRoute({ view: 'settings' })}
              aria-label="Open Settings"
              className="rounded-full p-0.5 hover:ring-2 hover:ring-[#D96B52]/40 transition-all cursor-pointer shrink-0"
            >
              <AvatarBadge
                name={profile.displayName}
                colorIndex={hashToColorIndex(profile.uid)}
                photoURL={profile.photoURL}
                size="sm"
              />
            </motion.button>
          </div>
        </div>
      </header>

      {/* Main Centered Editorial Content Column */}
      <main className="flex-1 w-full flex justify-center px-4 sm:px-6 pt-6 sm:pt-9">
        <div className="w-full max-w-[680px]">
          <AnimatePresence mode="wait">
            <motion.div
              key={routeKey}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24, ease: APPLE_EASE }}
            >
              {route.view === 'home' && (
                <HomeScreen
                  profile={profile}
                  splits={splits}
                  groups={groups}
                  groupSplitStatuses={groupSplitStatuses}
                  loading={dataLoading}
                  onOpenQuickSplit={(opts) => {
                    const split = opts?.splitId
                      ? splits.find((s) => s.id === opts.splitId)
                      : undefined;
                    const linkedExpense = split?.groupId
                      ? (groupExpensesByGroupId[split.groupId] || []).find(
                          (e) => !e.isSettlement && e.linkedSplitId === split.id,
                        )
                      : undefined;
                    setRoute({
                      view: 'quick-split',
                      splitId: opts?.splitId,
                      autoScan: opts?.autoScan,
                      ...(linkedExpense
                        ? {
                            editingGroupExpense: linkedExpense,
                            initialViewMode: 'view' as const,
                          }
                        : {}),
                    });
                  }}
                  onOpenGroupSplit={handleOpenGroupSplitFromHome}
                  onOpenGroups={() => setRoute({ view: 'groups' })}
                  onOpenGroupDetail={(groupId) =>
                    setRoute({ view: 'group-detail', groupId })
                  }
                  onOpenCreateGroup={() => {
                    setRoute({ view: 'groups' });
                    setCreateGroupModalOpen(true);
                  }}
                  onOpenSettings={() => setRoute({ view: 'settings' })}
                  onToggleSplitStatus={handleToggleSplitStatus}
                  onToggleParticipantSettled={handleToggleParticipantSettled}
                  onDeleteSplit={(split) => setPendingDeleteSplit(split)}
                  onToast={showToast}
                />
              )}

              {route.view === 'quick-split' && (
                <QuickSplitScreen
                  key={
                    route.editingGroupExpense?.id ||
                    route.splitId ||
                    `new_${route.preselectedGroupId || 'personal'}`
                  }
                  profile={profile}
                  existingSplit={editingSplit}
                  editingGroupExpense={route.editingGroupExpense}
                  groups={groups}
                  autoScan={route.autoScan}
                  preselectedGroupId={route.preselectedGroupId}
                  initialEntryMode={route.initialEntryMode}
                  initialViewMode={route.initialViewMode}
                  onBack={() => {
                    if (route.preselectedGroupId) {
                      setRoute({ view: 'group-detail', groupId: route.preselectedGroupId });
                    } else {
                      setRoute({ view: 'home' });
                    }
                  }}
                  onSaved={(splitId, postedGroupId) => {
                    if (route.editingGroupExpense && postedGroupId) {
                      showToast('Group expense updated.');
                      setRoute(
                        route.preselectedGroupId
                          ? { view: 'group-detail', groupId: postedGroupId }
                          : { view: 'home' },
                      );
                    } else if (postedGroupId) {
                      showToast(
                        splitId
                          ? 'Split saved and posted to group ledger.'
                          : 'Expense added to group ledger.',
                      );
                      setRoute({ view: 'group-detail', groupId: postedGroupId });
                    } else {
                      showToast('Receipt split saved to cloud.');
                      setRoute({ view: 'home' });
                    }
                  }}
                  onDeleted={(deletedTitle, groupId) => {
                    showToast(`Deleted "${deletedTitle}".`);
                    if (groupId) {
                      setRoute({ view: 'group-detail', groupId });
                    } else {
                      setRoute({ view: 'home' });
                    }
                  }}
                  onToast={showToast}
                />
              )}

              {route.view === 'groups' && (
                <GroupsScreen
                  profile={profile}
                  groups={groups}
                  loading={dataLoading}
                  createModalOpen={createGroupModalOpen}
                  onSetCreateModalOpen={setCreateGroupModalOpen}
                  onOpenGroup={(groupId) => setRoute({ view: 'group-detail', groupId })}
                  onToast={showToast}
                />
              )}

              {route.view === 'group-detail' && activeGroup && (
                <GroupDetailScreen
                  profile={profile}
                  group={activeGroup}
                  initialExpenses={groupExpensesByGroupId[activeGroup.id]}
                  highlightExpenseId={route.highlightExpenseId}
                  highlightSplitId={route.highlightSplitId}
                  backLabel={route.fromHome ? 'Home' : 'Groups'}
                  onBack={() =>
                    setRoute(route.fromHome ? { view: 'home' } : { view: 'groups' })
                  }
                  onScanForGroup={(groupId) =>
                    setRoute({
                      view: 'quick-split',
                      autoScan: true,
                      preselectedGroupId: groupId,
                    })
                  }
                  onEditExpense={handleEditGroupExpense}
                  onOpenSettings={() => setRoute({ view: 'settings' })}
                  onToast={showToast}
                />
              )}

              {route.view === 'settings' && (
                <SettingsScreen profile={profile} groups={groups} onToast={showToast} />
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      {/* Contextual Floating Action Pill on Groups / Group Detail */}
      <AnimatePresence>
        {quickActionConfig && route.view !== 'home' && (
          <motion.button
            key={quickActionConfig.label}
            type="button"
            initial={{ opacity: 0, y: 16, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.92 }}
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.95 }}
            transition={APPLE_SPRING}
            onClick={quickActionConfig.onClick}
            className="fixed right-5 bottom-24 md:bottom-7 md:right-7 z-30 inline-flex items-center gap-2 pl-4 pr-5 py-3 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] font-display text-sm font-semibold shadow-[0_14px_32px_-10px_rgba(28,25,23,0.45)] cursor-pointer min-h-[48px]"
          >
            <Plus className="w-4 h-4" />
            <span>{quickActionConfig.label}</span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* Floating Frosted Bottom Pill Navigation (Mobile Only) */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 px-4 pb-4 pt-2 pointer-events-none pb-safe">
        <nav
          aria-label="Mobile Navigation"
          className="pointer-events-auto max-w-[360px] mx-auto cupertino-glass rounded-full p-1.5 grid grid-cols-3 gap-1"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeMainTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setRoute({ view: item.id })}
                className={`relative flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'text-[#1C1917] dark:text-[#F5F5F4]'
                    : 'text-[#78716C] dark:text-[#A8A29E]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-nav-pill"
                    transition={APPLE_SPRING}
                    className="absolute inset-0 rounded-full bg-[#FFFFFF] dark:bg-[#322E29] shadow-[0_2px_8px_rgba(28,25,23,0.1)] dark:shadow-[0_2px_10px_rgba(0,0,0,0.45)]"
                  />
                )}
                <Icon className="w-4 h-4 relative z-10 shrink-0" />
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Delete Split Confirmation Modal */}
      <AppleModal
        open={Boolean(pendingDeleteSplit)}
        onClose={() => setPendingDeleteSplit(null)}
        maxWidthClass="sm:max-w-sm"
      >
        {pendingDeleteSplit && (
          <>
            <h2 className="font-display text-lg font-bold text-[#1C1917] dark:text-[#F5F5F4]">
              Delete &ldquo;{pendingDeleteSplit.title}&rdquo;?
            </h2>
            <p className="text-sm text-[#78716C] dark:text-[#A8A29E] mt-2 leading-relaxed">
              {pendingDeleteLinkedExpense
                ? 'This permanently removes this receipt split and its linked expense from the group ledger.'
                : 'This permanently removes this receipt split from your history.'}
            </p>
            <div className="grid grid-cols-2 gap-2.5 mt-6">
              <button
                type="button"
                onClick={() => setPendingDeleteSplit(null)}
                className="py-2.5 rounded-full bg-[#F1EFEA] hover:bg-[#E7E3DC] dark:bg-[#2A2723] dark:hover:bg-[#34302B] text-sm font-semibold text-[#1C1917] dark:text-[#F5F5F4] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteSplit}
                className="py-2.5 rounded-full bg-[#D96B52] hover:bg-[#C65A42] text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                Delete
              </button>
            </div>
          </>
        )}
      </AppleModal>

      {/* Dynamic Island-style Toast Feedback */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -18, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -14, scale: 0.94 }}
            transition={APPLE_SPRING}
            className="fixed top-5 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-full bg-[#1C1917] dark:bg-[#F5F5F4] text-[#FAF9F6] dark:text-[#141311] text-xs font-semibold shadow-xl shadow-black/20 max-w-[90vw] truncate"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <ChopSteaksApp />
      </ErrorBoundary>
    </MotionConfig>
  );
}
