import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://netguava.com',
  trailingSlash: 'always',
  build: { format: 'directory' },
  redirects: { '/psd-to-wordpress': '/website-builds-for-designers/' },
});
