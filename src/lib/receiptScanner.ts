import type { CurrencySymbol } from '../types/chopsteaks';
import { auth } from './firebase';
import { logError, logInfo, logWarn } from './logger';

export interface ScannedReceiptResult {
  merchant: string;
  currency: CurrencySymbol;
  items: {
    name: string;
    quantity: number;
    unitPriceCents: number;
  }[];
  taxCents: number;
  tipCents: number;
  feesCents?: number;
  discountTotalCents?: number;
  orderDiscountCents?: number;
  subtotalCents?: number;
  totalCents?: number;
  subtotalMismatchCents?: number;
  warning?: string | null;
  requestId?: string | null;
}

function getApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || '';
  return configured.replace(/\/+$/, '');
}

export async function compressImageToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  // Preserve width on tall receipts (e.g., Costco) so small text and trailing minus signs stay legible
  if (file.type.startsWith('image/') && !file.type.includes('heic') && !file.type.includes('heif')) {
    try {
      const bitmap = await createImageBitmap(file);
      const isTall = bitmap.height > bitmap.width * 1.6;
      const scale = isTall
        ? Math.min(1, 1200 / bitmap.width, 3600 / bitmap.height)
        : Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(bitmap, 0, 0, width, height);
        bitmap.close();
        const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
        const commaIdx = dataUrl.indexOf(',');
        if (commaIdx !== -1) {
          return { base64: dataUrl.slice(commaIdx + 1), mimeType: 'image/jpeg' };
        }
      }
      bitmap.close();
    } catch (err) {
      logWarn('image_compression_fallback', {
        fileType: file.type,
        fileSize: file.size,
        reason: err instanceof Error ? err.message : String(err),
      });
      // Fall through to FileReader below
    }
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Invalid image file format.'));
        return;
      }
      resolve({
        base64: result.slice(commaIdx + 1),
        mimeType: file.type || 'image/jpeg',
      });
    };
    reader.readAsDataURL(file);
  });
}

async function postScanReceipt(
  endpoint: string,
  body: string,
  forceRefreshToken: boolean,
): Promise<Response> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (auth.currentUser) {
    const idToken = await auth.currentUser.getIdToken(forceRefreshToken);
    headers.Authorization = `Bearer ${idToken}`;
  }

  return fetch(endpoint, {
    method: 'POST',
    headers,
    body,
  });
}

export async function scanReceiptImage(file: File): Promise<ScannedReceiptResult> {
  if (!file.type.startsWith('image/')) {
    logWarn('receipt_scan_invalid_file', { fileType: file.type, fileSize: file.size });
    throw new Error('Please choose an image file (JPG, PNG, WEBP, or HEIC).');
  }

  const startedAtMs = Date.now();
  const { base64, mimeType } = await compressImageToBase64(file);
  const endpoint = `${getApiBaseUrl()}/api/scan-receipt`;
  const payload = JSON.stringify({ imageBase64: base64, mimeType });

  let response: Response;
  try {
    response = await postScanReceipt(endpoint, payload, false);
    if (response.status === 401 && auth.currentUser) {
      logWarn('receipt_scan_token_refresh_retry', { status: 401 });
      response = await postScanReceipt(endpoint, payload, true);
    }
  } catch (err) {
    logError('receipt_scan_network_error', err, {
      endpoint,
      mimeType,
      payloadBytes: payload.length,
      durationMs: Date.now() - startedAtMs,
    });
    throw new Error(
      'Unable to reach the receipt scanner API. You can still add items manually below.',
    );
  }

  const requestId = response.headers.get('x-request-id');
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    logError('receipt_scan_non_json_response', undefined, {
      endpoint,
      status: response.status,
      contentType,
      requestId,
      durationMs: Date.now() - startedAtMs,
    });
    throw new Error(
      'AI Receipt Scanner requires a backend server (static GitHub Pages hosts cannot run /api/scan-receipt without VITE_API_BASE_URL). Add items manually below or configure your backend URL.',
    );
  }

  const data = (await response.json()) as Partial<ScannedReceiptResult> & { error?: string };
  if (!response.ok) {
    logError('receipt_scan_api_error', data.error || 'Unknown API error', {
      status: response.status,
      requestId,
      mimeType,
      durationMs: Date.now() - startedAtMs,
    });
    throw new Error(data.error || 'Could not scan receipt. Please try again or enter items manually.');
  }

  const result: ScannedReceiptResult = {
    merchant: data.merchant || 'Scanned Receipt',
    currency: (data.currency as CurrencySymbol) || '$',
    items: Array.isArray(data.items) ? data.items : [],
    taxCents: typeof data.taxCents === 'number' ? data.taxCents : 0,
    tipCents: typeof data.tipCents === 'number' ? data.tipCents : 0,
    feesCents: typeof data.feesCents === 'number' ? data.feesCents : 0,
    discountTotalCents: typeof data.discountTotalCents === 'number' ? data.discountTotalCents : 0,
    orderDiscountCents: typeof data.orderDiscountCents === 'number' ? data.orderDiscountCents : 0,
    subtotalCents: typeof data.subtotalCents === 'number' ? data.subtotalCents : 0,
    totalCents: typeof data.totalCents === 'number' ? data.totalCents : 0,
    subtotalMismatchCents:
      typeof data.subtotalMismatchCents === 'number' ? data.subtotalMismatchCents : 0,
    warning: typeof data.warning === 'string' ? data.warning : null,
    requestId,
  };

  const summary = {
    requestId,
    durationMs: Date.now() - startedAtMs,
    itemCount: result.items.length,
    feesCents: result.feesCents,
    discountTotalCents: result.discountTotalCents,
    orderDiscountCents: result.orderDiscountCents,
    subtotalMismatchCents: result.subtotalMismatchCents,
    hasWarning: Boolean(result.warning),
  };

  if (result.warning) {
    logWarn('receipt_scan_completed_with_warning', { ...summary, warning: result.warning });
  } else {
    logInfo('receipt_scan_completed', summary);
  }

  return result;
}
