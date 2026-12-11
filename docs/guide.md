# Geonode Scraper API node for n8n

[Integrations page](https://geonode.com/integrations/integration-n8n) · [Geonode API docs](https://docs.geonode.com/docs/scraper-api) · [n8n setup guide](https://docs.geonode.com/docs/scraper-api/guides/sdks/n8n) · [GitHub source](https://github.com/geonodecom/integration-n8n) · [Published package](https://www.npmjs.com/package/n8n-nodes-scraperapi) · [Repository overview](../README.md)

**[Try Geonode for free](https://app.geonode.com/sign-up)**

An n8n community node for the [Geonode Scraper API](https://geonode.com/products/scraper-api). The **Geonode Scraper API** node extracts pages as Markdown or HTML, runs batches and crawls, maps a site's URLs, searches the web, manages webhooks and reads statistics. The **Geonode Scraper API Trigger** node starts a workflow when an extraction or a crawl finishes. Package: [`n8n-nodes-scraperapi` on npm](https://www.npmjs.com/package/n8n-nodes-scraperapi).

## Before you start

- An n8n instance: n8n Cloud, or self-hosted n8n version 1.85 or newer. This node is verified by n8n, so you can install it from the nodes panel.
- A Geonode API key. Sign in to the [Geonode dashboard](https://app.geonode.com/), open **API Keys**, and create a key or copy an existing one.

## Install

On n8n Cloud, open the nodes panel, search for `Geonode Scraper API` and select **Install**. On self-hosted n8n you can also install the package by name:

1. In n8n, open **Settings → Community Nodes** and select **Install**.
2. Enter `n8n-nodes-scraperapi`, confirm that you understand the risks of community nodes, and select **Install**.

The **Geonode Scraper API** and **Geonode Scraper API Trigger** nodes now appear in the node panel.

## Add your credentials

1. Open **Credentials → Add credential** and choose **Geonode Scraper API**.
2. Paste your key into **API Key**. Leave **Base URL** as `https://scraper.geonode.io`.
3. Select **Test**. n8n calls `GET /v1/statistics` with the key, so a green check means the key works.

## Your first workflow

1. Add a **Geonode Scraper API** node.
2. Set **Resource** to **Extract** and **Operation** to **Run Extraction**.
3. Enter `https://example.com` as the URL and keep **Processing Mode** on **Sync (Block Until Done)**. Under **Options**, add **Output Formats** and choose **Markdown**.
4. Select **Execute step**. The output has the page in `data.markdown` and the cost in `tokens_charged`.

## What the node can do

| Resource | Operations | What it does |
|---|---|---|
| Extract | Run Extraction, Get Job, Get Many | Extract one URL as Markdown or HTML, with JavaScript rendering, a proxy country and request headers if you need them. |
| Batch | Start, Get Status, Get Many, Cancel | One job for many URLs. |
| Crawl | Start, Get Status, Get Many, Cancel | Follow links from one URL up to a depth and a page limit. |
| Map | Discover URLs, Get Job, Get Many | Find the URLs under a site from its sitemap and links, optionally only those containing a word. |
| Search | Run, Get Job, Get Many | Search the web, with a choice of engine, locale, page, safe search and time range. |
| Statistic | Get | Usage statistics for a period. |
| Webhook | Create, Get, Get Many, Update, Delete, Rotate Secret, Get Many Deliveries | Manage webhook subscriptions and see their deliveries. |

### Long jobs

Background extractions, batches and crawls return a job ID straight away. **Wait for Completion** makes the node check the job until it is completed, failed or cancelled, and return the final result. It is on **Run Extraction** (in async mode), Batch **Start**, and the **Get Status** operations of Batch and Crawl. For a crawl, start it, then add a **Get Status** step with **Wait for Completion** on.

### Lists and job results

**Get Many**, **Get Many Deliveries** and the **Get Status** operations of Batch and Crawl page through the API for you. Turn on **Return All** for every row, or set **Limit**. Get Many returns one item per job, webhook or delivery; Get Status returns one item with the job and its `results`.

Optional settings such as **Output Formats**, **Render JavaScript** and **Depth** are under **Options**, and the delivery status filter under **Filters**. Nodes added before version 0.5.0 keep their old form, with these fields at the top and **Page** and **Page Size** on lists, so saved workflows run unchanged.

## Start a workflow when a job finishes

1. Add a **Geonode Scraper API Trigger** node to a new workflow.
2. Choose the **Event Type**: **Extract Completed** or **Crawl Completed**.
3. Keep **Verify Signature** on (under **Options**; it is on by default). Then the node rejects deliveries whose `X-Webhook-Signature` doesn't match the secret it got when it registered.
4. Save and activate the workflow.

On activation, the node registers n8n's webhook URL with the Scraper API. On deactivation, it deletes that registration. Each delivery reaches the workflow as `{headers, body}`, where `body` holds `event`, `webhook_id`, `delivery_id`, `timestamp` and `data`.

## Errors and retries

The node retries a request that gets HTTP 429, up to 5 attempts in total, with growing pauses and respecting the API's `Retry-After` header (at most 60 seconds per pause). A 5xx is retried the same way for reads and deletes, but not for requests that start a job or change a webhook, because the API may already have done the work and charged for it. With **Wait for Completion**, an Extract job that ends with status `failed` stops the node with the job's error; a failed Batch is returned with the results of the URLs that did complete. If waiting fails, the error names the job id so you can fetch the result later with Get Job or Get Status.

For operations that start jobs, prefer **On Error → Continue** over **Retry On Fail**: Retry On Fail re-runs every input item of the node, including the ones that already started a job. With Continue, only the failed items come out as error items, and each one carries `job_id` when a job was started. Other errors stop the node and show the API's message: for example 401 for a wrong key, 402 when the balance is too low, or 422 when a page could not be extracted. The [error handling guide](https://docs.geonode.com/docs/scraper-api/troubleshooting/error-handling) explains each status.

## Versions and support

- The latest version is on [npm](https://www.npmjs.com/package/n8n-nodes-scraperapi). To update, open **Settings → Community Nodes** and update the package.
- Requests send `X-Geonode-Client: n8n/<version>`, which helps support see which version you use.
- Questions or problems: [contact Geonode](https://geonode.com/contact).

## Develop the node

To work on the node itself, build it and run it in a local n8n with the compose file in this folder:

```bash
npm install
npm run build
docker compose -f docker-compose.n8n.yml up -d
```

The compose file mounts this folder into n8n's custom extensions and serves the editor at `http://localhost:5678`. After a code change, run `npm run build` and `docker compose -f docker-compose.n8n.yml restart n8n`. Other scripts: `npm run dev` (compile on change), `npm run lint`, `npm run lintfix`, `npm run format` and `npm test`.
