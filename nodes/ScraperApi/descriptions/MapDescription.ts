import { INodeProperties } from 'n8n-workflow';

import { jobFilters, paginationFields } from './shared';

const discoverShow = { resource: ['map'], operation: ['discover'] };
const listShow = { resource: ['map'], operation: ['listJobs'] };

export const mapOperations: INodeProperties[] = [
  {
    displayName: 'Operation',
    name: 'operation',
    type: 'options',
    noDataExpression: true,
    displayOptions: { show: { resource: ['map'] } },
    options: [
      {
        name: 'Discover URLs',
        value: 'discover',
        action: 'Discover urls under a base url',
        description: 'Combine sitemap parsing with optional search results to map a site',
      },
      {
        name: 'Get Job',
        value: 'getJob',
        action: 'Get a map job',
        description: 'Retrieve the status and result of a map job',
      },
      {
        name: 'Get Many',
        value: 'listJobs',
        action: 'Get many map jobs',
        description: 'Retrieve a list of map jobs',
      },
    ],
    default: 'discover',
  },
];

export const mapFields: INodeProperties[] = [
  {
    displayName: 'URL',
    name: 'url',
    type: 'string',
    required: true,
    default: '',
    placeholder: 'e.g. https://example.com',
    description: 'Base URL to discover links from',
    displayOptions: { show: discoverShow },
  },
  {
    displayName: 'Options',
    name: 'options',
    type: 'collection',
    placeholder: 'Add Option',
    default: {},
    displayOptions: { show: discoverShow },
    options: [
      {
        displayName: 'Search Keyword',
        name: 'search',
        type: 'string',
        default: '',
        description: 'Optional keyword to filter discovered links',
      },
      {
        displayName: 'Include Subdomains',
        name: 'include_subdomains',
        type: 'boolean',
        default: false,
        description: 'Whether to include URLs on subdomains of the base URL',
      },
      {
        displayName: 'Ignore Query Parameters',
        name: 'ignore_query_parameters',
        type: 'boolean',
        default: true,
        description: 'Whether to treat URLs that differ only in query parameters as one',
      },
    ],
  },
  {
    displayName: 'Job ID',
    name: 'jobId',
    type: 'string',
    required: true,
    default: '',
    description: 'The ID of a map job, as listed by Get Many',
    displayOptions: { show: { resource: ['map'], operation: ['getJob'] } },
  },
  jobFilters(listShow),
  ...paginationFields(listShow),
];
