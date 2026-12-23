import assert from 'node:assert/strict';
import { beforeEach, describe, expect, it, spyOn } from 'bun:test';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, val) => store.set(key, String(val)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
  };
}

let mockStorage = createMemoryStorage();
globalThis.window = {
  localStorage: mockStorage,
  addEventListener: () => {},
};

const { clearAppLogs, getAppLogs, logError, logInfo, logWarn } = await import('./logger.ts');

describe('logger', () => {
  beforeEach(() => {
    mockStorage = createMemoryStorage();
    globalThis.window.localStorage = mockStorage;
    clearAppLogs();
  });

  it('logs info, warn, and error entries and clears them', () => {
    const infoSpy = spyOn(console, 'info').mockImplementation(() => {});
    const warnSpy = spyOn(console, 'warn').mockImplementation(() => {});
    const errSpy = spyOn(console, 'error').mockImplementation(() => {});

    try {
      logInfo('scan_started', { count: 2 });
      logWarn('scan_warning', { reason: 'mismatch' });
      logError('scan_failed', new Error('boom'), { status: 500 });
      logError('scan_string_err', 'plain string');
      logError('scan_no_err');

      const logs = getAppLogs();
      assert.equal(logs.length, 5);
      assert.equal(logs[0].level, 'info');
      assert.equal(logs[0].event, 'scan_started');
      assert.deepEqual(logs[0].details, { count: 2 });
      assert.equal(logs[1].level, 'warn');
      assert.equal(logs[2].level, 'error');
      assert.equal(logs[2].details.error, 'boom');
      assert.equal(logs[2].details.status, 500);
      assert.ok(typeof logs[2].details.stack === 'string');
      assert.equal(logs[3].details.error, 'plain string');
      assert.equal(logs[4].details, undefined);

      expect(infoSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledTimes(3);

      clearAppLogs();
      assert.equal(getAppLogs().length, 0);
    } finally {
      infoSpy.mockRestore();
      warnSpy.mockRestore();
      errSpy.mockRestore();
    }
  });

  it('caps stored logs at 50 entries (ring buffer)', () => {
    const infoSpy = spyOn(console, 'info').mockImplementation(() => {});
    try {
      for (let i = 0; i < 65; i += 1) {
        logInfo(`event_${i}`);
      }
      const logs = getAppLogs();
      assert.equal(logs.length, 50);
      assert.equal(logs[0].event, 'event_15');
      assert.equal(logs[49].event, 'event_64');
    } finally {
      infoSpy.mockRestore();
    }
  });

  it('handles throwing localStorage gracefully without throwing', () => {
    const warnSpy = spyOn(console, 'warn').mockImplementation(() => {});
    try {
      globalThis.window.localStorage = {
        getItem: () => {
          throw new Error('storage blocked');
        },
        setItem: () => {
          throw new Error('quota exceeded');
        },
      };
      assert.doesNotThrow(() => logWarn('storage_test', { ok: true }));
      const logs = getAppLogs();
      assert.equal(logs.length, 1);
      assert.equal(logs[0].event, 'storage_test');
    } finally {
      warnSpy.mockRestore();
    }
  });
});
