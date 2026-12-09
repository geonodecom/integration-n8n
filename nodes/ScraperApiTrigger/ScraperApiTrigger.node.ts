import { createHmac, timingSafeEqual } from 'crypto';
import {
  IDataObject,
  IHookFunctions,
  INodeProperties,
  INodeType,
  INodeTypeDescription,
  IWebhookFunctions,
  IWebhookResponseData,
  JsonObject,
  NodeApiError,
  NodeConnectionTypes,
  NodeOperationError,
} from 'n8n-workflow';

import { scraperApiRequest } from '../ScraperApi/GenericFunctions';
import { eventTypeOptions, v1Field, v2Collection } from '../ScraperApi/descriptions/shared';

const SIGNATURE_HEADER = 'x-webhook-signature';

// Optional fields: top of the form in node version 1, inside Options in version 2.
const triggerOptions: INodeProperties[] = [
  {
    displayName: 'Description',
    name: 'description',
    type: 'string',
    default: 'n8n workflow webhook',
    description: 'Free-form description stored on the webhook record',
  },
  {
    displayName: 'Verify Signature',
    name: 'verifySignature',
    type: 'boolean',
    default: true,
    description:
      'Whether to verify the X-Webhook-Signature header against the secret returned at registration; rejects mismatched payloads',
  },
];

/** An optional field: top of the form in version 1, inside Options in version 2. */
function opt<T>(ctx: IHookFunctions | IWebhookFunctions, name: string, fallback: T): T {
  if (ctx.getNode().typeVersion < 2) return ctx.getNodeParameter(name, fallback) as T;
  const options = ctx.getNodeParameter('options', {}) as IDataObject;
  return (options[name] as T | undefined) ?? fallback;
}

function isValidSignature(secret: string, rawBody: Buffer | string, providedHeader: string): boolean {
  const provided = providedHeader.replace(/^sha256=/i, '').trim().toLowerCase();
  if (!provided) return false;

  const payload = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, 'utf8');
  const expected = createHmac('sha256', secret).update(payload).digest('hex');
  if (expected.length !== provided.length) return false;

  try {
    return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(provided, 'hex'));
  } catch {
    // A header with non-hex characters decodes to a shorter buffer and timingSafeEqual throws:
    // that is a wrong signature, so the request is rejected.
    return false;
  }
}

export class ScraperApiTrigger implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'Geonode Scraper API Trigger',
    name: 'scraperApiTrigger',
    icon: { light: 'file:scraper-geonode.svg', dark: 'file:scraper-geonode.svg' },
    group: ['trigger'],
    version: [1, 2],
    defaultVersion: 2,
    subtitle: '={{$parameter["event_type"]}}',
    description: 'Starts the workflow when the Geonode Scraper API delivers a webhook event',
    defaults: { name: 'Geonode Scraper API Trigger' },
    inputs: [],
    outputs: [NodeConnectionTypes.Main],
    credentials: [{ name: 'scraperApiApi', required: true }],
    webhooks: [
      {
        name: 'default',
        httpMethod: 'POST',
        responseMode: 'onReceived',
        path: 'webhook',
      },
    ],
    properties: [
      {
        displayName: 'Event Type',
        name: 'event_type',
        type: 'options',
        options: eventTypeOptions,
        default: 'extract_completed',
        required: true,
        description: 'Which Scraper API event should trigger this workflow',
      },
      ...triggerOptions.map((field) => v1Field(field, {})),
      v2Collection('options', {}, triggerOptions),
    ],
  };

  webhookMethods = {
    default: {
      async checkExists(this: IHookFunctions): Promise<boolean> {
        const webhookData = this.getWorkflowStaticData('node');
        if (!webhookData.webhookId) return false;

        try {
          await scraperApiRequest.call(this, {
            method: 'GET',
            url: `/v1/webhooks/${webhookData.webhookId}`,
          });
          return true;
        } catch (error) {
          // Only a 404 means the webhook is gone. Anything else (bad key, rate limit, outage)
          // must fail activation: returning false would register a duplicate and lose the secret.
          if (String((error as { httpCode?: unknown }).httpCode) !== '404') {
            throw new NodeApiError(this.getNode(), error as JsonObject);
          }
          delete webhookData.webhookId;
          delete webhookData.secret;
          return false;
        }
      },

      async create(this: IHookFunctions): Promise<boolean> {
        const webhookUrl = this.getNodeWebhookUrl('default');
        // n8n ignores create()'s return value, so failures must throw or the workflow shows
        // Active while nothing is registered.
        if (!webhookUrl) {
          throw new NodeOperationError(this.getNode(), 'n8n did not provide a webhook URL to register');
        }
        const eventType = this.getNodeParameter('event_type') as string;
        const description = opt(this, 'description', 'n8n workflow webhook');

        const response = (await scraperApiRequest.call(this, {
          method: 'POST',
          url: '/v1/webhooks',
          body: {
            url: webhookUrl,
            event_type: eventType,
            description,
          },
        })) as { id?: string; secret?: string };

        if (!response.id) {
          throw new NodeOperationError(this.getNode(), 'The API registered no webhook id');
        }
        if (!response.secret && opt(this, 'verifySignature', true)) {
          throw new NodeOperationError(
            this.getNode(),
            'The API returned no signing secret, so signatures cannot be verified',
          );
        }

        const webhookData = this.getWorkflowStaticData('node');
        webhookData.webhookId = response.id;
        if (response.secret) webhookData.secret = response.secret;
        return true;
      },

      async delete(this: IHookFunctions): Promise<boolean> {
        const webhookData = this.getWorkflowStaticData('node');
        if (!webhookData.webhookId) return true;

        try {
          await scraperApiRequest.call(this, {
            method: 'DELETE',
            url: `/v1/webhooks/${webhookData.webhookId}`,
          });
        } catch (error) {
          // Deactivation still succeeds. Unless the webhook is already gone (404), keep its id:
          // the next activation's checkExists then reuses it instead of leaking a registration.
          if (String((error as { httpCode?: unknown }).httpCode) !== '404') {
            this.logger.warn(
              `Could not delete Geonode Scraper API webhook ${String(webhookData.webhookId)}: ${(error as Error).message}`,
            );
            return true;
          }
        }

        delete webhookData.webhookId;
        delete webhookData.secret;
        return true;
      },
    },
  };

  async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
    const req = this.getRequestObject();
    const body = (req.body ?? {}) as JsonObject;
    const headers = (req.headers ?? {}) as Record<string, string | string[] | undefined>;

    const verify = opt(this, 'verifySignature', true);
    if (verify) {
      const staticData = this.getWorkflowStaticData('node');
      const secret = staticData.secret as string | undefined;
      const rawHeader = headers[SIGNATURE_HEADER] ?? headers[SIGNATURE_HEADER.toUpperCase()];
      const signature = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;

      if (!secret) {
        return {
          webhookResponse: { statusCode: 500, body: 'Webhook secret not stored — re-activate workflow' },
          noWebhookResponse: false,
        };
      }
      if (!signature) {
        return {
          webhookResponse: { statusCode: 401, body: 'Missing X-Webhook-Signature header' },
          noWebhookResponse: false,
        };
      }

      const rawBody = (req as unknown as { rawBody?: Buffer }).rawBody ?? Buffer.from(JSON.stringify(body), 'utf8');
      if (!isValidSignature(secret, rawBody, signature)) {
        return {
          webhookResponse: { statusCode: 401, body: 'Invalid signature' },
          noWebhookResponse: false,
        };
      }
    }

    return {
      // The signature is left out: anyone who can read the execution could replay the delivery.
      workflowData: [
        this.helpers.returnJsonArray([
          { headers: { ...headers, [SIGNATURE_HEADER]: undefined }, body },
        ]),
      ],
    };
  }
}
