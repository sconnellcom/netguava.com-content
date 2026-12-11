# Netguava (Astro)

Static Astro rebuild of [netguava.com](https://netguava.com), imported from the live WordPress site.

## Commands

| Command           | Action                              |
| ----------------- | ----------------------------------- |
| `npm install`     | Install dependencies                |
| `npm run dev`     | Dev server at `localhost:4321`      |
| `npm run build`   | Build static site to `./dist/`      |
| `npm run preview` | Preview the production build        |

## Structure

- `src/pages/[...slug].astro` – renders every imported page from `src/data/pages.json` (title, meta, styles) and `src/content/*.html` (page body).
- `src/pages/campaign-url-builder.astro` – hand-ported UTM builder tool (vanilla JS).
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
URLs for local stylesheets in `public/` get an automatic `ver` query parameter
based on each file's contents. No version bump is needed after CSS edits.
If a CDN caches these stylesheets, include the query string in its cache key.

Route `/api/public/forms/contact` on that host to the Netguava forms service;
Astro's dev and preview servers do not provide this endpoint. Ensure the host
serves the generated `/thanks` page and remove any previously deployed
`send-contact.php`. Test a real submission and verify receipt after deployment.

### Tests

`npm test` checks all six forms, their submission fields, homepage link
destinations, navigation dropdown behavior, and stylesheet URLs in a built
page. Navigation toggles are buttons, not links; anchors are reserved for
destinations. Tests do not send submissions to the forms service.
