import test from 'node:test';
import assert from 'node:assert/strict';
import worker, {
  handleScanReceipt,
  isAllowedOrigin,
  normalizeCurrency,
  resetJwksCache,
  sanitizeScannedReceipt,
  verifyFirebaseIdToken,
} from './index.js';

const PROJECT_ID = 'celestial-student-h5v9p';
const SAMPLE_BASE64 = 'A'.repeat(64);

function toBase64Url(input) {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function createTestKeyPair(kid = 'test-key-1') {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  );
  const publicJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  return {
    kid,
    privateKey: keyPair.privateKey,
    publicJwk: { ...publicJwk, kid, alg: 'RS256', use: 'sig' },
  };
}

async function signJwt(header, payload, privateKey) {
  const headerB64 = toBase64Url(JSON.stringify(header));
  const payloadB64 = toBase64Url(JSON.stringify(payload));
  const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, signingInput);
  return `${headerB64}.${payloadB64}.${toBase64Url(signature)}`;
}

function validClaims(overrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  return {
    aud: PROJECT_ID,
    iss: `https://securetoken.google.com/${PROJECT_ID}`,
    sub: 'user-uid-123',
    email: 'chef@chopsteaks.app',
    iat: now - 30,
    auth_time: now - 60,
    exp: now + 3600,
    ...overrides,
  };
}

test('CORS origin allowlist matches GitHub Pages and localhost only', () => {
  assert.equal(isAllowedOrigin('https://alantylam.github.io'), true);
  assert.equal(isAllowedOrigin('http://localhost:5173'), true);
  assert.equal(isAllowedOrigin('http://localhost:3000'), true);
  assert.equal(isAllowedOrigin('http://localhost'), true);
  assert.equal(isAllowedOrigin('http://127.0.0.1:4173'), true);
  assert.equal(isAllowedOrigin('https://evil.example.com'), false);
  assert.equal(isAllowedOrigin('https://alantylam.github.io.evil.com'), false);
  assert.equal(isAllowedOrigin('http://alantylam.github.io'), false);
  assert.equal(
    isAllowedOrigin('https://custom.example.com', { ALLOWED_ORIGINS: 'https://custom.example.com' }),
    true,
  );
});

test('GET /api/health returns service status with proper CORS headers', async () => {
  const req = new Request('https://chopsteaks-api.workers.dev/api/health', {
    method: 'GET',
    headers: { Origin: 'https://alantylam.github.io' },
  });
  const res = await worker.fetch(req, {});
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://alantylam.github.io');
  assert.deepEqual(await res.json(), { ok: true, service: 'chopsteaks-api' });
});

test('OPTIONS preflight succeeds for localhost and blocks unknown origins', async () => {
  const okReq = new Request('https://chopsteaks-api.workers.dev/api/scan-receipt', {
    method: 'OPTIONS',
    headers: { Origin: 'http://localhost:5173' },
  });
  const okRes = await worker.fetch(okReq, {});
  assert.equal(okRes.status, 204);
  assert.equal(okRes.headers.get('Access-Control-Allow-Origin'), 'http://localhost:5173');
  assert.match(okRes.headers.get('Access-Control-Allow-Headers') || '', /Authorization/);

  const badReq = new Request('https://chopsteaks-api.workers.dev/api/scan-receipt', {
    method: 'OPTIONS',
    headers: { Origin: 'https://attacker.example' },
  });
  const badRes = await worker.fetch(badReq, {});
  assert.equal(badRes.status, 403);
  assert.equal(badRes.headers.get('Access-Control-Allow-Origin'), null);
});

test('normalizeCurrency and sanitizeScannedReceipt clean currency, cents, and excluded rows', () => {
  assert.equal(normalizeCurrency('CAD'), 'C$');
  assert.equal(normalizeCurrency('AUD'), 'A$');
  assert.equal(normalizeCurrency('EUR'), '€');
  assert.equal(normalizeCurrency('GBP'), '£');
  assert.equal(normalizeCurrency('JPY'), '¥');
  assert.equal(normalizeCurrency('USD'), '$');
  assert.equal(normalizeCurrency('UNKNOWN'), '$');

  const sanitized = sanitizeScannedReceipt({
    merchant: '  Steakhouse Prime  ',
    currency: 'CAD',
    items: [
      { name: 'Ribeye Steak', quantity: 2, unitPriceCents: 4250 },
      { name: 'Subtotal', quantity: 1, unitPriceCents: 8500 },
      { name: 'GST', quantity: 1, unitPriceCents: 425 },
      { name: 'Gratuity', quantity: 1, unitPriceCents: 1200 },
      { name: 'Grand Total', quantity: 1, unitPriceCents: 10125 },
      { name: 'Visa', quantity: 1, unitPriceCents: 10125 },
      { name: 'Caesar Salad', quantity: 1, unitPrice: 14.5 },
      { name: 'Free Water', quantity: 1, unitPriceCents: 0 },
    ],
    taxCents: 425.4,
    tip: 12.0,
  });

  assert.deepEqual(sanitized, {
    merchant: 'Steakhouse Prime',
    currency: 'C$',
    items: [
      { name: 'Ribeye Steak', quantity: 2, unitPriceCents: 4250 },
      { name: 'Caesar Salad', quantity: 1, unitPriceCents: 1450 },
    ],
    taxCents: 425,
    tipCents: 1200,
    discountTotalCents: 0,
    orderDiscountCents: 0,
    subtotalCents: 0,
    totalCents: 0,
    subtotalMismatchCents: 0,
    warning: null,
  });
});

test('verifyFirebaseIdToken verifies real RS256 JWTs and caches JWKS', async () => {
  resetJwksCache();
  const { kid, privateKey, publicJwk } = await createTestKeyPair('kid-alpha');
  let jwksFetchCount = 0;

  const mockFetch = async () => {
    jwksFetchCount += 1;
    return new Response(JSON.stringify({ keys: [publicJwk] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=1800' },
    });
  };

  const validToken = await signJwt({ alg: 'RS256', kid, typ: 'JWT' }, validClaims(), privateKey);
  const verified1 = await verifyFirebaseIdToken(`Bearer ${validToken}`, PROJECT_ID, {
    fetchImpl: mockFetch,
  });
  assert.deepEqual(verified1, { uid: 'user-uid-123', email: 'chef@chopsteaks.app' });
  assert.equal(jwksFetchCount, 1);

  // Second call hits the isolate cache
  const verified2 = await verifyFirebaseIdToken(`Bearer ${validToken}`, PROJECT_ID, {
    fetchImpl: mockFetch,
  });
  assert.equal(verified2.uid, 'user-uid-123');
  assert.equal(jwksFetchCount, 1);

  // Expired token fails
  const expiredToken = await signJwt(
    { alg: 'RS256', kid },
    validClaims({ exp: Math.floor(Date.now() / 1000) - 10 }),
    privateKey,
  );
  await assert.rejects(
    verifyFirebaseIdToken(`Bearer ${expiredToken}`, PROJECT_ID, { fetchImpl: mockFetch }),
    /expired/i,
  );

  // Wrong audience fails
  const wrongAudToken = await signJwt(
    { alg: 'RS256', kid },
    validClaims({ aud: 'some-other-project' }),
    privateKey,
  );
  await assert.rejects(
    verifyFirebaseIdToken(`Bearer ${wrongAudToken}`, PROJECT_ID, { fetchImpl: mockFetch }),
    /audience/i,
  );

  // Tampered payload fails signature check
  const [h, , s] = validToken.split('.');
  const tamperedPayload = toBase64Url(JSON.stringify(validClaims({ sub: 'attacker' })));
  await assert.rejects(
    verifyFirebaseIdToken(`Bearer ${h}.${tamperedPayload}.${s}`, PROJECT_ID, {
      fetchImpl: mockFetch,
    }),
    /signature/i,
  );
});

test('POST /api/scan-receipt validates auth, MIME types, payload size, and parses Gemini response', async () => {
  resetJwksCache();
  const { kid, privateKey, publicJwk } = await createTestKeyPair('kid-scan');
  const idToken = await signJwt({ alg: 'RS256', kid }, validClaims(), privateKey);

  let capturedGeminiUrl = '';
  let capturedGeminiHeaders = null;
  let capturedGeminiBody = null;

  const mockFetch = async (url, init) => {
    if (String(url).includes('service_accounts/v1/jwk')) {
      return new Response(JSON.stringify({ keys: [publicJwk] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
      });
    }

    capturedGeminiUrl = String(url);
    capturedGeminiHeaders = init.headers;
    capturedGeminiBody = JSON.parse(init.body);

    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                { thought: true, text: 'Let me examine the receipt carefully...' },
                {
                  text: JSON.stringify({
                    merchant: 'Bistro 99',
                    currency: 'C$',
                    items: [
                      { name: 'Wagyu Burger', quantity: 2, unitPriceCents: 2400 },
                      { name: 'Subtotal', quantity: 1, unitPriceCents: 4800 },
                      { name: 'HST', quantity: 1, unitPriceCents: 624 },
                    ],
                    taxCents: 624,
                    tipCents: 720,
                  }),
                },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  const env = {
    GEMINI_API_KEY: 'test-secret-key',
    GEMINI_MODEL: 'gemini-2.5-flash',
    FIREBASE_PROJECT_ID: PROJECT_ID,
  };

  // Unauthenticated request -> 401
  const unauthReq = new Request('https://chopsteaks-api.workers.dev/api/scan-receipt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64: SAMPLE_BASE64, mimeType: 'image/jpeg' }),
  });
  const unauthRes = await handleScanReceipt(
    unauthReq,
    env,
    'https://alantylam.github.io',
    mockFetch,
  );
  assert.equal(unauthRes.status, 401);

  // Invalid MIME type -> 400
  const badMimeReq = new Request('https://chopsteaks-api.workers.dev/api/scan-receipt', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ imageBase64: SAMPLE_BASE64, mimeType: 'image/svg+xml' }),
  });
  const badMimeRes = await handleScanReceipt(
    badMimeReq,
    env,
    'https://alantylam.github.io',
    mockFetch,
  );
  assert.equal(badMimeRes.status, 400);

  // Oversized base64 (>14 MB) -> 413
  const hugeReq = new Request('https://chopsteaks-api.workers.dev/api/scan-receipt', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ imageBase64: 'A'.repeat(14_000_001), mimeType: 'image/jpeg' }),
  });
  const hugeRes = await handleScanReceipt(hugeReq, env, 'https://alantylam.github.io', mockFetch);
  assert.equal(hugeRes.status, 413);

  // Happy path with image/jpg normalization + thinking part filtering
  const goodReq = new Request('https://chopsteaks-api.workers.dev/api/scan-receipt', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ imageBase64: SAMPLE_BASE64, mimeType: 'image/jpg' }),
  });
  const goodRes = await handleScanReceipt(goodReq, env, 'https://alantylam.github.io', mockFetch);
  assert.equal(goodRes.status, 200);
  assert.equal(goodRes.headers.get('Access-Control-Allow-Origin'), 'https://alantylam.github.io');
  assert.deepEqual(await goodRes.json(), {
    merchant: 'Bistro 99',
    currency: 'C$',
    items: [{ name: 'Wagyu Burger', quantity: 2, unitPriceCents: 2400 }],
    taxCents: 624,
    tipCents: 720,
    discountTotalCents: 0,
    orderDiscountCents: 0,
    subtotalCents: 0,
    totalCents: 0,
    subtotalMismatchCents: 0,
    warning: null,
  });

  assert.equal(
    capturedGeminiUrl,
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
  );
  assert.equal(capturedGeminiHeaders['x-goog-api-key'], 'test-secret-key');
  assert.equal(capturedGeminiBody.contents[0].parts[0].inlineData.mimeType, 'image/jpeg');
  assert.equal(capturedGeminiBody.generationConfig.responseMimeType, 'application/json');
  assert.equal(capturedGeminiBody.generationConfig.responseSchema.type, 'OBJECT');
});

test('POST /api/scan-receipt maps Gemini 403/429 and empty items cleanly', async () => {
  const baseEnv = {
    GEMINI_API_KEY: 'test-key',
    REQUIRE_FIREBASE_AUTH: 'false',
  };

  const makeReq = () =>
    new Request('https://chopsteaks-api.workers.dev/api/scan-receipt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: SAMPLE_BASE64, mimeType: 'image/png' }),
    });

  // 403 -> 502
  const res403 = await handleScanReceipt(makeReq(), baseEnv, null, async () => {
    return new Response('API_KEY_INVALID', { status: 403 });
  });
  assert.equal(res403.status, 502);

  // 429 -> 429
  const res429 = await handleScanReceipt(makeReq(), baseEnv, null, async () => {
    return new Response('RESOURCE_EXHAUSTED', { status: 429 });
  });
  assert.equal(res429.status, 429);

  // Empty items -> 422
  const resEmpty = await handleScanReceipt(makeReq(), baseEnv, null, async () => {
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    merchant: 'Blank',
                    currency: '$',
                    items: [{ name: 'Total', quantity: 1, unitPriceCents: 1000 }],
                    taxCents: 0,
                    tipCents: 0,
                  }),
                },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  });
  assert.equal(resEmpty.status, 422);
});

test('sanitizeScannedReceipt handles Costco item discounts, non-divisible qty, and negative row fallback', () => {
  const sanitized = sanitizeScannedReceipt({
    merchant: 'Costco Wholesale',
    currency: 'C$',
    items: [
      // Evenly divisible discount: 2 * $15.00 - $4.00 = $26.00 -> 2 * $13.00
      { name: 'Kirkland Coffee', quantity: 2, unitPriceCents: 1500, discountCents: 400 },
      // Non-divisible discount: 2 * $10.00 - $1.01 = $18.99 -> collapsed to qty 1, 1899
      { name: 'Greek Yogurt', quantity: 2, unitPriceCents: 1000, discountCents: 101 },
      // Standalone negative row immediately beneath an item (fallback safety net)
      { name: 'Paper Towels', quantity: 1, unitPriceCents: 2299, discountCents: 0 },
      { name: 'TPD/123456', quantity: 1, unitPriceCents: -400 },
    ],
    orderDiscountCents: 0,
    taxCents: 0,
    tipCents: 0,
    subtotalCents: 6398,
    totalCents: 6398,
  });

  assert.deepEqual(sanitized, {
    merchant: 'Costco Wholesale',
    currency: 'C$',
    items: [
      { name: 'Kirkland Coffee', quantity: 2, unitPriceCents: 1300 },
      { name: 'Greek Yogurt (×2)', quantity: 1, unitPriceCents: 1899 },
      { name: 'Paper Towels', quantity: 1, unitPriceCents: 1899 },
    ],
    taxCents: 0,
    tipCents: 0,
    discountTotalCents: 901,
    orderDiscountCents: 0,
    subtotalCents: 6398,
    totalCents: 6398,
    subtotalMismatchCents: 0,
    warning: null,
  });
});

test('sanitizeScannedReceipt reports warnings for order-level discounts and subtotal mismatches', () => {
  const sanitized = sanitizeScannedReceipt({
    merchant: 'Costco Wholesale',
    currency: '$',
    items: [{ name: 'Protein Bars', quantity: 1, unitPriceCents: 1999, discountCents: 0 }],
    orderDiscountCents: 500,
    taxCents: 0,
    tipCents: 0,
    subtotalCents: 1099,
    totalCents: 1099,
  });

  assert.equal(sanitized.subtotalMismatchCents, 400);
  assert.equal(sanitized.discountTotalCents, 500);
  assert.match(sanitized.warning || '', /\$5\.00 order-level discount/i);
  assert.match(sanitized.warning || '', /\$4\.00/);
});

test('handleScanReceipt retries once with gemini-2.5-flash when a lite model has a subtotal mismatch', async () => {
  const calls = [];
  const mockFetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes('gemini-3.5-flash-lite')) {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      merchant: 'Costco',
                      currency: '$',
                      items: [{ name: 'Jacket', quantity: 1, unitPriceCents: 3999, discountCents: 0 }],
                      orderDiscountCents: 0,
                      taxCents: 0,
                      tipCents: 0,
                      subtotalCents: 2999,
                      totalCents: 2999,
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    merchant: 'Costco',
                    currency: '$',
                    items: [{ name: 'Jacket', quantity: 1, unitPriceCents: 3999, discountCents: 1000 }],
                    orderDiscountCents: 0,
                    taxCents: 0,
                    tipCents: 0,
                    subtotalCents: 2999,
                    totalCents: 2999,
                  }),
                },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  const req = new Request('https://chopsteaks-api.workers.dev/api/scan-receipt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64: SAMPLE_BASE64, mimeType: 'image/jpeg' }),
  });

  const res = await handleScanReceipt(
    req,
    {
      GEMINI_API_KEY: 'test-key',
      GEMINI_MODEL: 'gemini-3.5-flash-lite',
      GEMINI_FALLBACK_MODEL: 'gemini-2.5-flash',
      REQUIRE_FIREBASE_AUTH: 'false',
    },
    null,
    mockFetch,
  );

  assert.equal(res.status, 200);
  const payload = await res.json();
  assert.equal(calls.length, 2);
  assert.match(calls[0], /gemini-3\.5-flash-lite/);
  assert.match(calls[1], /gemini-2\.5-flash/);
  assert.deepEqual(payload.items, [{ name: 'Jacket', quantity: 1, unitPriceCents: 2999 }]);
  assert.equal(payload.discountTotalCents, 1000);
  assert.equal(payload.subtotalMismatchCents, 0);
  assert.equal(payload.warning, null);
});
