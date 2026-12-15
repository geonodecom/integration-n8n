# Changelog

All notable changes to the n8n community node will be documented in this file.

The format is inspired by Keep a Changelog.

## [0.5.3] - 2026-12-15

- Node metadata (codex) files now give node version 2.0, matching the nodes' current version, as n8n's review asks.

## [0.5.2] - 2026-12-14

- The node, trigger and credential icon is now the Geonode logo (white G on a dark square) instead of the Scraper API mark, so n8n shows the same logo as our other listings.

## [0.5.1] - 2026-12-09

- Trigger: Description and Verify Signature moved into **Options** (node version 2), as n8n's community package scanner asks for optional fields. Trigger nodes already in saved workflows stay on version 1 and keep their settings.

## [0.5.0] - 2026-12-09

Changes from n8n's second manual verification review. They ship as node version 2, which new nodes get; nodes already in saved workflows stay on version 1 and run unchanged.

- Get Many (Extract, Batch, Crawl, Map, Search, Webhook) and Webhook → Get Many Deliveries have **Return All** and **Limit** instead of Page and Page Size. The node pages through the API itself and returns one item per job, webhook or delivery.
- Batch → Get Status and Crawl → Get Status have **Return All** and **Limit** for the job's results instead of Page and Page Size, and return the job with all requested results in one item.
- Optional fields moved into collections: Output Formats and Render JavaScript (Extract → Run Extraction, Batch → Start, Crawl → Start), Ignore Invalid URLs (Batch → Start), Depth (Crawl → Start) and Description (Webhook → Create) are under **Options**; Delivery Status (Webhook → Get Many Deliveries) is under **Filters**.
- The example workflow uses node version 2.

## [0.4.1] - 2026-12-01

- Passes n8n's lint for community nodes (`@n8n/node-cli` ESLint config) with no warnings: the start operations are named "Start" (Batch, Crawl) and "Run" (Search) instead of repeating the resource. Operation values are unchanged, so saved workflows keep working.
- `npm run lint` now runs that config with `--max-warnings 0`, so CI and the Publish workflow fail on any n8n lint warning. The old `eslint-plugin-n8n-nodes-base` setup (ESLint 8) is removed.
- Fixes from n8n's manual verification review:
  - Trigger: when n8n checks whether the webhook still exists, only an HTTP 404 counts as "gone". Any other error (invalid key, rate limit, server or network error) now fails activation instead of silently registering a duplicate webhook and dropping the stored signing secret.
  - The API key is only ever sent to the configured API base URL. Waiting for an async Extract or Batch job now polls `/v1/<resource>/<job_id>` instead of the `status_url` returned by the API.
- Errors and retries, found by testing against the errors n8n actually throws:
  - HTTP 429 is now retried and `Retry-After` is honoured (capped at 60 seconds). Before, the status and headers were read from the wrong place, so a rate limit failed the item at once.
  - Requests that start a job or change a webhook (POST, PATCH) are no longer retried on a 5xx, so a lost response cannot start the same job twice.
  - The API's own error text is shown, including request validation errors (for example why a webhook URL was rejected), instead of n8n's generic message. With Continue On Fail, error items also carry `httpCode`.
  - Errors name the failing input item.
  - **Behaviour change:** with Wait for Completion, an Extract job that ends `failed` now stops the node (or becomes an error item with Continue On Fail) instead of being returned as a normal result. A failed Batch is still returned as a result, because URLs that completed before the failure are billed and kept.
  - When waiting for a job fails (timeout, failed job, status request errors), the error starts with the job id and Continue On Fail items carry `job_id`, so the result can still be fetched with Get Job / Get Status.
  - Batch → Start with Wait for Completion returns every result. Before, it returned only the API's first page of 10.
  - Job and webhook IDs are URL-encoded, so an ID cannot change the request path.
- Webhook → Rotate Secret warns not to use it on a webhook created by the trigger. The trigger's output no longer includes the `X-Webhook-Signature` header.
- Trigger: activation fails with a clear error when the API returns no webhook id or no signing secret, instead of showing Active while nothing fires. If deleting the webhook on deactivation fails for any reason other than 404, its id is kept so the next activation reuses it rather than leaving an orphan registration.

## [0.4.0] - 2026-12-01

- **Breaking output change:** Webhook → Delete now returns `{ "deleted": true }` instead of `{ "success": true, "id": ... }`, as n8n's UX guidelines ask. Workflows that read `success` or `id` from this output need updating.
- New operations: Crawl → Get Many, Crawl → Cancel, Map → Get Many, Map → Get Job. Map → Discover URLs keeps its value, so existing workflows are unaffected.
- Search → Engine now offers DuckDuckGo, Naver and Yahoo, matching the API. Brave is removed because the API does not accept it.
- Extract → Run no longer sends `extract_links`, and Extract → List Jobs no longer offers a URL filter; the API specification has neither.
- Search → Get Many (List Jobs) no longer offers a Query filter; the API does not accept one.
- Crawl → Get Status and Batch → Get Status: Page Size defaults to 50 and is capped at 50 (it was 100; the API rejects more than 50). Saved workflows that set 100 explicitly still get an HTTP 422 until changed.
- The "List …" operations are named "Get Many" (and Webhook "List Deliveries" "Get Many Deliveries") as n8n's UX guidelines ask. Operation values are unchanged, so saved workflows keep working.
- Search → Options → Page is limited to 9, the API maximum (DuckDuckGo allows 5). Map → Options → Include Subdomains is off by default when you add it, as in the API.
- Field placeholders start with "e.g." and every on/off field has a "Whether ..." description.
- Build: icons are copied with Node.js instead of gulp; dev dependencies updated (n8n-workflow 3, @typescript-eslint/parser 8). Nothing changes in the published package.
- Adds n8n codex files for the node and trigger (categories Development and Data & Storage, links to the Geonode n8n guide and API reference). The npm description now uses Geonode's approved listing copy.

## [0.3.2] - 2026-11-08

- The package's author email is logins@geonode.com, the address of the npm account that publishes it, instead of support@geonode.com. n8n's Creator Portal checks that we own the package through this address.
- An example workflow to import: `examples/extract-page-to-markdown.json` extracts one page as Markdown. It is not part of the npm package.

## [0.3.1] - 2026-11-06

- The icon is 1 KB instead of 638 KB and looks the same; the package is about 1.9 MB smaller. The node, trigger and credential set it for both light and dark themes.
- The README no longer says the workflow recipes are untested: the Extract recipe ran on n8n 1.85 and 2.45 with 0.3.0.

## [0.3.0] - 2026-11-01

- The node, trigger and credential are named "Geonode Scraper API" and "Geonode Scraper API Trigger" in the n8n editor. Internal node and credential names are unchanged, so existing workflows keep working.
- The node can be used as a tool by n8n's AI Agent (`usableAsTool`).
- Passes n8n's community package checks: credential icon, connection types, error wrapping and parameter defaults. A webhook that can't be deleted on deactivation is now logged as a warning.
- Needs n8n 1.85 or newer.
- The integrations page link and package homepage point to this integration's own page.

## [0.2.4] - 2026-10-28

- Releases carry an npm provenance statement linking the package to this repository.

- Removed the internal repository preparation notes and links to the old monorepo.

- Docs links point to the package's page at https://docs.geonode.com/docs/scraper-api/guides/sdks/n8n.

- README rewritten for n8n users so it can be published as the node page on docs.geonode.com: install, credentials, a first workflow, operations, the trigger, errors and retries. Developer notes moved to the end.

## [0.2.3] - 2026-10-21

- The package page links to geonode.com, the Scraper API docs and sign-up.
- README: a sign-up link near the top.

## [0.2.2] - 2026-10-19

- Every request from the node and the trigger sends `X-Geonode-Client: n8n/<version>`, so the API can tell n8n traffic apart. n8n sets its own User-Agent, which is why this is a separate header.

## [0.2.1] - 2026-09-24

- Default new Scraper API credentials to the production endpoint, `https://scraper.geonode.io`, while keeping the Base URL editable and existing saved credentials unchanged.
- Link to the official API reference and update setup instructions for production credentials, intentional staging use and the authenticated `/v1/statistics` credential test.

## [0.2.0] - 2026-09-16

First published release.

- Added the `Search` resource: run a search, get a search job, list search jobs. Supports engine, locale, page, safe search and time range.
- Added the `Batch` resource: start a batch extraction over many URLs, get status, list jobs and cancel. Supports output formats, JavaScript rendering, proxy options, custom headers and skipping invalid URLs.
- Both batch operations can poll until the job reaches a terminal state, reusing the existing polling controls.

## [0.1.0] - unreleased

Never published to npm. Kept here for history.

- `ScraperApi` node covering extract, map, crawl, webhooks and statistics.
- `ScraperApiTrigger` node for webhook deliveries.
- `ScraperApiApi` credentials, authenticating with an `X-Api-Key` header.
