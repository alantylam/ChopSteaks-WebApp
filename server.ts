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

function normalizeCurrency(raw: unknown): string {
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

function toSafeCents(val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100_000_000, Math.round(val)));
}

function formatCentsSimple(cents: number, currency: string): string {
  const abs = Math.abs(Math.round(cents));
  const sign = cents < 0 ? '-' : '';
  if (currency === '¥') {
    return `${sign}${currency}${Math.round(abs / 100)}`;
  }
  const dollars = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, '0');
  return `${sign}${currency}${dollars}.${rem}`;
}

function applyNetDiscount(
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

function sanitizeScannedReceipt(raw: unknown): ScannedReceiptPayload {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const merchantRaw = typeof obj.merchant === 'string' ? obj.merchant.trim() : '';
  const merchant = (merchantRaw || 'Scanned Receipt').slice(0, 120);
  const currency = normalizeCurrency(obj.currency);

  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const excludedPattern = /^(sub\s*-?\s*total|tax|sales\s*tax|vat|gst|hst|pst|tip|gratuity|service\s*(charge|fee)|total|grand\s*total|balance\s*due|amount\s*due|change|cash|visa|mastercard|amex|card)$/i;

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
    subtotalMismatchCents = netSubtotalCents - subtotalCents;
  } else if (totalCents > 0) {
    subtotalMismatchCents = netSubtotalCents + taxCents + tipCents - totalCents;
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
    discountTotalCents: appliedItemDiscountCents + orderDiscountCents,
    orderDiscountCents,
    subtotalCents,
    totalCents,
    subtotalMismatchCents,
    warning: warningParts.length > 0 ? warningParts.join(' ') : null,
  };
}

async function startServer() {
  const app = express();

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

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Receipt scanning is not configured on this server. Check your Gemini API key in Settings > Secrets.',
        });
        return;
      }

      const systemInstruction = [
        'You are an accurate receipt OCR extraction engine for a bill-splitting app.',
        'Extract the merchant name, currency symbol (one of "$", "€", "£", "¥", "C$", "A$"), every purchased line item with name, integer quantity, integer unitPriceCents (price per single unit BEFORE discount in cents, e.g., $12.50 -> 1250), and integer discountCents (total discount applied to that line in positive cents, 0 if none).',
        'Also extract integer orderDiscountCents (receipt-wide discount not tied to a single item, positive cents, 0 if none), integer taxCents, integer tipCents, integer subtotalCents (printed subtotal after item discounts and before tax/tip, 0 if not shown), and integer totalCents (final printed total, 0 if not shown).',
        'IMPORTANT FOR RETAIL & COSTCO RECEIPTS: A discount line printed directly below an item (often with a trailing minus like "4.00-", a leading minus "-4.00", parentheses "(4.00)", or labels like "TPD/...", "Instant Savings", "Mfr Coupon", "Promo", "Member Savings", or "Off") belongs to the item directly above it.',
        'Do NOT drop those discount lines and do NOT emit them as separate items; instead record the positive cent amount in that item\'s discountCents field.',
        'STRICTLY EXCLUDE subtotal, tax, tip, gratuity, service fee, total, balance due, payment method, and change lines from the items array.',
        'If a receipt line shows quantity 2 and a line total of $18.00 before discount, set quantity: 2 and unitPriceCents: 900.',
        'If tax, tip, subtotal, or total is not shown on the receipt, return 0 for that field.',
      ].join(' ');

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
            text: 'Extract the merchant, currency symbol, itemized line items with pre-discount unitPriceCents and any line discountCents (including Costco-style discounts printed right under an item with a trailing minus like 4.00-), orderDiscountCents, taxCents, tipCents, subtotalCents, and totalCents from this receipt. Exclude subtotal, tax, tip, and total from items.',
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
                description: 'Purchased line items only (no subtotal, tax, tip, total, or separate discount rows).',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string', description: 'Short clean item name.' },
                    quantity: { type: 'integer', description: 'Quantity purchased (default 1).' },
                    unitPriceCents: {
                      type: 'integer',
                      description: 'Pre-discount price per single unit in integer cents (e.g., 1450 for $14.50).',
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
                description: 'Total tax in integer cents (0 if none).',
              },
              tipCents: {
                type: 'integer',
                description: 'Printed tip or gratuity in integer cents (0 if none).',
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

startServer();
