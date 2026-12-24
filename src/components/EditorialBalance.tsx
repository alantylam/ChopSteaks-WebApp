import { useEffect, useMemo, useRef, useState } from 'react';

export type BalanceTone = 'positive' | 'negative' | 'zero';

export interface ParsedEditorialBalance {
  prefix: string;
  whole: string;
  fraction: string;
}

/**
 * Splits a formatted currency label (e.g. "+C$142.50", "−C$60.00", "¥1,500")
 * into its leading sign/currency prefix, integer portion, and optional decimal fraction.
 */
export function parseEditorialBalance(label: string): ParsedEditorialBalance {
  const firstDigitIdx = label.search(/[0-9]/);
  if (firstDigitIdx === -1) {
    return { prefix: label, whole: '', fraction: '' };
  }

  const prefix = label.slice(0, firstDigitIdx);
  const numeric = label.slice(firstDigitIdx);
  const dotIdx = numeric.lastIndexOf('.');

  if (dotIdx === -1) {
    return { prefix, whole: numeric, fraction: '' };
  }

  return {
    prefix,
    whole: numeric.slice(0, dotIdx),
    fraction: numeric.slice(dotIdx),
  };
}

export interface EditorialBalanceProps {
  value: string;
  tone: BalanceTone;
  currencyCode?: string;
  className?: string;
}

const ACCENT_BAR_CLASSES: Record<BalanceTone, string> = {
  positive: 'bg-[#2D7A5E] dark:bg-[#6EE7B7]',
  negative: 'bg-[#D96B52] dark:bg-[#F09A84]',
  zero: 'bg-[#1C1917]/25 dark:bg-white/30',
};

const TONE_TEXT_CLASSES: Record<BalanceTone, string> = {
  positive: 'text-[#2D7A5E] dark:text-[#6EE7B7]',
  negative: 'text-[#B8543B] dark:text-[#F09A84]',
  zero: 'text-[#1C1917] dark:text-[#FAF9F6]',
};

const CURRENCY_CODE_BY_SYMBOL: Record<string, string> = {
  '$': 'USD',
  '€': 'EUR',
  '£': 'GBP',
  '¥': 'JPY',
  'C$': 'CAD',
  'A$': 'AUD',
};

/**
 * Normalizes a currency symbol (e.g. "C$", "$") or ISO code (e.g. "cad")
 * to its uppercase 3-letter ISO currency code.
 */
export function resolveCurrencyCode(currency?: string): string {
  const trimmed = currency?.trim() || '';
  if (!trimmed) return '';
  return CURRENCY_CODE_BY_SYMBOL[trimmed] ?? trimmed.toUpperCase();
}

/**
 * Minimal Split-Weight Editorial balance display for the Home Dashboard Net Balance.
 * Pairs a left accent bar with bold tight-tracked dollars, light muted cents, and an optional currency code.
 */
export function EditorialBalance({
  value,
  tone,
  currencyCode,
  className = '',
}: EditorialBalanceProps) {
  const parsed = useMemo(() => parseEditorialBalance(value), [value]);
  const prevValueRef = useRef<string>(value);
  const [tickKey, setTickKey] = useState(0);

  useEffect(() => {
    if (prevValueRef.current !== value) {
      prevValueRef.current = value;
      setTickKey((k) => k + 1);
    }
  }, [value]);

  const accentClass = ACCENT_BAR_CLASSES[tone];
  const toneClass = TONE_TEXT_CLASSES[tone];
  const normalizedCurrency = resolveCurrencyCode(currencyCode);

  return (
    <div
      data-hero-net-amount="true"
      data-balance-display="split-weight"
      data-tone={tone}
      className={className}
    >
      <span className="sr-only">{value}</span>
      <div
        key={tickKey}
        aria-hidden="true"
        className={`flex items-center gap-3.5 select-none${tickKey > 0 ? ' editorial-balance-tick' : ''}`}
      >
        <span
          data-balance-accent="true"
          className={`w-[3px] h-10 sm:h-11 rounded-full shrink-0 transition-colors duration-200 ${accentClass}`}
        />
        <div className="font-display tabular-nums leading-none flex items-baseline min-w-0">
          {parsed.prefix && (
            <span
              data-balance-prefix="true"
              className={`text-2xl sm:text-[28px] font-medium opacity-70 mr-1 ${toneClass}`}
            >
              {parsed.prefix}
            </span>
          )}
          {parsed.whole && (
            <span
              data-balance-whole="true"
              className={`text-[38px] sm:text-[46px] font-extrabold tracking-[-0.04em] ${toneClass}`}
            >
              {parsed.whole}
            </span>
          )}
          {parsed.fraction && (
            <span
              data-balance-fraction="true"
              className="text-[28px] sm:text-[34px] font-light tracking-[-0.02em] opacity-55 ml-0.5 text-[#1C1917] dark:text-[#FAF9F6]"
            >
              {parsed.fraction}
            </span>
          )}
          {normalizedCurrency && (
            <span
              data-balance-currency="true"
              className="text-xs font-sans font-semibold tracking-[0.12em] uppercase text-[#78716C] dark:text-[#A8A29E] ml-2.5 shrink-0"
            >
              {normalizedCurrency}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
