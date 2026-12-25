import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  AnimatePresence,
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
  useTransform,
} from 'framer-motion';

export const APPLE_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
  mass: 0.8,
};

export const GENTLE_SPRING = {
  type: 'spring' as const,
  stiffness: 280,
  damping: 28,
  mass: 0.9,
};

export const APPLE_EASE = [0.22, 1, 0.36, 1] as const;

/**
 * Apple Card-inspired hero container with subtle 3D pointer tilt
 * and a soft specular light sheen on desktop hover.
 */
export function TiltHeroCard({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const mouseX = useMotionValue(0.5);
  const mouseY = useMotionValue(0.5);

  const smoothX = useSpring(mouseX, { stiffness: 220, damping: 26 });
  const smoothY = useSpring(mouseY, { stiffness: 220, damping: 26 });

  const rotateX = useTransform(smoothY, [0, 1], [3.5, -3.5]);
  const rotateY = useTransform(smoothX, [0, 1], [-4, 4]);
  const sheenX = useTransform(smoothX, [0, 1], ['0%', '100%']);
  const sheenY = useTransform(smoothY, [0, 1], ['0%', '100%']);
  const sheenBg = useMotionTemplate`radial-gradient(380px circle at ${sheenX} ${sheenY}, rgba(255,255,255,0.32), transparent 65%)`;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    mouseX.set((e.clientX - rect.left) / rect.width);
    mouseY.set((e.clientY - rect.top) / rect.height);
  };

  const handleMouseLeave = () => {
    mouseX.set(0.5);
    mouseY.set(0.5);
  };

  return (
    <div style={{ perspective: 1000 }}>
      <motion.div
        ref={cardRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={{ rotateX, rotateY, transformStyle: 'preserve-3d' }}
        initial={{ opacity: 0, y: 14, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.5, ease: APPLE_EASE }}
        className={`relative overflow-hidden cupertino-hero-mesh rounded-[28px] border border-[#3F1C16]/[0.06] dark:border-white/[0.1] ${className}`}
      >
        <motion.div
          aria-hidden="true"
          style={{ background: sheenBg }}
          className="pointer-events-none absolute inset-0 opacity-0 md:opacity-75 transition-opacity duration-300"
        />
        <div className="relative z-10">{children}</div>
      </motion.div>
    </div>
  );
}

/**
 * Animated SVG circular settlement progress ring matching the Cupertino Editorial hero.
 */
export function SettlementRing({
  percentage,
  label = 'settled',
  size = 92,
  strokeWidth = 7,
}: {
  percentage: number;
  label?: string;
  size?: number;
  strokeWidth?: number;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percentage)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;
  const gradientId = `settlement-ring-${size}`;

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0 select-none"
      style={{ width: size, height: size }}
      aria-label={`${clamped}% ${label}`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#B63E42" />
            <stop offset="55%" stopColor="#E49B7A" />
            <stop offset="100%" stopColor="#6D9B84" />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-[#3F1C16]/[0.09] dark:text-white/[0.12]"
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: dashOffset }}
          transition={{ duration: 0.9, ease: APPLE_EASE, delay: 0.12 }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-display text-base font-bold text-[#3F1C16] dark:text-[#F8F6F1] leading-none">
          {clamped}%
        </span>
        <span className="text-[10px] font-medium text-[#6C4D46] dark:text-[#A9978E] mt-0.5 leading-none">
          {label}
        </span>
      </div>
    </div>
  );
}

/**
 * Responsive Apple-style modal: bottom sheet on mobile, centered card on desktop.
 */
export function AppleModal({
  open,
  onClose,
  children,
  maxWidthClass = 'sm:max-w-md',
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  const modal = (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 bg-[#3F1C16]/40 dark:bg-black/65 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 28, scale: 0.97 }}
            transition={APPLE_SPRING}
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${maxWidthClass} bg-[#FFFFFF] dark:bg-[#221B19] rounded-t-[28px] sm:rounded-[28px] border border-[#3F1C16]/[0.08] dark:border-white/[0.1] shadow-2xl p-6 max-h-[90vh] overflow-y-auto`}
          >
            {/* Mobile sheet handle */}
            <div className="sm:hidden w-10 h-1 rounded-full bg-[#D7CBC2] dark:bg-white/20 mx-auto -mt-2 mb-4" />
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return modal;
  return createPortal(modal, document.body);
}
