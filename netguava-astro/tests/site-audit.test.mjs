import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { build } from 'astro';

const root = new URL('../', import.meta.url);
const readSource = path => readFileSync(new URL(path, root), 'utf8');

test('built pages expose working destinations, headings, metadata and assets', async t => {
  const outDir = mkdtempSync(join(tmpdir(), 'netguava-audit-'));
  t.after(() => rmSync(outDir, { recursive: true, force: true }));
  await build({ root: fileURLToPath(root), outDir, logLevel: 'error' });
  const read = path => readFileSync(join(outDir, path), 'utf8');
  for (const path of ['contact', 'portfolio', 'privacy-policy', 'website-builds-for-designers', 'wordpress-support', 'wordpress-support/plan-comparison', 'schedule-meeting', 'enterprise-managed-hosting']) {
    assert.equal((read(`${path}/index.html`).match(/<h1(?:\s|>)/gi) || []).length, 1, path);
  }
  const home = read('index.html');
  const hosting = read('enterprise-managed-hosting/index.html');
  assert.match(hosting, /<title>Enterprise Managed Hosting on AWS - Netguava<\/title>/);
  assert.match(hosting, /href="https:\/\/netguava\.com\/enterprise-managed-hosting\/"/);
  assert.match(hosting, /href="\/schedule-meeting\/"/);
  assert.match(hosting, /href="\/contact\/"/);
  assert.match(hosting, /href="#stack"/);
  assert.match(hosting, /id="stack"/);
  assert.match(read('sitemap.xml'), /<loc>https:\/\/netguava\.com\/enterprise-managed-hosting\/<\/loc>/);
  assert.match(home, /<h1[^>]*>[^<]*Websites and Web Apps/);
  const organization = JSON.parse(home.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);
  assert.equal(organization['@type'], 'Organization');
  assert.equal(organization.url, 'https://netguava.com/');
  assert.ok(statSync(join(outDir, new URL(organization.logo).pathname)).size);
  assert.deepEqual(organization.sameAs, ['https://www.facebook.com/netguava', 'https://www.linkedin.com/company/netguava']);
  for (const image of ['/wp-content/uploads/2021/03/intro-background-mobile.jpg', '/wp-content/uploads/2020/11/intro-background.jpg']) {
    assert.ok(home.includes(`rel="preload" as="image" href="${image}"`));
    assert.ok(statSync(join(outDir, image)).size);
  }
  for (const path of ['custom-web-app-development', 'website-builds-for-designers']) {
    assert.equal((read(`${path}/index.html`).match(/href="\/schedule-meeting\/"/g) || []).length, 2, path);
  }
  const appDevelopment = read('custom-web-app-development/index.html');
  const pricingLabels = [...appDevelopment.matchAll(/<\/span>(\s*)<span\s+class="fl-pricing-table-duration">/g)];
  assert.equal(pricingLabels.length, 3);
  assert.ok(pricingLabels.every(([, spacing]) => spacing.length > 0));
  const booking = read('schedule-meeting/index.html');
  assert.match(booking, /<iframe[^>]+title="Schedule a meeting with Netguava"[^>]+calendar\.google\.com\/calendar\/appointments\/schedules\//);
  assert.ok(booking.includes('https://calendar.app.google/XRncTKPqaDdpjFrP7'));
  assert.match(read('psd-to-wordpress/index.html'), /http-equiv="refresh" content="0;url=\/website-builds-for-designers\/"/);
  const support = read('wordpress-support/index.html');
  assert.match(support, /id="support-enterprise-title"/);
  assert.match(support, /We host WordPress for enterprise, too!/);
  assert.match(support, /class="support-enterprise-callout__link" href="\/enterprise-managed-hosting\/"/);
  assert.equal((support.match(/href="\/wordpress-support\/plan-comparison\/"/g) || []).length, 2);
  const portfolio = read('portfolio/index.html');
  const reviewAvatars = [...portfolio.matchAll(/<img[^>]+src="(\/images\/reviews\/[^"]+)"/g)];
  assert.equal(reviewAvatars.length, 7);
  assert.equal((portfolio.match(/class="testimonial-card"/g) || []).length, 19);
  assert.match(portfolio, /id="testimonials" class="testimonial-list portfolio-testimonials"/);
  assert.match(portfolio, /Customer Testimonials<\/span>[\s\S]*?<section id="testimonials"[^>]*>[\s\S]*?<\/section>\s*<div[^>]*>[\s\S]*?<div class="grid">/);
  assert.match(portfolio, /class="testimonial-card__author"[\s\S]*?Josh Galde[\s\S]*?class="testimonial-card__preview" hidden/);
  const josh = JSON.parse(readSource('src/data/testimonials.json')).find(review => review.author === 'Josh Galde');
  const cards = [...portfolio.matchAll(/<article class="testimonial-card">([\s\S]*?)<\/article>/g)].map(([, card]) => card);
  assert.match(cards[4], /Malcombe Pollett/);
  assert.doesNotMatch(cards[4], /testimonial-card__toggle/);
  assert.match(cards[5], /Maria Antonia Barragan/);
  assert.match(cards[5], /src="\/images\/reviews\/maria-antonia-barragan\.webp"/);
  assert.match(cards[5], /testimonial-card__toggle/);
  const escapeHtml = text => text.replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
  const fullReview = josh.text.split(/\n{2,}/).map(paragraph => `<p>${escapeHtml(paragraph)}</p>`).join('');
  assert.ok(portfolio.includes(`<div class="testimonial-card__full" id="portfolio-testimonials-review-2">${fullReview}</div>`));
  assert.match(portfolio, /aria-controls="portfolio-testimonials-review-2" hidden>Read less<\/button>/);
  for (const [, src] of reviewAvatars) {
    assert.ok(statSync(join(outDir, src)).size, `Missing review avatar: ${src}`);
  }
  const homeCards = [...home.matchAll(/<article class="testimonial-card">([\s\S]*?)<\/article>/g)].map(([, card]) => card);
  const reviews = JSON.parse(readSource('src/data/testimonials.json'));
  assert.equal(homeCards.length, 8);
  assert.match(homeCards[5], /src="\/images\/reviews\/maria-antonia-barragan\.webp"/);
  homeCards.forEach((card, index) => assert.ok(card.includes(escapeHtml(reviews[index].author))));
  assert.match(home, /class="testimonial-card testimonial-slideshow__more"[^>]*>[\s\S]*?href="\/portfolio\/#testimonials">Read more client reviews<\/a>/);
  const [, dots] = home.match(/<div class="testimonial-slideshow__controls"[^>]* hidden>\s*<div class="testimonial-slideshow__dots">([\s\S]*?)<\/div>/);
  assert.equal((dots.match(/<button /g) || []).length, 9);
  assert.match(dots, /aria-label="Show more customer reviews"/);
  assert.match(home, /<\/div>\s*<button class="testimonial-slideshow__next" type="button" aria-label="Next customer review">Next<\/button>\s*<\/div>\s*<a class="testimonial-slideshow__reviews-link" href="\/portfolio\/#testimonials">Read more client reviews<\/a>/);
  assert.doesNotMatch(portfolio, /href="[^"]*(?:solutions\/real-estate-websites|rynocompany\.com)/);
  for (const path of ['wordpress-support', 'wordpress-support/plan-comparison', 'online-marketing']) {
    const html = read(`${path}/index.html`);
    const controls = [...html.matchAll(/<div class="[^"]*support-plan-open[^"]*">[\s\S]*?<a class="fl-button"([^>]*)>/g)];
    assert.ok(controls.length, path);
    for (const [, attributes] of controls) assert.match(attributes, /href="#support-plan-form"/, path);
    assert.ok(html.includes('id="support-plan-form"'), path);
  }
  const designers = read('website-builds-for-designers/index.html');
  for (const [, href] of designers.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)) {
    assert.ok(statSync(join(outDir, new URL(href, 'https://netguava.com').pathname)).size, href);
  }
});

test('plan link still opens the form and selects the requested plan', () => {
  const selected = [];
  const classes = new Set();
  const control = {
    addEventListener(event, handler) { this[event] = handler; },
    closest() { return { classList: { contains(name) { return name === 'select-professional'; } } }; },
  };
  const form = {
    classList: {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
    },
    querySelector(selector) {
      if (selector === "input[value='Professional']") return { click() { selected.push('Professional'); } };
      return null;
    },
  };
  const document = {
    documentElement: { style: {} },
    querySelector(selector) { return selector === '.support-plans-form' ? form : null; },
    querySelectorAll(selector) { return selector === '.support-plan-open a.fl-button' ? [control] : []; },
    addEventListener() {},
  };
  runInNewContext(readSource('public/js/site.js'), { document });
  let prevented = false;
  control.click({ preventDefault() { prevented = true; } });
  assert.ok(prevented);
  assert.ok(classes.has('lightbox'));
  assert.equal(document.documentElement.style.overflowY, 'hidden');
  assert.deepEqual(selected, ['Professional']);
});
