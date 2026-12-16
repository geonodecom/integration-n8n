![Geonode for n8n: Web Scraping & Workflow Automation](assets/banner.svg)

# Geonode for n8n: Web Scraping & Workflow Automation

Geonode node for n8n. Extract pages as Markdown or HTML, crawl sites, discover URLs, search the web and run batches. A trigger node starts your workflow when an extraction or crawl finishes.

**[Try Geonode for free](https://app.geonode.com/sign-up)**

## Install and use

Installation, credentials, your first workflow and every operation: **[n8n guide on docs.geonode.com](https://docs.geonode.com/docs/scraper-api/guides/sdks/n8n)**.

To try it quickly, import [examples/extract-page-to-markdown.json](examples/extract-page-to-markdown.json) with **Workflows → Import from File** and select your Geonode credential.

[Integrations page](https://geonode.com/integrations/integration-n8n) · [Geonode API docs](https://docs.geonode.com/docs/scraper-api) · [npm package](https://www.npmjs.com/package/n8n-nodes-scraperapi)

## Develop locally

Use Node.js 20.15 or newer and npm. Run from this repository root:

```sh
npm ci
npm run build
npm test
npm run lint
```

To open a local n8n editor with the built nodes mounted:

```sh
docker compose -f docker-compose.n8n.yml up -d
```

Open `http://localhost:5678`. Rebuild after editing TypeScript, then restart the n8n container. This Compose setup is for local development; webhook triggers require a URL the API can reach.

## Source and releases

Package names, node identifiers and credential types are kept stable. Maintainers publish releases to npm with the `Publish` workflow in GitHub Actions.

[Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Contact Geonode](https://geonode.com/contact)

MIT licensed. See [LICENSE](LICENSE).

**[Try Geonode for free](https://app.geonode.com/sign-up)**
