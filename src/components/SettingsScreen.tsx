import React, { useEffect, useState } from 'react';
import {
  Check,
  Cloud,
  Loader2,
  LogOut,
  Moon,
  Sun,
} from 'lucide-react';
import {
  CURRENCY_OPTIONS,
  SETTINGS_TIP_PRESETS,
  type CurrencySymbol,
  type DefaultTipPreset,
  type UserProfile,
} from '../types/chopsteaks';
import { hashToColorIndex } from '../lib/math';
import { updateUserProfile } from '../lib/firestoreService';
import { signOutUser } from '../lib/firebase';
import { AvatarBadge } from './AvatarBadge';

interface SettingsScreenProps {
  profile: UserProfile;
  onToast: (message: string) => void;
}

export function SettingsScreen({ profile, onToast }: SettingsScreenProps) {
  const [billName, setBillName] = useState(profile.billDisplayName);
  const [currency, setCurrency] = useState<CurrencySymbol>(profile.defaultCurrency);
  const [tipPercent, setTipPercent] = useState<DefaultTipPreset>(profile.defaultTipPercent);
  const [savingDefaults, setSavingDefaults] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [togglingTheme, setTogglingTheme] = useState(false);

  useEffect(() => {
    setBillName(profile.billDisplayName);
    setCurrency(profile.defaultCurrency);
    setTipPercent(profile.defaultTipPercent);
  }, [profile.billDisplayName, profile.defaultCurrency, profile.defaultTipPercent]);

  const handleToggleDarkMode = async () => {
    setTogglingTheme(true);
    try {
      await updateUserProfile(profile.uid, { darkMode: !profile.darkMode });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update theme.');
    } finally {
      setTogglingTheme(false);
    }
  };

  const handleSaveDefaults = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = billName.trim();
    if (!cleaned) {
      onToast('Display name on bills cannot be empty.');
      return;
    }
    setSavingDefaults(true);
    try {
      await updateUserProfile(profile.uid, {
        billDisplayName: cleaned,
        defaultCurrency: currency,
        defaultTipPercent: tipPercent,
      });
      setSavedFlag(true);
      onToast('Splitting defaults synced to your account.');
      window.setTimeout(() => setSavedFlag(false), 2000);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save defaults.');
    } finally {
      setSavingDefaults(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutUser();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to sign out.');
    }
  };

  return (
    <div className="space-y-6 pb-24 md:pb-12">
      <header>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Settings
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Account preferences synced across your devices
        </p>
      </header>

      {/* Account Card */}
      <section className="bg-white dark:bg-[#151E1B] rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-[0_6px_22px_-14px_rgba(15,23,42,0.12)] p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <AvatarBadge
            name={profile.displayName}
            colorIndex={hashToColorIndex(profile.uid)}
            photoURL={profile.photoURL}
            size="lg"
          />
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
              {profile.displayName}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {profile.email}
            </p>
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 mt-1.5">
              <Cloud className="w-3.5 h-3.5" />
              <span>Cloud sync active</span>
            </div>
          </div>
        </div>
      </section>

      {/* Dark Theme Toggle Card */}
      <section className="bg-white dark:bg-[#151E1B] rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-[0_6px_22px_-14px_rgba(15,23,42,0.12)] p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span className="w-10 h-10 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-amber-300 flex items-center justify-center shrink-0">
            {profile.darkMode ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
          </span>
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Dark Theme
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {profile.darkMode ? 'Dark slate appearance enabled' : 'Bright mint light appearance'}
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={profile.darkMode}
          aria-label="Toggle Dark Theme"
          disabled={togglingTheme}
          onClick={handleToggleDarkMode}
          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
            profile.darkMode ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
          }`}
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
              profile.darkMode ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </section>

      {/* Splitting Defaults Form */}
      <section className="bg-white dark:bg-[#151E1B] rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-[0_6px_22px_-14px_rgba(15,23,42,0.12)] p-5">
        <h2 className="font-display text-base font-bold text-slate-900 dark:text-white mb-1">
          Splitting Defaults
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
          Applied automatically whenever you start a new Quick Split or Group.
        </p>

        <form onSubmit={handleSaveDefaults} className="space-y-4">
          <div>
            <label
              htmlFor="settings-bill-name"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5"
            >
              Display Name on Bills
            </label>
            <input
              id="settings-bill-name"
              type="text"
              maxLength={60}
              value={billName}
              onChange={(e) => setBillName(e.target.value)}
              className="w-full rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label
              htmlFor="settings-currency"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5"
            >
              Default Currency
            </label>
            <select
              id="settings-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencySymbol)}
              className="w-full rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {CURRENCY_OPTIONS.map((c) => (
                <option key={c.symbol} value={c.symbol}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
              Default Tip Preset
            </span>
            <div className="grid grid-cols-5 gap-2">
              {SETTINGS_TIP_PRESETS.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setTipPercent(pct)}
                  className={`font-money py-2.5 rounded-2xl text-xs font-bold border transition-colors cursor-pointer min-h-[42px] ${
                    tipPercent === pct
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                      : 'bg-slate-50 dark:bg-slate-900/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-300'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={savingDefaults}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-md shadow-emerald-600/20 transition-colors disabled:opacity-60 cursor-pointer min-h-[48px]"
          >
            {savingDefaults ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : savedFlag ? (
              <Check className="w-4 h-4" />
            ) : null}
            <span>
              {savingDefaults ? 'Saving...' : savedFlag ? 'Saved to Cloud' : 'Save Defaults'}
            </span>
          </button>
        </form>
      </section>

      {/* Sign Out Button */}
      <button
        type="button"
        onClick={handleSignOut}
        className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-3xl bg-white dark:bg-[#151E1B] hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-slate-200/80 dark:border-slate-800 hover:border-rose-200 dark:hover:border-rose-900 text-[#E85D4A] font-semibold text-sm shadow-sm transition-colors cursor-pointer min-h-[52px]"
      >
        <LogOut className="w-4 h-4" />
        Sign Out
      </button>
    </div>
  );
}
