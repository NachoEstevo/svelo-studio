# Svelo on Vercel

[Open the editor](https://svelo.nachoestevo.com/) · [Read the guide](https://svelo.nachoestevo.com/guide/) · [Deployment history](https://vercel.com/rely-team/svelo-studio/deployments)

The public [GitHub repository](https://github.com/NachoEstevo/svelo-studio) is connected to the `svelo-studio` Vercel project in the Rely team. A push to `main` triggers a production build. The editor, guides and [Svelo Studio License](https://svelo.nachoestevo.com/LICENSE.txt) are public. Keep private files out of the web assets. Browser JavaScript, Wasm, models, sample photos and associated notices are downloadable.

## Build and inspect

Use Node.js 22 or newer. There are no application dependencies to install, database migrations, bucket credentials, server functions or required environment variables. [vercel.json](../vercel.json) selects the static build and serves only `dist/`. The checked-in [color engine](../engine/color.wasm) runs in the browser. After changing Blood code, rebuild that binary with `npm run build` before committing.

```sh
npm test
npm run build:site
npm run preview
```

Preview serves the generated files on [127.0.0.1:4173](http://127.0.0.1:4173/). Use a separate profile or another port when testing the [offline cache](offline.md). Stop the server with Control C. The production site works independently of this server.

`npm run build:site` creates a fresh distribution, renders the public pages and validates internal links, metadata, discovery files and the offline manifest. A missing file fails the build. The allowlist includes the [interactive examples](https://svelo.nachoestevo.com/docs/examples/), the [portrait tool](https://svelo.nachoestevo.com/portrait/) and the [credits and source notices](https://svelo.nachoestevo.com/credits/). The development server, test suite and research notes stay outside the public directory.

## Verify a release

1. Confirm Vercel reports **Ready** for the new production commit on `main` and the commit matches GitHub. Inspect the custom domain over HTTPS. An old offline tab can keep a previous build alive until the last Svelo window closes.
2. Run the optional tests below from the repository with a separate Playwright installation. Set `PLAYWRIGHT` to its module path if needed. The first check uses disposable origins and exercises cache damage, failure and upgrade paths. The route test checks redirects, public files and missing resources against the current local build. The last check uses a clean Chrome context against the live site, imports a bundled sample and checks PNG export before and after an offline reload. It rejects unexpected uploads.
3. Check the preview layout on a phone and a desktop. Test real install and directory permission prompts on the intended device. Automation uses a substitute picker and isolated files.

```sh
node tests/offline.mjs --dist
node tests/production-routes.mjs
node tests/live-site.mjs https://svelo.nachoestevo.com/
```

## Public URLs and discovery

Use the custom domain consistently. The production `.vercel.app` alias redirects there. Previews set a noindex directive through `VERCEL_ENV` and keep production URLs for canonicals. Changing domains creates a separate browser library. [Save a project or shoot](offline.md#protect-your-edits-when-changing-addresses) before moving.

- [Studio guide](https://svelo.nachoestevo.com/guide/) contains five chapters readable without JavaScript. Edit [their source](../site/content.mjs) to update both the visible answers and the [Markdown edition](https://svelo.nachoestevo.com/llms-full.txt). [Metadata](../site/metadata.mjs) defines canonical URLs, Open Graph, X cards, WebApplication, breadcrumbs and question data.
- [Robots](https://svelo.nachoestevo.com/robots.txt) links to the [sitemap](https://svelo.nachoestevo.com/sitemap.xml). [llms.txt](https://svelo.nachoestevo.com/llms.txt) links to the public reference pages. Indexing and ranking are up to each service.
- The [1200 × 630 social card](https://svelo.nachoestevo.com/assets/social/svelo.jpg) uses the studio screenshot with Andrew Svk’s photograph of Fitz Roy and the Seta mark. To change it, edit [the layout](../site/share-card.html), run `node scripts/share-card.mjs` with Playwright and Chrome, inspect the JPEG and commit the asset. The public build does not run a browser.
- A domain change requires updating the canonical origin, the alias redirect, the Vercel domain and the matching DNS record. Keep the previous host accessible long enough to export local projects.
