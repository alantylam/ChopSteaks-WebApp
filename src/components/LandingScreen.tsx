import { useState } from 'react';
import {
  ArrowLeftRight,
  Camera,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';
import appIcon from '../assets/app-icon.png';

export function LandingScreen() {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in right now.';
      if (!msg.includes('popup-closed-by-user')) {
        setError(msg);
      }
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-dvh bg-blueprint-grid relative overflow-hidden flex flex-col items-center justify-center px-5 py-12">
      <div className="relative z-10 w-full max-w-[460px] flex flex-col items-center text-center animate-screen-enter">
        {/* Brand lockup */}
        <div className="inline-flex items-center gap-2.5 mb-7">
          <img
            src={appIcon}
            alt="ChopSteaks"
            className="w-11 h-11 rounded-[14px] shadow-sm object-cover"
          />
          <span className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
            ChopSteaks
          </span>
        </div>

        {/* Hero Headline */}
        <h1 className="font-display text-4xl sm:text-[44px] font-bold tracking-tight text-black dark:text-white leading-[1.08] text-balance mb-3.5">
          Split bills in seconds.
        </h1>

        <p className="text-[16px] text-[#6C6C70] dark:text-[#98989F] max-w-sm leading-relaxed mb-8">
          Scan receipts and keep group trips fair to the cent — right in your browser.
        </p>

        {/* Clean Google Sign-In CTA */}
        <button
          type="button"
          onClick={handleSignIn}
          disabled={signingIn}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-8 py-3.5 rounded-2xl bg-[#0A8F5C] hover:bg-[#087A4E] dark:bg-[#30D158] dark:hover:bg-[#28BC4D] text-white dark:text-black font-semibold text-[15px] shadow-[0_6px_20px_-6px_rgba(10,143,92,0.45)] transition-all active:scale-[0.98] disabled:opacity-70 cursor-pointer min-h-[52px]"
        >
          {signingIn ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <span className="w-6 h-6 rounded-full bg-white flex items-center justify-center shrink-0">
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                />
                <path
                  fill="#34A853"
                  d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"
                />
                <path
                  fill="#EA4335"
                  d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
            </span>
          )}
          <span>{signingIn ? 'Signing in...' : 'Sign in with Google'}</span>
        </button>

        <p className="mt-3 text-xs font-medium text-[#6C6C70] dark:text-[#98989F]">
          Free forever · Syncs across your devices
        </p>

        {error && (
          <div className="mt-4 w-full rounded-2xl bg-[#D70015]/10 border border-[#D70015]/20 px-4 py-3 text-sm text-[#D70015] dark:text-[#FF453A]">
            {error}
          </div>
        )}

        {/* Inset Grouped Feature List */}
        <div className="mt-8 w-full ios-card rounded-2xl overflow-hidden text-left divide-y divide-black/[0.07] dark:divide-white/[0.10]">
          <div className="flex items-start gap-3.5 p-4">
            <span className="w-9 h-9 rounded-xl bg-[#0A8F5C]/10 dark:bg-[#30D158]/16 text-[#0A8F5C] dark:text-[#30D158] flex items-center justify-center shrink-0">
              <Camera className="w-[18px] h-[18px]" />
            </span>
            <div>
              <h2 className="text-[14px] font-semibold text-black dark:text-white">
                AI Receipt Scanner
              </h2>
              <p className="text-[13px] text-[#6C6C70] dark:text-[#98989F] mt-0.5 leading-snug">
                Snap or upload any receipt to extract items, tax, and tip automatically.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3.5 p-4">
            <span className="w-9 h-9 rounded-xl bg-[#0A8F5C]/10 dark:bg-[#30D158]/16 text-[#0A8F5C] dark:text-[#30D158] flex items-center justify-center shrink-0">
              <Sparkles className="w-[18px] h-[18px]" />
            </span>
            <div>
              <h2 className="text-[14px] font-semibold text-black dark:text-white">
                1-Tap Itemized Splits
              </h2>
              <p className="text-[13px] text-[#6C6C70] dark:text-[#98989F] mt-0.5 leading-snug">
                Tap dishes per person with proportional tax, tip, and zero penny drift.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3.5 p-4">
            <span className="w-9 h-9 rounded-xl bg-[#0A8F5C]/10 dark:bg-[#30D158]/16 text-[#0A8F5C] dark:text-[#30D158] flex items-center justify-center shrink-0">
              <ArrowLeftRight className="w-[18px] h-[18px]" />
            </span>
            <div>
              <h2 className="text-[14px] font-semibold text-black dark:text-white">
                Smart Group Settle-Up
              </h2>
              <p className="text-[13px] text-[#6C6C70] dark:text-[#98989F] mt-0.5 leading-snug">
                Share an invite code for trips and settle everyone in the fewest transfers.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
