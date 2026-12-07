'use strict';

// Runs against the build output: `npm run build` first.
// What the node does when the API or the network misbehaves.
const { test } = require('node:test');
const assert = require('node:assert');
const { createHmac } = require('crypto');

const { scraperApiRequest, pollUntilComplete } = require('../dist/nodes/ScraperApi/GenericFunctions');
const { ScraperApi } = require('../dist/nodes/ScraperApi/ScraperApi.node');
const { ScraperApiTrigger } = require('../dist/nodes/ScraperApiTrigger/ScraperApiTrigger.node');

function httpError(statusCode, headers = {}) {
  const e = new Error(`HTTP ${statusCode}`);
  e.statusCode = statusCode;
  e.response = { headers };
  return e;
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
  for (const err of [httpError(401), httpError(404), httpError(422), new Error('ECONNRESET')]) {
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
    pollUntilComplete.call(c, { jobUrl: '/v1/extract/j', intervalMs: 10, timeoutMs: 50 }),
    /timed out/,
  );
});

test('polling returns a failed job instead of hanging', async () => {
  const c = ctx([{ status: 'processing' }, { status: 'failed', error: 'x' }]);
  const body = await pollUntilComplete.call(c, { jobUrl: '/v1/extract/j', intervalMs: 1, timeoutMs: 1000 });
  assert.strictEqual(body.status, 'failed');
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
  assert.ok(out[0].json.error);
  assert.deepStrictEqual(out[0].pairedItem, { item: 0 });
  assert.deepStrictEqual(out[1].json, { ok: 1 });
});

test('without Continue On Fail the API error reaches the user as NodeApiError', async () => {
  await assert.rejects(new ScraperApi().execute.call(execCtx([httpError(401)], false)), (e) => {
    assert.strictEqual(e.constructor.name, 'NodeApiError');
    return true;
  });
});

function hookCtx(secret, headers, rawBody, verify = true) {
  return {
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
    getNodeParameter: (_n, d) => d ?? 'job.completed',
  });
}

test('trigger create: no id in the response fails activation and stores nothing', async () => {
  const data = {};
  assert.strictEqual(await hooks.create.call(lifecycleCtx([{}], data)), false);
  assert.deepStrictEqual(data, {});
});

test('trigger create: a 5xx is not retried, so no duplicate webhook is registered', async () => {
  const c = lifecycleCtx([httpError(500, { 'retry-after': '0' }), { id: 'w2' }], {});
  await assert.rejects(hooks.create.call(c));
  assert.strictEqual(c.calls.length, 1);
});

test('trigger delete: API error still deactivates and clears local state', async () => {
  const data = { webhookId: 'w1', secret: 's' };
  assert.strictEqual(await hooks.delete.call(lifecycleCtx([httpError(500, { 'retry-after': '0' })], data)), true);
  assert.deepStrictEqual(data, {});
});
