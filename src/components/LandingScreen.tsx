import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  Loader2,
  Lock,
  ScanLine,
  Sparkles,
  X,
} from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';
import appIcon from '../assets/app-icon.png';
import {
  APPLE_EASE,
  APPLE_SPRING,
  AppleModal,
  SettlementRing,
} from './MotionPrimitives';

export function LandingScreen() {
  const [signInOpen, setSignInOpen] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openSignIn = () => {
    setError(null);
    setSignInOpen(true);
  };

  const closeSignIn = () => {
    if (signingIn) return;
    setSignInOpen(false);
  };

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
    <div className="min-h-screen bg-cupertino-canvas text-[#1C1917] dark:text-[#F5F5F4] relative overflow-x-clip flex flex-col">
      {/* Subtle warm editorial ambient orbs */}
      <motion.div
        aria-hidden="true"
        animate={{ scale: [1, 1.06, 1], opacity: [0.5, 0.68, 0.5] }}
        transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[560px] h-[420px] rounded-full bg-[#FAD2C2]/45 dark:bg-[#D96B52]/15 blur-3xl"
      />
      <motion.div
        aria-hidden="true"
        animate={{ scale: [1.04, 1, 1.04], opacity: [0.42, 0.6, 0.42] }}
        transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute top-[460px] right-1/4 w-[420px] h-[340px] rounded-full bg-[#DCE6D9]/55 dark:bg-[#2D7A5E]/15 blur-3xl"
      />

      {/* Sticky Frosted Ceramic Navigation */}
      <header className="sticky top-0 z-30 border-b border-[#1C1917]/[0.06] dark:border-white/[0.07] bg-[#FAF9F6]/82 dark:bg-[#141311]/82 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto h-16 px-4 sm:px-6 grid grid-cols-2 md:grid-cols-3 items-center gap-4">
          <a
            href="#top"
            className="inline-flex items-center gap-2.5 group justify-self-start focus:outline-none"
          >
            <img
              src={appIcon}
              alt="ChopSteaks"
              className="w-8 h-8 rounded-xl shadow-sm shadow-[#1C1917]/10 object-cover transition-transform duration-300 group-hover:scale-105"
            />
            <span className="font-display text-lg font-bold tracking-tight text-[#1C1917] dark:text-[#F5F5F4]">
              ChopSteaks
            </span>
          </a>

          <nav
            aria-label="Landing Navigation"
            className="hidden md:flex items-center justify-self-center gap-1 p-1 rounded-full bg-[#EFECE6]/90 dark:bg-[#221F1B] border border-[#1C1917]/[0.05] dark:border-white/[0.06]"
          >
            <a
              href="#features"
              className="px-4 py-1.5 rounded-full text-xs font-semibold text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#F5F5F4] transition-colors"
            >
              Features
            </a>
            <a
              href="#how-it-works"
              className="px-4 py-1.5 rounded-full text-xs font-semibold text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#F5F5F4] transition-colors"
            >
              How it works
            </a>
            <a
              href="#groups"
              className="px-4 py-1.5 rounded-full text-xs font-semibold text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#F5F5F4] transition-colors"
            >
              Groups
            </a>
          </nav>

          <div className="flex items-center justify-self-end gap-2">
            <button
              type="button"
              onClick={openSignIn}
              className="px-3.5 py-2 rounded-full text-xs sm:text-sm font-semibold text-[#57534E] dark:text-[#D6D3CD] hover:text-[#1C1917] dark:hover:text-[#F5F5F4] transition-colors cursor-pointer"
            >
              Sign in
            </button>
            <motion.button
              type="button"
              onClick={openSignIn}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              transition={APPLE_SPRING}
              className="px-4 sm:px-5 py-2 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] font-display text-xs sm:text-sm font-semibold shadow-[0_10px_24px_-12px_rgba(28,25,23,0.45)] transition-colors cursor-pointer"
            >
              Get Started
            </motion.button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="top" className="relative z-10 flex-1">
        {/* Hero Section */}
        <section className="max-w-5xl mx-auto px-4 sm:px-6 pt-12 sm:pt-16 pb-16 text-center">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: APPLE_EASE }}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold mb-6 bg-[#FDF1EC] dark:bg-[#D96B52]/15 text-[#B8543B] dark:text-[#F09A84] border border-[#D96B52]/25"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#D96B52]" />
            AI Receipt Scanner · Zero Penny Drift
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.06, ease: APPLE_EASE }}
            className="font-display text-4xl sm:text-6xl font-extrabold tracking-tight text-[#1C1917] dark:text-[#F5F5F4] leading-[1.06] max-w-2xl mx-auto text-balance"
          >
            Split receipts in seconds, not spreadsheets.
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.12, ease: APPLE_EASE }}
            className="mt-5 text-base sm:text-lg text-[#78716C] dark:text-[#A8A29E] max-w-xl mx-auto leading-relaxed"
          >
            Snap a dinner receipt, tap who had what, and let ChopSteaks allocate tax, tip, and group trip balances to the exact cent.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.18, ease: APPLE_EASE }}
            className="mt-8 flex flex-col items-center gap-3.5"
          >
            <motion.button
              type="button"
              onClick={openSignIn}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              transition={APPLE_SPRING}
              className="inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] font-display font-semibold text-base shadow-[0_14px_32px_-12px_rgba(28,25,23,0.38)] dark:shadow-black/45 transition-colors cursor-pointer min-h-[52px]"
            >
              <span>Start Splitting Free</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </motion.button>

            <p className="text-xs font-medium text-[#78716C] dark:text-[#A8A29E]">
              Free forever · No app store download required · Syncs desktop &amp; mobile
            </p>
          </motion.div>

          {/* Signature Warm Ceramic Hero Stage */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.24, ease: APPLE_EASE }}
            className="mt-11 cupertino-hero-mesh rounded-[32px] border border-[#1C1917]/[0.06] dark:border-white/[0.1] p-5 sm:p-8 text-left"
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
              {/* Left: Split Summary & Exact Math Badge */}
              <div className="md:col-span-5 space-y-4">
                <div className="cupertino-card rounded-[24px] p-5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold tracking-[0.12em] uppercase text-[#78716C] dark:text-[#A8A29E]">
                        Friday Steakhouse
                      </p>
                      <div className="font-money text-3xl font-bold tracking-tight text-[#1C1917] dark:text-[#FAF9F6] mt-1">
                        $179.40
                      </div>
                      <p className="text-xs text-[#78716C] dark:text-[#A8A29E] mt-1.5">
                        4 people · Tax 12% · Tip 18%
                      </p>
                    </div>
                    <SettlementRing percentage={75} label="settled" size={76} strokeWidth={6} />
                  </div>

                  <div className="mt-4 pt-3.5 border-t border-[#1C1917]/[0.07] dark:border-white/[0.08] flex items-center justify-between text-xs">
                    <div className="flex items-center -space-x-1.5">
                      <span className="w-6 h-6 rounded-full bg-[#F8EAE3] text-[#B8543B] font-bold inline-flex items-center justify-center ring-2 ring-[#FFFFFF] dark:ring-[#1D1B18] text-[10px]">
                        A
                      </span>
                      <span className="w-6 h-6 rounded-full bg-[#E9F1EC] text-[#2D7A5E] font-bold inline-flex items-center justify-center ring-2 ring-[#FFFFFF] dark:ring-[#1D1B18] text-[10px]">
                        M
                      </span>
                      <span className="w-6 h-6 rounded-full bg-[#F6EFE2] text-[#A67128] font-bold inline-flex items-center justify-center ring-2 ring-[#FFFFFF] dark:ring-[#1D1B18] text-[10px]">
                        S
                      </span>
                      <span className="w-6 h-6 rounded-full bg-[#EFECE6] text-[#57534E] font-bold inline-flex items-center justify-center ring-2 ring-[#FFFFFF] dark:ring-[#1D1B18] text-[10px]">
                        J
                      </span>
                    </div>
                    <span className="font-semibold text-[#2D7A5E] dark:text-emerald-300">
                      3 of 4 settled
                    </span>
                  </div>
                </div>

                <div className="cupertino-card rounded-[20px] px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-full bg-[#E9F1EC] dark:bg-emerald-950/60 text-[#2D7A5E] dark:text-emerald-300 flex items-center justify-center shrink-0">
                      <Check className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#1C1917] dark:text-[#F5F5F4] truncate">
                        Exact cent allocation
                      </p>
                      <p className="text-xs text-[#78716C] dark:text-[#A8A29E] truncate">
                        Largest-remainder rounding
                      </p>
                    </div>
                  </div>
                  <span className="font-money text-xs font-bold text-[#2D7A5E] dark:text-emerald-300 shrink-0">
                    $0.00 drift
                  </span>
                </div>
              </div>

              {/* Right: Scanned Line Items Card */}
              <div className="md:col-span-7 cupertino-card rounded-[24px] p-5">
                <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-[#1C1917]/[0.07] dark:border-white/[0.08]">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#2D7A5E]" />
                    <span className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F5F4]">
                      Scanned Line Items
                    </span>
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#F8EAE3] dark:bg-[#D96B52]/20 text-[#B8543B] dark:text-[#F09A84]">
                    Gemini Vision
                  </span>
                </div>

                <div className="divide-y divide-[#1C1917]/[0.06] dark:divide-white/[0.07] text-sm">
                  <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                    <div className="min-w-0">
                      <p className="font-medium text-[#1C1917] dark:text-[#F5F5F4] truncate">
                        Dry-Aged Ribeye 16oz
                      </p>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-[#F8EAE3] dark:bg-[#D96B52]/20 text-[#B8543B] dark:text-[#F09A84]">
                          Alan
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-[#E9F1EC] dark:bg-emerald-950/60 text-[#2D7A5E] dark:text-emerald-300">
                          Maya
                        </span>
                      </div>
                    </div>
                    <span className="font-money font-semibold text-[#1C1917] dark:text-[#F5F5F4] shrink-0">
                      $84.00
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="font-medium text-[#1C1917] dark:text-[#F5F5F4] truncate">
                        Truffle Fries (Shared)
                      </p>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-[#F1EFEA] dark:bg-[#2A2723] text-[#57534E] dark:text-[#D6D3CD]">
                          Everyone (4)
                        </span>
                      </div>
                    </div>
                    <span className="font-money font-semibold text-[#1C1917] dark:text-[#F5F5F4] shrink-0">
                      $18.00
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0">
                    <div className="min-w-0">
                      <p className="font-medium text-[#1C1917] dark:text-[#F5F5F4] truncate">
                        Smoked Old Fashioned × 2
                      </p>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-[#F6EFE2] dark:bg-amber-950/60 text-[#A67128] dark:text-amber-300">
                          Sam
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-[#EFECE6] dark:bg-[#2C2924] text-[#57534E] dark:text-[#D6D3CD]">
                          Jordan
                        </span>
                      </div>
                    </div>
                    <span className="font-money font-semibold text-[#1C1917] dark:text-[#F5F5F4] shrink-0">
                      $36.00
                    </span>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-[#1C1917]/[0.07] dark:border-white/[0.08] flex items-center justify-between gap-2 text-xs text-[#78716C] dark:text-[#A8A29E]">
                  <span>Tax ($16.56) + Tip ($24.84) split proportionally</span>
                  <span className="font-money font-bold text-sm text-[#1C1917] dark:text-[#FAF9F6] shrink-0">
                    $179.40
                  </span>
                </div>
              </div>
            </div>
          </motion.div>
        </section>

        {/* Editorial Bento Features Grid */}
        <section id="features" className="max-w-5xl mx-auto px-4 sm:px-6 pb-16 scroll-mt-20">
          <div className="text-center max-w-xl mx-auto mb-10">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#D96B52]">
              Built for real dinners &amp; trips
            </p>
            <h2 className="font-display text-2xl sm:text-4xl font-bold text-[#1C1917] dark:text-[#F5F5F4] mt-2">
              Everything fair, nothing awkward.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            {/* Bento 1: AI Receipt Scanner */}
            <div className="md:col-span-7 cupertino-card rounded-[28px] p-6 sm:p-7 flex flex-col justify-between">
              <div>
                <span className="w-10 h-10 rounded-full bg-[#F8EAE3] dark:bg-[#D96B52]/20 text-[#B8543B] dark:text-[#F09A84] inline-flex items-center justify-center mb-4">
                  <ScanLine className="w-5 h-5" />
                </span>
                <h3 className="font-display text-xl font-bold text-[#1C1917] dark:text-[#F5F5F4]">
                  AI Receipt Scanner
                </h3>
                <p className="text-sm text-[#78716C] dark:text-[#A8A29E] mt-1.5 leading-relaxed max-w-md">
                  Drop a photo from your phone. Gemini extracts merchant, currency, dishes, discounts, tax, and tip — with automatic verification if subtotals don&apos;t add up.
                </p>
              </div>

              <div className="mt-6 relative overflow-hidden rounded-2xl p-4 bg-[#F1EFEA] dark:bg-[#25221E] border border-[#1C1917]/[0.06] dark:border-white/[0.07]">
                <div
                  aria-hidden="true"
                  className="animate-scan-beam pointer-events-none absolute inset-x-0 top-0 h-8 bg-gradient-to-b from-transparent via-[#D96B52]/25 to-transparent border-b border-[#D96B52]/60"
                />
                <div className="font-money text-xs space-y-1.5 text-[#57534E] dark:text-[#D6D3CD]">
                  <div className="flex justify-between gap-2">
                    <span>WAGYU TARTARE</span>
                    <span>$26.00</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>CHARRED BROCCOLINI</span>
                    <span>$14.00</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>YUZU SPRITZ × 2</span>
                    <span>$32.00</span>
                  </div>
                  <div className="flex justify-between gap-2 pt-2 border-t border-[#1C1917]/[0.08] dark:border-white/[0.09] font-bold text-[#1C1917] dark:text-[#FAF9F6]">
                    <span>DETECTED TOTAL</span>
                    <span>$94.18</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Bento 2: Smart Group Settle-Up */}
            <div
              id="groups"
              className="md:col-span-5 cupertino-card rounded-[28px] p-6 sm:p-7 flex flex-col justify-between scroll-mt-20"
            >
              <div>
                <span className="w-10 h-10 rounded-full bg-[#E9F1EC] dark:bg-emerald-950/60 text-[#2D7A5E] dark:text-emerald-300 inline-flex items-center justify-center mb-4">
                  <ArrowLeftRight className="w-5 h-5" />
                </span>
                <h3 className="font-display text-xl font-bold text-[#1C1917] dark:text-[#F5F5F4]">
                  Fewest-Transfer Settle-Up
                </h3>
                <p className="text-sm text-[#78716C] dark:text-[#A8A29E] mt-1.5 leading-relaxed">
                  Share an invite code for weekend trips. ChopSteaks simplifies group debts into the minimum number of transfers.
                </p>
              </div>

              <div className="mt-6 space-y-2.5">
                <div className="rounded-2xl px-3.5 py-3 flex items-center justify-between text-xs bg-[#F1EFEA] dark:bg-[#25221E] border border-[#1C1917]/[0.06] dark:border-white/[0.07]">
                  <span className="font-semibold text-[#1C1917] dark:text-[#F5F5F4]">
                    Sam → Alan
                  </span>
                  <span className="font-money font-bold text-[#D96B52]">$42.15</span>
                </div>
                <div className="rounded-2xl px-3.5 py-3 flex items-center justify-between text-xs bg-[#F1EFEA] dark:bg-[#25221E] border border-[#1C1917]/[0.06] dark:border-white/[0.07]">
                  <span className="font-semibold text-[#1C1917] dark:text-[#F5F5F4]">
                    Jordan → Maya
                  </span>
                  <span className="font-money font-bold text-[#2D7A5E] dark:text-emerald-300">
                    $18.80
                  </span>
                </div>
              </div>
            </div>

            {/* Bento 3: Proportional Tax & Tip */}
            <div className="md:col-span-6 cupertino-card rounded-[28px] p-6">
              <div className="flex items-start gap-4">
                <span className="w-10 h-10 rounded-full bg-[#F6EFE2] dark:bg-amber-950/60 text-[#A67128] dark:text-amber-300 inline-flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F5F4]">
                    Proportional Tax &amp; Tip
                  </h3>
                  <p className="text-sm text-[#78716C] dark:text-[#A8A29E] mt-1 leading-relaxed">
                    The person who ordered a salad shouldn&apos;t subsidize the steak. Tax, tip, and discounts scale fairly with each person&apos;s subtotal.
                  </p>
                </div>
              </div>
            </div>

            {/* Bento 4: Privacy & Cloud Sync */}
            <div className="md:col-span-6 cupertino-card rounded-[28px] p-6">
              <div className="flex items-start gap-4">
                <span className="w-10 h-10 rounded-full bg-[#E9F1EC] dark:bg-emerald-950/60 text-[#2D7A5E] dark:text-emerald-300 inline-flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F5F4]">
                    Private &amp; Instant Sync
                  </h3>
                  <p className="text-sm text-[#78716C] dark:text-[#A8A29E] mt-1 leading-relaxed">
                    Owner-scoped cloud sync with Google Sign-In. No ads, no subscription tiers, no selling your receipt history.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="max-w-5xl mx-auto px-4 sm:px-6 pb-16 scroll-mt-20">
          <div className="cupertino-card rounded-[30px] p-6 sm:p-9">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#D96B52]">
              How it works
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1C1917] dark:text-[#F5F5F4] mt-1.5 mb-7">
              From paper receipt to settled in three taps.
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="space-y-2">
                <span className="font-money text-xs font-bold px-2.5 py-1 rounded-full inline-block bg-[#F8EAE3] dark:bg-[#D96B52]/20 text-[#B8543B] dark:text-[#F09A84]">
                  01
                </span>
                <h3 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F5F4]">
                  Snap or upload
                </h3>
                <p className="text-sm text-[#78716C] dark:text-[#A8A29E] leading-relaxed">
                  Take a photo of the bill. Our AI scanner reads every dish, discount, tax line, and tip automatically.
                </p>
              </div>

              <div className="space-y-2">
                <span className="font-money text-xs font-bold px-2.5 py-1 rounded-full inline-block bg-[#E9F1EC] dark:bg-emerald-950/60 text-[#2D7A5E] dark:text-emerald-300">
                  02
                </span>
                <h3 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F5F4]">
                  Tap who had what
                </h3>
                <p className="text-sm text-[#78716C] dark:text-[#A8A29E] leading-relaxed">
                  Assign shared appetizers or individual mains in seconds. Tax and tip scale proportionally to the cent.
                </p>
              </div>

              <div className="space-y-2">
                <span className="font-money text-xs font-bold px-2.5 py-1 rounded-full inline-block bg-[#F6EFE2] dark:bg-amber-950/60 text-[#A67128] dark:text-amber-300">
                  03
                </span>
                <h3 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F5F4]">
                  Settle with your group
                </h3>
                <p className="text-sm text-[#78716C] dark:text-[#A8A29E] leading-relaxed">
                  Save to your history or post directly to a shared trip group to minimize transfers at the end of the trip.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom Warm Ceramic CTA Banner */}
        <section className="max-w-5xl mx-auto px-4 sm:px-6 pb-20">
          <div className="cupertino-hero-mesh rounded-[32px] border border-[#1C1917]/[0.06] dark:border-white/[0.1] p-8 sm:p-12 text-center">
            <h2 className="font-display text-2xl sm:text-4xl font-extrabold text-[#1C1917] dark:text-[#FAF9F6]">
              Ready for your next dinner out?
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[#57534E] dark:text-[#D6D3CD]/85 max-w-md mx-auto">
              Sign in with Google in one tap and keep your splits synced across phone and desktop.
            </p>
            <motion.button
              type="button"
              onClick={openSignIn}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              transition={APPLE_SPRING}
              className="mt-7 inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] font-display font-semibold text-sm sm:text-base shadow-[0_14px_32px_-12px_rgba(28,25,23,0.38)] transition-colors cursor-pointer min-h-[50px]"
            >
              <span>Open ChopSteaks</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </motion.button>
          </div>
        </section>
      </main>

      {/* Minimal Editorial Footer */}
      <footer className="relative z-10 border-t border-[#1C1917]/[0.07] dark:border-white/[0.08] py-8 px-4 sm:px-6">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#78716C] dark:text-[#A8A29E]">
          <div className="inline-flex items-center gap-2">
            <img
              src={appIcon}
              alt=""
              className="w-5 h-5 rounded-md object-cover"
            />
            <span className="font-display font-semibold text-[#1C1917] dark:text-[#F5F5F4]">
              ChopSteaks
            </span>
          </div>
          <span>Split receipts in seconds · Keep group trips fair to the cent.</span>
        </div>
      </footer>

      {/* Apple-style Sign-In Modal */}
      <AppleModal open={signInOpen} onClose={closeSignIn} maxWidthClass="sm:max-w-sm">
        <div className="relative text-center">
          <button
            type="button"
            onClick={closeSignIn}
            disabled={signingIn}
            aria-label="Close sign in"
            className="absolute -top-1 -right-1 w-8 h-8 rounded-full bg-[#F1EFEA] hover:bg-[#E7E3DC] dark:bg-[#2A2723] dark:hover:bg-[#34302B] text-[#78716C] dark:text-[#A8A29E] inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>

          <img
            src={appIcon}
            alt="ChopSteaks"
            className="w-12 h-12 rounded-2xl mx-auto mb-4 shadow-md shadow-[#1C1917]/15 object-cover"
          />

          <h2 className="font-display text-xl font-bold text-[#1C1917] dark:text-[#F5F5F4]">
            Sign in to ChopSteaks
          </h2>
          <p className="text-sm text-[#78716C] dark:text-[#A8A29E] mt-1.5 leading-relaxed">
            Sync your receipt splits and shared trip groups across desktop and mobile.
          </p>

          <motion.button
            type="button"
            onClick={handleSignIn}
            disabled={signingIn}
            whileHover={{ scale: 1.015 }}
            whileTap={{ scale: 0.97 }}
            transition={APPLE_SPRING}
            className="mt-6 w-full inline-flex items-center justify-center gap-3 px-6 py-3.5 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] font-semibold text-sm sm:text-base shadow-[0_14px_32px_-12px_rgba(28,25,23,0.35)] dark:shadow-black/40 transition-colors disabled:opacity-70 cursor-pointer min-h-[50px]"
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
            <span>{signingIn ? 'Signing in...' : 'Continue with Google'}</span>
          </motion.button>

          {error && (
            <div className="mt-4 w-full rounded-2xl bg-[#FDF1EC] dark:bg-[#D96B52]/15 border border-[#D96B52]/30 px-4 py-3 text-xs text-[#B8543B] dark:text-[#F09A84] text-left">
              {error}
            </div>
          )}

          <p className="mt-4 text-xs text-[#78716C] dark:text-[#A8A29E]">
            Free forever · Private cloud sync
          </p>
        </div>
      </AppleModal>
    </div>
  );
}
