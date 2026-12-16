![Geonode for n8n: Web Scraping & Workflow Automation](assets/banner.svg)

# Geonode for n8n: Web Scraping & Workflow Automation

Geonode node for n8n. Extract pages as Markdown or HTML, crawl sites, discover URLs, search the web and run batches. A trigger node starts your workflow when an extraction or crawl finishes.

**[Try Geonode for free](https://app.geonode.com/sign-up)**

## Installation

Follow n8n's [community node installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) and search for **Geonode Scraper API**, or install the package `n8n-nodes-scraperapi`. Step-by-step setup: [n8n guide on docs.geonode.com](https://docs.geonode.com/docs/scraper-api/guides/sdks/n8n).

## Credentials

Create an API key under **API Keys** in the [Geonode dashboard](https://app.geonode.com/). In n8n, add a **Geonode Scraper API** credential, paste the key and keep the base URL `https://scraper.geonode.io`.

## Operations

| Resource | What it does |
| --- | --- |
| Extract | Turn a page into Markdown or HTML, with optional JavaScript rendering |
| Batch | Extract many URLs in one background job |
| Crawl | Collect pages from a seed URL with depth and page limits |
| Map | Discover a site's URLs before choosing pages |
| Search | Run web searches with engine and locale controls |
| Statistic | Read your account's API usage |
| Webhook | Manage webhook subscriptions |

**Geonode Scraper API Trigger** starts a workflow when an extraction or crawl finishes.

## Usage

Import [examples/extract-page-to-markdown.json](examples/extract-page-to-markdown.json) with **Workflows → Import from File**, select your credential and execute the workflow. Long jobs, triggers, errors and retries: [n8n guide on docs.geonode.com](https://docs.geonode.com/docs/scraper-api/guides/sdks/n8n).

## Resources

[n8n guide](https://docs.geonode.com/docs/scraper-api/guides/sdks/n8n) · [Geonode API docs](https://docs.geonode.com/docs/scraper-api) · [Integrations page](https://geonode.com/integrations/integration-n8n) · [npm package](https://www.npmjs.com/package/n8n-nodes-scraperapi)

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
