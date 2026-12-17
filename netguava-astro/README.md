# Netguava (Astro)

Static Astro rebuild of [netguava.com](https://netguava.com), imported from the live WordPress site.

## Commands

| Command           | Action                              |
| ----------------- | ----------------------------------- |
| `npm install`     | Install dependencies                |
| `npm run dev`     | Dev server at `localhost:4321`      |
| `npm run build`   | Build static site to `./dist/`      |
| `npm run preview` | Preview the production build        |
| `npm run publish` | Build and publish changed files via SFTP |

## Structure

- `src/pages/[...slug].astro` – Astro catch-all route that builds the imported WordPress pages from `src/data/pages.json` (title, meta, styles) and `src/content/*.html` (page body).
- `src/content/portfolio.html` – controls the order of the portfolio sections; the catch-all route fills the testimonials placeholder using `src/data/testimonials.json`.
- `src/pages/campaign-url-builder.astro` – hand-ported UTM builder tool (vanilla JS).
- `src/pages/schedule-meeting.astro` – Google Calendar appointment booking page.
- `src/pages/enterprise-managed-hosting.astro` – AWS managed hosting landing page at `/enterprise-managed-hosting/`, with architecture-review booking and migration inquiry links.
- `src/pages/sitemap.xml.ts` – generates the sitemap from indexable imported pages and the campaign URL builder.
- `src/layouts/Layout.astro` – document shell; `src/components/Header.html` / `Footer.html` hold the site chrome.
- `public/wp-content/**` – CSS, fonts and images mirrored from the live site at their original paths.
- `public/js/site.js`, `public/css/site.css` – replacements for the WordPress plugin behaviour (nav, accordion, portfolio filter/modals, slideshows, plan toggles).
- `scripts/scrape.py` – the one-time importer (`pip install beautifulsoup4 lxml requests`). Re-running re-pulls pages and regenerates `src/content`, `src/data` and the chrome.

## Contact forms

The following forms submit directly to `/api/public/forms/contact`:

- Contact: Let's Connect
- Custom Web App Development: Let's Connect
- Online Marketing: Where Do I Start?
- WordPress Support: Where Do I Start?
- WordPress Support Plan Comparison
- Website Builds for Designers: Learn More

Each form sends a hidden subject, requests a redirect to `/thanks`, and includes
the service's blank `company_name` field. Name, email, and message are required;
the service inquiry forms also require a plan. The designer estimate form accepts
an optional file-sharing URL instead of an upload. The URL field matches the
width of the Notes field and fits within the form on narrow screens.

### Deployment

Run `npm run build` and deploy the **contents** of `dist/` to a static host.
URLs for local stylesheets and the site script in `public/` get an automatic
`ver` query parameter based on each file's contents. No version bump is needed
after CSS or JavaScript edits. If a CDN caches these assets, include the query
string in its cache key.

The canonical site URL is configured in `astro.config.mjs`; keep the sitemap
URL in `public/robots.txt` in sync if it changes. When adding a standalone
indexable page, include it in `src/pages/sitemap.xml.ts` and give it unique
title and description metadata. The thank-you and 404 pages are intentionally
excluded from the sitemap and marked `noindex`.

The default social share image is `public/images/social-share.jpg`. The layout
uses it for Open Graph and Twitter cards unless a page supplies `ogImage`.

Configure the host to redirect alternate hostnames (including `www`) to
`https://netguava.com` and preserve paths and query strings. The current live
`www` host serves pages without redirecting. After deploying, check
`/robots.txt` and `/sitemap.xml`, and submit the sitemap in Search Console.

Configure the host to issue a permanent HTTP 301 from `/psd-to-wordpress/`
(and the version without the trailing slash) to `/website-builds-for-designers/`,
preserving query strings. Astro also emits a noindex HTML redirect as a fallback
for static hosts, but it does not produce an HTTP 301. Verify the response after
deployment. Check that the calendar embed loads and accepts bookings on the
live domain; the direct booking link remains available if embedding is blocked.

Route `/api/public/forms/contact` on that host to the Netguava forms service;
Astro's dev and preview servers do not provide this endpoint. Ensure the host
serves the generated `/thanks` page and remove any previously deployed
`send-contact.php`. Test a real submission and verify receipt after deployment.

#### Incremental SFTP publishing

From `netguava-astro`, install dependencies with `npm ci`, then run:

```powershell
npm run publish -- --key "C:\path\to\private-key" --dry-run
npm run publish -- --key "C:\path\to\private-key"
```

Both commands rebuild `dist`. The default destination is
`netguava@blue.netguava.com:22`, server directory `/Home/netguava/wwwroot`.
The SFTP login is chrooted to `/Home/netguava` (`--login-dir`), so the script
translates this to `/wwwroot` inside the SFTP session.
Use `--host`, `--user`, `--port`, `--remote-path`, or `--login-dir` to override it.
Omit `--key` to use an SSH agent; encrypted keys can use an agent or the
`SFTP_KEY_PASSPHRASE` environment variable. Never commit private keys or passphrases.

The publisher uses SFTP and verifies the server key against your OpenSSH
`~/.ssh/known_hosts` file (override with `--known-hosts`). For a new server,
connect first with OpenSSH `sftp -i "C:\path\to\private-key" netguava@blue.netguava.com`
and verify the fingerprint through a trusted source before accepting it.
The SFTP server must support OpenSSH's atomic `posix-rename` extension.

- Downloads only one compressed checksum manifest, not remote website files.
- Uploads only files whose SHA-256 content differs from the last successful
  publish. Unchanged runs upload nothing, including no new manifest.
- Deletes locally removed files only when tracked by a previous publish.
  Untracked server files and empty directories are left alone.
- The first publish uploads the whole build; existing untracked files are not
  deleted. Files at matching build paths are overwritten.
- Stores `.netguava-deploy.json.gz` in the document root and replaces it
  atomically after successful uploads and deletions. Keep this file on the server;
  deny HTTP access to it and its `.tmp` companion if your host exposes dotfiles.
- A dry run connects and reads the manifest but never changes remote files.

Failed publishes exit nonzero; rerun to retry against the previous manifest.
Website updates are per-file, not an atomic whole-site release. File/directory
conflicts stop publishing rather than recursively deleting server directories.
Keep the destination dedicated to this site and run only one publisher at a time.
Incremental comparison assumes deployed files are not modified outside this
script; it does not download or hash remote files to detect server-side edits.

### Tests

`npm test` also checks incremental publishing, dry runs, safe deletion, and retry
behavior without contacting the server. It checks all six forms, their submission
fields, homepage link destinations, navigation dropdown behavior, and stylesheet
URLs in a built page. Navigation toggles are buttons, not links; anchors are reserved for
destinations. The homepage review slideshow supports dot navigation and a Next
button that wraps to the first slide. The link below the controls goes directly
to the portfolio reviews, even without JavaScript. Tests do not send submissions
to the forms service.
