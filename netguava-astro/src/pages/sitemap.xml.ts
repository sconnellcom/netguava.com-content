import type { APIRoute } from 'astro';
import pages from '../data/pages.json';

export const GET: APIRoute = ({ site }) => {
  if (!site) throw new Error('The site URL is required to generate the sitemap.');

  const urls = pages
    .filter((page) => (page.hasContent || ['campaign-url-builder', 'pay'].includes(page.slug)) && !/\bnoindex\b/i.test(page.robots))
    .map((page) => {
      const path = page.slug ? `/${page.slug}/` : '/';
      const url = new URL(path, site).href.replace(/&/g, '&amp;');
      return `  <url><loc>${url}</loc></url>`;
    });
  urls.push(`  <url><loc>${new URL('/schedule-meeting/', site).href}</loc></url>`);
  urls.push(`  <url><loc>${new URL('/enterprise-managed-hosting/', site).href}</loc></url>`);

  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
