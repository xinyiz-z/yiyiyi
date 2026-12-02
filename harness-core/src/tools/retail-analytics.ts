import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { AgentTool } from '../core/types.js';

interface RetailMetric {
  transactions: number;
  orders: number;
  salesGbp: number;
  netRevenueGbp: number;
  refundsGbp: number;
  unitsSold: number;
  returnUnits: number;
}

interface RetailProduct extends RetailMetric {
  stockCode: string;
  description: string;
}

interface RetailCountry extends RetailMetric {
  country: string;
}

interface RetailMonth extends RetailMetric {
  month: string;
}

interface RetailDataset {
  metadata: {
    dataset: string;
    doi: string;
    sourcePage: string;
    license: string;
    currency: string;
    periodStart: string;
    periodEnd: string;
    sourceRows: number;
    definitions: Record<string, string>;
  };
  summary: RetailMetric & {
    rows: number;
    customers: number;
    countries: number;
    products: number;
    cancelledInvoices: number;
    averageOrderValueGbp: number;
    refundRatePercent: number;
  };
  monthly: RetailMonth[];
  countries: RetailCountry[];
  products: RetailProduct[];
  countryMonthly: Array<RetailCountry & RetailMonth>;
}

type RetailOperation =
  | 'overview'
  | 'top_countries'
  | 'top_products'
  | 'monthly_trend'
  | 'country_summary'
  | 'returns'
  | 'product_search';

type RetailInput = {
  operation: RetailOperation;
  metric?: 'sales' | 'orders' | 'units';
  limit?: number;
  country?: string;
  query?: string;
};

let datasetPromise: Promise<RetailDataset> | undefined;

export function loadRetailDataset(): Promise<RetailDataset> {
  if (!datasetPromise) {
    const file = resolve(process.cwd(), 'data', 'retail-analytics.json');
    datasetPromise = readFile(file, 'utf8')
      .then((contents) => JSON.parse(contents) as RetailDataset)
      .catch((error: unknown) => {
        datasetPromise = undefined;
        throw error;
      });
  }
  return datasetPromise;
}

function parseInput(value: unknown): RetailInput {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Retail analytics input must be an object');
  }
  const input = value as Record<string, unknown>;
  const allowed = new Set(['operation', 'metric', 'limit', 'country', 'query']);
  if (Object.keys(input).some((key) => !allowed.has(key))) {
    throw new Error('Retail analytics received an unsupported parameter');
  }
  const operations: RetailOperation[] = [
    'overview',
    'top_countries',
    'top_products',
    'monthly_trend',
    'country_summary',
    'returns',
    'product_search',
  ];
  if (!operations.includes(input.operation as RetailOperation)) {
    throw new Error('operation must be a supported retail analytics operation');
  }
  const metric = input.metric ?? 'sales';
  if (metric !== 'sales' && metric !== 'orders' && metric !== 'units') {
    throw new Error('metric must be sales, orders or units');
  }
  const limit = input.limit ?? 10;
  if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 20) {
    throw new Error('limit must be an integer between 1 and 20');
  }
  if (input.country !== undefined && (typeof input.country !== 'string' || input.country.trim().length > 80)) {
    throw new Error('country must be a string of at most 80 characters');
  }
  if (input.query !== undefined && (typeof input.query !== 'string' || input.query.trim().length > 100)) {
    throw new Error('query must be a string of at most 100 characters');
  }
  return {
    operation: input.operation as RetailOperation,
    metric,
    limit,
    country: typeof input.country === 'string' ? input.country.trim() : undefined,
    query: typeof input.query === 'string' ? input.query.trim() : undefined,
  };
}

function metricValue(row: RetailMetric, metric: RetailInput['metric']): number {
  if (metric === 'orders') return row.orders;
  if (metric === 'units') return row.unitsSold;
  return row.salesGbp;
}

function commonSource(data: RetailDataset) {
  return {
    source: data.metadata.dataset,
    doi: data.metadata.doi,
    license: data.metadata.license,
    currency: data.metadata.currency,
    periodStart: data.metadata.periodStart,
    periodEnd: data.metadata.periodEnd,
    definitions: data.metadata.definitions,
  };
}

export function retailOverview(data: RetailDataset) {
  return {
    metadata: data.metadata,
    summary: data.summary,
    monthly: data.monthly,
  };
}

export const retailAnalyticsTool: AgentTool = {
  name: 'retail_analytics',
  description:
    'Answer factual sales, product, country, monthly trend and returns questions using the attributed UCI Online Retail transaction dataset. Use GBP for currency and state the dataset period when relevant.',
  parameters: {
    type: 'object',
    properties: {
      operation: {
        type: 'string',
        enum: [
          'overview',
          'top_countries',
          'top_products',
          'monthly_trend',
          'country_summary',
          'returns',
          'product_search',
        ],
        description: 'The analysis to run.',
      },
      metric: {
        type: 'string',
        enum: ['sales', 'orders', 'units'],
        description: 'Sort ranking by gross sales, orders or units. Defaults to sales.',
      },
      limit: { type: 'integer', minimum: 1, maximum: 20 },
      country: { type: 'string', description: 'Optional country name filter.' },
      query: { type: 'string', description: 'Optional product name or stock code search.' },
    },
    required: ['operation'],
    additionalProperties: false,
  },
  async execute(value, _context, signal) {
    signal.throwIfAborted();
    const input = parseInput(value);
    const data = await loadRetailDataset();
    signal.throwIfAborted();
    const source = commonSource(data);
    const limit = input.limit ?? 10;

    switch (input.operation) {
      case 'overview':
        return JSON.stringify({ operation: input.operation, ...source, summary: data.summary, monthly: data.monthly });
      case 'top_countries': {
        const rows = [...data.countries].sort((a, b) => metricValue(b, input.metric) - metricValue(a, input.metric));
        return JSON.stringify({ operation: input.operation, metric: input.metric ?? 'sales', ...source, results: rows.slice(0, limit) });
      }
      case 'top_products': {
        const rows = [...data.products].sort((a, b) => metricValue(b, input.metric) - metricValue(a, input.metric));
        return JSON.stringify({ operation: input.operation, metric: input.metric ?? 'sales', ...source, results: rows.slice(0, limit) });
      }
      case 'monthly_trend': {
        const country = input.country?.toLocaleLowerCase();
        const rows = country
          ? data.countryMonthly.filter((row) => row.country.toLocaleLowerCase() === country)
          : data.monthly;
        return JSON.stringify({ operation: input.operation, country: input.country ?? null, ...source, results: rows });
      }
      case 'country_summary': {
        if (!input.country) throw new Error('country is required for country_summary');
        const query = input.country.toLocaleLowerCase();
        const matches = data.countries.filter((row) => row.country.toLocaleLowerCase() === query);
        return JSON.stringify({ operation: input.operation, requestedCountry: input.country, ...source, results: matches });
      }
      case 'returns': {
        const returnMonths = [...data.monthly].sort((a, b) => b.refundsGbp - a.refundsGbp);
        return JSON.stringify({
          operation: input.operation,
          ...source,
          summary: {
            refundsGbp: data.summary.refundsGbp,
            returnUnits: data.summary.returnUnits,
            cancelledInvoices: data.summary.cancelledInvoices,
            refundRatePercent: data.summary.refundRatePercent,
          },
          highestRefundMonths: returnMonths.slice(0, limit),
        });
      }
      case 'product_search': {
        if (!input.query) throw new Error('query is required for product_search');
        const query = input.query.toLocaleLowerCase();
        const rows = data.products
          .filter((row) => row.stockCode.toLocaleLowerCase().includes(query) || row.description.toLocaleLowerCase().includes(query))
          .sort((a, b) => b.salesGbp - a.salesGbp);
        return JSON.stringify({ operation: input.operation, query: input.query, ...source, results: rows.slice(0, limit) });
      }
    }
  },
};