import assert from 'node:assert/strict';
import { describe, it, spyOn } from 'bun:test';
import { ErrorBoundary } from './ErrorBoundary.tsx';

describe('ErrorBoundary', () => {
  it('formats JSON-serialized Firestore errors from handleFirestoreError', () => {
    const err = new Error(
      JSON.stringify({
        error: 'Missing or insufficient permissions.',
        operationType: 'create',
        path: 'splits/s1',
      }),
    );
    const state = ErrorBoundary.getDerivedStateFromError(err);
    assert.equal(state.hasError, true);
    assert.equal(state.message, 'Sync error (create): Missing or insufficient permissions.');
  });

  it('falls back to "request" when JSON error lacks operationType', () => {
    const err = new Error(JSON.stringify({ error: 'Network unavailable.' }));
    const state = ErrorBoundary.getDerivedStateFromError(err);
    assert.equal(state.hasError, true);
    assert.equal(state.message, 'Sync error (request): Network unavailable.');
  });

  it('uses plain error message or default fallback for non-JSON errors', () => {
    const plain = ErrorBoundary.getDerivedStateFromError(new Error('Plain boom'));
    assert.equal(plain.hasError, true);
    assert.equal(plain.message, 'Plain boom');

    const empty = ErrorBoundary.getDerivedStateFromError(new Error(''));
    assert.equal(empty.hasError, true);
    assert.equal(empty.message, 'An unexpected error occurred.');
  });

  it('componentDidCatch logs error without throwing', () => {
    const errSpy = spyOn(console, 'error').mockImplementation(() => {});
    try {
      const boundary = new ErrorBoundary({ children: null });
      assert.doesNotThrow(() => {
        boundary.componentDidCatch(new Error('render crash'), {
          componentStack: '\n    in BrokenComponent',
        });
      });
      assert.ok(errSpy.mock.calls.length >= 1);
    } finally {
      errSpy.mockRestore();
    }
  });
});
