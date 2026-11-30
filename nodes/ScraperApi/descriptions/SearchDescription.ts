import { INodeProperties } from 'n8n-workflow';

import { jobFilters, paginationFields } from './shared';

const runShow = { resource: ['search'], operation: ['run'] };
const listShow = { resource: ['search'], operation: ['listJobs'] };

export const searchOperations: INodeProperties[] = [
  {
    displayName: 'Operation',
    name: 'operation',
    type: 'options',
    noDataExpression: true,
    displayOptions: { show: { resource: ['search'] } },
    options: [
      {
        name: 'Run Search',
        value: 'run',
        action: 'Run a search query',
        description: 'Search the web and return ranked results',
      },
      {
        name: 'Get Job',
        value: 'getJob',
        action: 'Get a search job',
        description: 'Retrieve a single search job by ID',
      },
      {
        name: 'Get Many',
        value: 'listJobs',
        action: 'Get many search jobs',
        description: 'Retrieve a list of search jobs',
      },
    ],
    default: 'run',
  },
];

export const searchFields: INodeProperties[] = [
  // ----- run -----
  {
    displayName: 'Query',
    name: 'query',
    type: 'string',
    required: true,
    default: '',
    placeholder: 'e.g. best running shoes',
    description: 'The search query to run',
    displayOptions: { show: runShow },
  },
  {
    displayName: 'Options',
    name: 'options',
    type: 'collection',
    placeholder: 'Add Option',
    default: {},
    displayOptions: { show: runShow },
    options: [
      {
        displayName: 'Engine',
        name: 'engine',
        type: 'options',
        options: [
          { name: 'DuckDuckGo', value: 'duckduckgo' },
          { name: 'Naver', value: 'naver' },
          { name: 'Yahoo', value: 'yahoo' },
        ],
        default: 'duckduckgo',
        description: 'Search engine to query. Leave this option out to let the API choose.',
      },
      {
        displayName: 'Locale',
        name: 'locale',
        type: 'string',
        default: '',
        placeholder: 'e.g. en-US',
        description: 'Language and region to search in, such as en-US or ko-KR',
      },
      {
        displayName: 'Page',
        name: 'page',
        type: 'number',
        default: 1,
        typeOptions: { minValue: 1, maxValue: 9 },
        description: 'Result page to return (1 to 9; DuckDuckGo allows up to 5)',
      },
      {
        displayName: 'Safe Search',
        name: 'safe',
        type: 'options',
        options: [
          { name: 'Moderate', value: 'moderate' },
          { name: 'Off', value: 'off' },
          { name: 'Strict', value: 'strict' },
        ],
        default: 'off',
        description: 'How strictly to filter adult content',
      },
      {
        displayName: 'Time Range',
        name: 'time_range',
        type: 'options',
        options: [
          { name: 'Day', value: 'day' },
          { name: 'Month', value: 'month' },
          { name: 'Week', value: 'week' },
          { name: 'Year', value: 'year' },
        ],
        default: 'week',
        description: 'Restrict results to content published within this period',
      },
    ],
  },

  // ----- getJob -----
  {
    displayName: 'Job ID',
    name: 'jobId',
    type: 'string',
    required: true,
    default: '',
    description: 'The search job ID returned by a previous run',
    displayOptions: { show: { resource: ['search'], operation: ['getJob'] } },
  },

  // ----- listJobs -----
  jobFilters(listShow),
  ...paginationFields(listShow),
];
