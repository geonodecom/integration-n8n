'use strict';

// Runs against the build output: `npm run build` first.
// What the node does when the API or the network misbehaves.
const { test } = require('node:test');
const assert = require('node:assert');
const { createHmac } = require('crypto');

const { scraperApiRequest, pollUntilComplete } = require('../dist/nodes/ScraperApi/GenericFunctions');
const { ScraperApi } = require('../dist/nodes/ScraperApi/ScraperApi.node');
const { ScraperApiTrigger } = require('../dist/nodes/ScraperApiTrigger/ScraperApiTrigger.node');

const { NodeApiError } = require('n8n-workflow');
const { AxiosError } = require('axios');

// The exact shape n8n's httpRequestWithAuthentication throws: a NodeApiError wrapping an
// AxiosError, with a string httpCode and the response on `cause`. A hand-made
// {statusCode, response} object passed the tests while 429 was never retried in real n8n.
function httpError(status, headers = {}, data = { message: `API said ${status}` }) {
  const axiosError = new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_REQUEST', {}, {}, {
    status, statusText: '', headers, data, config: {},
  });
  return new NodeApiError({ name: 'Scraper', type: 't', typeVersion: 1 }, axiosError);
}
function networkError() {
  return new NodeApiError({ name: 'Scraper', type: 't', typeVersion: 1 }, new AxiosError('socket hang up', 'ECONNRESET'));
}

// replies: list of functions or values, one per HTTP call; errors are thrown.
function ctx(replies, extra = {}) {
  const calls = [];
  const c = {
    calls,
    getCredentials: async () => ({ baseUrl: 'https://api.example.com', apiKey: 'k' }),
    getNode: () => ({ name: 'Scraper', type: 't', typeVersion: 1 }),
    logger: { warn() {} },
    helpers: {
      httpRequestWithAuthentication: async (_type, options) => {
        calls.push(options);
        const r = replies[Math.min(calls.length - 1, replies.length - 1)];
        if (r instanceof Error) throw r;
        return { body: r };
      },
      returnJsonArray: (a) => a.map((json) => ({ json })),
    },
    ...extra,
  };
  return c;
}

test('POST is not retried on 5xx: the job may already exist and be charged', async () => {
  const c = ctx([httpError(502, { 'retry-after': '0' }), { job_id: 'j' }]);
  await assert.rejects(scraperApiRequest.call(c, { method: 'POST', url: '/v1/extract', body: {} }));
  assert.strictEqual(c.calls.length, 1);
});

test('POST is retried on 429: the API did no work', async () => {
  const c = ctx([httpError(429, { 'retry-after': '0' }), { job_id: 'j' }]);
  const body = await scraperApiRequest.call(c, { method: 'POST', url: '/v1/extract', body: {} });
  assert.deepStrictEqual(body, { job_id: 'j' });
  assert.strictEqual(c.calls.length, 2);
});

test('GET is retried on 5xx, then gives up with the API error after 5 attempts', async () => {
  const c = ctx([httpError(503, { 'retry-after': '0' })]);
  await assert.rejects(scraperApiRequest.call(c, { method: 'GET', url: '/v1/statistics' }), (e) => {
    assert.strictEqual(e.constructor.name, 'NodeApiError');
    assert.strictEqual(String(e.httpCode), '503');
    return true;
  });
  assert.strictEqual(c.calls.length, 5);
});

test('4xx other than 429 and network errors are not retried', async () => {
  for (const err of [httpError(401), httpError(404), httpError(422), networkError()]) {
    const c = ctx([err]);
    await assert.rejects(scraperApiRequest.call(c, { method: 'GET', url: '/v1/statistics' }));
    assert.strictEqual(c.calls.length, 1, err.message);
  }
});

test('user-supplied IDs cannot change the request path', async () => {
  const params = { resource: 'batch', operation: 'cancel', jobId: '../webhooks/w1' };
  const c = ctx([{ ok: true }], {
    getInputData: () => [{ json: {} }],
    getNodeParameter: (name, _i, dflt) => (name in params ? params[name] : dflt),
    continueOnFail: () => false,
  });
  await new ScraperApi().execute.call(c);
  assert.strictEqual(c.calls[0].url, 'https://api.example.com/v1/batch/..%2Fwebhooks%2Fw1');
});

test('polling stops at the timeout instead of running forever', async () => {
  const c = ctx([{ status: 'processing' }]);
  await assert.rejects(
    pollUntilComplete.call(c, { jobId: 'j', jobUrl: '/v1/extract/j', intervalMs: 10, timeoutMs: 50 }),
    /timed out/,
  );
});

function runNode(params, replies, continueOnFail = false) {
  const c = ctx(replies, {
    getInputData: () => [{ json: {} }],
    getNodeParameter: (name, _i, dflt) => (name in params ? params[name] : dflt),
    continueOnFail: () => continueOnFail,
  });
  return { c, run: () => new ScraperApi().execute.call(c) };
}
const asyncExtract = {
  resource: 'extract', operation: 'run', url: 'https://a.example', processing_mode: 'async',
  pollIntervalMs: 1, pollTimeoutMs: 1000,
};

test('extract: a failed job is an error with the reason and the job id', async () => {
  const { run } = runNode(asyncExtract, [{ job_id: 'J1' }, { status: 'failed', error: 'page returned 403' }]);
  await assert.rejects(run(), (e) => {
    assert.strictEqual(e.message, 'Job J1: The job failed: page returned 403');
    assert.strictEqual(e.context.job_id, 'J1');
    return true;
  });
});

test('extract: polling timeout keeps the job id, and Continue On Fail outputs it', async () => {
  const { run } = runNode({ ...asyncExtract, pollTimeoutMs: 5 }, [{ job_id: 'J2' }, { status: 'processing' }], true);
  const [out] = await run();
  assert.match(out[0].json.error, /^Job J2: Polling timed out/);
  assert.strictEqual(out[0].json.job_id, 'J2');
});

test('extract: a status request that keeps failing keeps the job id', async () => {
  await assert.rejects(runNode(asyncExtract, [{ job_id: 'J3' }, httpError(401)]).run(), (e) => {
    assert.strictEqual(e.message, 'Job J3: API said 401');
    return true;
  });
});

const batchStart = { resource: 'batch', operation: 'start', urls: ['u'], waitForCompletion: true, pollIntervalMs: 1, pollTimeoutMs: 1000 };
const page = (n, from) => Array.from({ length: n }, (_, k) => ({ input_index: from + k }));

test('batch: Wait for Completion returns every result page, not the first 10', async () => {
  const { c, run } = runNode(batchStart, [
    { job_id: 'B1' },
    { status: 'completed', total_urls: 120, results: page(50, 0) },
    { results: page(50, 50) },
    { results: page(20, 100) },
  ]);
  const [out] = await run();
  assert.strictEqual(out[0].json.results.length, 120);
  assert.match(c.calls[1].url, /page=1&page_size=50/);
  assert.strictEqual(c.calls.length, 4);
});

test('batch: a failed batch keeps the results of URLs that completed', async () => {
  const { run } = runNode(batchStart, [{ job_id: 'B2' }, { status: 'failed', total_urls: 3, results: page(3, 0) }]);
  const [out] = await run();
  assert.strictEqual(out[0].json.status, 'failed');
  assert.strictEqual(out[0].json.results.length, 3);
});

test('trigger output does not carry the signature header', async () => {
  const r = await new ScraperApiTrigger().webhook.call(
    hookCtx('s', { 'x-webhook-signature': sign('s', '{"a":1}') }, '{"a":1}'),
  );
  assert.strictEqual(r.workflowData[0][0].json.headers['x-webhook-signature'], undefined);
});

test('polling: an empty body does not crash with a TypeError', async () => {
  const c = ctx([undefined]);
  await assert.rejects(
    pollUntilComplete.call(c, { jobId: 'j', jobUrl: '/v1/extract/j', intervalMs: 1, timeoutMs: 5 }),
    /timed out/,
  );
});

test('Retry-After from the real error is honoured', async () => {
  const c = ctx([httpError(429, { 'retry-after': '1' }), { ok: 1 }]);
  const t = Date.now();
  await scraperApiRequest.call(c, { method: 'GET', url: '/v1/statistics' });
  assert.ok(Date.now() - t >= 900, 'waited for Retry-After');
});

test('the API error text reaches the user, including FastAPI validation errors', async () => {
  const cases = [
    [{ code: 'insufficient_balance', message: 'Insufficient balance' }, 'Insufficient balance'],
    [{ detail: [{ loc: ['body', 'url'], msg: 'URL must be public' }] }, 'body.url: URL must be public'],
    [{ detail: 'Job not found' }, 'Job not found'],
  ];
  for (const [data, expected] of cases) {
    const c = ctx([httpError(422, {}, data)]);
    await assert.rejects(scraperApiRequest.call(c, { method: 'GET', url: '/v1/x' }), (e) => {
      assert.strictEqual(e.message, expected);
      assert.strictEqual(String(e.httpCode), '422');
      return true;
    });
  }
});

function execCtx(replies, continueOnFail) {
  const params = { resource: 'statistics', operation: 'get' };
  return ctx(replies, {
    getInputData: () => [{ json: {} }, { json: {} }],
    getNodeParameter: (name, _i, dflt) => (name in params ? params[name] : dflt),
    continueOnFail: () => continueOnFail,
  });
}

test('Continue On Fail: a failed item becomes an error item paired to its input', async () => {
  const [out] = await new ScraperApi().execute.call(execCtx([httpError(401), { ok: 1 }], true));
  assert.strictEqual(out.length, 2);
  assert.strictEqual(out[0].json.error, 'API said 401');
  assert.strictEqual(out[0].json.httpCode, '401');
  assert.deepStrictEqual(out[0].pairedItem, { item: 0 });
  assert.deepStrictEqual(out[1].json, { ok: 1 });
});

test('without Continue On Fail the API error names the failing item', async () => {
  await assert.rejects(new ScraperApi().execute.call(execCtx([{ ok: 1 }, httpError(401)], false)), (e) => {
    assert.strictEqual(e.constructor.name, 'NodeApiError');
    assert.strictEqual(e.context.itemIndex, 1);
    return true;
  });
});

function hookCtx(secret, headers, rawBody, verify = true) {
  return {
    getNode: () => ({ name: 'Trigger', type: 't', typeVersion: 1 }),
    getRequestObject: () => ({ body: JSON.parse(rawBody), headers, rawBody: Buffer.from(rawBody) }),
    getNodeParameter: () => verify,
    getWorkflowStaticData: () => (secret ? { secret } : {}),
    helpers: { returnJsonArray: (a) => a.map((json) => ({ json })) },
  };
}
const sign = (secret, raw) => 'sha256=' + createHmac('sha256', secret).update(raw).digest('hex');
const webhook = new ScraperApiTrigger().webhook;
const raw = '{"event":"job.completed"}';

test('webhook: valid signature starts the workflow', async () => {
  const r = await webhook.call(hookCtx('s', { 'x-webhook-signature': sign('s', raw) }, raw));
  assert.ok(r.workflowData);
});

test('webhook: wrong, malformed or missing signature is rejected with 401', async () => {
  for (const sig of [sign('other', raw), 'sha256=zz', undefined]) {
    const headers = sig ? { 'x-webhook-signature': sig } : {};
    const r = await webhook.call(hookCtx('s', headers, raw));
    assert.strictEqual(r.webhookResponse.statusCode, 401, String(sig));
    assert.ok(!r.workflowData);
  }
});

test('webhook: no stored secret fails closed', async () => {
  const r = await webhook.call(hookCtx(undefined, { 'x-webhook-signature': sign('s', raw) }, raw));
  assert.strictEqual(r.webhookResponse.statusCode, 500);
  assert.ok(!r.workflowData);
});

const hooks = new ScraperApiTrigger().webhookMethods.default;
function lifecycleCtx(replies, data) {
  return ctx(replies, {
    getWorkflowStaticData: () => data,
    getNodeWebhookUrl: () => 'https://n8n.example/webhook/x',
    getNodeParameter: (n, d) => (n === 'verifySignature' ? true : d ?? 'job.completed'),
  });
}

test('trigger create: no id or no secret fails activation and stores nothing', async () => {
  for (const reply of [{}, { id: 'w1' }]) {
    const data = {};
    await assert.rejects(hooks.create.call(lifecycleCtx([reply], data)));
    assert.deepStrictEqual(data, {});
  }
});

test('trigger create: a 5xx is not retried, so no duplicate webhook is registered', async () => {
  const c = lifecycleCtx([httpError(500, { 'retry-after': '0' }), { id: 'w2' }], {});
  await assert.rejects(hooks.create.call(c));
  assert.strictEqual(c.calls.length, 1);
});

test('trigger delete: an API error deactivates but keeps the id for the next activation', async () => {
  const data = { webhookId: 'w1', secret: 's' };
  const c = lifecycleCtx([httpError(401)], data);
  assert.strictEqual(await hooks.delete.call(c), true);
  assert.deepStrictEqual(data, { webhookId: 'w1', secret: 's' });
});

test('trigger delete: 404 or success clears the stored id', async () => {
  for (const reply of [httpError(404), {}]) {
    const data = { webhookId: 'w1', secret: 's' };
    assert.strictEqual(await hooks.delete.call(lifecycleCtx([reply], data)), true);
    assert.deepStrictEqual(data, {});
  }
});
