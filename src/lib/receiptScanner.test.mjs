import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'bun:test';

// Use a process-wide shared mock holder so Bun's process-wide mock.module for ./firebase
// stays consistent between receiptScanner.test.mjs and firestoreService.test.mjs.
const firebaseState = (globalThis.__chopsteaksMockFirebase ??= {
  auth: { currentUser: null },
  db: {},
  OperationType: {
    CREATE: 'create',
    UPDATE: 'update',
    DELETE: 'delete',
    LIST: 'list',
    GET: 'get',
    WRITE: 'write',
  },
  handleFirestoreError: (error, operationType, path) => {
    throw new Error(
      JSON.stringify({
        error: error instanceof Error ? error.message : String(error),
        operationType,
        path,
      }),
    );
  },
  signOutUser: async () => {},
});

mock.module('./firebase', () => firebaseState);

const { compressImageToBase64, scanReceiptImage } = await import('./receiptScanner.ts');

const originalFetch = globalThis.fetch;
const originalFileReader = globalThis.FileReader;
const originalCreateImageBitmap = globalThis.createImageBitmap;
const originalDocument = globalThis.document;

function makeMockFileReader(dataUrl = 'data:image/jpeg;base64,ZmFrZUltYWdl', shouldFail = false) {
  return class MockFileReader {
    readAsDataURL() {
      queueMicrotask(() => {
        if (shouldFail) {
          this.onerror?.();
        } else {
          this.result = dataUrl;
          this.onload?.();
        }
      });
    }
  };
}

describe('receiptScanner', () => {
  beforeEach(() => {
    firebaseState.auth.currentUser = null;
    globalThis.FileReader = makeMockFileReader();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    globalThis.FileReader = originalFileReader;
    globalThis.createImageBitmap = originalCreateImageBitmap;
    globalThis.document = originalDocument;
  });

  it('rejects non-image files', async () => {
    const pdf = new File(['hello'], 'doc.pdf', { type: 'application/pdf' });
    await assert.rejects(scanReceiptImage(pdf), /Please choose an image file/i);
  });

  it('sends Authorization bearer token, parses response, and defaults missing fields', async () => {
    let capturedHeaders = null;
    firebaseState.auth.currentUser = {
      getIdToken: async (forceRefresh) => (forceRefresh ? 'fresh-tok' : 'cached-tok'),
    };
    globalThis.fetch = async (_url, init) => {
      capturedHeaders = init.headers;
      return new Response(
        JSON.stringify({
          merchant: 'Bistro',
          items: [{ name: 'Steak', quantity: 1, unitPriceCents: 2500 }],
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'x-request-id': 'req-abc' },
        },
      );
    };

    const file = new File(['img'], 'receipt.heic', { type: 'image/heic' });
    const res = await scanReceiptImage(file);

    assert.equal(capturedHeaders.Authorization, 'Bearer cached-tok');
    assert.equal(res.merchant, 'Bistro');
    assert.equal(res.currency, '$');
    assert.equal(res.taxCents, 0);
    assert.equal(res.tipCents, 0);
    assert.equal(res.feesCents, 0);
    assert.equal(res.subtotalMismatchCents, 0);
    assert.equal(res.warning, null);
    assert.equal(res.requestId, 'req-abc');
  });

  it('retries once with force-refreshed token on 401 when signed in', async () => {
    const tokenCalls = [];
    firebaseState.auth.currentUser = {
      getIdToken: async (force) => {
        tokenCalls.push(force);
        return force ? 'fresh-tok' : 'stale-tok';
      },
    };
    let fetchCount = 0;
    globalThis.fetch = async (_url, init) => {
      fetchCount += 1;
      if (fetchCount === 1) {
        return new Response(JSON.stringify({ error: 'expired' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      assert.equal(init.headers.Authorization, 'Bearer fresh-tok');
      return new Response(
        JSON.stringify({
          merchant: 'Cafe',
          currency: '$',
          items: [{ name: 'Latte', quantity: 1, unitPriceCents: 500 }],
          taxCents: 0,
          tipCents: 0,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const file = new File(['img'], 'receipt.heic', { type: 'image/heic' });
    const res = await scanReceiptImage(file);
    assert.equal(res.merchant, 'Cafe');
    assert.deepEqual(tokenCalls, [false, true]);
    assert.equal(fetchCount, 2);
  });

  it('does not retry on 401 when signed out', async () => {
    let fetchCount = 0;
    globalThis.fetch = async () => {
      fetchCount += 1;
      return new Response(JSON.stringify({ error: 'Sign in required' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const file = new File(['img'], 'receipt.heic', { type: 'image/heic' });
    await assert.rejects(scanReceiptImage(file), /Sign in required/);
    assert.equal(fetchCount, 1);
  });

  it('maps network errors, non-JSON responses, and API errors to friendly messages', async () => {
    const file = new File(['img'], 'receipt.heic', { type: 'image/heic' });

    globalThis.fetch = async () => {
      throw new Error('offline');
    };
    await assert.rejects(scanReceiptImage(file), /Unable to reach the receipt scanner API/i);

    globalThis.fetch = async () =>
      new Response('<html>404</html>', {
        status: 404,
        headers: { 'Content-Type': 'text/html' },
      });
    await assert.rejects(scanReceiptImage(file), /requires a backend server/i);

    globalThis.fetch = async () =>
      new Response(JSON.stringify({ error: 'Rate limit exceeded' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      });
    await assert.rejects(scanReceiptImage(file), /Rate limit exceeded/);

    globalThis.fetch = async () =>
      new Response(JSON.stringify({}), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    await assert.rejects(scanReceiptImage(file), /Could not scan receipt/i);
  });

  it('compressImageToBase64 scales standard and tall receipts properly', async () => {
    const createdCanvas = { width: 0, height: 0 };
    globalThis.document = {
      createElement: () => ({
        set width(v) {
          createdCanvas.width = v;
        },
        set height(v) {
          createdCanvas.height = v;
        },
        getContext: () => ({ drawImage: () => {} }),
        toDataURL: () => 'data:image/jpeg;base64,Y29tcHJlc3NlZA==',
      }),
    };

    // Standard aspect ratio (3200x2400 -> 1600x1200)
    globalThis.createImageBitmap = async () => ({ width: 3200, height: 2400, close: () => {} });
    const std = await compressImageToBase64(new File(['a'], 'std.jpg', { type: 'image/jpeg' }));
    assert.equal(std.mimeType, 'image/jpeg');
    assert.equal(std.base64, 'Y29tcHJlc3NlZA==');
    assert.equal(createdCanvas.width, 1600);
    assert.equal(createdCanvas.height, 1200);

    // Tall receipt (1500x4500 -> scale = min(1, 1200/1500, 3600/4500) = 0.8 -> 1200x3600)
    globalThis.createImageBitmap = async () => ({ width: 1500, height: 4500, close: () => {} });
    await compressImageToBase64(new File(['b'], 'tall.png', { type: 'image/png' }));
    assert.equal(createdCanvas.width, 1200);
    assert.equal(createdCanvas.height, 3600);
  });

  it('compressImageToBase64 bypasses canvas for HEIC and falls back to FileReader on error', async () => {
    let bitmapCalled = false;
    globalThis.createImageBitmap = async () => {
      bitmapCalled = true;
      throw new Error('decode failed');
    };

    const heic = await compressImageToBase64(new File(['a'], 'r.heic', { type: 'image/heic' }));
    assert.equal(bitmapCalled, false);
    assert.equal(heic.mimeType, 'image/heic');
    assert.equal(heic.base64, 'ZmFrZUltYWdl');

    const fallback = await compressImageToBase64(new File(['b'], 'r.jpg', { type: 'image/jpeg' }));
    assert.equal(bitmapCalled, true);
    assert.equal(fallback.mimeType, 'image/jpeg');
    assert.equal(fallback.base64, 'ZmFrZUltYWdl');

    globalThis.FileReader = makeMockFileReader('data:image/jpeg;base64,abc', true);
    await assert.rejects(
      compressImageToBase64(new File(['c'], 'bad.heic', { type: 'image/heic' })),
      /Could not read the selected image file/i,
    );
  });
});
