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
