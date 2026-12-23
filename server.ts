import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ALLOWED_CURRENCIES = new Set(['$', '€', '£', '¥', 'C$', 'A$']);
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

interface ScannedReceiptItem {
  name: string;
  quantity: number;
  unitPriceCents: number;
}

interface ScannedReceiptPayload {
  merchant: string;
  currency: string;
  items: ScannedReceiptItem[];
  taxCents: number;
  tipCents: number;
  feesCents: number;
  discountTotalCents: number;
  orderDiscountCents: number;
  subtotalCents: number;
  totalCents: number;
  subtotalMismatchCents: number;
  warning: string | null;
}

const MISMATCH_THRESHOLD_CENTS = 5;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function normalizeCurrency(raw: unknown): string {
  if (typeof raw !== 'string') return '$';
  const trimmed = raw.trim().toUpperCase();
  if (ALLOWED_CURRENCIES.has(raw.trim())) return raw.trim();
  if (trimmed === 'USD' || trimmed === 'US$') return '$';
  if (trimmed === 'EUR') return '€';
  if (trimmed === 'GBP') return '£';
  if (trimmed === 'JPY' || trimmed === 'CNY') return '¥';
  if (trimmed === 'CAD' || trimmed === 'CA$') return 'C$';
  if (trimmed === 'AUD' || trimmed === 'AU$') return 'A$';
  return '$';
}

export function toSafeCents(val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100_000_000, Math.round(val)));
}

export function formatCentsSimple(cents: number, currency: string): string {
  const abs = Math.abs(Math.round(cents));
  const sign = cents < 0 ? '-' : '';
  if (currency === '¥') {
    return `${sign}${currency}${Math.round(abs / 100)}`;
  }
  const dollars = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, '0');
  return `${sign}${currency}${dollars}.${rem}`;
}

export function applyNetDiscount(
  item: ScannedReceiptItem,
  discountCents: number,
): { item: ScannedReceiptItem | null; appliedDiscountCents: number } {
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

export function sanitizeScannedReceipt(raw: unknown): ScannedReceiptPayload {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const merchantRaw = typeof obj.merchant === 'string' ? obj.merchant.trim() : '';
  const merchant = (merchantRaw || 'Scanned Receipt').slice(0, 120);
  const currency = normalizeCurrency(obj.currency);

  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const excludedPattern = /^(sub\s*-?\s*total|tax|sales\s*tax|vat|gst|hst|pst|tip|gratuity|auto\s*-?\s*gratuity|service\s*(charge|fee)|delivery\s*fee|bag\s*fee|bottle\s*deposit|container\s*deposit|crv|eco\s*fee|recycling\s*fee|total|grand\s*total|balance\s*due|amount\s*due|change|cash|visa|mastercard|amex|card)$/i;

  const items: ScannedReceiptItem[] = [];
  let appliedItemDiscountCents = 0;

  for (const entry of rawItems.slice(0, 100)) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 100) : '';
    if (!name || excludedPattern.test(name)) continue;

    const rawQty = typeof rec.quantity === 'number' && Number.isFinite(rec.quantity) ? Math.round(rec.quantity) : 1;
    const quantity = Math.max(1, Math.min(99, rawQty));

    let rawUnitPriceCents = 0;
    if (typeof rec.unitPriceCents === 'number' && Number.isFinite(rec.unitPriceCents)) {
      rawUnitPriceCents = Math.round(rec.unitPriceCents);
    } else if (typeof rec.unitPrice === 'number' && Number.isFinite(rec.unitPrice)) {
      rawUnitPriceCents = Math.round(rec.unitPrice * 100);
    }

    if (rawUnitPriceCents < 0) {
      if (items.length > 0) {
        const prev = items[items.length - 1];
        const result = applyNetDiscount(prev, Math.abs(rawUnitPriceCents) * quantity);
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
    if (typeof rec.discountCents === 'number' && Number.isFinite(rec.discountCents)) {
      rawDiscountCents = Math.abs(rec.discountCents);
    } else if (typeof rec.discount === 'number' && Number.isFinite(rec.discount)) {
      rawDiscountCents = Math.abs(rec.discount * 100);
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

  const warningParts: string[] = [];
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

  return {
    merchant,
    currency,
    items,
    taxCents,
    tipCents,
    feesCents,
    discountTotalCents: appliedItemDiscountCents + orderDiscountCents,
    orderDiscountCents,
    subtotalCents,
    totalCents,
    subtotalMismatchCents,
    warning: warningParts.length > 0 ? warningParts.join(' ') : null,
  };
}

export function createApiApp(options?: { getAiClient?: () => GoogleGenAI | null }) {
  const app = express();
  const resolveAiClient = options?.getAiClient ?? getGeminiClient;

  // Allow CORS for optional GitHub Pages static frontend calling this API
  app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'chopsteaks-api' });
  });

  app.post('/api/scan-receipt', async (req, res) => {
    try {
      const { imageBase64, mimeType } = req.body as {
        imageBase64?: unknown;
        mimeType?: unknown;
      };

      if (typeof imageBase64 !== 'string' || imageBase64.length < 32) {
        res.status(400).json({ error: 'Please provide a valid receipt image.' });
        return;
      }

      if (imageBase64.length > 14_000_000) {
        res.status(413).json({ error: 'Receipt image is too large. Please try a smaller photo.' });
        return;
      }

      const normalizedMime =
        typeof mimeType === 'string' && ALLOWED_MIME_TYPES.has(mimeType.toLowerCase())
          ? mimeType.toLowerCase() === 'image/jpg'
            ? 'image/jpeg'
            : mimeType.toLowerCase()
          : 'image/jpeg';

      const ai = resolveAiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Receipt scanning is not configured on this server. Check your Gemini API key in Settings > Secrets.',
        });
        return;
      }

      const systemInstruction = [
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

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: [
          {
            type: 'image',
            mime_type: normalizedMime,
            data: imageBase64,
          },
          {
            type: 'text',
            text: 'Extract the receipt data from this image following the system instructions.',
          },
        ],
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              merchant: {
                type: 'string',
                description: 'Merchant or restaurant name on the receipt.',
              },
              currency: {
                type: 'string',
                description: 'Currency symbol such as $, €, £, ¥, C$, or A$.',
              },
              items: {
                type: 'array',
                description: 'Purchased line items only (no subtotal, tax, tip, fees, deposits, total, or separate discount rows).',
                items: {
                  type: 'object',
                  properties: {
                    name: {
                      type: 'string',
                      description: 'Printed item name with codes, barcodes, leading quantities, and trailing tax flags stripped.',
                    },
                    quantity: {
                      type: 'integer',
                      description: 'Quantity purchased (default 1; use 1 for weighted items).',
                    },
                    unitPriceCents: {
                      type: 'integer',
                      description: 'Pre-discount price per single unit in integer cents (extended total for weighted items).',
                    },
                    discountCents: {
                      type: 'integer',
                      description: 'Total discount applied to this item line in positive integer cents (0 if none).',
                    },
                  },
                  required: ['name', 'quantity', 'unitPriceCents', 'discountCents'],
                },
              },
              orderDiscountCents: {
                type: 'integer',
                description: 'Receipt-wide discount not tied to a single item in positive integer cents (0 if none).',
              },
              taxCents: {
                type: 'integer',
                description: 'Sum of all tax lines in integer cents (0 if none).',
              },
              tipCents: {
                type: 'integer',
                description: 'Actual printed tip or gratuity in integer cents (0 if none; ignore suggested tip tables).',
              },
              feesCents: {
                type: 'integer',
                description: 'Sum of other charges such as service fees, delivery fees, bag fees, bottle/container deposits, CRV, or eco fees in integer cents (0 if none).',
              },
              subtotalCents: {
                type: 'integer',
                description: 'Printed subtotal after item discounts and before tax/tip in integer cents (0 if not shown).',
              },
              totalCents: {
                type: 'integer',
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
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(422).json({
          error: 'Could not read any details from this photo. Try a clearer, well-lit image of the receipt.',
        });
        return;
      }

      const parsed = JSON.parse(rawText);
      const sanitized = sanitizeScannedReceipt(parsed);

      if (sanitized.items.length === 0) {
        res.status(422).json({
          error: 'No line items were detected on that image. Try cropping closer to the receipt or adding items manually.',
        });
        return;
      }

      res.json(sanitized);
    } catch (err) {
      console.error('Receipt scan error:', err);
      const message = err instanceof Error ? err.message : 'Unexpected receipt scan error.';
      if (message.includes('403') || message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')) {
        res.status(502).json({
          error: 'Gemini API key was rejected. Please verify your key in Settings > Secrets.',
        });
        return;
      }
      if (message.includes('429') || message.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'Receipt scanner rate limit reached. Please wait a moment and try again.',
        });
        return;
      }
      res.status(500).json({
        error: 'Unable to scan this receipt right now. Please try again or enter items manually.',
      });
    }
  });

  return app;
}

async function startServer() {
  const app = createApiApp();

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ChopSteaks server running at http://localhost:${PORT}`);
  });
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  void startServer();
}
