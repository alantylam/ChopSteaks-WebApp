import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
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
  deleteReceiptSplit,
  ensureUserProfile,
  subscribeUserGroups,
  subscribeUserProfile,
  subscribeUserSplits,
  toggleSplitStatus,
} from './lib/firestoreService';
import type {
  AppRoute,
  ExpenseGroup,
  ReceiptSplit,
  UserProfile,
} from './types/chopsteaks';
import { ErrorBoundary } from './components/ErrorBoundary';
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
  const [dataLoading, setDataLoading] = useState(true);

  const [route, setRoute] = useState<AppRoute>({ view: 'home' });
  const [createGroupModalOpen, setCreateGroupModalOpen] = useState(false);
  const [addExpenseModalOpen, setAddExpenseModalOpen] = useState(false);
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

  // Sync Dark Theme class on <html>
  const isDark = Boolean(profile?.darkMode);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  // Resolve current group or editing split
  const activeGroup = useMemo(() => {
    if (route.view !== 'group-detail') return null;
    return groups.find((g) => g.id === route.groupId) || null;
  }, [route, groups]);

  const editingSplit = useMemo(() => {
    if (route.view !== 'quick-split' || !route.splitId) return undefined;
    return splits.find((s) => s.id === route.splitId);
  }, [route, splits]);

  // If the user leaves/deletes the active group, return to Groups tab
  useEffect(() => {
    if (route.view === 'group-detail' && !dataLoading && !activeGroup) {
      setRoute({ view: 'groups' });
    }
  }, [route.view, dataLoading, activeGroup]);

  const handleToggleSplitStatus = async (split: ReceiptSplit) => {
    const nextStatus = split.status === 'open' ? 'settled' : 'open';
    try {
      await toggleSplitStatus(split.id, nextStatus);
      showToast(
        nextStatus === 'settled'
          ? `Marked "${split.title}" as settled.`
          : `Reopened "${split.title}".`,
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update split status.');
    }
  };

  const handleConfirmDeleteSplit = async () => {
    if (!pendingDeleteSplit) return;
    const target = pendingDeleteSplit;
    setPendingDeleteSplit(null);
    try {
      await deleteReceiptSplit(target.id);
      showToast(`Deleted "${target.title}".`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete split.');
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F3FBF7] dark:bg-[#0D1311] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <img
            src={appIcon}
            alt="ChopSteaks"
            className="w-12 h-12 rounded-2xl shadow-md shadow-emerald-900/20 object-cover"
          />
          <Loader2 className="w-5 h-5 text-emerald-600 animate-spin" />
        </div>
      </div>
    );
  }

  if (!user) {
    return <LandingScreen />;
  }

  if (!profile) {
    return (
      <div className="min-h-screen bg-[#F3FBF7] dark:bg-[#0D1311] flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-600 dark:text-slate-300">
          <Loader2 className="w-5 h-5 text-emerald-600 animate-spin" />
          Syncing your ChopSteaks workspace...
        </div>
      </div>
    );
  }

  const activeMainTab: 'home' | 'groups' | 'settings' =
    route.view === 'groups' || route.view === 'group-detail'
      ? 'groups'
      : route.view === 'settings'
        ? 'settings'
        : 'home';

  const navItems = [
    { id: 'home' as const, label: 'Home', icon: HomeIcon },
    { id: 'groups' as const, label: 'Groups', icon: Users },
    { id: 'settings' as const, label: 'Settings', icon: SettingsIcon },
  ];

  // Contextual FAB configuration
  const fabConfig =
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
              onClick: () => setAddExpenseModalOpen(true),
            }
          : null;

  return (
    <div className="min-h-screen bg-[#F3FBF7] dark:bg-[#0D1311] text-slate-900 dark:text-slate-100 flex">
      {/* Left Navigation Rail (Tablet & Desktop) */}
      <aside className="hidden md:flex flex-col items-center w-24 shrink-0 border-r border-emerald-200/60 dark:border-slate-800/80 bg-white/80 dark:bg-[#121A17]/90 backdrop-blur-md sticky top-0 h-screen py-6 z-30">
        <button
          type="button"
          onClick={() => setRoute({ view: 'home' })}
          aria-label="ChopSteaks Home"
          className="w-11 h-11 rounded-2xl overflow-hidden shadow-md shadow-emerald-900/20 flex items-center justify-center mb-8 cursor-pointer hover:scale-105 transition-transform"
        >
          <img src={appIcon} alt="" className="w-full h-full object-cover" />
        </button>

        <nav className="flex flex-col items-center gap-3 w-full px-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeMainTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setRoute({ view: item.id })}
                className={`w-full flex flex-col items-center gap-1 py-2.5 rounded-2xl transition-colors cursor-pointer ${
                  active
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span
                  className={`w-12 h-8 rounded-full flex items-center justify-center transition-colors ${
                    active
                      ? 'bg-emerald-100 dark:bg-emerald-950/90'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </span>
                <span className="text-[11px] font-semibold">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Centered Content Column (max-w-[720px]) */}
      <main className="flex-1 min-w-0 flex justify-center px-4 sm:px-6 pt-5 sm:pt-8">
        <div className="w-full max-w-[720px]">
          {route.view === 'home' && (
            <HomeScreen
              profile={profile}
              splits={splits}
              groups={groups}
              loading={dataLoading}
              onOpenQuickSplit={(opts) =>
                setRoute({
                  view: 'quick-split',
                  splitId: opts?.splitId,
                  autoScan: opts?.autoScan,
                })
              }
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
              onDeleteSplit={(split) => setPendingDeleteSplit(split)}
            />
          )}

          {route.view === 'quick-split' && (
            <QuickSplitScreen
              key={route.splitId || `new_${route.preselectedGroupId || 'personal'}`}
              profile={profile}
              existingSplit={editingSplit}
              groups={groups}
              autoScan={route.autoScan}
              preselectedGroupId={route.preselectedGroupId}
              onBack={() => {
                if (route.preselectedGroupId) {
                  setRoute({ view: 'group-detail', groupId: route.preselectedGroupId });
                } else {
                  setRoute({ view: 'home' });
                }
              }}
              onSaved={(_splitId, postedGroupId) => {
                if (postedGroupId) {
                  showToast('Split saved and posted to group ledger.');
                  setRoute({ view: 'group-detail', groupId: postedGroupId });
                } else {
                  showToast('Receipt split saved to cloud.');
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
              addExpenseOpen={addExpenseModalOpen}
              onSetAddExpenseOpen={setAddExpenseModalOpen}
              onBack={() => setRoute({ view: 'groups' })}
              onScanForGroup={(groupId) =>
                setRoute({
                  view: 'quick-split',
                  autoScan: true,
                  preselectedGroupId: groupId,
                })
              }
              onToast={showToast}
            />
          )}

          {route.view === 'settings' && (
            <SettingsScreen profile={profile} onToast={showToast} />
          )}
        </div>
      </main>

      {/* Contextual Floating Action Button */}
      {fabConfig && (
        <button
          type="button"
          onClick={fabConfig.onClick}
          className="fixed right-5 bottom-20 md:bottom-7 md:right-7 z-30 inline-flex items-center gap-2 pl-4 pr-5 py-3.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-display text-sm font-bold shadow-[0_12px_28px_-8px_rgba(5,150,105,0.55)] transition-all active:scale-95 cursor-pointer min-h-[52px]"
        >
          <Plus className="w-5 h-5" />
          <span>{fabConfig.label}</span>
        </button>
      )}

      {/* Fixed Bottom Navigation Bar (Mobile Only) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#121A17]/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800 pb-safe">
        <div className="grid grid-cols-3 h-16 max-w-md mx-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeMainTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setRoute({ view: item.id })}
                className={`flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <span
                  className={`px-4 py-1 rounded-full transition-colors ${
                    active ? 'bg-emerald-100 dark:bg-emerald-950/90' : ''
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </span>
                <span className="text-[11px] font-semibold">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Delete Split Confirmation Modal */}
      {pendingDeleteSplit && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPendingDeleteSplit(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-[#151E1B] rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-2xl p-6"
          >
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Delete &ldquo;{pendingDeleteSplit.title}&rdquo;?
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
              This permanently removes this receipt split from your history.
            </p>
            <div className="grid grid-cols-2 gap-2.5 mt-6">
              <button
                type="button"
                onClick={() => setPendingDeleteSplit(null)}
                className="py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteSplit}
                className="py-2.5 rounded-2xl bg-[#E85D4A] hover:bg-rose-600 text-white text-sm font-semibold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Non-blocking Toast Feedback */}
      {toast && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold shadow-xl max-w-[90vw] truncate">
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ChopSteaksApp />
    </ErrorBoundary>
  );
}
