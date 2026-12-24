import assert from 'node:assert/strict';
import { describe, it } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SplitFlapBalance, tokenizeBalanceLabel } from './SplitFlapBalance.tsx';

describe('tokenizeBalanceLabel', () => {
  it('separates sign and currency prefix from digits and punctuation', () => {
    assert.deepEqual(tokenizeBalanceLabel('+C$20.00'), {
      prefix: '+C$',
      digits: '2000',
      tokens: [
        { type: 'digit', value: '2' },
        { type: 'digit', value: '0' },
        { type: 'punct', value: '.' },
        { type: 'digit', value: '0' },
        { type: 'digit', value: '0' },
      ],
    });

    assert.deepEqual(tokenizeBalanceLabel('−C$60.00'), {
      prefix: '−C$',
      digits: '6000',
      tokens: [
        { type: 'digit', value: '6' },
        { type: 'digit', value: '0' },
        { type: 'punct', value: '.' },
        { type: 'digit', value: '0' },
        { type: 'digit', value: '0' },
      ],
    });

    assert.deepEqual(tokenizeBalanceLabel('C$0.00'), {
      prefix: 'C$',
      digits: '000',
      tokens: [
        { type: 'digit', value: '0' },
        { type: 'punct', value: '.' },
        { type: 'digit', value: '0' },
        { type: 'digit', value: '0' },
      ],
    });
  });

  it('handles thousands separators and international currency symbols', () => {
    assert.deepEqual(tokenizeBalanceLabel('+$1,284.75'), {
      prefix: '+$',
      digits: '128475',
      tokens: [
        { type: 'digit', value: '1' },
        { type: 'punct', value: ',' },
        { type: 'digit', value: '2' },
        { type: 'digit', value: '8' },
        { type: 'digit', value: '4' },
        { type: 'punct', value: '.' },
        { type: 'digit', value: '7' },
        { type: 'digit', value: '5' },
      ],
    });

    assert.deepEqual(tokenizeBalanceLabel('¥1,500'), {
      prefix: '¥',
      digits: '1500',
      tokens: [
        { type: 'digit', value: '1' },
        { type: 'punct', value: ',' },
        { type: 'digit', value: '5' },
        { type: 'digit', value: '0' },
        { type: 'digit', value: '0' },
      ],
    });

    assert.deepEqual(tokenizeBalanceLabel('−€3.05'), {
      prefix: '−€',
      digits: '305',
      tokens: [
        { type: 'digit', value: '3' },
        { type: 'punct', value: '.' },
        { type: 'digit', value: '0' },
        { type: 'digit', value: '5' },
      ],
    });
  });

  it('handles labels without digits gracefully', () => {
    assert.deepEqual(tokenizeBalanceLabel('—'), {
      prefix: '—',
      digits: '',
      tokens: [],
    });
  });
});

describe('SplitFlapBalance', () => {
  it('renders Solari split-flap tiles with screen-reader text and tone attributes', () => {
    const html = renderToStaticMarkup(
      React.createElement(SplitFlapBalance, { value: '+$1,284.75', tone: 'positive' }),
    );

    assert.match(html, /data-hero-net-amount="true"/);
    assert.match(html, /data-flip-board="solari"/);
    assert.match(html, /data-tone="positive"/);
    assert.match(html, /<span class="sr-only">\+\$1,284\.75<\/span>/);
    assert.match(html, /class="flip-board"[^>]*aria-hidden="true"/);
    assert.match(html, /class="flip-prefix">\+\$<\/span>/);
    assert.match(html, /class="flip-punct">,<\/span>/);
    assert.match(html, /class="flip-punct">\.<\/span>/);

    const digitMatches = html.match(/data-flip-digit="[0-9]"/g) || [];
    assert.deepEqual(digitMatches, [
      'data-flip-digit="1"',
      'data-flip-digit="2"',
      'data-flip-digit="8"',
      'data-flip-digit="4"',
      'data-flip-digit="7"',
      'data-flip-digit="5"',
    ]);
  });

  it('renders negative and zero tones cleanly', () => {
    const negHtml = renderToStaticMarkup(
      React.createElement(SplitFlapBalance, { value: '−C$60.00', tone: 'negative' }),
    );
    assert.match(negHtml, /data-tone="negative"/);
    assert.match(negHtml, /<span class="sr-only">−C\$60\.00<\/span>/);
    assert.equal((negHtml.match(/data-flip-digit="[0-9]"/g) || []).length, 4);

    const zeroHtml = renderToStaticMarkup(
      React.createElement(SplitFlapBalance, { value: 'C$0.00', tone: 'zero' }),
    );
    assert.match(zeroHtml, /data-tone="zero"/);
    assert.match(zeroHtml, /<span class="sr-only">C\$0\.00<\/span>/);
    assert.equal((zeroHtml.match(/data-flip-digit="[0-9]"/g) || []).length, 3);
  });
});
