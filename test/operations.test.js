'use strict';

// Runs against the build output: `npm run build` first.
const { test } = require('node:test');
const assert = require('node:assert');

const { ScraperApi } = require('../dist/nodes/ScraperApi/ScraperApi.node');

function run(resource, operation, params) {
  const calls = [];
  const ctx = {
    getInputData: () => [{ json: {} }],
    getNodeParameter: (name, _i, fallback) => {
      if (name === 'resource') return resource;
      if (name === 'operation') return operation;
      return name in params ? params[name] : fallback;
    },
    getNode: () => ({ name: 'Scraper API' }),
    continueOnFail: () => false,
    getCredentials: async () => ({ baseUrl: 'https://api.example.com', apiKey: 'test-key' }),
    helpers: {
      httpRequestWithAuthentication: async (_type, options) => {
        calls.push(options);
        return { body: { ok: true } };
      },
    },
  };
  return new ScraperApi().execute.call(ctx).then((out) => ({ calls, out }));
}

const cases = [
  ['crawl', 'cancel', { jobId: 'j1' }, 'DELETE', 'https://api.example.com/v1/crawl/j1'],
  ['crawl', 'listJobs', {}, 'GET', 'https://api.example.com/v1/crawl/jobs'],
  ['map', 'getJob', { jobId: 'j2' }, 'GET', 'https://api.example.com/v1/map/j2'],
  ['map', 'listJobs', {}, 'GET', 'https://api.example.com/v1/map/jobs'],
  ['map', 'discover', { url: 'https://example.com' }, 'POST', 'https://api.example.com/v1/map'],
];

for (const [resource, operation, params, method, url] of cases) {
  test(`${resource} ${operation} -> ${method} ${url}`, async () => {
    const { calls } = await run(resource, operation, params);
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0].method, method);
    assert.strictEqual(calls[0].url, url);
  });
}

test('crawl list jobs sends filters and paging as query', async () => {
  const { calls } = await run('crawl', 'listJobs', { filters: { status: 'failed' }, page: 2, page_size: 5 });
  assert.deepStrictEqual(calls[0].qs, { status: 'failed', page: 2, page_size: 5 });
});

test('webhook delete returns { deleted: true }', async () => {
  const { out } = await run('webhook', 'delete', { webhookId: 'w1' });
  assert.deepStrictEqual(out[0][0].json, { deleted: true });
});

test('extract run does not send extract_links', async () => {
  const { calls } = await run('extract', 'run', { url: 'https://example.com' });
  assert.ok(!('extract_links' in (calls[0].body || {})));
});

// ----- editor description -----

const props = new ScraperApi().description.properties;
const field = (name, resource, operation) =>
  props.find(
    (p) =>
      p.name === name &&
      p.displayOptions?.show?.resource?.includes(resource) &&
      (operation === undefined || p.displayOptions.show.operation?.includes(operation)),
  );

test('map list jobs sends filters and paging as query', async () => {
  const { calls } = await run('map', 'listJobs', { filters: { status: 'queued' }, page: 1, page_size: 20 });
  assert.deepStrictEqual(calls[0].qs, { status: 'queued', page: 1, page_size: 20 });
});

test('new operations show the right fields', () => {
  assert.ok(field('jobId', 'crawl', 'cancel'));
  assert.ok(!field('filters', 'crawl', 'cancel'));
  assert.ok(field('filters', 'crawl', 'listJobs'));
  assert.ok(field('jobId', 'map', 'getJob'));
  assert.ok(field('filters', 'map', 'listJobs'));
  assert.ok(!field('filters', 'map', 'discover'));
});

test('search engines match the API spec', () => {
  const options = field('options', 'search', 'run').options;
  const engine = options.find((o) => o.name === 'engine');
  assert.deepStrictEqual(engine.options.map((o) => o.value), ['duckduckgo', 'naver', 'yahoo']);
});

test('search list jobs has no query filter', () => {
  const names = field('filters', 'search', 'listJobs').options.map((o) => o.name);
  assert.deepStrictEqual(names.sort(), ['end_date', 'start_date', 'status']);
});

test('job-detail page size defaults to and is capped at 50', () => {
  for (const resource of ['crawl', 'batch']) {
    const f = field('page_size', resource, 'getStatus');
    assert.strictEqual(f.default, 50);
    assert.strictEqual(f.typeOptions.maxValue, 50);
  }
});

test('list operations are called Get Many and keep their values', () => {
  for (const resource of ['extract', 'search', 'batch', 'crawl', 'map']) {
    const op = field('operation', resource).options.find((o) => o.value === 'listJobs');
    assert.strictEqual(op.name, 'Get Many');
  }
  const wh = field('operation', 'webhook').options;
  assert.strictEqual(wh.find((o) => o.value === 'list').name, 'Get Many');
  assert.ok(wh.find((o) => o.value === 'listDeliveries'));
});
