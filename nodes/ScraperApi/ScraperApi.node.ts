import {
  IDataObject,
  IExecuteFunctions,
  INodeExecutionData,
  INodeType,
  INodeTypeDescription,
  JsonObject,
  NodeApiError,
  NodeConnectionTypes,
  NodeOperationError,
} from 'n8n-workflow';

import {
  headersFromCollection,
  pollUntilComplete,
  pruneEmpty,
  scraperApiRequest,
  withJobId,
} from './GenericFunctions';

import { extractFields, extractOperations } from './descriptions/ExtractDescription';
import { mapFields, mapOperations } from './descriptions/MapDescription';
import { crawlFields, crawlOperations } from './descriptions/CrawlDescription';
import { webhookFields, webhookOperations } from './descriptions/WebhookDescription';
import { statisticsFields, statisticsOperations } from './descriptions/StatisticsDescription';
import { searchFields, searchOperations } from './descriptions/SearchDescription';
import { batchFields, batchOperations } from './descriptions/BatchDescription';

type Handler = (
  this: IExecuteFunctions,
  i: number,
  operation: string,
) => Promise<JsonObject | JsonObject[]>;

export class ScraperApi implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'Geonode Scraper API',
    name: 'scraperApi',
    // One tile works on both themes.
    icon: { light: 'file:scraper-geonode.svg', dark: 'file:scraper-geonode.svg' },
    group: ['transform'],
    version: [1, 2],
    defaultVersion: 2,
    subtitle: '={{$parameter["operation"]}}: {{$parameter["resource"]}}',
    description:
      'Interact with the Geonode Scraper API (extract, search, batch, map, crawl, webhooks, statistics)',
    defaults: { name: 'Geonode Scraper API' },
    usableAsTool: true,
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    credentials: [{ name: 'scraperApiApi', required: true }],
    properties: [
      {
        displayName: 'Resource',
        name: 'resource',
        type: 'options',
        noDataExpression: true,
        options: [
          { name: 'Batch', value: 'batch' },
          { name: 'Crawl', value: 'crawl' },
          { name: 'Extract', value: 'extract' },
          { name: 'Map', value: 'map' },
          { name: 'Search', value: 'search' },
          { name: 'Statistic', value: 'statistics' },
          { name: 'Webhook', value: 'webhook' },
        ],
        default: 'extract',
      },
      ...extractOperations,
      ...extractFields,
      ...searchOperations,
      ...searchFields,
      ...batchOperations,
      ...batchFields,
      ...mapOperations,
      ...mapFields,
      ...crawlOperations,
      ...crawlFields,
      ...webhookOperations,
      ...webhookFields,
      ...statisticsOperations,
      ...statisticsFields,
    ],
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const returnData: INodeExecutionData[] = [];

    for (let i = 0; i < items.length; i++) {
      try {
        const resource = this.getNodeParameter('resource', i) as string;
        const operation = this.getNodeParameter('operation', i) as string;
        const handler = handlers[resource];
        if (!handler) {
          throw new NodeOperationError(this.getNode(), `Unknown resource: ${resource}`);
        }
        const response = await handler.call(this, i, operation);
        for (const json of Array.isArray(response) ? response : [response]) {
          returnData.push({ json, pairedItem: { item: i } });
        }
      } catch (error) {
        if (this.continueOnFail()) {
          const httpCode = (error as { httpCode?: string | null }).httpCode;
          const jobId = (error as { context?: { job_id?: string } }).context?.job_id;
          returnData.push({
            json: {
              error: (error as Error).message,
              ...(httpCode ? { httpCode } : {}),
              ...(jobId ? { job_id: jobId } : {}),
            },
            pairedItem: { item: i },
          });
          continue;
        }
        const wrapped =
          error instanceof NodeApiError
            ? new NodeApiError(this.getNode(), error as unknown as JsonObject)
            : new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
        // Both constructors return an error of their own class unchanged, without the item index.
        wrapped.context.itemIndex = i;
        throw wrapped;
      }
    }

    return [returnData];
  }
}

// ---------- helpers ----------

const isV2 = (ctx: IExecuteFunctions) => ctx.getNode().typeVersion >= 2;

/** An optional field: top of the form in node version 1, inside `collection` in version 2. */
function opt<T>(
  ctx: IExecuteFunctions,
  i: number,
  name: string,
  fallback: T,
  collection: 'options' | 'filters' = 'options',
): T {
  if (!isV2(ctx)) return ctx.getNodeParameter(name, i, fallback) as T;
  const values = ctx.getNodeParameter(collection, i, {}) as IDataObject;
  return (values[name] as T | undefined) ?? fallback;
}

/** How many rows to return in version 2: everything, or the user's Limit. */
function rowLimit(ctx: IExecuteFunctions, i: number): number {
  return ctx.getNodeParameter('returnAll', i, false)
    ? Infinity
    : (ctx.getNodeParameter('limit', i, 50) as number);
}

const LIST_PAGE_SIZE = 100; // the API's maximum for job, webhook and delivery lists

/**
 * A list operation. Version 1 returns the one page the user asked for, as the API sent it.
 * Version 2 pages through the API itself and returns one item per row, up to Return All / Limit.
 */
async function listRows(
  this: IExecuteFunctions,
  i: number,
  url: string,
  rowsKey: 'jobs' | 'items',
  qs: IDataObject = {},
): Promise<JsonObject | JsonObject[]> {
  if (!isV2(this)) {
    const page = this.getNodeParameter('page', i, 1) as number;
    const pageSize = this.getNodeParameter('page_size', i, LIST_PAGE_SIZE) as number;
    return scraperApiRequest.call(this, {
      method: 'GET',
      url,
      qs: pruneEmpty({ ...qs, page, page_size: pageSize }),
    });
  }
  const limit = rowLimit(this, i);
  const pageSize = Math.min(LIST_PAGE_SIZE, limit);
  const rows: JsonObject[] = [];
  for (let page = 1; rows.length < limit; page++) {
    const body = await scraperApiRequest.call(this, {
      method: 'GET',
      url,
      qs: pruneEmpty({ ...qs, page, page_size: pageSize }),
    });
    const pageRows = (body[rowsKey] as JsonObject[] | undefined) ?? [];
    rows.push(...pageRows);
    // A short page is the last one; page_count is only a stop hint when the API did not cap it.
    const pageCount = Number(body.page_count ?? 0);
    if (pageRows.length < pageSize || (pageCount > 0 && !body.is_capped && page >= pageCount)) break;
  }
  return rows.slice(0, limit);
}

interface PollDefaults {
  intervalMs: number;
  timeoutMs: number;
}

function jobIdFrom(this: IExecuteFunctions, response: JsonObject): string {
  const jobId = (response as { job_id?: string }).job_id;
  if (!jobId) {
    throw new NodeOperationError(this.getNode(), 'The API accepted the job but returned no job_id to poll');
  }
  return jobId;
}

async function pollIfRequested(
  this: IExecuteFunctions,
  i: number,
  jobId: string,
  jobUrl: string,
  defaults: PollDefaults,
): Promise<JsonObject> {
  const intervalMs = this.getNodeParameter('pollIntervalMs', i, defaults.intervalMs) as number;
  const timeoutMs = this.getNodeParameter('pollTimeoutMs', i, defaults.timeoutMs) as number;
  return pollUntilComplete.call(this, { jobId, jobUrl, intervalMs, timeoutMs });
}

const RESULTS_PAGE_SIZE = 50; // the API's maximum for batch and crawl results

/**
 * Adds the result pages after `firstPage` (fetched with `pageSize`) until a short page or
 * `limit` results; the status call returns one page only.
 */
async function withAllResults(
  this: IExecuteFunctions,
  jobId: string,
  jobUrl: string,
  firstPage: JsonObject,
  pageSize: number,
  limit = Infinity,
): Promise<JsonObject> {
  const results = [...((firstPage.results as JsonObject[] | undefined) ?? [])];
  try {
    for (let page = 2, last = results.length; last === pageSize && results.length < limit; page++) {
      const next = await scraperApiRequest.call(this, {
        method: 'GET',
        url: jobUrl,
        qs: { page, page_size: pageSize },
      });
      const rows = (next.results as JsonObject[] | undefined) ?? [];
      results.push(...rows);
      last = rows.length;
    }
  } catch (error) {
    throw withJobId(this.getNode(), error, jobId);
  }
  return { ...firstPage, results: results.slice(0, limit) };
}

/**
 * Batch and Crawl Get Status. Version 1 returns the result page the user asked for; version 2
 * pages through the results up to Return All / Limit.
 */
async function jobStatus(
  this: IExecuteFunctions,
  i: number,
  resource: 'batch' | 'crawl',
  poll: PollDefaults,
): Promise<JsonObject> {
  const jobId = this.getNodeParameter('jobId', i) as string;
  const jobUrl = `/v1/${resource}/${encodeURIComponent(jobId)}`;
  const wait = this.getNodeParameter('waitForCompletion', i, false) as boolean;
  const v2 = isV2(this);
  const limit = v2 ? rowLimit(this, i) : Infinity;
  const page = v2 ? 1 : (this.getNodeParameter('page', i, 1) as number);
  const pageSize = v2
    ? Math.min(RESULTS_PAGE_SIZE, limit)
    : (this.getNodeParameter('page_size', i, RESULTS_PAGE_SIZE) as number);

  const firstPage = wait
    ? await pollIfRequested.call(this, i, jobId, `${jobUrl}?page=${page}&page_size=${pageSize}`, poll)
    : await scraperApiRequest.call(this, { method: 'GET', url: jobUrl, qs: { page, page_size: pageSize } });
  return v2 ? withAllResults.call(this, jobId, jobUrl, firstPage, pageSize, limit) : firstPage;
}

// ---------- handlers ----------

const extractOps: Record<string, Handler> = {
  async run(this: IExecuteFunctions, i: number): Promise<JsonObject> {
    const headersRaw = this.getNodeParameter('headers', i, {}) as {
      header?: Array<{ name: string; value: string }>;
    };

    const body = pruneEmpty({
      url: this.getNodeParameter('url', i) as string,
      formats: opt(this, i, 'formats', ['html']),
      render_js: opt(this, i, 'render_js', false),
      processing_mode: this.getNodeParameter('processing_mode', i, 'sync') as string,
      proxy: this.getNodeParameter('proxy', i, {}) as IDataObject,
      headers: headersFromCollection(headersRaw),
    });

    const response = await scraperApiRequest.call(this, {
      method: 'POST',
      url: '/v1/extract',
      body,
    });

    const isAsync = body.processing_mode === 'async';
    const waitForCompletion = isAsync && (this.getNodeParameter('waitForCompletion', i, true) as boolean);
    if (!waitForCompletion) return response;

    // Built from job_id, not the returned status_url, so the API key only goes to the API host.
    const jobId = jobIdFrom.call(this, response);
    const job = await pollIfRequested.call(this, i, jobId, `/v1/extract/${encodeURIComponent(jobId)}`, {
      intervalMs: 2000,
      timeoutMs: 300000,
    });
    if (String(job.status).toLowerCase() === 'failed') {
      // An extract job has one result, so `failed` means nothing to return; the user sees why.
      const reason = (job as { error?: unknown; message?: unknown }).error ?? job.message;
      const text = typeof reason === 'string' ? reason : reason ? JSON.stringify(reason) : 'no reason given';
      throw withJobId(this.getNode(), new Error(`The job failed: ${text}`), jobId);
    }
    return job;
  },

  async getJob(this: IExecuteFunctions, i: number): Promise<JsonObject> {
    const jobId = encodeURIComponent(this.getNodeParameter('jobId', i) as string);
    return scraperApiRequest.call(this, { method: 'GET', url: `/v1/extract/${jobId}` });
  },

  async listJobs(this: IExecuteFunctions, i: number): Promise<JsonObject | JsonObject[]> {
    const filters = this.getNodeParameter('filters', i, {}) as IDataObject;
    return listRows.call(this, i, '/v1/extract/jobs', 'jobs', filters);
  },
};

const searchOps: Record<string, Handler> = {
  async run(this: IExecuteFunctions, i: number): Promise<JsonObject> {
    const options = this.getNodeParameter('options', i, {}) as IDataObject;

    // Options the user never added are absent rather than null, so the API
    // applies its own defaults for engine, locale, safe and time_range.
    const body = pruneEmpty({
      query: this.getNodeParameter('query', i) as string,
      ...options,
    });

    return scraperApiRequest.call(this, { method: 'POST', url: '/v1/search', body });
  },

  async getJob(this: IExecuteFunctions, i: number): Promise<JsonObject> {
    const jobId = encodeURIComponent(this.getNodeParameter('jobId', i) as string);
    return scraperApiRequest.call(this, { method: 'GET', url: `/v1/search/${jobId}` });
  },

  async listJobs(this: IExecuteFunctions, i: number): Promise<JsonObject | JsonObject[]> {
    const filters = this.getNodeParameter('filters', i, {}) as IDataObject;
    return listRows.call(this, i, '/v1/search/jobs', 'jobs', filters);
  },
};

const batchOps: Record<string, Handler> = {
  async start(this: IExecuteFunctions, i: number): Promise<JsonObject> {
    const headersRaw = this.getNodeParameter('headers', i, {}) as {
      header?: Array<{ name: string; value: string }>;
    };

    const body = pruneEmpty({
      urls: this.getNodeParameter('urls', i) as string[],
      formats: opt(this, i, 'formats', ['markdown']),
      render_js: opt(this, i, 'render_js', false),
      ignore_invalid_urls: opt(this, i, 'ignore_invalid_urls', true),
      proxy: this.getNodeParameter('proxy', i, {}) as IDataObject,
      headers: headersFromCollection(headersRaw),
    });

    const response = await scraperApiRequest.call(this, {
      method: 'POST',
      url: '/v1/batch',
      body,
    });

    const waitForCompletion = this.getNodeParameter('waitForCompletion', i, false) as boolean;
    if (!waitForCompletion) return response;

    // Built from job_id, not the returned status_url, so the API key only goes to the API host.
    // A failed batch is returned as is: URLs that completed before the failure are billed and kept.
    const jobId = jobIdFrom.call(this, response);
    const firstPage = await pollIfRequested.call(
      this,
      i,
      jobId,
      `/v1/batch/${encodeURIComponent(jobId)}?page=1&page_size=${RESULTS_PAGE_SIZE}`,
      { intervalMs: 5000, timeoutMs: 900000 },
    );
    const jobUrl = `/v1/batch/${encodeURIComponent(jobId)}`;
    return withAllResults.call(this, jobId, jobUrl, firstPage, RESULTS_PAGE_SIZE);
  },

  async getStatus(this: IExecuteFunctions, i: number): Promise<JsonObject> {
    return jobStatus.call(this, i, 'batch', { intervalMs: 5000, timeoutMs: 900000 });
  },

  async listJobs(this: IExecuteFunctions, i: number): Promise<JsonObject | JsonObject[]> {
    const filters = this.getNodeParameter('filters', i, {}) as IDataObject;
    return listRows.call(this, i, '/v1/batch/jobs', 'jobs', filters);
  },

  async cancel(this: IExecuteFunctions, i: number): Promise<JsonObject> {
    const jobId = encodeURIComponent(this.getNodeParameter('jobId', i) as string);
    return scraperApiRequest.call(this, { method: 'DELETE', url: `/v1/batch/${jobId}` });
  },
};

const crawlOps: Record<string, Handler> = {
  async start(this: IExecuteFunctions, i: number): Promise<JsonObject> {
    const body = pruneEmpty({
      url: this.getNodeParameter('url', i) as string,
      depth: opt(this, i, 'depth', 2),
      limit: this.getNodeParameter('limit', i, 50) as number,
      formats: opt(this, i, 'formats', ['markdown']),
      render_js: opt(this, i, 'render_js', false),
      same_domain_only: this.getNodeParameter('same_domain_only', i, true) as boolean,
      include_subdomains: this.getNodeParameter('include_subdomains', i, false) as boolean,
      proxy: this.getNodeParameter('proxy', i, {}) as IDataObject,
    });
    return scraperApiRequest.call(this, { method: 'POST', url: '/v1/crawl', body });
  },

  async getStatus(this: IExecuteFunctions, i: number): Promise<JsonObject> {
    return jobStatus.call(this, i, 'crawl', { intervalMs: 5000, timeoutMs: 600000 });
  },

  async listJobs(this: IExecuteFunctions, i: number): Promise<JsonObject | JsonObject[]> {
    const filters = this.getNodeParameter('filters', i, {}) as IDataObject;
    return listRows.call(this, i, '/v1/crawl/jobs', 'jobs', filters);
  },

  async cancel(this: IExecuteFunctions, i: number): Promise<JsonObject> {
    const jobId = encodeURIComponent(this.getNodeParameter('jobId', i) as string);
    return scraperApiRequest.call(this, { method: 'DELETE', url: `/v1/crawl/${jobId}` });
  },
};

const mapOps: Record<string, Handler> = {
  async discover(this: IExecuteFunctions, i: number): Promise<JsonObject> {
    const url = this.getNodeParameter('url', i) as string;
    const options = this.getNodeParameter('options', i, {}) as IDataObject;
    return scraperApiRequest.call(this, {
      method: 'POST',
      url: '/v1/map',
      body: pruneEmpty({ url, ...options }),
    });
  },

  async getJob(this: IExecuteFunctions, i: number): Promise<JsonObject> {
    const jobId = encodeURIComponent(this.getNodeParameter('jobId', i) as string);
    return scraperApiRequest.call(this, { method: 'GET', url: `/v1/map/${jobId}` });
  },

  async listJobs(this: IExecuteFunctions, i: number): Promise<JsonObject | JsonObject[]> {
    const filters = this.getNodeParameter('filters', i, {}) as IDataObject;
    return listRows.call(this, i, '/v1/map/jobs', 'jobs', filters);
  },
};

const webhookOps: Record<string, Handler> = {
  async create(this: IExecuteFunctions, i: number): Promise<JsonObject> {
    const body = pruneEmpty({
      url: this.getNodeParameter('url', i) as string,
      event_type: this.getNodeParameter('event_type', i) as string,
      description: opt(this, i, 'description', ''),
    });
    return scraperApiRequest.call(this, { method: 'POST', url: '/v1/webhooks', body });
  },

  async list(this: IExecuteFunctions, i: number): Promise<JsonObject | JsonObject[]> {
    return listRows.call(this, i, '/v1/webhooks', 'items');
  },

  async get(this: IExecuteFunctions, i: number): Promise<JsonObject> {
    const id = encodeURIComponent(this.getNodeParameter('webhookId', i) as string);
    return scraperApiRequest.call(this, { method: 'GET', url: `/v1/webhooks/${id}` });
  },

  async update(this: IExecuteFunctions, i: number): Promise<JsonObject> {
    const id = encodeURIComponent(this.getNodeParameter('webhookId', i) as string);
    const body = pruneEmpty(this.getNodeParameter('updateFields', i, {}) as IDataObject);
    return scraperApiRequest.call(this, { method: 'PATCH', url: `/v1/webhooks/${id}`, body });
  },

  async delete(this: IExecuteFunctions, i: number): Promise<JsonObject> {
    const id = encodeURIComponent(this.getNodeParameter('webhookId', i) as string);
    await scraperApiRequest.call(this, { method: 'DELETE', url: `/v1/webhooks/${id}` });
    return { deleted: true };
  },

  async rotateSecret(this: IExecuteFunctions, i: number): Promise<JsonObject> {
    const id = encodeURIComponent(this.getNodeParameter('webhookId', i) as string);
    return scraperApiRequest.call(this, {
      method: 'POST',
      url: `/v1/webhooks/${id}/rotate-secret`,
    });
  },

  async listDeliveries(this: IExecuteFunctions, i: number): Promise<JsonObject | JsonObject[]> {
    const id = encodeURIComponent(this.getNodeParameter('webhookId', i) as string);
    const status = opt(this, i, 'deliveryStatus', '', 'filters');
    return listRows.call(this, i, `/v1/webhooks/${id}/deliveries`, 'items', { status });
  },
};

function dispatch(ops: Record<string, Handler>, resource: string): Handler {
  return async function (this: IExecuteFunctions, i: number, operation: string) {
    const op = ops[operation];
    if (!op) {
      throw new NodeOperationError(this.getNode(), `Unknown ${resource} operation: ${operation}`);
    }
    return op.call(this, i, operation);
  };
}

const handlers: Record<string, Handler> = {
  extract: dispatch(extractOps, 'extract'),
  search: dispatch(searchOps, 'search'),
  batch: dispatch(batchOps, 'batch'),
  crawl: dispatch(crawlOps, 'crawl'),
  map: dispatch(mapOps, 'map'),
  webhook: dispatch(webhookOps, 'webhook'),

  async statistics(this: IExecuteFunctions, i: number): Promise<JsonObject> {
    const filters = this.getNodeParameter('filters', i, {}) as IDataObject;
    return scraperApiRequest.call(this, {
      method: 'GET',
      url: '/v1/statistics',
      qs: pruneEmpty(filters),
    });
  },
};
