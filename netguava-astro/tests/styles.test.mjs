import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'astro';
import { assertSeo } from './seo-assertions.mjs';

test('built stylesheet URLs match the deployed files without changing cascade order', async (t) => {
  const root = new URL('../', import.meta.url);
  const outDir = mkdtempSync(join(tmpdir(), 'netguava-styles-'));
  t.after(() => rmSync(outDir, { recursive: true, force: true }));
  await build({ root: fileURLToPath(root), outDir, logLevel: 'error' });

  const pages = JSON.parse(readFileSync(new URL('src/data/pages.json', root), 'utf8'));
  const home = pages.find(page => page.slug === '');
  const html = readFileSync(join(outDir, 'index.html'), 'utf8');
  assert.ok(html.includes('<meta property="og:image" content="https://netguava.com/images/social-share.jpg">'));
  const urls = Array.from(html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g),
    ([, href]) => new URL(href, 'https://netguava.com'));

  assert.deepEqual(urls.map(url => url.pathname), ['/css/wp-inline.css', ...home.styles, '/css/site.css']);
  for (const url of urls) {
    const css = readFileSync(join(outDir, url.pathname.slice(1)));
    const hash = createHash('sha256').update(css).digest('hex').slice(0, 12);
    assert.equal(url.searchParams.get('ver'), hash, url.pathname);
  }
  const script = readFileSync(join(outDir, 'js/site.js'));
  const scriptHash = createHash('sha256').update(script).digest('hex').slice(0, 12);
  for (const page of ['index.html', 'portfolio/index.html', 'campaign-url-builder/index.html']) {
    const pageHtml = readFileSync(join(outDir, page), 'utf8');
    const scriptUrls = [...pageHtml.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)]
      .map(([, src]) => new URL(src, 'https://netguava.com'));
    const siteScripts = scriptUrls.filter(url => url.pathname === '/js/site.js');
    assert.equal(siteScripts.length, 1, page);
    assert.equal(siteScripts[0].searchParams.get('ver'), scriptHash, page);
  }
  assertSeo(outDir);
});
