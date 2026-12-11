import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

test('portfolio modals open with flex centering and can be closed and reopened', () => {
  const modal = { style: { display: 'none' } };
  const item = {
    querySelector: () => modal,
    addEventListener(event, handler) { this[event] = handler; },
  };
  const close = {
    addEventListener(event, handler) { this[event] = handler; },
    closest: () => modal,
  };
  const module = {
    querySelectorAll(selector) {
      if (selector === '.grid .grid-item') return [item];
      if (selector === '.ngm-p-close') return [close];
      return [];
    },
  };
  const document = {
    documentElement: { style: {} },
    querySelector: () => null,
    querySelectorAll: selector => selector === '.fl-module-isotope' ? [module] : [],
  };
  const script = readFileSync(new URL('../public/js/site.js', import.meta.url), 'utf8');
  runInNewContext(script, { document, getComputedStyle: element => element.style });

  item.click();
  assert.equal(modal.style.display, 'flex');
  assert.equal(document.documentElement.style.overflowY, 'hidden');
  let stopped = false;
  close.click({ stopPropagation() { stopped = true; } });
  assert.ok(stopped);
  assert.equal(modal.style.display, 'none');
  assert.equal(document.documentElement.style.overflowY, 'auto');
  item.click();
  assert.equal(modal.style.display, 'flex');
});
