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
    <div className="space-y-5 pb-32 md:pb-12">
      <header className="pt-1">
        <h1 className="font-display text-[28px] font-bold tracking-tight text-black dark:text-white leading-tight">
          Settings
        </h1>
        <p className="text-[13px] text-[#6C6C70] dark:text-[#98989F] mt-0.5">
          Account preferences synced across your devices
        </p>
      </header>

      {/* Account Card */}
      <section className="ios-card rounded-2xl p-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <AvatarBadge
            name={profile.displayName}
            colorIndex={hashToColorIndex(profile.uid)}
            photoURL={profile.photoURL}
            size="lg"
          />
          <div className="min-w-0">
            <h2 className="font-display text-[16px] font-semibold text-black dark:text-white truncate">
              {profile.displayName}
            </h2>
            <p className="text-[13px] text-[#6C6C70] dark:text-[#98989F] truncate">
              {profile.email}
            </p>
            <div className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#0A8F5C] dark:text-[#30D158] mt-1">
              <Cloud className="w-3.5 h-3.5" />
              <span>Cloud sync active</span>
            </div>
          </div>
        </div>
      </section>

      {/* Appearance Toggle Row */}
      <section className="ios-card rounded-2xl p-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="w-9 h-9 rounded-xl bg-[#E9EDF0] dark:bg-[#2C2C2E] text-black dark:text-white flex items-center justify-center shrink-0">
            {profile.darkMode ? <Moon className="w-[18px] h-[18px]" /> : <Sun className="w-[18px] h-[18px]" />}
          </span>
          <div>
            <h2 className="text-[15px] font-medium text-black dark:text-white">
              Dark Appearance
            </h2>
            <p className="text-[12px] text-[#6C6C70] dark:text-[#98989F]">
              {profile.darkMode ? 'OLED dark mode enabled' : 'Clean light mode enabled'}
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
          className={`relative inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full transition-colors duration-200 cursor-pointer ${
            profile.darkMode ? 'bg-[#30D158]' : 'bg-[#E9E9EA] dark:bg-[#39393D]'
          }`}
        >
          <span
            className={`inline-block h-[27px] w-[27px] transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
              profile.darkMode ? 'translate-x-[22px]' : 'translate-x-[2px]'
            }`}
          />
        </button>
      </section>

      {/* Splitting Defaults Form */}
      <section className="space-y-2">
        <div className="px-1">
          <h2 className="text-[13px] font-semibold text-[#6C6C70] dark:text-[#98989F]">
            Splitting Defaults
          </h2>
        </div>

        <form onSubmit={handleSaveDefaults} className="ios-card rounded-2xl p-4 space-y-4">
          <div>
            <label
              htmlFor="settings-bill-name"
              className="block text-[12px] font-medium text-[#6C6C70] dark:text-[#98989F] mb-1.5"
            >
              Display Name on Bills
            </label>
            <input
              id="settings-bill-name"
              type="text"
              maxLength={60}
              value={billName}
              onChange={(e) => setBillName(e.target.value)}
              className="w-full rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-transparent px-3.5 py-2.5 text-[15px] text-black dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0A8F5C] dark:focus:ring-[#30D158]"
            />
          </div>

          <div>
            <label
              htmlFor="settings-currency"
              className="block text-[12px] font-medium text-[#6C6C70] dark:text-[#98989F] mb-1.5"
            >
              Default Currency
            </label>
            <select
              id="settings-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencySymbol)}
              className="w-full rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-transparent px-3.5 py-2.5 text-[15px] text-black dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0A8F5C] dark:focus:ring-[#30D158]"
            >
              {CURRENCY_OPTIONS.map((c) => (
                <option key={c.symbol} value={c.symbol}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="block text-[12px] font-medium text-[#6C6C70] dark:text-[#98989F] mb-1.5">
              Default Tip Preset
            </span>
            <div className="relative p-1 rounded-xl bg-[#767680]/12 dark:bg-[#767680]/28">
              <div className="relative grid grid-cols-5">
                <span
                  aria-hidden="true"
                  className="ios-pill-slide pointer-events-none absolute top-0 bottom-0 left-0 w-1/5 rounded-lg bg-white dark:bg-[#636366] shadow-sm"
                  style={{
                    transform: `translate3d(${Math.max(0, SETTINGS_TIP_PRESETS.indexOf(tipPercent)) * 100}%, 0, 0)`,
                  }}
                />
                {SETTINGS_TIP_PRESETS.map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setTipPercent(pct)}
                    className={`relative z-10 font-money py-2 rounded-lg text-[13px] font-semibold transition-colors duration-150 active:scale-95 cursor-pointer min-h-[36px] ${
                      tipPercent === pct
                        ? 'text-black dark:text-white'
                        : 'text-[#6C6C70] dark:text-[#98989F] hover:text-black dark:hover:text-white'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingDefaults}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-2xl bg-[#0A8F5C] hover:bg-[#087A4E] dark:bg-[#30D158] dark:hover:bg-[#28BC4D] text-white dark:text-black text-[15px] font-semibold transition-all active:scale-[0.98] disabled:opacity-60 cursor-pointer min-h-[48px]"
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
        className="w-full ios-card inline-flex items-center justify-center gap-2 py-3.5 rounded-2xl hover:bg-[#D70015]/[0.05] text-[#D70015] dark:text-[#FF453A] font-semibold text-[15px] transition-all active:scale-[0.98] cursor-pointer min-h-[50px]"
      >
        <LogOut className="w-4 h-4" />
        Sign Out
      </button>
    </div>
  );
}
