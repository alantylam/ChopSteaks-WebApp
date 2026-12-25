import assert from 'node:assert/strict';
import { describe, it } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BrandLockup, BrandWordmark } from './BrandMark.tsx';

describe('BrandMark', () => {
  it('renders light and dark wordmark variants with a single accessible label', () => {
    const html = renderToStaticMarkup(React.createElement(BrandWordmark));

    assert.ok(html.includes('dark:hidden'), 'expected light wordmark image');
    assert.ok(html.includes('hidden dark:block'), 'expected dark wordmark image');
    assert.equal(html.match(/<span class="sr-only">ChopSteaks<\/span>/g)?.length, 1);
    assert.ok(html.includes('h-[17px] sm:h-[19px]'));
  });

  it('renders BrandLockup with icon and wordmark for both md and sm sizes', () => {
    const mdHtml = renderToStaticMarkup(React.createElement(BrandLockup, { size: 'md' }));
    assert.ok(mdHtml.includes('w-8 h-8 rounded-xl'));
    assert.ok(mdHtml.includes('h-[17px] sm:h-[19px]'));
    assert.equal(mdHtml.match(/<img\b/g)?.length, 3);
    assert.equal(mdHtml.match(/<span class="sr-only">ChopSteaks<\/span>/g)?.length, 1);

    const smHtml = renderToStaticMarkup(React.createElement(BrandLockup, { size: 'sm' }));
    assert.ok(smHtml.includes('w-5 h-5 rounded-md'));
    assert.ok(smHtml.includes('h-[12px]'));
    assert.equal(smHtml.match(/<img\b/g)?.length, 3);
  });
});
