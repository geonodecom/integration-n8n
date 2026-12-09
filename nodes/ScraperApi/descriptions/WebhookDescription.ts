import { INodeProperties } from 'n8n-workflow';

import { eventTypeOptions, paginationFields, v1Field, v2Collection } from './shared';

const createShow = { resource: ['webhook'], operation: ['create'] };
const idShow = {
  resource: ['webhook'],
  operation: ['get', 'update', 'delete', 'rotateSecret', 'listDeliveries'],
};
const listShow = { resource: ['webhook'], operation: ['list', 'listDeliveries'] };
const deliveriesShow = { resource: ['webhook'], operation: ['listDeliveries'] };

// Optional fields: top of the form in node version 1, inside a collection in version 2.
const descriptionField: INodeProperties = {
  displayName: 'Description',
  name: 'description',
  type: 'string',
  default: '',
};
const deliveryStatusField: INodeProperties = {
  displayName: 'Delivery Status',
  name: 'deliveryStatus',
  type: 'string',
  default: '',
  description: 'Only deliveries with this status (e.g. delivered, failed)',
};

export const webhookOperations: INodeProperties[] = [
  {
    displayName: 'Operation',
    name: 'operation',
    type: 'options',
    noDataExpression: true,
    displayOptions: { show: { resource: ['webhook'] } },
    options: [
      { name: 'Create', value: 'create', action: 'Register a webhook' },
      { name: 'Delete', value: 'delete', action: 'Delete a webhook' },
      { name: 'Get', value: 'get', action: 'Get a webhook' },
      { name: 'Get Many', value: 'list', action: 'Get many webhooks' },
      {
        name: 'Get Many Deliveries',
        value: 'listDeliveries',
        action: 'Get many webhook deliveries',
      },
      {
        name: 'Rotate Secret',
        value: 'rotateSecret',
        action: 'Rotate webhook signing secret',
        description:
          'Do not use on a webhook created by the Geonode Scraper API Trigger: the trigger keeps the old secret and rejects every later delivery. Deactivate and reactivate the workflow instead.',
      },
      { name: 'Update', value: 'update', action: 'Update a webhook' },
    ],
    default: 'list',
  },
];

export const webhookFields: INodeProperties[] = [
  // create
  {
    displayName: 'Target URL',
    name: 'url',
    type: 'string',
    required: true,
    default: '',
    placeholder: 'e.g. https://my-app.example.com/hooks/scraper',
    displayOptions: { show: createShow },
  },
  {
    displayName: 'Event Type',
    name: 'event_type',
    type: 'options',
    options: eventTypeOptions,
    default: 'extract_completed',
    displayOptions: { show: createShow },
  },
  v1Field(descriptionField, createShow),
  v2Collection('options', createShow, [descriptionField]),

  // get/update/delete/rotate/listDeliveries — webhook id
  {
    displayName: 'Webhook ID',
    name: 'webhookId',
    type: 'string',
    required: true,
    default: '',
    displayOptions: { show: idShow },
  },

  // update — partial fields
  {
    displayName: 'Update Fields',
    name: 'updateFields',
    type: 'collection',
    placeholder: 'Add Field',
    default: {},
    displayOptions: { show: { resource: ['webhook'], operation: ['update'] } },
    options: [
      { displayName: 'Target URL', name: 'url', type: 'string', default: '' },
      { displayName: 'Description', name: 'description', type: 'string', default: '' },
      {
        displayName: 'Active',
        name: 'is_active',
        type: 'boolean',
        default: true,
        description: 'Whether the webhook receives deliveries',
      },
      {
        displayName: 'Event Type',
        name: 'event_type',
        type: 'options',
        options: eventTypeOptions,
        default: 'extract_completed',
      },
    ],
  },

  // pagination — list & listDeliveries
  ...paginationFields(listShow),

  // listDeliveries — filter
  v1Field(deliveryStatusField, deliveriesShow),
  v2Collection('filters', deliveriesShow, [deliveryStatusField]),
];
