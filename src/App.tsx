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

  const routeKey =
    route.view === 'group-detail'
      ? `group-detail-${route.groupId}`
      : route.view === 'quick-split'
        ? `quick-split-${route.splitId || route.preselectedGroupId || 'new'}`
        : route.view;

  return (
    <div className="min-h-dvh bg-[#F2F2F7] dark:bg-black text-black dark:text-white flex">
      {/* Left Sidebar (Tablet & Desktop) */}
      <aside className="hidden md:flex flex-col w-56 shrink-0 border-r border-black/[0.08] dark:border-white/[0.10] bg-white/90 dark:bg-[#1C1C1E]/90 backdrop-blur-xl sticky top-0 h-dvh p-4 z-30">
        <button
          type="button"
          onClick={() => setRoute({ view: 'home' })}
          aria-label="ChopSteaks Home"
          className="flex items-center gap-2.5 px-2 py-1.5 mb-6 cursor-pointer active:scale-[0.98] transition-transform"
        >
          <img src={appIcon} alt="" className="w-8 h-8 rounded-xl object-cover shadow-sm" />
          <span className="font-display text-base font-bold tracking-tight text-black dark:text-white">
            ChopSteaks
          </span>
        </button>

        <nav className="flex flex-col gap-1 w-full">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeMainTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setRoute({ view: item.id })}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all active:scale-[0.98] cursor-pointer ${
                  active
                    ? 'bg-[#0A8F5C]/10 text-[#0A8F5C] dark:bg-[#30D158]/16 dark:text-[#30D158] font-semibold'
                    : 'text-[#6C6C70] dark:text-[#98989F] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] hover:text-black dark:hover:text-white'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Centered Content Column (max-w-[720px]) */}
      <main className="flex-1 min-w-0 flex justify-center px-4 sm:px-6 pt-5 sm:pt-8">
        <div key={routeKey} className="w-full max-w-[720px] animate-screen-enter">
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
          className="fixed right-4 bottom-24 md:bottom-7 md:right-7 z-30 inline-flex items-center gap-2 pl-4 pr-5 py-3 rounded-full bg-[#0A8F5C] hover:bg-[#087A4E] dark:bg-[#30D158] dark:hover:bg-[#28BC4D] text-white dark:text-black font-display text-sm font-semibold shadow-[0_10px_28px_-8px_rgba(10,143,92,0.5)] dark:shadow-[0_10px_28px_-8px_rgba(48,209,88,0.45)] transition-all active:scale-95 cursor-pointer min-h-[48px]"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          <span>{fabConfig.label}</span>
        </button>
      )}

      {/* Floating Frosted Bottom Navigation Pill (Mobile Browser Friendly) */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 px-4 pt-2 pb-safe pointer-events-none">
        <nav
          aria-label="Primary Navigation"
          className="pointer-events-auto ios-glass max-w-sm mx-auto rounded-full border border-black/[0.08] dark:border-white/[0.12] shadow-[0_8px_32px_rgba(0,0,0,0.12)] dark:shadow-[0_8px_32px_rgba(0,0,0,0.55)] p-1.5"
        >
          <div className="relative grid grid-cols-3">
            {/* Sliding active pill indicator */}
            <span
              aria-hidden="true"
              className="ios-pill-slide pointer-events-none absolute top-0 bottom-0 left-0 w-1/3 rounded-full bg-[#0A8F5C]/12 dark:bg-[#30D158]/18"
              style={{
                transform: `translate3d(${Math.max(0, navItems.findIndex((i) => i.id === activeMainTab)) * 100}%, 0, 0)`,
              }}
            />
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeMainTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setRoute({ view: item.id })}
                  className={`relative z-10 flex flex-col items-center justify-center gap-0.5 py-2 rounded-full transition-colors duration-200 active:scale-95 cursor-pointer ${
                    active
                      ? 'text-[#0A8F5C] dark:text-[#30D158]'
                      : 'text-[#6C6C70] dark:text-[#98989F] hover:text-black dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="text-[10px] font-semibold leading-tight">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Delete Split Confirmation Modal */}
      {pendingDeleteSplit && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 animate-backdrop-fade"
          onClick={() => setPendingDeleteSplit(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm ios-card rounded-2xl shadow-2xl p-6"
          >
            <h2 className="font-display text-lg font-bold text-black dark:text-white">
              Delete &ldquo;{pendingDeleteSplit.title}&rdquo;?
            </h2>
            <p className="text-sm text-[#6C6C70] dark:text-[#98989F] mt-1.5 leading-relaxed">
              This permanently removes this receipt split from your history.
            </p>
            <div className="grid grid-cols-2 gap-2.5 mt-6">
              <button
                type="button"
                onClick={() => setPendingDeleteSplit(null)}
                className="py-3 rounded-2xl bg-[#E9EDF0] hover:bg-[#DFE4E8] dark:bg-[#2C2C2E] dark:hover:bg-[#3A3A3C] text-sm font-semibold text-black dark:text-white transition-all active:scale-[0.98] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteSplit}
                className="py-3 rounded-2xl bg-[#D70015] hover:bg-[#B80012] dark:bg-[#FF453A] dark:hover:bg-[#FF5B52] text-white text-sm font-semibold transition-all active:scale-[0.98] cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Non-blocking Toast Feedback */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-[#1C1C1E]/95 dark:bg-white/95 backdrop-blur-md text-white dark:text-black text-xs font-semibold shadow-xl max-w-[90vw] truncate animate-toast-pop">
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
