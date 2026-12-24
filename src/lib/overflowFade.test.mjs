import assert from 'node:assert/strict';
import { describe, it } from 'bun:test';
import {
  computeHorizontalOverflowState,
  computeVerticalBottomOverflow,
} from './overflowFade.ts';

describe('computeHorizontalOverflowState', () => {
  it('returns false for both sides when content fits without overflow', () => {
    assert.deepEqual(
      computeHorizontalOverflowState({
        scrollLeft: 0,
        clientWidth: 400,
        scrollWidth: 400,
      }),
      { canScrollLeft: false, canScrollRight: false },
    );

    assert.deepEqual(
      computeHorizontalOverflowState({
        scrollLeft: 0,
        clientWidth: 400,
        scrollWidth: 401,
      }),
      { canScrollLeft: false, canScrollRight: false },
    );
  });

  it('shows only right fade at the start of an overflowing strip', () => {
    assert.deepEqual(
      computeHorizontalOverflowState({
        scrollLeft: 0,
        clientWidth: 320,
        scrollWidth: 640,
      }),
      { canScrollLeft: false, canScrollRight: true },
    );
  });

  it('shows both fades when scrolled into the middle', () => {
    assert.deepEqual(
      computeHorizontalOverflowState({
        scrollLeft: 120,
        clientWidth: 320,
        scrollWidth: 640,
      }),
      { canScrollLeft: true, canScrollRight: true },
    );
  });

  it('shows only left fade when scrolled to the end within epsilon', () => {
    assert.deepEqual(
      computeHorizontalOverflowState({
        scrollLeft: 319,
        clientWidth: 320,
        scrollWidth: 640,
      }),
      { canScrollLeft: true, canScrollRight: false },
    );
  });

  it('guards against invalid, zero, or NaN dimensions', () => {
    assert.deepEqual(
      computeHorizontalOverflowState({
        scrollLeft: 0,
        clientWidth: 0,
        scrollWidth: 300,
      }),
      { canScrollLeft: false, canScrollRight: false },
    );

    assert.deepEqual(
      computeHorizontalOverflowState({
        scrollLeft: Number.NaN,
        clientWidth: 320,
        scrollWidth: 640,
      }),
      { canScrollLeft: false, canScrollRight: false },
    );

    assert.deepEqual(
      computeHorizontalOverflowState({
        scrollLeft: 0,
        clientWidth: 320,
        scrollWidth: Number.POSITIVE_INFINITY,
      }),
      { canScrollLeft: false, canScrollRight: false },
    );
  });
});

describe('computeVerticalBottomOverflow', () => {
  it('returns false when content fits above the viewport bottom', () => {
    assert.equal(
      computeVerticalBottomOverflow({
        contentBottom: 700,
        viewportHeight: 800,
      }),
      false,
    );
  });

  it('returns true when content extends below the viewport bottom', () => {
    assert.equal(
      computeVerticalBottomOverflow({
        contentBottom: 920,
        viewportHeight: 800,
        scrollY: 0,
        scrollHeight: 1200,
      }),
      true,
    );
  });

  it('accounts for mobile bottomInset behind the floating bottom bar', () => {
    // Content ends at 760 in an 800px viewport with 56px mobile nav inset (threshold = 744)
    assert.equal(
      computeVerticalBottomOverflow({
        contentBottom: 760,
        viewportHeight: 800,
        bottomInset: 56,
        scrollY: 0,
        scrollHeight: 900,
      }),
      true,
    );

    // Once scrolled clear of the mobile nav inset
    assert.equal(
      computeVerticalBottomOverflow({
        contentBottom: 740,
        viewportHeight: 800,
        bottomInset: 56,
        scrollY: 20,
        scrollHeight: 900,
      }),
      false,
    );
  });

  it('suppresses the fade once the document is scrolled to the bottom', () => {
    assert.equal(
      computeVerticalBottomOverflow({
        contentBottom: 820,
        viewportHeight: 800,
        bottomInset: 56,
        scrollY: 199,
        scrollHeight: 1000,
      }),
      false,
    );
  });

  it('guards against invalid, zero, or NaN inputs', () => {
    assert.equal(
      computeVerticalBottomOverflow({
        contentBottom: Number.NaN,
        viewportHeight: 800,
      }),
      false,
    );

    assert.equal(
      computeVerticalBottomOverflow({
        contentBottom: 900,
        viewportHeight: 0,
      }),
      false,
    );

    assert.equal(
      computeVerticalBottomOverflow({
        contentBottom: 900,
        viewportHeight: Number.NEGATIVE_INFINITY,
      }),
      false,
    );
  });
});
