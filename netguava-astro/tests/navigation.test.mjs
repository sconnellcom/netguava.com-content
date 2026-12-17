import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const header = read('../src/components/Header.html');

test('homepage anchors have crawlable destinations and internal routes exist', () => {
  const pages = JSON.parse(read('../src/data/pages.json'));
  const routes = new Set(pages.filter(page => page.hasContent).map(page => `/${page.slug}${page.slug ? '/' : ''}`));
  for (const file of readdirSync(new URL('../src/pages/', import.meta.url))) {
    if (file.endsWith('.astro') && !file.includes('[')) routes.add(`/${file.slice(0, -6)}/`);
  }
  for (const html of [header, read('../src/content/home.html'), read('../src/components/Footer.html')]) {
    for (const [anchor] of html.matchAll(/<a\b[^>]*>/gi)) {
      const href = anchor.match(/\bhref="([^"]+)"/)?.[1];
      assert.ok(href, anchor);
      assert.match(href, /^(\/(?!\/)|https?:\/\/|tel:|mailto:)/, anchor);
      if (href.startsWith('/')) assert.ok(routes.has(href), `Missing route: ${href}`);
    }
  }
});

test('enterprise hosting is linked from the homepage card and both navigation menus', () => {
  const destination = /href="\/enterprise-managed-hosting\/"/g;
  assert.equal([...header.matchAll(destination)].length, 2);
  assert.equal([...read('../src/content/home.html').matchAll(destination)].length, 2);
});

test('both navigation controls are native buttons with an initial collapsed state', () => {
  const toggles = [...header.matchAll(/<button\b[^>]*data-toggle="dropdown"[^>]*>/g)];
  assert.equal(toggles.length, 2);
  for (const [button] of toggles) {
    assert.match(button, /type="button"/);
    assert.match(button, /aria-expanded="false"/);
  }
});

test('dropdown buttons toggle and outside clicks reset the correct control', () => {
  const dropdowns = Array.from({ length: 2 }, () => {
    const classes = new Set();
    const button = {
      attributes: {},
      addEventListener(event, handler) { this[event] = handler; },
      setAttribute(name, value) { this.attributes[name] = value; },
    };
    const li = {
      classList: {
        toggle(name) {
          if (classes.has(name)) { classes.delete(name); return false; }
          classes.add(name);
          return true;
        },
        remove(name) { classes.delete(name); },
      },
      contains(target) { return target === button; },
      querySelector(selector) {
        assert.equal(selector, 'button[data-toggle="dropdown"]');
        return button;
      },
      classes,
      button,
    };
    button.parentElement = li;
    return li;
  });
  const nav = {
    querySelectorAll(selector) {
      if (selector === 'li.dropdown > button[data-toggle="dropdown"]') return dropdowns.map(li => li.button);
      assert.equal(selector, 'li.dropdown.open');
      return dropdowns.filter(li => li.classes.has('open'));
    },
  };
  const document = {
    querySelector(selector) { return selector === '.navigation-header' ? nav : null; },
    querySelectorAll() { return []; },
    addEventListener(event, handler) { this[event] = handler; },
  };
  runInNewContext(read('../public/js/site.js'), { document });
  for (const { button, classes } of dropdowns) {
    button.click();
    assert.ok(classes.has('open'));
    assert.equal(button.attributes['aria-expanded'], 'true');
    button.click();
    assert.ok(!classes.has('open'));
    assert.equal(button.attributes['aria-expanded'], 'false');
    button.click();
  }
  document.click({ target: dropdowns[0].button });
  assert.equal(dropdowns[0].button.attributes['aria-expanded'], 'true');
  assert.equal(dropdowns[1].button.attributes['aria-expanded'], 'false');
  document.click({ target: {} });
  assert.equal(dropdowns[0].button.attributes['aria-expanded'], 'false');
  assert.ok(dropdowns.every(li => !li.classes.has('open')));
});
