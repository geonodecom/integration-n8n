import {
  IDataObject,
  IExecuteFunctions,
  IHookFunctions,
  IHttpRequestMethods,
  IHttpRequestOptions,
  INode,
  ILoadOptionsFunctions,
  IWebhookFunctions,
  JsonObject,
  NodeApiError,
  NodeOperationError,
  sleep,
} from 'n8n-workflow';

import { version } from '../../package.json';

// n8n owns the User-Agent, so the node names itself in this header instead (scraper-api#674).
export const CLIENT_HEADERS = { 'X-Geonode-Client': `n8n/${version}` };

export type ScraperApiContext =
  | IExecuteFunctions
  | IHookFunctions
  | IWebhookFunctions
  | ILoadOptionsFunctions;

export interface ScraperApiRequestOptions {
  method: IHttpRequestMethods;
  url: string;
  body?: IDataObject;
  qs?: IDataObject;
}

const MAX_RETRY_ATTEMPTS = 5;
const DEFAULT_BACKOFF_MS = 1000;
// A large Retry-After must not hold the execution for minutes or hours.
const MAX_RETRY_WAIT_MS = 60_000;
const TERMINAL_STATUSES = ['completed', 'failed', 'cancelled'];

function parseRetryAfter(value: unknown): number | null {
  if (value == null) return null;
  const raw = Array.isArray(value) ? value[0] : value;
  const seconds = Number(raw);
  if (!Number.isNaN(seconds) && seconds >= 0) return Math.ceil(seconds * 1000);
  const dateMs = Date.parse(String(raw));
  if (Number.isNaN(dateMs)) return null;
  return Math.max(0, dateMs - Date.now());
}

export async function scraperApiRequest(
  this: ScraperApiContext,
  options: ScraperApiRequestOptions,
): Promise<JsonObject> {
  const credentials = await this.getCredentials('scraperApiApi');
  const baseUrl = String(credentials.baseUrl).replace(/\/+$/, '');
  // Paths only: the API key must never reach a host other than the configured API (n8n review).
  if (!options.url.startsWith('/')) {
    throw new NodeOperationError(
      this.getNode(),
      `Refusing to send the API key to a non-API URL: ${options.url}`,
    );
  }

  const requestOptions: IHttpRequestOptions = {
    method: options.method,
    url: `${baseUrl}${options.url}`,
    body: options.body,
    qs: options.qs,
    headers: { ...CLIENT_HEADERS },
    json: true,
    returnFullResponse: true,
  };

  for (let attempt = 1; ; attempt++) {
    try {
      const response = (await this.helpers.httpRequestWithAuthentication.call(
        this,
        'scraperApiApi',
        requestOptions,
      )) as { body: JsonObject };
      return response.body;
    } catch (error) {
      // n8n's request helper throws a NodeApiError: the status is the string `httpCode` and the
      // HTTP response (headers, body) is on `cause`, not on the error itself.
      const err = error as {
        httpCode?: string | number | null;
        statusCode?: number;
        cause?: { response?: HttpErrorResponse };
        response?: HttpErrorResponse;
      };
      const status = Number(err.httpCode ?? err.statusCode);
      const res = err.cause?.response ?? err.response;
      // A 5xx on POST/PATCH may come after the API already created the job and charged for it,
      // so only 429 (rejected before any work) is retried for those.
      const isIdempotent = options.method !== 'POST' && options.method !== 'PATCH';
      const isRetryable =
        status === 429 ||
        (isIdempotent && status >= 500 && status < 600);

      if (isRetryable && attempt < MAX_RETRY_ATTEMPTS) {
        const retryAfterMs = Math.min(
          parseRetryAfter(res?.headers?.['retry-after']) ??
            DEFAULT_BACKOFF_MS * 2 ** (attempt - 1),
          MAX_RETRY_WAIT_MS,
        );
        await sleep(retryAfterMs);
        continue;
      }

      const apiError = new NodeApiError(this.getNode(), error as JsonObject);
      // n8n only reads `message` from the body; FastAPI validation errors use `detail`.
      const apiMessage = apiErrorMessage(res?.data);
      if (apiMessage) apiError.message = apiMessage;
      throw apiError;
    }
  }
}

interface HttpErrorResponse {
  headers?: Record<string, unknown>;
  data?: unknown;
}

function apiErrorMessage(data: unknown): string | undefined {
  if (!isPlainObject(data)) return undefined;
  if (typeof data.message === 'string') return data.message;
  const detail = data.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && isPlainObject(detail[0])) {
    const { msg, loc } = detail[0] as { msg?: unknown; loc?: unknown };
    if (typeof msg !== 'string') return undefined;
    return Array.isArray(loc) ? `${loc.join('.')}: ${msg}` : msg;
  }
  return undefined;
}

export interface PollOptions {
  jobId: string;
  jobUrl: string;
  intervalMs?: number;
  timeoutMs?: number;
  terminalStatuses?: string[];
}

export async function pollUntilComplete(
  this: ScraperApiContext,
  opts: PollOptions,
): Promise<JsonObject> {
  const interval = opts.intervalMs ?? 2000;
  const timeout = opts.timeoutMs ?? 5 * 60 * 1000;
  const terminal = (opts.terminalStatuses ?? TERMINAL_STATUSES).map((s) => s.toLowerCase());
  const deadline = Date.now() + timeout;

  try {
    while (true) {
      const body = await scraperApiRequest.call(this, { method: 'GET', url: opts.jobUrl });
      const status = String((body as { status?: string } | undefined)?.status ?? '').toLowerCase();
      if (terminal.includes(status)) return body;
      if (Date.now() > deadline) {
        throw new NodeOperationError(
          this.getNode(),
          `Polling timed out after ${timeout}ms (last status: ${status || 'unknown'})`,
        );
      }
      await sleep(interval);
    }
  } catch (error) {
    // The job keeps running and is billed: the user needs its id to fetch the result later.
    throw withJobId(this.getNode(), error, opts.jobId);
  }
}

/** Prefixes the error with the job id and stores it in `context.job_id`. */
export function withJobId(
  node: INode,
  error: unknown,
  jobId: string,
): NodeApiError | NodeOperationError {
  const wrapped =
    error instanceof NodeApiError
      ? error
      : new NodeOperationError(node, error as Error);
  if (wrapped.context.job_id === undefined) {
    wrapped.message = `Job ${jobId}: ${wrapped.message}`;
    wrapped.context.job_id = jobId;
  }
  return wrapped;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Recursively drops undefined, null, empty strings, empty arrays, and empty objects.
 * Lets call sites build request bodies declaratively without manual nesting.
 */
export function pruneEmpty<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    if (typeof v === 'string' && v.length === 0) continue;
    if (Array.isArray(v)) {
      if (v.length === 0) continue;
      out[k] = v;
      continue;
    }
    if (isPlainObject(v)) {
      const pruned = pruneEmpty(v);
      if (Object.keys(pruned).length === 0) continue;
      out[k] = pruned;
      continue;
    }
    out[k] = v;
  }
  return out as T;
}

export function headersFromCollection(
  raw: { header?: Array<{ name: string; value: string }> } | undefined,
): Record<string, string> | undefined {
  if (!raw?.header?.length) return undefined;
  const out: Record<string, string> = {};
  for (const h of raw.header) {
    if (h.name) out[h.name] = h.value ?? '';
  }
  return Object.keys(out).length === 0 ? undefined : out;
}
