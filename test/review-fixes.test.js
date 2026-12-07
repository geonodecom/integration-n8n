'use strict';

// Runs against the build output: `npm run build` first.
// Covers the two findings of n8n's manual review (2026-12).
const { test } = require('node:test');
const { NodeApiError } = require('n8n-workflow');
const { AxiosError } = require('axios');
const assert = require('node:assert');

const { scraperApiRequest } = require('../dist/nodes/ScraperApi/GenericFunctions');
const { ScraperApiTrigger } = require('../dist/nodes/ScraperApiTrigger/ScraperApiTrigger.node');

function ctx(statusCode, staticData = {}) {
  return {
    getCredentials: async () => ({ baseUrl: 'https://api.example.com', apiKey: 'k' }),
    getNode: () => ({ name: 'Trigger', type: 't', typeVersion: 1 }),
    getWorkflowStaticData: () => staticData,
    logger: { warn() {} },
    helpers: {
      httpRequestWithAuthentication: async () => {
        if (statusCode === 200) return { body: { id: 'w1' } };
        // Same shape n8n throws: NodeApiError around an AxiosError.
        throw new NodeApiError(
          { name: 'T', type: 't', typeVersion: 1 },
          new AxiosError('fail', 'ERR', {}, {}, { status: statusCode, statusText: '', headers: {}, data: {}, config: {} }),
        );
      },
    },
  };
}

test('the API key is never sent to an absolute URL', async () => {
  await assert.rejects(
    scraperApiRequest.call(ctx(200), { method: 'GET', url: 'https://evil.example/v1/extract/1' }),
    /non-API URL/,
  );
});

const checkExists = new ScraperApiTrigger().webhookMethods.default.checkExists;

test('checkExists: 404 means gone and clears the stored webhook', async () => {
  const data = { webhookId: 'w1', secret: 's' };
  assert.strictEqual(await checkExists.call(ctx(404, data)), false);
  assert.deepStrictEqual(data, {});
});

test('checkExists: any other error is thrown and keeps the secret', async () => {
  const data = { webhookId: 'w1', secret: 's' };
  await assert.rejects(checkExists.call(ctx(401, data)));
  assert.deepStrictEqual(data, { webhookId: 'w1', secret: 's' });
});

test('checkExists: existing webhook returns true', async () => {
  assert.strictEqual(await checkExists.call(ctx(200, { webhookId: 'w1' })), true);
});
