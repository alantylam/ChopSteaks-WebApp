import { useState } from 'react';
import {
  ArrowLeftRight,
  Camera,
  CheckCircle2,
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
    <div className="min-h-screen bg-blueprint-grid relative overflow-hidden flex flex-col items-center justify-center px-4 py-12">
      {/* Soft radial frosted blur backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[560px] h-[560px] rounded-full bg-white/80 dark:bg-[#151E1B]/80 blur-3xl"
      />

      <div className="relative z-10 w-full max-w-[540px] flex flex-col items-center text-center">
        {/* Brand lockup */}
        <div className="inline-flex items-center gap-2.5 mb-7">
          <img
            src={appIcon}
            alt="ChopSteaks"
            className="w-11 h-11 rounded-2xl shadow-md shadow-emerald-900/20 object-cover"
          />
          <span className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            ChopSteaks
          </span>
        </div>

        {/* Hero Headline */}
        <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.1] text-balance mb-4">
          Split bills in seconds.
        </h1>

        <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-md leading-relaxed mb-8">
          Split receipts in seconds. Keep group trips fair to the cent.
        </p>

        {/* Pill-shaped Google Sign-In CTA */}
        <button
          type="button"
          onClick={handleSignIn}
          disabled={signingIn}
          className="inline-flex items-center justify-center gap-3 px-7 py-3.5 rounded-full bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 font-semibold text-base shadow-lg shadow-slate-900/15 dark:shadow-black/30 transition-all active:scale-[0.98] disabled:opacity-70 cursor-pointer min-h-[52px]"
        >
          {signingIn ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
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
          )}
          <span>{signingIn ? 'Signing in...' : 'Sign in with Google'}</span>
        </button>

        <p className="mt-3.5 text-xs font-medium text-slate-500 dark:text-slate-400">
          Free forever · Syncs across your devices
        </p>

        {error && (
          <div className="mt-4 w-full rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-4 py-3 text-sm text-[#E85D4A] dark:text-rose-300">
            {error}
          </div>
        )}

        {/* White Floating Card Highlighting the 3 Core Features */}
        <div className="mt-9 w-full bg-white/95 dark:bg-[#151E1B]/95 backdrop-blur-md rounded-3xl border border-emerald-100/90 dark:border-slate-800 shadow-[0_14px_40px_-14px_rgba(15,23,42,0.12)] p-6 text-left">
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            <div className="flex items-start gap-4 pb-4">
              <span className="w-10 h-10 rounded-2xl bg-emerald-100/90 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Camera className="w-5 h-5" />
              </span>
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                  AI Receipt Scanner
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                  Snap or drop any receipt photo to extract items, tax, and tip automatically.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-4 py-4">
              <span className="w-10 h-10 rounded-2xl bg-blue-100/90 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </span>
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                  1-Tap Itemized Splits
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                  Tap dishes per person with proportional tax, tip, and zero penny drift.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-4 pt-4">
              <span className="w-10 h-10 rounded-2xl bg-rose-100/90 dark:bg-rose-950/70 text-[#E85D4A] dark:text-rose-400 flex items-center justify-center shrink-0">
                <ArrowLeftRight className="w-5 h-5" />
              </span>
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                  Smart Group Settle-Up
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                  Share an invite code for trips and settle everyone in the fewest transfers.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
