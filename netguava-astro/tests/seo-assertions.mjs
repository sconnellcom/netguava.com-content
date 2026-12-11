import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

export function assertSeo(outDir) {
  const read = path => readFileSync(join(outDir, path), 'utf8');
  const findPages = (dir = '') => readdirSync(join(outDir, dir), { withFileTypes: true })
    .flatMap(entry => entry.isDirectory()
      ? findPages(join(dir, entry.name))
      : entry.name === 'index.html' ? [join(dir, entry.name)] : []);
  const urls = [];
  const titles = new Set();
  const descriptions = new Set();

  for (const path of findPages()) {
    const html = read(path);
    if (/<meta name="robots" content="[^"]*\bnoindex\b/i.test(html)) continue;
    const url = new URL(path === 'index.html' ? '/' : `/${path.replace(/index\.html$/, '').replace(/\\/g, '/')}`, 'https://netguava.com').href;
    urls.push(url);
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
    const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1];
    assert.ok(title && !titles.has(title), `Missing or duplicate title: ${path}`);
    assert.ok(description && !descriptions.has(description), `Missing or duplicate description: ${path}`);
    titles.add(title);
    descriptions.add(description);
    assert.ok(html.includes(`<link rel="canonical" href="${url}">`), path);
    assert.ok(html.includes(`<meta property="og:url" content="${url}">`), path);
    assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
    const image = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
    assert.ok(image, `Missing social image: ${path}`);
    assert.ok(html.includes(`<meta name="twitter:image" content="${image}">`), path);
    const imageUrl = new URL(image);
    assert.equal(imageUrl.origin, 'https://netguava.com');
    assert.ok(statSync(join(outDir, imageUrl.pathname.slice(1))).size > 0, image);
  }

  const sitemap = read('sitemap.xml');
  assert.match(sitemap, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url);
  assert.deepEqual(listed.sort(), urls.sort());
  assert.match(read('robots.txt'), /^Sitemap: https:\/\/netguava\.com\/sitemap\.xml$/m);
  for (const path of ['thanks/index.html', '404.html']) {
    assert.match(read(path), /<meta name="robots" content="noindex">/);
  }
  assert.match(read('campaign-url-builder/index.html'), /<h1>Campaign URL Builder<\/h1>/);
  assert.match(read('pay/index.html'), /<h1 id="payment-title">Make a payment<\/h1>/);
  assert.match(read('pay/index.html'), /billing@netguava\.com/);
  assert.match(read('online-marketing/index.html'), /href="\/campaign-url-builder\/"/);
}
