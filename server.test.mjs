import assert from 'node:assert/strict';
import { afterAll, beforeAll, describe, it } from 'bun:test';
import {
  applyNetDiscount,
  createApiApp,
  formatCentsSimple,
  normalizeCurrency,
  sanitizeScannedReceipt,
  toSafeCents,
} from './server.ts';

const SAMPLE_BASE64 = 'A'.repeat(64);

describe('server.ts sanitizer helpers', () => {
  it('normalizes currencies, clamps cents, and formats simple strings', () => {
    assert.equal(normalizeCurrency('CAD'), 'C$');
    assert.equal(normalizeCurrency('AUD'), 'A$');
    assert.equal(normalizeCurrency('EUR'), '€');
    assert.equal(normalizeCurrency('GBP'), '£');
    assert.equal(normalizeCurrency('JPY'), '¥');
    assert.equal(normalizeCurrency('CNY'), '¥');
    assert.equal(normalizeCurrency('USD'), '$');
    assert.equal(normalizeCurrency('???'), '$');

    assert.equal(toSafeCents(125.6), 126);
    assert.equal(toSafeCents(-5), 0);
    assert.equal(toSafeCents(Number.NaN), 0);
    assert.equal(toSafeCents(999_999_999), 100_000_000);

    assert.equal(formatCentsSimple(1250, '$'), '$12.50');
    assert.equal(formatCentsSimple(-305, '€'), '-€3.05');
    assert.equal(formatCentsSimple(150000, '¥'), '¥1500');
  });

  it('applyNetDiscount handles divisible, non-divisible, and full discounts', () => {
    const even = applyNetDiscount({ name: 'Coffee', quantity: 2, unitPriceCents: 1500 }, 400);
    assert.deepEqual(even.item, { name: 'Coffee', quantity: 2, unitPriceCents: 1300 });
    assert.equal(even.appliedDiscountCents, 400);

    const odd = applyNetDiscount({ name: 'Yogurt', quantity: 2, unitPriceCents: 1000 }, 101);
    assert.deepEqual(odd.item, { name: 'Yogurt (×2)', quantity: 1, unitPriceCents: 1899 });
    assert.equal(odd.appliedDiscountCents, 101);

    const free = applyNetDiscount({ name: 'Sample', quantity: 1, unitPriceCents: 500 }, 500);
    assert.equal(free.item, null);
    assert.equal(free.appliedDiscountCents, 500);
  });

  it('sanitizeScannedReceipt excludes fee/tax/total rows and checks subtotal with fees', () => {
    const sanitized = sanitizeScannedReceipt({
      merchant: '  Local Market  ',
      currency: 'CAD',
      items: [
        { name: 'Orphan', quantity: 1, unitPriceCents: -100 },
        { name: 'Water 12pk', quantity: 1, unitPriceCents: 699, discountCents: 0 },
        { name: 'Bottle Deposit', quantity: 1, unitPriceCents: 120 },
        { name: 'Delivery Fee', quantity: 1, unitPriceCents: 399 },
        { name: 'Subtotal', quantity: 1, unitPriceCents: 699 },
        { name: 'GST', quantity: 1, unitPriceCents: 35 },
      ],
      feesCents: 519,
      taxCents: 35,
      tipCents: 0,
      subtotalCents: 699,
      totalCents: 1253,
    });

    assert.equal(sanitized.merchant, 'Local Market');
    assert.equal(sanitized.currency, 'C$');
    assert.deepEqual(sanitized.items, [{ name: 'Water 12pk', quantity: 1, unitPriceCents: 699 }]);
    assert.equal(sanitized.feesCents, 519);
    assert.equal(sanitized.subtotalMismatchCents, 0);
    assert.equal(sanitized.warning, null);
  });
});

describe('server.ts Express API integration', () => {
  let server;
  let baseUrl;
  let mockAiClient = null;

  beforeAll(async () => {
    const app = createApiApp({ getAiClient: () => mockAiClient });
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('serves GET /api/health and OPTIONS /api/scan-receipt with CORS headers', async () => {
    const health = await fetch(`${baseUrl}/api/health`);
    assert.equal(health.status, 200);
    assert.equal(health.headers.get('access-control-allow-origin'), '*');
    assert.deepEqual(await health.json(), { ok: true, service: 'chopsteaks-api' });

    const preflight = await fetch(`${baseUrl}/api/scan-receipt`, { method: 'OPTIONS' });
    assert.equal(preflight.status, 204);
  });

  it('validates imageBase64 size and AI client configuration', async () => {
    mockAiClient = null;

    const shortRes = await fetch(`${baseUrl}/api/scan-receipt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: 'tiny', mimeType: 'image/jpeg' }),
    });
    assert.equal(shortRes.status, 400);

    const noKeyRes = await fetch(`${baseUrl}/api/scan-receipt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: SAMPLE_BASE64, mimeType: 'image/jpeg' }),
    });
    assert.equal(noKeyRes.status, 503);
  });

  it('returns sanitized receipt on happy path and maps Gemini errors cleanly', async () => {
    // Happy path
    mockAiClient = {
      interactions: {
        create: async () => ({
          output_text: JSON.stringify({
            merchant: 'Express Bistro',
            currency: '$',
            items: [{ name: 'Ribeye', quantity: 1, unitPriceCents: 4500, discountCents: 500 }],
            orderDiscountCents: 0,
            taxCents: 400,
            tipCents: 600,
            feesCents: 0,
            subtotalCents: 4000,
            totalCents: 5000,
          }),
        }),
      },
    };
    const okRes = await fetch(`${baseUrl}/api/scan-receipt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: SAMPLE_BASE64, mimeType: 'image/jpg' }),
    });
    assert.equal(okRes.status, 200);
    const okPayload = await okRes.json();
    assert.equal(okPayload.merchant, 'Express Bistro');
    assert.deepEqual(okPayload.items, [{ name: 'Ribeye', quantity: 1, unitPriceCents: 4000 }]);
    assert.equal(okPayload.discountTotalCents, 500);

    // Empty output_text -> 422
    mockAiClient = { interactions: { create: async () => ({ output_text: '   ' }) } };
    const emptyTextRes = await fetch(`${baseUrl}/api/scan-receipt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: SAMPLE_BASE64, mimeType: 'image/jpeg' }),
    });
    assert.equal(emptyTextRes.status, 422);

    // Zero valid items -> 422
    mockAiClient = {
      interactions: {
        create: async () => ({
          output_text: JSON.stringify({
            merchant: 'Blank',
            currency: '$',
            items: [{ name: 'Total', quantity: 1, unitPriceCents: 1000 }],
          }),
        }),
      },
    };
    const emptyItemsRes = await fetch(`${baseUrl}/api/scan-receipt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: SAMPLE_BASE64, mimeType: 'image/jpeg' }),
    });
    assert.equal(emptyItemsRes.status, 422);

    // 403 -> 502
    mockAiClient = {
      interactions: {
        create: async () => {
          throw new Error('403 API_KEY_INVALID');
        },
      },
    };
    const res403 = await fetch(`${baseUrl}/api/scan-receipt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: SAMPLE_BASE64, mimeType: 'image/jpeg' }),
    });
    assert.equal(res403.status, 502);

    // 429 -> 429
    mockAiClient = {
      interactions: {
        create: async () => {
          throw new Error('429 RESOURCE_EXHAUSTED');
        },
      },
    };
    const res429 = await fetch(`${baseUrl}/api/scan-receipt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: SAMPLE_BASE64, mimeType: 'image/jpeg' }),
    });
    assert.equal(res429.status, 429);

    // Generic error -> 500
    mockAiClient = {
      interactions: {
        create: async () => {
          throw new Error('unexpected boom');
        },
      },
    };
    const res500 = await fetch(`${baseUrl}/api/scan-receipt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: SAMPLE_BASE64, mimeType: 'image/jpeg' }),
    });
    assert.equal(res500.status, 500);
  });
});
