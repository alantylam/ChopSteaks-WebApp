import React, { useEffect, useMemo, useRef, useState } from 'react';

export type SplitFlapTone = 'positive' | 'negative' | 'zero';

export interface BalanceToken {
  type: 'digit' | 'punct';
  value: string;
}

export interface TokenizedBalance {
  prefix: string;
  tokens: BalanceToken[];
  digits: string;
}

/**
 * Splits a formatted currency label (e.g. "+C$248.50", "−C$60.00", "¥1,500")
 * into its leading sign/currency prefix and ordered digit/punctuation tokens.
 */
export function tokenizeBalanceLabel(label: string): TokenizedBalance {
  const firstDigitIdx = label.search(/[0-9]/);
  if (firstDigitIdx === -1) {
    return { prefix: label, tokens: [], digits: '' };
  }

  const prefix = label.slice(0, firstDigitIdx);
  const rest = label.slice(firstDigitIdx);
  const tokens: BalanceToken[] = [];
  let digits = '';

  for (const ch of rest) {
    if (ch >= '0' && ch <= '9') {
      tokens.push({ type: 'digit', value: ch });
      digits += ch;
    } else {
      tokens.push({ type: 'punct', value: ch });
    }
  }

  return { prefix, tokens, digits };
}

interface ActiveFlip {
  from: string;
  to: string;
  delayMs: number;
  flipKey: number;
}

export interface SplitFlapBalanceProps {
  value: string;
  tone: SplitFlapTone;
  className?: string;
}

/**
 * Classic Split-Flap (Solari) 3D digital counter for the Home Dashboard Net Balance.
 * Animates only the digits that change between renders using a staggered CSS 3D fold.
 */
export function SplitFlapBalance({ value, tone, className = '' }: SplitFlapBalanceProps) {
  const parsed = useMemo(() => tokenizeBalanceLabel(value), [value]);
  const prevDigitsRef = useRef<string>(parsed.digits);
  const flipSeqRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);
  const [activeFlips, setActiveFlips] = useState<Record<number, ActiveFlip>>({});

  useEffect(() => {
    const nextDigits = parsed.digits;
    const prevRaw = prevDigitsRef.current;

    if (prevRaw === nextDigits) {
      return;
    }

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const paddedPrev = prevRaw.padStart(nextDigits.length, '0').slice(-nextDigits.length);
    const nextFlips: Record<number, ActiveFlip> = {};
    let staggerIdx = 0;

    for (let i = 0; i < nextDigits.length; i += 1) {
      const from = paddedPrev[i] ?? '0';
      const to = nextDigits[i];
      if (from !== to) {
        flipSeqRef.current += 1;
        nextFlips[i] = {
          from,
          to,
          delayMs: staggerIdx * 45,
          flipKey: flipSeqRef.current,
        };
        staggerIdx += 1;
      }
    }

    prevDigitsRef.current = nextDigits;

    if (staggerIdx === 0) {
      setActiveFlips({});
      return;
    }

    setActiveFlips(nextFlips);

    const maxDelay = (staggerIdx - 1) * 45;
    timerRef.current = window.setTimeout(() => {
      setActiveFlips({});
      timerRef.current = null;
    }, maxDelay + 400);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [parsed.digits]);

  let digitIdx = 0;

  return (
    <div
      data-hero-net-amount="true"
      data-flip-board="solari"
      data-tone={tone}
      className={className}
    >
      <span className="sr-only">{value}</span>
      <div className="flip-board" data-tone={tone} aria-hidden="true">
        {parsed.prefix && <span className="flip-prefix">{parsed.prefix}</span>}
        {parsed.tokens.map((tok, idx) => {
          if (tok.type === 'punct') {
            return (
              <span key={`p-${idx}-${tok.value}`} className="flip-punct">
                {tok.value}
              </span>
            );
          }

          const currentDigitIdx = digitIdx;
          digitIdx += 1;
          const flip = activeFlips[currentDigitIdx];
          const isFlipping = Boolean(flip && flip.to === tok.value);
          const restingBottom = isFlipping ? flip.from : tok.value;

          return (
            <span
              key={`d-${currentDigitIdx}`}
              data-flip-digit={tok.value}
              className={`flip-tile${isFlipping ? ' is-flipping' : ''}`}
              style={
                isFlipping
                  ? ({ '--flip-delay': `${flip.delayMs}ms` } as React.CSSProperties)
                  : undefined
              }
            >
              <span className="flap-top-static">
                <span className="flap-glyph">{tok.value}</span>
              </span>
              <span className="flap-bottom-static">
                <span className="flap-glyph">{restingBottom}</span>
              </span>
              {isFlipping && (
                <React.Fragment key={flip.flipKey}>
                  <span className="flap-top-anim">
                    <span className="flap-glyph">{flip.from}</span>
                  </span>
                  <span className="flap-bottom-anim">
                    <span className="flap-glyph">{flip.to}</span>
                  </span>
                </React.Fragment>
              )}
              <span className="flip-hinge-l" />
              <span className="flip-hinge-r" />
            </span>
          );
        })}
      </div>
    </div>
  );
}
