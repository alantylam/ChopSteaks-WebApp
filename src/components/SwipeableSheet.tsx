import React, { useCallback, useEffect, useRef, useState } from 'react';

interface SwipeableSheetProps {
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
  className?: string;
  /** Whether to show as a bottom sheet on mobile with rounded top corners */
  mobileBottom?: boolean;
  /** Optional aria-label for the dialog */
  ariaLabel?: string;
}

const DISMISS_DISTANCE_PX = 90;
const DISMISS_VELOCITY_PX_PER_MS = 0.55;

export function SwipeableSheet({
  onClose,
  children,
  maxWidthClass = 'sm:max-w-sm',
  className = '',
  mobileBottom = true,
  ariaLabel,
}: SwipeableSheetProps) {
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [closing, setClosing] = useState(false);

  const startYRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const latestYRef = useRef<number>(0);
  const closingTimerRef = useRef<number | null>(null);

  const finishClose = useCallback(() => {
    if (closing) return;
    setClosing(true);
    setIsDragging(false);
    setDragY(window.innerHeight * 0.65);
    closingTimerRef.current = window.setTimeout(() => {
      onClose();
    }, 180);
  }, [closing, onClose]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        finishClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (closingTimerRef.current !== null) {
        window.clearTimeout(closingTimerRef.current);
      }
    };
  }, [finishClose]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Only drag on mobile/touch or primary button on the grabber handle
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    startYRef.current = e.clientY;
    startTimeRef.current = performance.now();
    latestYRef.current = 0;
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (startYRef.current === null) return;
    const rawDelta = e.clientY - startYRef.current;
    // Slight rubber-band resistance if pulled upward
    const clamped = rawDelta < 0 ? rawDelta * 0.2 : rawDelta;
    latestYRef.current = clamped;
    setDragY(clamped);
  };

  const handlePointerEnd = () => {
    if (startYRef.current === null) return;
    const elapsed = Math.max(performance.now() - startTimeRef.current, 1);
    const delta = latestYRef.current;
    const velocity = delta / elapsed;

    startYRef.current = null;
    setIsDragging(false);

    if (delta > DISMISS_DISTANCE_PX || (delta > 36 && velocity > DISMISS_VELOCITY_PX_PER_MS)) {
      finishClose();
    } else {
      setDragY(0);
    }
  };

  const backdropOpacity = closing
    ? 0
    : dragY > 0
      ? Math.max(0.15, 1 - dragY / 360)
      : 1;

  return (
    <div
      className={`fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center animate-backdrop-fade ${
        mobileBottom ? 'p-0 sm:p-4' : 'p-4'
      }`}
      style={{
        opacity: backdropOpacity,
        transition: isDragging ? 'none' : 'opacity 200ms ease-out',
      }}
      onClick={finishClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        onClick={(e) => e.stopPropagation()}
        style={{
          transform: dragY !== 0 ? `translate3d(0, ${dragY}px, 0)` : undefined,
          transition: isDragging
            ? 'none'
            : closing
              ? 'transform 180ms cubic-bezier(0.32, 0.72, 0, 1)'
              : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className={`w-full ${maxWidthClass} bg-white dark:bg-[#1C1C1E] ${
          mobileBottom ? 'rounded-t-3xl sm:rounded-2xl pb-safe' : 'rounded-2xl'
        } border border-black/[0.08] dark:border-white/[0.10] shadow-2xl animate-sheet-up will-change-transform ${className}`}
      >
        {/* Mobile drag-to-dismiss grabber handle */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          aria-hidden="true"
          className="sm:hidden flex items-center justify-center pt-2.5 pb-1 cursor-grab active:cursor-grabbing touch-none select-none"
        >
          <span className="w-10 h-1 rounded-full bg-black/15 dark:bg-white/20" />
        </div>
        {children}
      </div>
    </div>
  );
}
