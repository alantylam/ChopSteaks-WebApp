import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeftRight,
  Camera,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';
import appIcon from '../assets/app-icon.png';
import { APPLE_EASE, APPLE_SPRING, SettlementRing, TiltHeroCard } from './MotionPrimitives';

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
    <div className="min-h-screen bg-cupertino-canvas relative overflow-hidden flex flex-col items-center justify-center px-4 py-12">
      {/* Subtle warm editorial ambient orbs */}
      <motion.div
        aria-hidden="true"
        animate={{ scale: [1, 1.06, 1], opacity: [0.55, 0.72, 0.55] }}
        transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[560px] h-[420px] rounded-full bg-[#FAD2C2]/45 dark:bg-[#D96B52]/15 blur-3xl"
      />
      <motion.div
        aria-hidden="true"
        animate={{ scale: [1.04, 1, 1.04], opacity: [0.45, 0.65, 0.45] }}
        transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute bottom-0 right-1/4 w-[420px] h-[340px] rounded-full bg-[#DCE6D9]/55 dark:bg-[#2D7A5E]/15 blur-3xl"
      />

      <div className="relative z-10 w-full max-w-[540px] flex flex-col items-center text-center">
        {/* Brand lockup */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: APPLE_EASE }}
          className="inline-flex items-center gap-2.5 mb-7"
        >
          <img
            src={appIcon}
            alt="ChopSteaks"
            className="w-10 h-10 rounded-2xl shadow-sm shadow-[#1C1917]/15 object-cover"
          />
          <span className="font-display text-2xl font-bold tracking-tight text-[#1C1917] dark:text-[#F5F5F4]">
            ChopSteaks
          </span>
        </motion.div>

        {/* Hero Headline */}
        <motion.h1
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.06, ease: APPLE_EASE }}
          className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-[#1C1917] dark:text-[#F5F5F4] leading-[1.08] text-balance mb-4"
        >
          Split bills in seconds.
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.12, ease: APPLE_EASE }}
          className="text-base sm:text-lg text-[#78716C] dark:text-[#A8A29E] max-w-md leading-relaxed mb-8"
        >
          Scan receipts with AI, tap dishes per person, and keep group trips fair to the exact cent.
        </motion.p>

        {/* Interactive Tactile Preview Card */}
        <div className="w-full mb-8">
          <TiltHeroCard className="p-5 sm:p-6 text-left">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.12em] uppercase text-[#57534E] dark:text-[#D6D3CD]/80">
                  Open Splits
                </p>
                <div className="font-money text-3xl sm:text-4xl font-bold tracking-tight text-[#1C1917] dark:text-[#FAF9F6] mt-1">
                  $248.50
                </div>
                <p className="text-xs font-medium text-[#57534E] dark:text-[#D6D3CD]/75 mt-2">
                  Proportional tax &amp; tip · Zero penny drift
                </p>
              </div>
              <SettlementRing percentage={68} size={82} strokeWidth={6.5} />
            </div>
          </TiltHeroCard>
        </div>

        {/* Pill-shaped Google Sign-In CTA */}
        <motion.button
          type="button"
          onClick={handleSignIn}
          disabled={signingIn}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          transition={APPLE_SPRING}
          className="inline-flex items-center justify-center gap-3 px-8 py-3.5 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] font-semibold text-base shadow-[0_14px_32px_-12px_rgba(28,25,23,0.35)] dark:shadow-black/40 transition-colors disabled:opacity-70 cursor-pointer min-h-[52px]"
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
        </motion.button>

        <p className="mt-3.5 text-xs font-medium text-[#78716C] dark:text-[#A8A29E]">
          Free forever · Syncs across desktop &amp; mobile
        </p>

        {error && (
          <div className="mt-4 w-full rounded-2xl bg-[#FDF1EC] dark:bg-[#D96B52]/15 border border-[#D96B52]/30 px-4 py-3 text-sm text-[#B8543B] dark:text-[#F09A84]">
            {error}
          </div>
        )}

        {/* Ceramic Feature Card */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.22, ease: APPLE_EASE }}
          className="mt-9 w-full cupertino-card rounded-[28px] p-6 text-left"
        >
          <div className="divide-y divide-[#1C1917]/[0.06] dark:divide-white/[0.07]">
            <div className="flex items-start gap-4 pb-4">
              <span className="w-10 h-10 rounded-full bg-[#F8EAE3] dark:bg-[#D96B52]/20 text-[#B8543B] dark:text-[#F09A84] flex items-center justify-center shrink-0">
                <Camera className="w-5 h-5" />
              </span>
              <div>
                <h2 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F5F4]">
                  AI Receipt Scanner
                </h2>
                <p className="text-sm text-[#78716C] dark:text-[#A8A29E] mt-0.5 leading-snug">
                  Snap or drop any receipt photo to extract items, tax, and tip automatically.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-4 py-4">
              <span className="w-10 h-10 rounded-full bg-[#E9F1EC] dark:bg-emerald-950/60 text-[#2D7A5E] dark:text-emerald-300 flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </span>
              <div>
                <h2 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F5F4]">
                  1-Tap Itemized Splits
                </h2>
                <p className="text-sm text-[#78716C] dark:text-[#A8A29E] mt-0.5 leading-snug">
                  Tap dishes per person with proportional tax, tip, and zero penny drift.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-4 pt-4">
              <span className="w-10 h-10 rounded-full bg-[#F6EFE2] dark:bg-amber-950/60 text-[#A67128] dark:text-amber-300 flex items-center justify-center shrink-0">
                <ArrowLeftRight className="w-5 h-5" />
              </span>
              <div>
                <h2 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F5F4]">
                  Smart Group Settle-Up
                </h2>
                <p className="text-sm text-[#78716C] dark:text-[#A8A29E] mt-0.5 leading-snug">
                  Share an invite code for trips and settle everyone in the fewest transfers.
                </p>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
