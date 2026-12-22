/**
 * ChopSteaks AI Receipt Scanner — Cloudflare Worker
 *
 * Self-contained ES module Worker (zero external dependencies) that can be
 * deployed via `wrangler deploy` or pasted directly into the Cloudflare Dashboard.
 *
 * Required Secret:
 *   GEMINI_API_KEY         — Gemini API key from https://aistudio.google.com/apikey
 *
 * Optional Environment Variables:
 *   GEMINI_MODEL           — Defaults to "gemini-3.5-flash-lite"
 *   GEMINI_FALLBACK_MODEL  — Defaults to "gemini-3.5-flash-lite"
 *   FIREBASE_PROJECT_ID    — Defaults to "celestial-student-h5v9p"
 *   REQUIRE_FIREBASE_AUTH  — Defaults to "true" (set to "false" only for local testing)
 *   ALLOWED_ORIGINS        — Optional comma-separated extra allowed CORS origins
 */

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_GEMINI_FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_FIREBASE_PROJECT_ID = 'celestial-student-h5v9p';
const PRODUCTION_ORIGIN = 'https://alantylam.github.io';
const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

const MAX_BASE64_LENGTH = 14_000_000;
const MAX_CONTENT_LENGTH_BYTES = 16_000_000;
const MIN_BASE64_LENGTH = 32;
const CLOCK_SKEW_SECONDS = 60;
const MISMATCH_THRESHOLD_CENTS = 5;

const ALLOWED_CURRENCIES = new Set(['$', '€', '£', '¥', 'C$', 'A$']);
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const EXCLUDED_ITEM_PATTERN =
  /^(sub\s*-?\s*total|tax|sales\s*tax|vat|gst|hst|pst|tip|gratuity|auto\s*-?\s*gratuity|service\s*(charge|fee)|delivery\s*fee|bag\s*fee|bottle\s*deposit|container\s*deposit|crv|eco\s*fee|recycling\s*fee|total|grand\s*total|balance\s*due|amount\s*due|change|cash|visa|mastercard|amex|card)$/i;

const RECEIPT_SYSTEM_INSTRUCTION = [
  'You are an accurate receipt OCR extraction engine for a bill-splitting app.',
  'Extract structured data from any receipt type (restaurant, cafe, grocery, wholesale, retail, or delivery). All money values must be integer cents (e.g., $12.50 -> 1250). Never guess values that are not printed.',
  '',
  'CURRENCY:',
  '- Return one of "$", "€", "£", "¥", "C$", "A$".',
  '- Use "C$" or "A$" only when explicitly shown on the receipt; otherwise default to "$".',
  '',
  'LINE ITEMS (`items`):',
  '- Include every purchased item, including multi-line item names combined into one entry.',
  '- Item `name`: keep the printed words, sizes, weights, and modifiers as written (do not expand or invent abbreviations), but strip SKU/item codes, barcodes, leading quantities, and trailing single-letter tax flags (e.g., F, T, N, A).',
  '- `quantity`: positive integer (default 1).',
  '- `unitPriceCents`: price per single unit BEFORE discount, in integer cents.',
  '  - Multi-unit line (e.g., "2 @ $4.50 = $9.00" or qty 2, line total $18.00): set `quantity: 2` and `unitPriceCents: 900`.',
  '  - Weighted/fractional line (e.g., "1.42 kg @ $3.99/kg = $5.67"): set `quantity: 1` and `unitPriceCents: 567` (use the extended line total, never the per-kg/per-lb rate).',
  '- Skip voided, canceled, or reversed items.',
  '',
  'DISCOUNTS:',
  '- Item-level discount (`discountCents` on that item, positive integer cents, 0 if none):',
  '  - Any discount, coupon, promo, rebate, markdown, instant savings, or member savings tied to a specific item — whether printed directly below that item, on the same line, or with a notation like "4.00-", "-4.00", or "(4.00)".',
  '  - Never drop these lines and never emit them as separate items.',
  '  - If multiple discounts apply to the same item, sum them into that item\'s `discountCents`.',
  '  - Do NOT double-subtract: if the item\'s printed price is already the net discounted price, set `discountCents: 0`.',
  '- Order-level discount (`orderDiscountCents`, positive integer cents, 0 if none):',
  '  - Any receipt-wide discount not tied to a single item (e.g., overall coupon, loyalty reward, promo code, employee discount).',
  '',
  'TAXES, TIPS, FEES & TOTALS (all integer cents, 0 if not shown):',
  '- `taxCents`: sum of ALL tax lines (e.g., GST + PST, HST, VAT, sales tax, state + local tax).',
  '- `tipCents`: actual printed tip, gratuity, or auto-gratuity. Do NOT use suggested tip tables/amounts (e.g., 15%/18%/20% suggestions) at the bottom of a receipt.',
  '- `feesCents`: sum of other non-tax, non-tip charges such as service fees, mandatory service charges (if not labeled gratuity/tip), delivery fees, bag fees, bottle/container deposits, CRV, or eco/recycling fees. Do NOT also list these in `items`.',
  '- `subtotalCents`: printed subtotal after item discounts and before tax/tip (may or may not include fees depending on the receipt; 0 if not shown).',
  '- `totalCents`: final printed grand total (0 if not shown).',
  '',
  'STRICT EXCLUSIONS FROM `items`:',
  '- Never put subtotal, tax, tip, gratuity, service charges, fees, deposits, order discounts, total, balance due, amount due, payment method (cash/card/Visa/etc.), or change lines in `items`.',
  '',
  'CONSISTENCY CHECK:',
  '- Before responding, verify:',
  '  1. Each item\'s `unitPriceCents` is pre-discount so `sum(quantity * unitPriceCents - discountCents) - orderDiscountCents` matches `subtotalCents` (allowing for fees if printed inside subtotal).',
  '  2. `subtotalCents + taxCents + tipCents + feesCents` is close to `totalCents` when printed (do not double-count fees already included in `subtotalCents`).',
  '  3. If a discount appears to belong to the item directly above it, link it to that item instead of `orderDiscountCents`.',
].join('\n');

const RECEIPT_USER_PROMPT =
  'Extract the receipt data from this image following the system instructions.';

const RECEIPT_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    merchant: {
      type: 'STRING',
      description: 'Merchant or restaurant name on the receipt.',
    },
    currency: {
      type: 'STRING',
      enum: ['$', '€', '£', '¥', 'C$', 'A$'],
      description: 'Currency symbol such as $, €, £, ¥, C$, or A$.',
    },
    items: {
      type: 'ARRAY',
      description: 'Purchased line items only (no subtotal, tax, tip, fees, deposits, total, or separate discount rows).',
      items: {
        type: 'OBJECT',
        properties: {
          name: {
            type: 'STRING',
            description: 'Printed item name with codes, barcodes, leading quantities, and trailing tax flags stripped.',
          },
          quantity: {
            type: 'INTEGER',
            description: 'Quantity purchased (default 1; use 1 for weighted items).',
          },
          unitPriceCents: {
            type: 'INTEGER',
            description: 'Pre-discount price per single unit in integer cents (extended total for weighted items).',
          },
          discountCents: {
            type: 'INTEGER',
            description: 'Total discount applied to this item line in positive integer cents (0 if none).',
          },
        },
        required: ['name', 'quantity', 'unitPriceCents', 'discountCents'],
      },
    },
    orderDiscountCents: {
      type: 'INTEGER',
      description: 'Receipt-wide discount not tied to a single item in positive integer cents (0 if none).',
    },
    taxCents: {
      type: 'INTEGER',
      description: 'Sum of all tax lines in integer cents (0 if none).',
    },
    tipCents: {
      type: 'INTEGER',
      description: 'Actual printed tip or gratuity in integer cents (0 if none; ignore suggested tip tables).',
    },
    feesCents: {
      type: 'INTEGER',
      description: 'Sum of other charges such as service fees, delivery fees, bag fees, bottle/container deposits, CRV, or eco fees in integer cents (0 if none).',
    },
    subtotalCents: {
      type: 'INTEGER',
      description: 'Printed subtotal after item discounts and before tax/tip in integer cents (0 if not shown).',
    },
    totalCents: {
      type: 'INTEGER',
      description: 'Printed grand total in integer cents (0 if not shown).',
    },
  },
  required: [
    'merchant',
    'currency',
    'items',
    'orderDiscountCents',
    'taxCents',
    'tipCents',
    'feesCents',
    'subtotalCents',
    'totalCents',
  ],
};

const JWKS_MIN_REFETCH_INTERVAL_MS = 30_000;

// Isolate-local cache for Google's Firebase Auth public signing keys
let jwksCache = {
  keysByKid: new Map(),
  expiresAtMs: 0,
  lastFetchedAtMs: 0,
};

export function resetJwksCache() {
  jwksCache = {
    keysByKid: new Map(),
    expiresAtMs: 0,
    lastFetchedAtMs: 0,
  };
}

export function isAllowedOrigin(origin, env = {}) {
  if (!origin || typeof origin !== 'string') return false;
  if (origin === PRODUCTION_ORIGIN) return true;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;

  if (typeof env?.ALLOWED_ORIGINS === 'string' && env.ALLOWED_ORIGINS.trim()) {
    const extras = env.ALLOWED_ORIGINS.split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (extras.includes(origin)) return true;
  }

  return false;
}

export function buildCorsHeaders(origin, env = {}) {
  const headers = {
    Vary: 'Origin',
  };

  if (isAllowedOrigin(origin, env)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';
    headers['Access-Control-Expose-Headers'] = 'X-Request-Id';
    headers['Access-Control-Max-Age'] = '86400';
  }

  return headers;
}

function getRequestId(request) {
  const cfRay = request?.headers?.get('cf-ray');
  if (cfRay && cfRay.trim()) return cfRay.trim();
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 12);
  }
  return `req_${Date.now().toString(36)}`;
}

function logEvent(level, event, details = {}) {
  const payload = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    service: 'chopsteaks-api',
    event,
    ...details,
  });
  if (level === 'error') {
    console.error(payload);
  } else if (level === 'warn') {
    console.warn(payload);
  } else {
    console.log(payload);
  }
}

function jsonResponse(body, status, origin, env, requestId = null) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...buildCorsHeaders(origin, env),
  };
  if (requestId) {
    headers['X-Request-Id'] = requestId;
  }
  return new Response(JSON.stringify(body), { status, headers });
}

export function normalizeCurrency(raw) {
  if (typeof raw !== 'string') return '$';
  const exact = raw.trim();
  if (ALLOWED_CURRENCIES.has(exact)) return exact;
  const upper = exact.toUpperCase();
  if (upper === 'USD' || upper === 'US$') return '$';
  if (upper === 'EUR') return '€';
  if (upper === 'GBP') return '£';
  if (upper === 'JPY' || upper === 'CNY') return '¥';
  if (upper === 'CAD' || upper === 'CA$') return 'C$';
  if (upper === 'AUD' || upper === 'AU$') return 'A$';
  return '$';
}

export function toSafeCents(val) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100_000_000, Math.round(val)));
}

function formatCentsSimple(cents, currency) {
  const abs = Math.abs(Math.round(cents));
  const sign = cents < 0 ? '-' : '';
  if (currency === '¥') {
    return `${sign}${currency}${Math.round(abs / 100)}`;
  }
  const dollars = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, '0');
  return `${sign}${currency}${dollars}.${rem}`;
}

function applyNetDiscount(item, discountCents) {
  const grossLineCents = item.unitPriceCents * item.quantity;
  const safeDiscount = Math.max(0, Math.min(grossLineCents, Math.round(discountCents)));
  const netLineCents = grossLineCents - safeDiscount;
  if (netLineCents <= 0) {
    return { item: null, appliedDiscountCents: safeDiscount };
  }
  if (item.quantity === 1 || netLineCents % item.quantity === 0) {
    return {
      item: {
        name: item.name,
        quantity: item.quantity,
        unitPriceCents: netLineCents / item.quantity,
      },
      appliedDiscountCents: safeDiscount,
    };
  }
  // Preserve exact penny total when discount does not divide evenly across quantity
  const suffix = ` (×${item.quantity})`;
  const baseName = item.name.slice(0, Math.max(1, 100 - suffix.length));
  return {
    item: {
      name: `${baseName}${suffix}`,
      quantity: 1,
      unitPriceCents: netLineCents,
    },
    appliedDiscountCents: safeDiscount,
  };
}

export function sanitizeScannedReceipt(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const merchantRaw = typeof obj.merchant === 'string' ? obj.merchant.trim() : '';
  const merchant = (merchantRaw || 'Scanned Receipt').slice(0, 120);
  const currency = normalizeCurrency(obj.currency);

  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const items = [];
  let appliedItemDiscountCents = 0;

  for (const entry of rawItems.slice(0, 100)) {
    if (!entry || typeof entry !== 'object') continue;
    const name = typeof entry.name === 'string' ? entry.name.trim().slice(0, 100) : '';
    if (!name || EXCLUDED_ITEM_PATTERN.test(name)) continue;

    const rawQty =
      typeof entry.quantity === 'number' && Number.isFinite(entry.quantity)
        ? Math.round(entry.quantity)
        : 1;
    const quantity = Math.max(1, Math.min(99, rawQty));

    let rawUnitPriceCents = 0;
    if (typeof entry.unitPriceCents === 'number' && Number.isFinite(entry.unitPriceCents)) {
      rawUnitPriceCents = Math.round(entry.unitPriceCents);
    } else if (typeof entry.unitPrice === 'number' && Number.isFinite(entry.unitPrice)) {
      rawUnitPriceCents = Math.round(entry.unitPrice * 100);
    }

    // Fallback: if the model emits a standalone negative discount row (e.g., "TPD/12345" -400),
    // apply it to the item immediately above it instead of dropping it silently.
    if (rawUnitPriceCents < 0) {
      if (items.length > 0) {
        const discountFromRow = Math.abs(rawUnitPriceCents) * quantity;
        const prev = items[items.length - 1];
        const result = applyNetDiscount(prev, discountFromRow);
        appliedItemDiscountCents += result.appliedDiscountCents;
        if (result.item) {
          items[items.length - 1] = result.item;
        } else {
          items.pop();
        }
      }
      continue;
    }

    const unitPriceCents = toSafeCents(rawUnitPriceCents);
    if (unitPriceCents <= 0) continue;

    let rawDiscountCents = 0;
    if (typeof entry.discountCents === 'number' && Number.isFinite(entry.discountCents)) {
      rawDiscountCents = Math.abs(entry.discountCents);
    } else if (typeof entry.discount === 'number' && Number.isFinite(entry.discount)) {
      rawDiscountCents = Math.abs(entry.discount * 100);
    }

    const result = applyNetDiscount(
      { name, quantity, unitPriceCents },
      toSafeCents(rawDiscountCents),
    );
    appliedItemDiscountCents += result.appliedDiscountCents;
    if (result.item) {
      items.push(result.item);
    }
  }

  let taxCents = 0;
  if (typeof obj.taxCents === 'number' && Number.isFinite(obj.taxCents)) {
    taxCents = toSafeCents(obj.taxCents);
  } else if (typeof obj.tax === 'number' && Number.isFinite(obj.tax)) {
    taxCents = toSafeCents(obj.tax * 100);
  }

  let tipCents = 0;
  if (typeof obj.tipCents === 'number' && Number.isFinite(obj.tipCents)) {
    tipCents = toSafeCents(obj.tipCents);
  } else if (typeof obj.tip === 'number' && Number.isFinite(obj.tip)) {
    tipCents = toSafeCents(obj.tip * 100);
  }

  let feesCents = 0;
  if (typeof obj.feesCents === 'number' && Number.isFinite(obj.feesCents)) {
    feesCents = toSafeCents(obj.feesCents);
  } else if (typeof obj.fees === 'number' && Number.isFinite(obj.fees)) {
    feesCents = toSafeCents(obj.fees * 100);
  }

  const orderDiscountCents =
    typeof obj.orderDiscountCents === 'number' && Number.isFinite(obj.orderDiscountCents)
      ? toSafeCents(Math.abs(obj.orderDiscountCents))
      : 0;
  const subtotalCents =
    typeof obj.subtotalCents === 'number' && Number.isFinite(obj.subtotalCents)
      ? toSafeCents(obj.subtotalCents)
      : 0;
  const totalCents =
    typeof obj.totalCents === 'number' && Number.isFinite(obj.totalCents)
      ? toSafeCents(obj.totalCents)
      : 0;

  const computedItemsSubtotalCents = items.reduce(
    (sum, it) => sum + it.unitPriceCents * it.quantity,
    0,
  );
  const netSubtotalCents = Math.max(0, computedItemsSubtotalCents - orderDiscountCents);

  let subtotalMismatchCents = 0;
  if (subtotalCents > 0) {
    const diffWithoutFees = netSubtotalCents - subtotalCents;
    if (feesCents > 0) {
      const diffWithFees = netSubtotalCents + feesCents - subtotalCents;
      subtotalMismatchCents =
        Math.abs(diffWithFees) < Math.abs(diffWithoutFees) ? diffWithFees : diffWithoutFees;
    } else {
      subtotalMismatchCents = diffWithoutFees;
    }
  } else if (totalCents > 0) {
    subtotalMismatchCents = netSubtotalCents + taxCents + tipCents + feesCents - totalCents;
  }

  const warningParts = [];
  if (orderDiscountCents > 0) {
    warningParts.push(
      `Receipt includes a ${formatCentsSimple(orderDiscountCents, currency)} order-level discount — apply it to items if needed.`,
    );
  }
  if (Math.abs(subtotalMismatchCents) >= MISMATCH_THRESHOLD_CENTS) {
    const label = subtotalCents > 0 ? 'subtotal' : 'total';
    warningParts.push(
      `Scanned items differ from the printed ${label} by ${formatCentsSimple(
        Math.abs(subtotalMismatchCents),
        currency,
      )} — double-check prices and discounts.`,
    );
  }

  const discountTotalCents = appliedItemDiscountCents + orderDiscountCents;
  const warning = warningParts.length > 0 ? warningParts.join(' ') : null;

  return {
    merchant,
    currency,
    items,
    taxCents,
    tipCents,
    feesCents,
    discountTotalCents,
    orderDiscountCents,
    subtotalCents,
    totalCents,
    subtotalMismatchCents,
    warning,
  };
}

function base64UrlToUint8Array(input) {
  if (typeof input !== 'string' || !input) {
    throw new Error('Invalid base64url segment.');
  }
  const base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (base64.length % 4)) % 4;
  const padded = base64 + '='.repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64UrlJson(segment) {
  const bytes = base64UrlToUint8Array(segment);
  const text = new TextDecoder().decode(bytes);
  return JSON.parse(text);
}

function parseMaxAgeSeconds(cacheControl) {
  if (typeof cacheControl === 'string') {
    const match = cacheControl.match(/max-age=(\d+)/i);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        return Math.max(60, Math.min(86_400, parsed));
      }
    }
  }
  return 3600;
}

async function fetchFirebaseJwks(fetchImpl = fetch) {
  const res = await fetchImpl(FIREBASE_JWKS_URL, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase public keys (HTTP ${res.status}).`);
  }

  const data = await res.json();
  const keys = Array.isArray(data?.keys) ? data.keys : [];
  const keysByKid = new Map();

  for (const jwk of keys) {
    if (!jwk || typeof jwk.kid !== 'string' || jwk.kty !== 'RSA' || !jwk.n || !jwk.e) {
      continue;
    }
    try {
      const cryptoKey = await crypto.subtle.importKey(
        'jwk',
        {
          kty: 'RSA',
          n: jwk.n,
          e: jwk.e,
          alg: 'RS256',
          ext: true,
        },
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify'],
      );
      keysByKid.set(jwk.kid, cryptoKey);
    } catch {
      // Skip malformed key entry
    }
  }

  if (keysByKid.size === 0) {
    throw new Error('No usable Firebase signing keys found.');
  }

  const maxAgeSeconds = parseMaxAgeSeconds(res.headers.get('cache-control'));
  const nowMs = Date.now();
  jwksCache = {
    keysByKid,
    expiresAtMs: nowMs + maxAgeSeconds * 1000,
    lastFetchedAtMs: nowMs,
  };

  return keysByKid;
}

async function getFirebasePublicKey(kid, fetchImpl = fetch) {
  const nowMs = Date.now();
  const cacheValid = jwksCache.keysByKid.size > 0 && nowMs < jwksCache.expiresAtMs;

  if (cacheValid) {
    if (jwksCache.keysByKid.has(kid)) {
      return jwksCache.keysByKid.get(kid);
    }
    // Avoid hammering Google's JWKS endpoint on forged unknown kid headers
    if (nowMs - jwksCache.lastFetchedAtMs < JWKS_MIN_REFETCH_INTERVAL_MS) {
      return null;
    }
  }

  // Either cache expired or Google rotated keys — refresh JWKS
  const freshKeys = await fetchFirebaseJwks(fetchImpl);
  return freshKeys.get(kid) || null;
}

export async function verifyFirebaseIdToken(authHeader, projectId, options = {}) {
  const { nowSeconds = Math.floor(Date.now() / 1000), fetchImpl = fetch } = options;

  if (typeof authHeader !== 'string') {
    throw new Error('Missing Authorization header.');
  }
  const match = authHeader.match(/^Bearer\s+(\S+)$/i);
  if (!match) {
    throw new Error('Invalid Authorization header format.');
  }

  const token = match[1];
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed JWT.');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  let header;
  let payload;
  try {
    header = decodeBase64UrlJson(headerB64);
    payload = decodeBase64UrlJson(payloadB64);
  } catch {
    throw new Error('Could not decode JWT header or payload.');
  }

  if (header?.alg !== 'RS256' || typeof header?.kid !== 'string' || !header.kid) {
    throw new Error('Unsupported JWT algorithm or missing key ID.');
  }

  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  if (payload?.aud !== projectId) {
    throw new Error('Token audience mismatch.');
  }
  if (payload?.iss !== expectedIssuer) {
    throw new Error('Token issuer mismatch.');
  }
  if (typeof payload?.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new Error('Invalid token subject.');
  }
  if (typeof payload?.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp <= nowSeconds) {
    throw new Error('Token has expired.');
  }
  if (
    typeof payload?.iat !== 'number' ||
    !Number.isFinite(payload.iat) ||
    payload.iat > nowSeconds + CLOCK_SKEW_SECONDS
  ) {
    throw new Error('Invalid token issued-at time.');
  }
  if (
    typeof payload?.auth_time !== 'number' ||
    !Number.isFinite(payload.auth_time) ||
    payload.auth_time > nowSeconds + CLOCK_SKEW_SECONDS
  ) {
    throw new Error('Invalid token auth_time.');
  }

  const publicKey = await getFirebasePublicKey(header.kid, fetchImpl);
  if (!publicKey) {
    throw new Error('Unknown Firebase signing key.');
  }

  let signatureBytes;
  try {
    signatureBytes = base64UrlToUint8Array(signatureB64);
  } catch {
    throw new Error('Invalid JWT signature encoding.');
  }

  const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const isValid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    publicKey,
    signatureBytes,
    signingInput,
  );

  if (!isValid) {
    throw new Error('Invalid JWT signature.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : null,
  };
}

function extractGeminiJsonText(geminiResponse) {
  const parts = geminiResponse?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';

  // Exclude thinking parts emitted by Gemini 2.5 reasoning models
  const text = parts
    .filter((part) => part && typeof part.text === 'string' && !part.thought)
    .map((part) => part.text)
    .join('')
    .trim();

  if (!text) return '';

  // Strip optional markdown code fences if a model includes them
  const fenceMatch = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch ? fenceMatch[1].trim() : text;
}

export async function handleScanReceipt(request, env, origin, fetchImpl = fetch) {
  const requestId = getRequestId(request);
  const startedAtMs = Date.now();

  // 1. Optional Firebase ID token verification (enabled by default)
  const requireAuth = String(env?.REQUIRE_FIREBASE_AUTH ?? 'true').toLowerCase() !== 'false';
  if (requireAuth) {
    const projectId = (env?.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID).trim();
    try {
      await verifyFirebaseIdToken(request.headers.get('Authorization'), projectId, { fetchImpl });
    } catch (err) {
      logEvent('warn', 'auth_rejected', {
        requestId,
        reason: err instanceof Error ? err.message : String(err),
      });
      return jsonResponse(
        { error: 'Authentication required. Please sign in to ChopSteaks to scan receipts.' },
        401,
        origin,
        env,
        requestId,
      );
    }
  }

  // 2. Reject oversized requests before buffering JSON
  const contentLengthHeader = request.headers.get('Content-Length');
  if (contentLengthHeader) {
    const contentLength = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(contentLength) && contentLength > MAX_CONTENT_LENGTH_BYTES) {
      return jsonResponse(
        { error: 'Receipt image is too large. Please try a smaller photo.' },
        413,
        origin,
        env,
      );
    }
  }

  // 3. Parse and validate JSON payload
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400, origin, env);
  }

  if (!body || typeof body !== 'object') {
    return jsonResponse({ error: 'Invalid request payload.' }, 400, origin, env);
  }

  const { imageBase64, mimeType } = body;

  if (typeof imageBase64 !== 'string' || imageBase64.trim().length < MIN_BASE64_LENGTH) {
    return jsonResponse({ error: 'Please provide a valid receipt image.' }, 400, origin, env);
  }

  if (imageBase64.length > MAX_BASE64_LENGTH) {
    return jsonResponse(
      { error: 'Receipt image is too large. Please try a smaller photo.' },
      413,
      origin,
      env,
    );
  }

  const rawMime =
    typeof mimeType === 'string' ? mimeType.split(';')[0].trim().toLowerCase() : '';
  if (!ALLOWED_MIME_TYPES.has(rawMime)) {
    return jsonResponse(
      { error: 'Unsupported image format. Please use JPG, PNG, WEBP, or HEIC.' },
      400,
      origin,
      env,
    );
  }
  const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;

  // 4. Verify Gemini API key configuration
  const apiKey = typeof env?.GEMINI_API_KEY === 'string' ? env.GEMINI_API_KEY.trim() : '';
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return jsonResponse(
      {
        error:
          'Receipt scanning is not configured on this server. Add GEMINI_API_KEY in Cloudflare Worker settings.',
      },
      503,
      origin,
      env,
    );
  }

async function callGeminiReceiptModel({ model, apiKey, normalizedMime, imageData, fetchImpl }) {
  const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:generateContent`;

  let geminiRes;
  try {
    geminiRes = await fetchImpl(geminiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: RECEIPT_SYSTEM_INSTRUCTION }],
        },
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: normalizedMime,
                  data: imageData,
                },
              },
              {
                text: RECEIPT_USER_PROMPT,
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
          responseSchema: RECEIPT_RESPONSE_SCHEMA,
        },
      }),
    });
  } catch (err) {
    console.error(`Gemini network error (${model}):`, err);
    return {
      ok: false,
      status: 502,
      error: 'Unable to reach the receipt scanner AI service. Please try again.',
    };
  }

  if (!geminiRes.ok) {
    const errBody = await geminiRes.text().catch(() => '');
    console.error(`Gemini API error (${model}, ${geminiRes.status}):`, errBody.slice(0, 500));

    if (
      geminiRes.status === 401 ||
      geminiRes.status === 403 ||
      errBody.includes('PERMISSION_DENIED') ||
      errBody.includes('API_KEY_INVALID')
    ) {
      return {
        ok: false,
        status: 502,
        error: 'Gemini API key was rejected. Please verify GEMINI_API_KEY in Worker settings.',
      };
    }

    if (geminiRes.status === 429 || errBody.includes('RESOURCE_EXHAUSTED')) {
      return {
        ok: false,
        status: 429,
        error: 'Receipt scanner rate limit reached. Please wait a moment and try again.',
      };
    }

    if (geminiRes.status === 400) {
      return {
        ok: false,
        status: 400,
        error: 'Could not process this receipt image. Please try another photo.',
      };
    }

    return {
      ok: false,
      status: 502,
      error: 'Unable to scan this receipt right now. Please try again or enter items manually.',
    };
  }

  let geminiJson;
  try {
    geminiJson = await geminiRes.json();
  } catch {
    return {
      ok: false,
      status: 502,
      error: 'Received an unexpected response from the receipt scanner AI. Please try again.',
    };
  }

  const rawText = extractGeminiJsonText(geminiJson);
  if (!rawText) {
    return {
      ok: false,
      status: 422,
      error:
        'Could not read any details from this photo. Try a clearer, well-lit image of the receipt.',
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    console.error(`Failed to parse Gemini JSON output (${model}):`, err, rawText.slice(0, 300));
    return {
      ok: false,
      status: 422,
      error:
        'Could not read any details from this photo. Try a clearer, well-lit image of the receipt.',
    };
  }

  const sanitized = sanitizeScannedReceipt(parsed);
  if (sanitized.items.length === 0) {
    return {
      ok: false,
      status: 422,
      error:
        'No line items were detected on that image. Try cropping closer to the receipt or adding items manually.',
    };
  }

  return { ok: true, data: sanitized };
}

  const model =
    typeof env?.GEMINI_MODEL === 'string' && env.GEMINI_MODEL.trim()
      ? env.GEMINI_MODEL.trim()
      : DEFAULT_GEMINI_MODEL;

  const configuredFallback =
    typeof env?.GEMINI_FALLBACK_MODEL === 'string' ? env.GEMINI_FALLBACK_MODEL.trim() : '';
  const fallbackModel =
    configuredFallback || (/lite/i.test(model) ? DEFAULT_GEMINI_FALLBACK_MODEL : '');

  // 5. Call Gemini REST generateContent with structured JSON responseSchema
  const primaryResult = await callGeminiReceiptModel({
    model,
    apiKey,
    normalizedMime,
    imageData: imageBase64.trim(),
    fetchImpl,
  });

  if (!primaryResult.ok) {
    logEvent(primaryResult.status >= 500 ? 'error' : 'warn', 'scan_failed', {
      requestId,
      model,
      status: primaryResult.status,
      durationMs: Date.now() - startedAtMs,
      mimeType: normalizedMime,
      imageBytes: imageBase64.length,
      error: primaryResult.error,
    });
    return jsonResponse({ error: primaryResult.error }, primaryResult.status, origin, env, requestId);
  }

  let finalResult = primaryResult.data;
  let usedModel = model;
  let fallbackUsed = false;

  // If the primary (e.g., lite) model returned a subtotal/total mismatch, retry once with the
  // stronger fallback model and keep whichever result reconciles better.
  if (
    fallbackModel &&
    fallbackModel !== model &&
    Math.abs(finalResult.subtotalMismatchCents) >= MISMATCH_THRESHOLD_CENTS
  ) {
    logEvent('info', 'scan_fallback_retry', {
      requestId,
      primaryModel: model,
      fallbackModel,
      primaryMismatchCents: finalResult.subtotalMismatchCents,
    });
    const retryResult = await callGeminiReceiptModel({
      model: fallbackModel,
      apiKey,
      normalizedMime,
      imageData: imageBase64.trim(),
      fetchImpl,
    });
    if (
      retryResult.ok &&
      Math.abs(retryResult.data.subtotalMismatchCents) < Math.abs(finalResult.subtotalMismatchCents)
    ) {
      finalResult = retryResult.data;
      usedModel = fallbackModel;
      fallbackUsed = true;
    }
  }

  logEvent(finalResult.warning ? 'warn' : 'info', 'scan_completed', {
    requestId,
    model: usedModel,
    fallbackUsed,
    durationMs: Date.now() - startedAtMs,
    mimeType: normalizedMime,
    imageBytes: imageBase64.length,
    itemCount: finalResult.items.length,
    feesCents: finalResult.feesCents,
    discountTotalCents: finalResult.discountTotalCents,
    orderDiscountCents: finalResult.orderDiscountCents,
    subtotalCents: finalResult.subtotalCents,
    totalCents: finalResult.totalCents,
    subtotalMismatchCents: finalResult.subtotalMismatchCents,
    hasWarning: Boolean(finalResult.warning),
  });

  return jsonResponse(finalResult, 200, origin, env, requestId);
}

export default {
  async fetch(request, env = {}) {
    const requestId = getRequestId(request);
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');

    try {
      // Enforce CORS origin allowlist for browser requests
      if (origin && !isAllowedOrigin(origin, env)) {
        logEvent('warn', 'origin_blocked', { requestId, origin, path: url.pathname });
        return jsonResponse({ error: 'Origin not allowed.' }, 403, origin, env, requestId);
      }

      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: buildCorsHeaders(origin, env),
        });
      }

      if (url.pathname === '/api/health') {
        if (request.method !== 'GET') {
          return jsonResponse({ error: 'Method not allowed.' }, 405, origin, env, requestId);
        }
        return jsonResponse({ ok: true, service: 'chopsteaks-api' }, 200, origin, env, requestId);
      }

      if (url.pathname === '/api/scan-receipt') {
        if (request.method !== 'POST') {
          return jsonResponse({ error: 'Method not allowed.' }, 405, origin, env, requestId);
        }
        return await handleScanReceipt(request, env, origin);
      }

      return jsonResponse({ error: 'Not found.' }, 404, origin, env, requestId);
    } catch (err) {
      logEvent('error', 'unhandled_worker_error', {
        requestId,
        method: request.method,
        path: url.pathname,
        error: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack?.slice(0, 800) : undefined,
      });
      return jsonResponse(
        { error: 'Internal server error while processing request.' },
        500,
        origin,
        env,
        requestId,
      );
    }
  },
};
