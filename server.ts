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
}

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

function sanitizeScannedReceipt(raw: unknown): ScannedReceiptPayload {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const merchantRaw = typeof obj.merchant === 'string' ? obj.merchant.trim() : '';
  const merchant = (merchantRaw || 'Scanned Receipt').slice(0, 120);
  const currency = normalizeCurrency(obj.currency);

  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const excludedPattern = /^(sub\s*-?\s*total|tax|sales\s*tax|vat|gst|hst|tip|gratuity|service\s*charge|total|balance\s*due|amount\s*due|change|cash|visa|mastercard|amex|card)$/i;

  const items: ScannedReceiptItem[] = [];
  for (const entry of rawItems.slice(0, 100)) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 100) : '';
    if (!name || excludedPattern.test(name)) continue;

    const rawQty = typeof rec.quantity === 'number' && Number.isFinite(rec.quantity) ? Math.round(rec.quantity) : 1;
    const quantity = Math.max(1, Math.min(99, rawQty));

    let unitPriceCents = 0;
    if (typeof rec.unitPriceCents === 'number' && Number.isFinite(rec.unitPriceCents)) {
      unitPriceCents = toSafeCents(rec.unitPriceCents);
    } else if (typeof rec.unitPrice === 'number' && Number.isFinite(rec.unitPrice)) {
      unitPriceCents = toSafeCents(rec.unitPrice * 100);
    }

    if (unitPriceCents <= 0) continue;
    items.push({ name, quantity, unitPriceCents });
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

  return { merchant, currency, items, taxCents, tipCents };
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
        'Extract the merchant name, currency symbol (one of "$", "€", "£", "¥", "C$", "A$"), every purchased line item with name, integer quantity, and integer unitPriceCents (price per single unit in cents, e.g., $12.50 -> 1250), plus integer taxCents and integer tipCents.',
        'STRICTLY EXCLUDE subtotal, tax, tip, gratuity, service fee, total, balance due, payment method, and change lines from the items array.',
        'If a receipt line shows quantity 2 and a line total of $18.00, set quantity: 2 and unitPriceCents: 900.',
        'If tax or tip is not shown on the receipt, return 0 for taxCents or tipCents.',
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
            text: 'Extract the merchant, currency symbol, itemized line items (excluding subtotal, tax, tip, and total), taxCents, and tipCents from this receipt.',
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
                description: 'Purchased line items only (no subtotal, tax, tip, or total).',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string', description: 'Short clean item name.' },
                    quantity: { type: 'integer', description: 'Quantity purchased (default 1).' },
                    unitPriceCents: {
                      type: 'integer',
                      description: 'Unit price in integer cents (e.g., 1450 for $14.50).',
                    },
                  },
                  required: ['name', 'quantity', 'unitPriceCents'],
                },
              },
              taxCents: {
                type: 'integer',
                description: 'Total tax in integer cents (0 if none).',
              },
              tipCents: {
                type: 'integer',
                description: 'Printed tip or gratuity in integer cents (0 if none).',
              },
            },
            required: ['merchant', 'currency', 'items', 'taxCents', 'tipCents'],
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
