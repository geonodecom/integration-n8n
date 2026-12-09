'use strict';

// Node version 2 (n8n review: Return All / Limit, optional fields in collections) and
// version 1 left as it was. Runs against the build output: `npm run build` first.
const { test } = require('node:test');
const assert = require('node:assert');
const { NodeHelpers } = require('n8n-workflow');

const { ScraperApi } = require('../dist/nodes/ScraperApi/ScraperApi.node');

const description = new ScraperApi().description;

/** The parameters n8n's editor shows for this node version, resource and operation. */
function shown(typeVersion, resource, operation) {
  const node = { name: 'n', type: 'x', typeVersion, parameters: { resource, operation } };
  const values = { resource, operation };
  return Object.keys(
    NodeHelpers.getNodeParameters(description.properties, values, true, false, node, description),
  );
}

/** Runs the node; `respond(options, callIndex)` returns the API body for each request. */
function run(typeVersion, resource, operation, params, respond = () => ({ ok: true })) {
  const calls = [];
  const ctx = {
    getInputData: () => [{ json: {} }],
    getNodeParameter: (name, _i, fallback) => {
      if (name === 'resource') return resource;
      if (name === 'operation') return operation;
      return name in params ? params[name] : fallback;
    },
    getNode: () => ({ name: 'Scraper API', type: 'x', typeVersion }),
    continueOnFail: () => false,
    getCredentials: async () => ({ baseUrl: 'https://api.example.com', apiKey: 'test-key' }),
    helpers: {
      httpRequestWithAuthentication: async (_type, options) => {
        calls.push(options);
        return { body: respond(options, calls.length - 1) };
      },
    },
  };
  return new ScraperApi().execute.call(ctx).then((out) => ({ calls, items: out[0].map((x) => x.json) }));
}

/** A list endpoint holding `total` rows under `key`, served in the requested pages. */
const listOf = (total, key = 'jobs', extra = {}) => (options) => {
  const { page, page_size: size } = options.qs;
  const from = (page - 1) * size;
  const rows = Array.from({ length: Math.max(0, Math.min(size, total - from)) }, (_, k) => ({ n: from + k }));
  return { [key]: rows, page, page_size: size, ...extra };
};

// ----- form -----

const listOps = [
  ['extract', 'listJobs'],
  ['search', 'listJobs'],
  ['batch', 'listJobs'],
  ['crawl', 'listJobs'],
  ['map', 'listJobs'],
  ['webhook', 'list'],
  ['webhook', 'listDeliveries'],
  ['batch', 'getStatus'],
  ['crawl', 'getStatus'],
];

test('the node defaults to version 2 and keeps version 1', () => {
  assert.deepStrictEqual(description.version, [1, 2]);
  assert.strictEqual(description.defaultVersion, 2);
});

for (const [resource, operation] of listOps) {
  test(`${resource} ${operation}: Page/Page Size in v1, Return All/Limit in v2`, () => {
    const v1 = shown(1, resource, operation);
    const v2 = shown(2, resource, operation);
    assert.ok(v1.includes('page') && v1.includes('page_size'), v1.join());
    assert.ok(!v1.includes('returnAll'), v1.join());
    assert.ok(v2.includes('returnAll') && v2.includes('limit'), v2.join());
    assert.ok(!v2.includes('page') && !v2.includes('page_size'), v2.join());
  });
}

const moved = [
  ['extract', 'run', 'options', ['formats', 'render_js']],
  ['batch', 'start', 'options', ['formats', 'render_js', 'ignore_invalid_urls']],
  ['crawl', 'start', 'options', ['depth', 'formats', 'render_js']],
  ['webhook', 'create', 'options', ['description']],
  ['webhook', 'listDeliveries', 'filters', ['deliveryStatus']],
];

for (const [resource, operation, collection, names] of moved) {
  test(`${resource} ${operation}: ${names.join(', ')} top-level in v1, in ${collection} in v2`, () => {
    const v1 = shown(1, resource, operation);
    const v2 = shown(2, resource, operation);
    for (const name of names) {
      assert.ok(v1.includes(name), `${name} missing in v1`);
      assert.ok(!v2.includes(name), `${name} still top-level in v2`);
    }
    assert.ok(v2.includes(collection));
    const coll = description.properties.find(
      (p) =>
        p.name === collection &&
        p.displayOptions?.show?.resource?.includes(resource) &&
        p.displayOptions.show.operation?.includes(operation) &&
        p.displayOptions.show['@version'],
    );
    assert.deepStrictEqual(coll.options.map((o) => o.name).sort(), [...names].sort());
  });
}

test('Limit shows only while Return All is off', () => {
  const node = { name: 'n', type: 'x', typeVersion: 2, parameters: {} };
  const values = { resource: 'batch', operation: 'listJobs', returnAll: true };
  const keys = Object.keys(
    NodeHelpers.getNodeParameters(description.properties, values, true, false, node, description),
  );
  assert.ok(!keys.includes('limit'), keys.join());
});

// ----- lists in v2 -----

test('v2 Return All pages through a list and outputs one item per row', async () => {
  const { calls, items } = await run(2, 'batch', 'listJobs', { returnAll: true }, listOf(230));
  assert.deepStrictEqual(calls.map((c) => [c.qs.page, c.qs.page_size]), [[1, 100], [2, 100], [3, 100]]);
  assert.strictEqual(items.length, 230);
  assert.deepStrictEqual(items[229], { n: 229 });
});

test('v2 Limit stops paging at the limit', async () => {
  const { calls, items } = await run(2, 'extract', 'listJobs', { limit: 150 }, listOf(1000));
  assert.strictEqual(calls.length, 2);
  assert.strictEqual(items.length, 150);
});

test('v2 Limit below a page asks for exactly that many', async () => {
  const { calls, items } = await run(2, 'map', 'listJobs', { limit: 20 }, listOf(1000));
  assert.deepStrictEqual(calls.map((c) => c.qs.page_size), [20]);
  assert.strictEqual(items.length, 20);
});

test('v2 stops at page_count, but not when the API capped it', async () => {
  const full = await run(2, 'crawl', 'listJobs', { returnAll: true }, listOf(1000, 'jobs', { page_count: 2 }));
  assert.strictEqual(full.calls.length, 2);
  const capped = await run(2, 'crawl', 'listJobs', { returnAll: true }, listOf(300, 'jobs', { page_count: 2, is_capped: true }));
  assert.strictEqual(capped.items.length, 300);
});

test('v2 keeps filters and pages webhooks and deliveries under items', async () => {
  const hooks = await run(2, 'webhook', 'list', { returnAll: true }, listOf(120, 'items'));
  assert.strictEqual(hooks.items.length, 120);
  const deliveries = await run(
    2,
    'webhook',
    'listDeliveries',
    { webhookId: 'w/1', returnAll: true, filters: { deliveryStatus: 'failed' } },
    listOf(3, 'items'),
  );
  assert.strictEqual(deliveries.calls[0].url, 'https://api.example.com/v1/webhooks/w%2F1/deliveries');
  assert.deepStrictEqual(deliveries.calls[0].qs, { status: 'failed', page: 1, page_size: 100 });
  assert.strictEqual(deliveries.items.length, 3);
});

test('v2 job filters still go to the API', async () => {
  const { calls } = await run(2, 'search', 'listJobs', { limit: 5, filters: { status: 'failed' } }, listOf(0));
  assert.deepStrictEqual(calls[0].qs, { status: 'failed', page: 1, page_size: 5 });
});

test('v2 empty list outputs no items', async () => {
  const { items } = await run(2, 'batch', 'listJobs', { returnAll: true }, listOf(0));
  assert.deepStrictEqual(items, []);
});

// ----- job results in v2 -----

const resultsOf = (total) => (options) => {
  const { page, page_size: size } = options.qs;
  const from = (page - 1) * size;
  const results = Array.from({ length: Math.max(0, Math.min(size, total - from)) }, (_, k) => ({ n: from + k }));
  return { job_id: 'J', status: 'completed', total_urls: total, results };
};

test('v2 Get Status with Return All returns one item with every result', async () => {
  const { calls, items } = await run(2, 'batch', 'getStatus', { jobId: 'J', returnAll: true }, resultsOf(110));
  assert.deepStrictEqual(calls.map((c) => [c.qs.page, c.qs.page_size]), [[1, 50], [2, 50], [3, 50]]);
  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].results.length, 110);
  assert.strictEqual(items[0].status, 'completed');
});

test('v2 Get Status with Limit returns at most Limit results', async () => {
  const crawl = await run(2, 'crawl', 'getStatus', { jobId: 'J', limit: 60 }, resultsOf(500));
  assert.strictEqual(crawl.calls.length, 2);
  assert.strictEqual(crawl.items[0].results.length, 60);
  const small = await run(2, 'crawl', 'getStatus', { jobId: 'J', limit: 7 }, resultsOf(500));
  assert.deepStrictEqual(small.calls.map((c) => c.qs.page_size), [7]);
  assert.strictEqual(small.items[0].results.length, 7);
});

test('v2 Get Status with Wait polls, then pages the results', async () => {
  let polls = 0;
  const respond = (options) => {
    if (!options.qs) {
      polls++;
      if (polls < 2) return { job_id: 'J', status: 'processing', results: [] };
      return { job_id: 'J', status: 'completed', results: Array.from({ length: 50 }, (_, n) => ({ n })) };
    }
    return resultsOf(80)(options);
  };
  const { calls, items } = await run(
    2,
    'batch',
    'getStatus',
    { jobId: 'J', returnAll: true, waitForCompletion: true, pollIntervalMs: 1 },
    respond,
  );
  assert.ok(calls[0].url.endsWith('/v1/batch/J?page=1&page_size=50'));
  assert.strictEqual(items[0].results.length, 80);
});

// ----- optional fields in v2 -----

test('v2 reads optional fields from Options, with the v1 defaults when absent', async () => {
  const set = await run(2, 'extract', 'run', { url: 'https://e.com', options: { formats: ['markdown'], render_js: true } });
  assert.deepStrictEqual(set.calls[0].body.formats, ['markdown']);
  assert.strictEqual(set.calls[0].body.render_js, true);
  const unset = await run(2, 'extract', 'run', { url: 'https://e.com' });
  assert.deepStrictEqual(unset.calls[0].body.formats, ['html']);

  const batch = await run(2, 'batch', 'start', { urls: ['https://e.com'], options: { ignore_invalid_urls: false } });
  assert.strictEqual(batch.calls[0].body.ignore_invalid_urls, false);
  assert.deepStrictEqual(batch.calls[0].body.formats, ['markdown']);

  const crawl = await run(2, 'crawl', 'start', { url: 'https://e.com', limit: 10, options: { depth: 4 } });
  assert.strictEqual(crawl.calls[0].body.depth, 4);
  assert.strictEqual(crawl.calls[0].body.limit, 10);

  const hook = await run(2, 'webhook', 'create', { url: 'https://h.com', event_type: 'crawl_completed', options: { description: 'd' } });
  assert.strictEqual(hook.calls[0].body.description, 'd');
});

test('v2 ignores top-level values a v1 node might still carry', async () => {
  const { calls } = await run(2, 'extract', 'run', { url: 'https://e.com', render_js: true });
  assert.notStrictEqual(calls[0].body.render_js, true);
});

// ----- v1 unchanged -----

test('v1 reads optional fields from the top of the form and returns one page as sent', async () => {
  const extract = await run(1, 'extract', 'run', { url: 'https://e.com', formats: ['markdown'], render_js: true });
  assert.deepStrictEqual(extract.calls[0].body.formats, ['markdown']);
  assert.strictEqual(extract.calls[0].body.render_js, true);

  const list = await run(1, 'batch', 'listJobs', { page: 3, page_size: 10 }, listOf(1000));
  assert.strictEqual(list.calls.length, 1);
  assert.deepStrictEqual(list.calls[0].qs, { page: 3, page_size: 10 });
  assert.strictEqual(list.items.length, 1);
  assert.strictEqual(list.items[0].jobs.length, 10);

  const status = await run(1, 'crawl', 'getStatus', { jobId: 'J', page: 2, page_size: 5 }, resultsOf(500));
  assert.strictEqual(status.calls.length, 1);
  assert.deepStrictEqual(status.calls[0].qs, { page: 2, page_size: 5 });

  const deliveries = await run(1, 'webhook', 'listDeliveries', { webhookId: 'w', deliveryStatus: 'failed' });
  assert.deepStrictEqual(deliveries.calls[0].qs, { page: 1, page_size: 100, status: 'failed' });
});

// ----- trigger -----

const { ScraperApiTrigger } = require('../dist/nodes/ScraperApiTrigger/ScraperApiTrigger.node');
const trigger = new ScraperApiTrigger();

test('trigger: Description and Verify Signature top-level in v1, in Options in v2', () => {
  const d = trigger.description;
  assert.deepStrictEqual(d.version, [1, 2]);
  assert.strictEqual(d.defaultVersion, 2);
  const show = (typeVersion) =>
    Object.keys(
      NodeHelpers.getNodeParameters(d.properties, {}, true, false, { name: 't', type: 'x', typeVersion, parameters: {} }, d),
    );
  assert.deepStrictEqual(show(1).sort(), ['description', 'event_type', 'verifySignature']);
  assert.deepStrictEqual(show(2).sort(), ['event_type', 'options']);
});

function hookCtx(typeVersion, params, calls) {
  return {
    getNode: () => ({ name: 'T', type: 'x', typeVersion }),
    getNodeParameter: (name, fallback) => (name in params ? params[name] : fallback),
    getNodeWebhookUrl: () => 'https://n8n.example.com/webhook/x',
    getWorkflowStaticData: () => ({}),
    getCredentials: async () => ({ baseUrl: 'https://api.example.com', apiKey: 'k' }),
    helpers: {
      httpRequestWithAuthentication: async (_t, options) => {
        calls.push(options);
        return { body: { id: 'w1' } };
      },
    },
  };
}

test('trigger create reads Options in v2 and the top-level fields in v1', async () => {
  const create = trigger.webhookMethods.default.create;
  const v2 = [];
  await create.call(hookCtx(2, { event_type: 'crawl_completed', options: { description: 'd2', verifySignature: false } }, v2));
  assert.strictEqual(v2[0].body.description, 'd2');
  const v1 = [];
  await create.call(hookCtx(1, { event_type: 'crawl_completed', description: 'd1', verifySignature: false }, v1));
  assert.strictEqual(v1[0].body.description, 'd1');
  // Verify Signature defaults to on: no secret from the API fails activation in both versions.
  await assert.rejects(create.call(hookCtx(2, { event_type: 'crawl_completed' }, [])), /no signing secret/);
});
