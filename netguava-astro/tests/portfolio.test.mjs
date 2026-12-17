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

test('long reviews expand in place and homepage dots and Next show one slide at a time', () => {
  const preview = { hidden: true };
  const full = { hidden: false };
  const toggle = {
    hidden: true,
    attributes: { 'aria-expanded': 'true' },
    addEventListener(event, handler) { this[event] = handler; },
    getAttribute(name) { return this.attributes[name]; },
    setAttribute(name, value) { this.attributes[name] = value; },
  };
  const card = {
    querySelector(selector) {
      return {
        '.testimonial-card__preview': preview,
        '.testimonial-card__full': full,
        '.testimonial-card__toggle': toggle,
      }[selector] || null;
    },
  };
  const slides = [card, ...Array.from({ length: 8 }, () => ({}))];
  const dots = slides.map(() => ({
    attributes: {},
    addEventListener(event, handler) { this[event] = handler; },
    setAttribute(name, value) { this.attributes[name] = value; },
  }));
  const next = {
    addEventListener(event, handler) { this[event] = handler; },
  };
  const controls = {
    hidden: true,
    querySelector: selector => selector === '.testimonial-slideshow__next' ? next : null,
    querySelectorAll: selector => selector === '.testimonial-slideshow__dots button' ? dots : [],
  };
  const slideshow = {
    querySelectorAll: selector => selector === '.testimonial-card' ? slides : [],
    querySelector(selector) {
      return {
        '.testimonial-slideshow__controls': controls,
      }[selector] || null;
    },
  };
  const document = {
    documentElement: { style: {} },
    querySelector: () => null,
    querySelectorAll(selector) {
      if (selector === '.testimonial-card') return [card];
      if (selector === '.home-testimonials') return [slideshow];
      return [];
    },
  };
  const script = readFileSync(new URL('../public/js/site.js', import.meta.url), 'utf8');
  runInNewContext(script, { document });

  assert.equal(preview.hidden, false);
  assert.equal(full.hidden, true);
  assert.equal(toggle.hidden, false);
  assert.equal(toggle.textContent, 'Read more');
  toggle.click();
  assert.equal(preview.hidden, true);
  assert.equal(full.hidden, false);
  assert.equal(toggle.textContent, 'Read less');
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  toggle.click();
  assert.equal(preview.hidden, false);
  assert.equal(full.hidden, true);
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');

  assert.equal(controls.hidden, false);
  assert.deepEqual(slides.map(slide => slide.hidden), [false, true, true, true, true, true, true, true, true]);
  assert.equal(dots[0].attributes['aria-current'], 'true');
  dots[8].click();
  assert.deepEqual(slides.map(slide => slide.hidden), [true, true, true, true, true, true, true, true, false]);
  assert.equal(dots[0].attributes['aria-current'], 'false');
  assert.equal(dots[8].attributes['aria-current'], 'true');
  next.click();
  assert.deepEqual(slides.map(slide => slide.hidden), [false, true, true, true, true, true, true, true, true]);
  assert.equal(dots[0].attributes['aria-current'], 'true');
  assert.equal(dots[8].attributes['aria-current'], 'false');
  dots[3].click();
  assert.equal(slides[3].hidden, false);
  next.click();
  assert.deepEqual(slides.map(slide => slide.hidden), [true, true, true, true, false, true, true, true, true]);
  assert.equal(dots[3].attributes['aria-current'], 'false');
  assert.equal(dots[4].attributes['aria-current'], 'true');
});

test('portfolio filters hide nonmatching projects and restore them with All', () => {
  function makeClassList(initial = []) {
    const values = new Set(initial);
    return {
      contains: name => values.has(name),
      add: name => values.add(name),
      remove: name => values.delete(name),
      toggle(name, force) { if (force) values.add(name); else values.delete(name); },
    };
  }
  const items = ['Design', 'Hosting'].map(category => ({
    classList: makeClassList([category]),
    addEventListener() {},
  }));
  const filters = ['*', '.Design'].map(filter => ({
    dataset: { filter },
    classList: makeClassList(),
    addEventListener(event, handler) { this[event] = handler; },
  }));
  const module = {
    querySelectorAll(selector) {
      if (selector === '.grid .grid-item') return items;
      if (selector === '.filters li') return filters;
      return [];
    },
  };
  const document = {
    documentElement: { style: {} },
    querySelector: () => null,
    querySelectorAll: selector => selector === '.fl-module-isotope' ? [module] : [],
  };
  runInNewContext(readFileSync(new URL('../public/js/site.js', import.meta.url), 'utf8'), { document });
  filters[1].click();
  assert.equal(items[0].classList.contains('is-hidden'), false);
  assert.equal(items[1].classList.contains('is-hidden'), true);
  filters[0].click();
  assert.equal(items[1].classList.contains('is-hidden'), false);
});
