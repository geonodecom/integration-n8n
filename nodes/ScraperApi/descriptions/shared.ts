import { INodeProperties } from 'n8n-workflow';

export const eventTypeOptions = [
  { name: 'Extract Completed', value: 'extract_completed' },
  { name: 'Crawl Completed', value: 'crawl_completed' },
];

type Show = NonNullable<INodeProperties['displayOptions']>['show'];

// Node version 1 keeps the original form so saved workflows keep their values; version 2
// follows n8n's conventions (Return All / Limit, optional fields in collections).
export const V1: Show = { '@version': [1] };
export const V2: Show = { '@version': [{ _cnd: { gte: 2 } }] };

/** The same field shown at the top of the form in v1 and inside a collection in v2. */
export function v1Field(field: INodeProperties, show: Show): INodeProperties {
  return { ...field, displayOptions: { show: { ...show, ...V1 } } };
}

/** A v2 collection holding fields that v1 shows at the top of the form. */
export function v2Collection(
  name: 'options' | 'filters',
  show: Show,
  fields: INodeProperties[],
): INodeProperties {
  return {
    displayName: name === 'options' ? 'Options' : 'Filters',
    name,
    type: 'collection',
    placeholder: name === 'options' ? 'Add Option' : 'Add Filter',
    default: {},
    displayOptions: { show: { ...show, ...V2 } },
    options: [...fields].sort((a, b) => a.displayName.localeCompare(b.displayName)),
  };
}

export function returnAllFields(show: Show): INodeProperties[] {
  const v2Show = { ...show, ...V2 };
  return [
    {
      displayName: 'Return All',
      name: 'returnAll',
      type: 'boolean',
      default: false,
      description: 'Whether to return all results or only up to a given limit',
      displayOptions: { show: v2Show },
    },
    {
      displayName: 'Limit',
      name: 'limit',
      type: 'number',
      default: 50,
      typeOptions: { minValue: 1 },
      description: 'Max number of results to return',
      displayOptions: { show: { ...v2Show, returnAll: [false] } },
    },
  ];
}

export function proxyCollection(show: Show): INodeProperties {
  return {
    displayName: 'Proxy',
    name: 'proxy',
    type: 'collection',
    placeholder: 'Add Proxy Option',
    default: {},
    displayOptions: { show },
    options: [
      {
        displayName: 'Country',
        name: 'country',
        type: 'string',
        default: '',
        placeholder: 'e.g. US',
        description: 'ISO 3166-1 alpha-2 country code (e.g., US, GB)',
      },
      {
        displayName: 'Type',
        name: 'type',
        type: 'options',
        options: [
          { name: 'Residential', value: 'residential' },
          { name: 'Datacenter', value: 'datacenter' },
          { name: 'Mix', value: 'mix' },
        ],
        default: 'residential',
      },
    ],
  };
}

// v1: Page and Page Size, where `pageSize` is both the default and the maximum (job results
// accept at most 50). v2: Return All and Limit; the node pages through the API itself.
export function paginationFields(show: Show, pageSize = 100): INodeProperties[] {
  const v2 = returnAllFields(show);
  show = { ...show, ...V1 };
  return [
    ...v2,
    {
      displayName: 'Page',
      name: 'page',
      type: 'number',
      default: 1,
      typeOptions: { minValue: 1 },
      displayOptions: { show },
    },
    {
      displayName: 'Page Size',
      name: 'page_size',
      type: 'number',
      default: pageSize,
      typeOptions: { minValue: 1, maxValue: pageSize },
      displayOptions: { show },
    },
  ];
}

export interface PollingDefaults {
  waitDefault: boolean;
  intervalMs: number;
  timeoutMs: number;
}

export function pollingFields(show: Show, defaults: PollingDefaults): INodeProperties[] {
  const waitShow: Show = { ...show, waitForCompletion: [true] };
  const { waitDefault, intervalMs, timeoutMs } = defaults;
  const waitField: INodeProperties = {
    displayName: 'Wait for Completion',
    name: 'waitForCompletion',
    type: 'boolean',
    default: false,
    description:
      'Whether to poll the job until it reaches a terminal state and return the final result',
    displayOptions: { show },
  };
  // Lint needs a boolean literal above; extraction waits by default, batches and crawls don't.
  waitField.default = waitDefault;
  return [
    waitField,
    {
      displayName: 'Poll Interval (Ms)',
      name: 'pollIntervalMs',
      type: 'number',
      default: intervalMs,
      typeOptions: { minValue: 500 },
      displayOptions: { show: waitShow },
    },
    {
      displayName: 'Poll Timeout (Ms)',
      name: 'pollTimeoutMs',
      type: 'number',
      default: timeoutMs,
      typeOptions: { minValue: 1000 },
      displayOptions: { show: waitShow },
    },
  ];
}

export function jobFilters(show: Show): INodeProperties {
  return {
    displayName: 'Filters',
    name: 'filters',
    type: 'collection',
    placeholder: 'Add Filter',
    default: {},
    displayOptions: { show },
    options: [
      { displayName: 'End Date', name: 'end_date', type: 'dateTime', default: '' },
      { displayName: 'Start Date', name: 'start_date', type: 'dateTime', default: '' },
      {
        displayName: 'Status',
        name: 'status',
        type: 'options',
        options: [
          { name: 'Cancelled', value: 'cancelled' },
          { name: 'Completed', value: 'completed' },
          { name: 'Failed', value: 'failed' },
          { name: 'Processing', value: 'processing' },
          { name: 'Queued', value: 'queued' },
        ],
        default: 'queued',
      },
    ],
  };
}
