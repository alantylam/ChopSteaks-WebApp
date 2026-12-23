import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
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
  type UserProfile,
} from '../types/chopsteaks';
import {
  formatTipPercent,
  hashToColorIndex,
  normalizeTipPercent,
  parseTipPercentInput,
} from '../lib/math';
import { updateUserProfile } from '../lib/firestoreService';
import { signOutUser } from '../lib/firebase';
import { AvatarBadge } from './AvatarBadge';
import { APPLE_SPRING } from './MotionPrimitives';

interface SettingsScreenProps {
  profile: UserProfile;
  onToast: (message: string) => void;
}

export function SettingsScreen({ profile, onToast }: SettingsScreenProps) {
  const [billName, setBillName] = useState(profile.billDisplayName);
  const [currency, setCurrency] = useState<CurrencySymbol>(profile.defaultCurrency);
  const [tipPercent, setTipPercent] = useState<number>(profile.defaultTipPercent);
  const [customTipInput, setCustomTipInput] = useState<string>(() =>
    (SETTINGS_TIP_PRESETS as readonly number[]).includes(profile.defaultTipPercent)
      ? ''
      : formatTipPercent(profile.defaultTipPercent),
  );
  const [savingDefaults, setSavingDefaults] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [togglingTheme, setTogglingTheme] = useState(false);

  const parsedCustomTip = parseTipPercentInput(customTipInput);
  const isCustomTipInvalid = parsedCustomTip.status === 'invalid';

  useEffect(() => {
    setBillName(profile.billDisplayName);
    setCurrency(profile.defaultCurrency);
    setTipPercent(profile.defaultTipPercent);
    setCustomTipInput(
      (SETTINGS_TIP_PRESETS as readonly number[]).includes(profile.defaultTipPercent)
        ? ''
        : formatTipPercent(profile.defaultTipPercent),
    );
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
    if (isCustomTipInvalid) {
      onToast('Enter a valid default tip percentage between 0% and 100%.');
      return;
    }
    setSavingDefaults(true);
    try {
      await updateUserProfile(profile.uid, {
        billDisplayName: cleaned,
        defaultCurrency: currency,
        defaultTipPercent: normalizeTipPercent(tipPercent),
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
    <div className="space-y-6 pb-28 md:pb-14">
      <header>
        <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-[#1C1917] dark:text-[#F5F5F4]">
          Settings
        </h1>
        <p className="text-xs text-[#78716C] dark:text-[#A8A29E] mt-1">
          Account preferences synced across your devices
        </p>
      </header>

      {/* Account Card */}
      <section className="cupertino-card rounded-[24px] p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <AvatarBadge
            name={profile.displayName}
            colorIndex={hashToColorIndex(profile.uid)}
            photoURL={profile.photoURL}
            size="lg"
          />
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F5F4] truncate">
              {profile.displayName}
            </h2>
            <p className="text-xs text-[#78716C] dark:text-[#A8A29E] truncate">
              {profile.email}
            </p>
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2D7A5E] dark:text-emerald-400 mt-1.5">
              <Cloud className="w-3.5 h-3.5" />
              <span>Cloud sync active</span>
            </div>
          </div>
        </div>
      </section>

      {/* Dark Theme Toggle Card */}
      <section className="cupertino-card rounded-[24px] p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span className="w-10 h-10 rounded-full bg-[#F1EFEA] dark:bg-[#2A2723] text-[#1C1917] dark:text-amber-300 flex items-center justify-center shrink-0">
            {profile.darkMode ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
          </span>
          <div>
            <h2 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F5F4]">
              Dark Appearance
            </h2>
            <p className="text-xs text-[#78716C] dark:text-[#A8A29E]">
              {profile.darkMode ? 'Warm obsidian ceramic dark mode' : 'Warm ceramic light appearance'}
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
            profile.darkMode ? 'bg-[#D96B52]' : 'bg-[#D6D3CD] dark:bg-[#3A3631]'
          }`}
        >
          <motion.span
            layout
            transition={APPLE_SPRING}
            className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm ${
              profile.darkMode ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </section>

      {/* Splitting Defaults Form */}
      <section className="cupertino-card rounded-[24px] p-5 sm:p-6">
        <h2 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F5F4] mb-1">
          Splitting Defaults
        </h2>
        <p className="text-xs text-[#78716C] dark:text-[#A8A29E] mb-5">
          Applied automatically whenever you start a new Quick Split or Group.
        </p>

        <form onSubmit={handleSaveDefaults} className="space-y-4">
          <div>
            <label
              htmlFor="settings-bill-name"
              className="block text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] mb-1.5"
            >
              Display Name on Bills
            </label>
            <input
              id="settings-bill-name"
              type="text"
              maxLength={60}
              value={billName}
              onChange={(e) => setBillName(e.target.value)}
              className="w-full rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/10 dark:border-white/10 px-4 py-2.5 text-sm text-[#1C1917] dark:text-[#F5F5F4] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/20 dark:focus:ring-white/25 transition-shadow"
            />
          </div>

          <div>
            <label
              htmlFor="settings-currency"
              className="block text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] mb-1.5"
            >
              Default Currency
            </label>
            <select
              id="settings-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencySymbol)}
              className="w-full rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/10 dark:border-white/10 px-4 py-2.5 text-sm text-[#1C1917] dark:text-[#F5F5F4] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/20 dark:focus:ring-white/25 transition-shadow"
            >
              {CURRENCY_OPTIONS.map((c) => (
                <option key={c.symbol} value={c.symbol}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="block text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] mb-1.5">
              Default Tip Percentage
            </span>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {SETTINGS_TIP_PRESETS.map((pct) => {
                const active = tipPercent === pct && customTipInput === '';
                return (
                  <motion.button
                    key={pct}
                    type="button"
                    whileTap={{ scale: 0.95 }}
                    onClick={() => {
                      setTipPercent(pct);
                      setCustomTipInput('');
                    }}
                    className={`font-money py-2.5 rounded-full text-xs font-bold border transition-colors cursor-pointer min-h-[42px] ${
                      active
                        ? 'bg-[#1C1917] dark:bg-[#F5F5F4] text-[#FAF9F6] dark:text-[#141311] border-[#1C1917] dark:border-[#F5F5F4] shadow-sm'
                        : 'bg-[#FAF9F6] dark:bg-[#141311] text-[#57534E] dark:text-[#D6D3CD] border-[#1C1917]/10 dark:border-white/10 hover:border-[#1C1917]/25 dark:hover:border-white/25'
                    }`}
                  >
                    {pct}%
                  </motion.button>
                );
              })}
              <div
                className={`relative flex items-center rounded-full border min-h-[42px] px-2.5 transition-all ${
                  isCustomTipInvalid
                    ? 'border-[#D96B52] ring-2 ring-[#D96B52]/20 bg-[#FAF9F6] dark:bg-[#141311] text-[#1C1917] dark:text-[#F5F5F4]'
                    : customTipInput !== ''
                      ? 'border-[#1C1917] dark:border-[#F5F5F4] ring-2 ring-[#1C1917]/15 dark:ring-white/20 bg-[#F1EFEA] dark:bg-[#25221E] text-[#1C1917] dark:text-[#F5F5F4]'
                      : 'bg-[#FAF9F6] dark:bg-[#141311] text-[#57534E] dark:text-[#D6D3CD] border-[#1C1917]/10 dark:border-white/10 hover:border-[#1C1917]/25 dark:hover:border-white/25'
                }`}
              >
                <input
                  type="text"
                  inputMode="decimal"
                  value={customTipInput}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setCustomTipInput(raw);
                    const parsed = parseTipPercentInput(raw);
                    if (parsed.status === 'valid' && parsed.value !== null) {
                      setTipPercent(parsed.value);
                    } else if (parsed.status === 'empty') {
                      setTipPercent(
                        (SETTINGS_TIP_PRESETS as readonly number[]).includes(
                          profile.defaultTipPercent,
                        )
                          ? profile.defaultTipPercent
                          : 18,
                      );
                    }
                  }}
                  placeholder="Custom"
                  aria-label="Custom default tip percentage"
                  className="font-money w-full bg-transparent text-xs font-bold text-center pr-3 focus:outline-none placeholder:font-sans placeholder:font-semibold placeholder:opacity-70"
                />
                <span className="font-money text-xs font-bold opacity-65 absolute right-2.5 pointer-events-none">
                  %
                </span>
              </div>
            </div>
            {isCustomTipInvalid && (
              <p className="mt-1.5 text-xs font-medium text-[#D96B52]">
                Enter a percentage between 0% and 100%
              </p>
            )}
          </div>

          <motion.button
            type="submit"
            whileTap={{ scale: 0.98 }}
            disabled={savingDefaults}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] text-sm font-semibold shadow-sm transition-colors disabled:opacity-60 cursor-pointer min-h-[48px]"
          >
            {savingDefaults ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : savedFlag ? (
              <Check className="w-4 h-4" />
            ) : null}
            <span>
              {savingDefaults ? 'Saving...' : savedFlag ? 'Saved to Cloud' : 'Save Defaults'}
            </span>
          </motion.button>
        </form>
      </section>

      {/* Sign Out Button */}
      <motion.button
        type="button"
        whileTap={{ scale: 0.98 }}
        onClick={handleSignOut}
        className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-full cupertino-card hover:bg-[#FDF1EC] dark:hover:bg-[#D96B52]/15 hover:border-[#D96B52]/30 text-[#B8543B] dark:text-[#F09A84] font-semibold text-sm transition-colors cursor-pointer min-h-[50px]"
      >
        <LogOut className="w-4 h-4" />
        Sign Out
      </motion.button>
    </div>
  );
}
