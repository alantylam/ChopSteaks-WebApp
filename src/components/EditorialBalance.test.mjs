import assert from 'node:assert/strict';
import { describe, it } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  EditorialBalance,
  parseEditorialBalance,
  resolveCurrencyCode,
} from './EditorialBalance.tsx';

describe('parseEditorialBalance', () => {
  it('separates sign and currency prefix, integer part, and decimal fraction', () => {
    assert.deepEqual(parseEditorialBalance('+C$20.00'), {
      prefix: '+C$',
      whole: '20',
      fraction: '.00',
    });

    assert.deepEqual(parseEditorialBalance('−C$60.00'), {
      prefix: '−C$',
      whole: '60',
      fraction: '.00',
    });

    assert.deepEqual(parseEditorialBalance('C$0.00'), {
      prefix: 'C$',
      whole: '0',
      fraction: '.00',
    });
  });

  it('handles thousands separators, zero-decimal currencies, and international symbols', () => {
    assert.deepEqual(parseEditorialBalance('+$1,284.75'), {
      prefix: '+$',
      whole: '1,284',
      fraction: '.75',
    });

    assert.deepEqual(parseEditorialBalance('¥1,500'), {
      prefix: '¥',
      whole: '1,500',
      fraction: '',
    });

    assert.deepEqual(parseEditorialBalance('−€3.05'), {
      prefix: '−€',
      whole: '3',
      fraction: '.05',
    });
  });

  it('handles labels without digits gracefully', () => {
    assert.deepEqual(parseEditorialBalance('—'), {
      prefix: '—',
      whole: '',
      fraction: '',
    });
  });
});

describe('resolveCurrencyCode', () => {
  it('maps supported currency symbols to ISO codes and uppercases custom codes', () => {
    assert.equal(resolveCurrencyCode('C$'), 'CAD');
    assert.equal(resolveCurrencyCode('$'), 'USD');
    assert.equal(resolveCurrencyCode('€'), 'EUR');
    assert.equal(resolveCurrencyCode('£'), 'GBP');
    assert.equal(resolveCurrencyCode('¥'), 'JPY');
    assert.equal(resolveCurrencyCode('A$'), 'AUD');
    assert.equal(resolveCurrencyCode('cad'), 'CAD');
    assert.equal(resolveCurrencyCode(''), '');
    assert.equal(resolveCurrencyCode(undefined), '');
  });
});

describe('EditorialBalance', () => {
  it('renders split-weight markup with screen-reader text, accent bar, and currency code', () => {
    const html = renderToStaticMarkup(
      React.createElement(EditorialBalance, {
        value: '+$1,284.75',
        tone: 'positive',
        currencyCode: 'usd',
      }),
    );

    assert.match(html, /data-hero-net-amount="true"/);
    assert.match(html, /data-balance-display="split-weight"/);
    assert.match(html, /data-tone="positive"/);
    assert.match(html, /<span class="sr-only">\+\$1,284\.75<\/span>/);
    assert.match(html, /aria-hidden="true"/);
    assert.match(html, /data-balance-accent="true"/);
    assert.match(html, /data-balance-prefix="true"[^>]*>\+\$<\/span>/);
    assert.match(html, /data-balance-whole="true"[^>]*>1,284<\/span>/);
    assert.match(html, /data-balance-fraction="true"[^>]*>\.75<\/span>/);
    assert.match(html, /data-balance-currency="true"[^>]*>USD<\/span>/);
  });

  it('renders negative and zero tones cleanly and omits optional fraction/currency when absent', () => {
    const negHtml = renderToStaticMarkup(
      React.createElement(EditorialBalance, { value: '−C$60.00', tone: 'negative' }),
    );
    assert.match(negHtml, /data-tone="negative"/);
    assert.match(negHtml, /<span class="sr-only">−C\$60\.00<\/span>/);
    assert.match(negHtml, /data-balance-whole="true"[^>]*>60<\/span>/);
    assert.match(negHtml, /data-balance-fraction="true"[^>]*>\.00<\/span>/);
    assert.doesNotMatch(negHtml, /data-balance-currency="true"/);

    const zeroHtml = renderToStaticMarkup(
      React.createElement(EditorialBalance, {
        value: '¥1,500',
        tone: 'zero',
        currencyCode: 'JPY',
      }),
    );
    assert.match(zeroHtml, /data-tone="zero"/);
    assert.match(zeroHtml, /<span class="sr-only">¥1,500<\/span>/);
    assert.match(zeroHtml, /data-balance-whole="true"[^>]*>1,500<\/span>/);
    assert.doesNotMatch(zeroHtml, /data-balance-fraction="true"/);
    assert.match(zeroHtml, /data-balance-currency="true"[^>]*>JPY<\/span>/);
  });
});
