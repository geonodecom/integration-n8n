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

### Lists and job results

**Get Many**, **Get Many Deliveries** and the **Get Status** operations of Batch and Crawl page through the API for you. Turn on **Return All** for every row, or set **Limit**. Get Many returns one item per job, webhook or delivery; Get Status returns one item with the job and its `results`.

Optional settings such as **Output Formats**, **Render JavaScript** and **Depth** are under **Options**, and the delivery status filter under **Filters**. Nodes added before version 0.5.0 keep their old form, with these fields at the top and **Page** and **Page Size** on lists, so saved workflows run unchanged.

### Example: a URL to a spreadsheet row

1. Supply a URL from a trigger or an Edit Fields node, then add Geonode Scraper API → Extract → Run Extraction.
2. Select your Geonode Scraper API credential, map the incoming URL, choose Markdown and keep synchronous processing for the first test.
3. Execute the step and inspect `data.markdown`, `metadata.url` and `tokens_charged` in the returned item's JSON.
4. Connect a separate Google Sheets node and map those fields into Content, Source URL and Usage columns using n8n's expression editor.
5. Test the destination write before activating the workflow. Add a separate AI node if you want a summary rather than the raw Markdown.

The Sheets or AI node needs its own connection; this example does not set up those services.

### Output and completion triggers

Each successful input item produces an output item whose JSON contains the API response. A queued extraction returns job information, while completed extraction returns content. Do not map a job ID as if it were Markdown.

Geonode Scraper API Trigger supports extraction and crawl completion. Activation registers a webhook and deactivation removes it. Keep signature verification enabled and use a callback URL reachable by the API.

If Continue On Fail is enabled, a failed item can contain an error string. Route those items separately instead of sending them to your normal content destination.

### Common questions

No trigger events? Check workflow activation, the reachable webhook URL and signature verification. A successful credential test alone does not prove that callbacks arrive.

Need parsed product fields or change alerts? Add your own parsing, storage and comparison nodes after extraction. The content response does not promise those outputs automatically.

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
