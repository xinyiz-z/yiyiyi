import { randomUUID } from 'node:crypto';
import type {
  ChatMessage,
  ModelProvider,
  ModelReply,
  ToolDescription,
} from '../core/types.js';

const arithmeticPattern = /(-?\d+(?:\.\d+)?)\s*([+\-*\/])\s*(-?\d+(?:\.\d+)?)/;
const money = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: 'GBP',
  maximumFractionDigits: 0,
});

function retailOperation(question: string): Record<string, unknown> | undefined {
  if (/退款|退货|取消|refund|return/i.test(question)) return { operation: 'returns' };
  if (/国家|国家销售|country|countries|market/i.test(question)) {
    return { operation: 'top_countries', metric: question.includes('订单') ? 'orders' : 'sales' };
  }
  if (/商品|产品|畅销|销量|product|item/i.test(question)) {
    return { operation: 'top_products', metric: question.includes('订单') ? 'orders' : question.includes('数量') ? 'units' : 'sales' };
  }
  if (/月度|每月|趋势|月份|monthly|trend/i.test(question)) return { operation: 'monthly_trend' };
  if (/销售|营收|收入|订单|客户|总览|概况|sales|revenue|order/i.test(question)) {
    return { operation: 'overview' };
  }
  return undefined;
}

function summarizeRetail(content: string): string {
  try {
    const result = JSON.parse(content) as {
      operation?: string;
      source?: string;
      periodStart?: string;
      periodEnd?: string;
      summary?: Record<string, number>;
      results?: Array<Record<string, string | number>>;
      monthly?: Array<Record<string, string | number>>;
    };
    const source = result.source || 'UCI Online Retail';
    if (result.operation === 'overview' && result.summary) {
      const summary = result.summary;
      return source + ' 数据概况：' + (summary.rows ?? 0).toLocaleString('zh-CN') +
        ' 条交易行，' + (summary.orders ?? 0).toLocaleString('zh-CN') +
        ' 个订单，' + (summary.customers ?? 0).toLocaleString('zh-CN') +
        ' 个客户；销售额 ' + money.format(summary.salesGbp ?? 0) +
        '，退款率 ' + (summary.refundRatePercent ?? 0) +
        '%。数据时间范围为 ' + result.periodStart + ' 至 ' + result.periodEnd + '。';
    }
    if (result.operation === 'top_countries') {
      const rows = result.results ?? [];
      const top = rows.slice(0, 5).map((row) => {
        return String(row.country) + ' ' + money.format(Number(row.salesGbp ?? 0));
      }).join('；');
      return '按销售额排名的国家：' + top + '。';
    }
    if (result.operation === 'top_products') {
      const rows = result.results ?? [];
      const top = rows.slice(0, 5).map((row) => {
        return String(row.description || row.stockCode) + ' ' + money.format(Number(row.salesGbp ?? 0));
      }).join('；');
      return '按销售额排名的商品：' + top + '。';
    }
    if (result.operation === 'monthly_trend') {
      const rows = result.results ?? [];
      const latest = rows.slice(-3).map((row) => {
        return String(row.month) + ' ' + money.format(Number(row.salesGbp ?? 0));
      }).join('；');
      return '月度销售额共 ' + rows.length + ' 个月。最近月份：' + latest + '。';
    }
    if (result.operation === 'returns' && result.summary) {
      const summary = result.summary;
      return '退款及取消概况：退款金额 ' + money.format(summary.refundsGbp ?? 0) +
        '，退回数量 ' + (summary.returnUnits ?? 0).toLocaleString('zh-CN') +
        ' 件，取消订单 ' + (summary.cancelledInvoices ?? 0).toLocaleString('zh-CN') +
        ' 单，占销售额 ' + (summary.refundRatePercent ?? 0) + '%。';
    }
    if (result.operation === 'country_summary') {
      const rows = result.results ?? [];
      if (rows.length === 0) return '没有找到该国家的数据，请检查国家名称。';
      const row = rows[0];
      return String(row.country) + '：销售额 ' + money.format(Number(row.salesGbp ?? 0)) +
        '，订单 ' + Number(row.orders ?? 0).toLocaleString('zh-CN') +
        ' 单，销量 ' + Number(row.unitsSold ?? 0).toLocaleString('zh-CN') + ' 件。';
    }
    if (result.operation === 'product_search') {
      const rows = result.results ?? [];
      if (rows.length === 0) return '没有找到匹配的商品。';
      const top = rows.slice(0, 5).map((row) => {
        return String(row.description || row.stockCode) + ' ' + money.format(Number(row.salesGbp ?? 0));
      }).join('；');
      return '匹配商品：' + top + '。';
    }
  } catch {
    return '已读取真实零售数据，详细计算结果见右侧执行轨迹。';
  }
  return '已读取真实零售数据，详细计算结果见右侧执行轨迹。';
}
export class ScriptedProvider implements ModelProvider {
  async generate(
    messages: readonly ChatMessage[],
    _tools: readonly ToolDescription[],
    signal: AbortSignal,
  ): Promise<ModelReply> {
    signal.throwIfAborted();
    const latest = messages.at(-1);

    if (latest?.role === 'tool') {
      return {
        type: 'message',
        content:
          latest.name === 'retail_analytics'
            ? summarizeRetail(latest.content)
            : '计算器返回：' + latest.content,
      };
    }

    const latestUser = [...messages].reverse().find((message) => {
      return message.role === 'user';
    });
    const question = latestUser?.content ?? '';
    const expression = arithmeticPattern.exec(question);

    if (expression) {
      const operator =
        expression[2] === '+' || expression[2] === '-'
          ? expression[2]
          : expression[2] === '*'
            ? '*'
            : '/';
      return {
        type: 'tool_calls',
        toolCalls: [
          {
            id: randomUUID(),
            name: 'calculator',
            input: {
              left: Number(expression[1]),
              operator,
              right: Number(expression[3]),
            },
          },
        ],
      };
    }

    const retailInput = retailOperation(question);
    if (retailInput) {
      return {
        type: 'tool_calls',
        toolCalls: [
          {
            id: randomUUID(),
            name: 'retail_analytics',
            input: retailInput,
          },
        ],
      };
    }

    return {
      type: 'message',
      content:
        '我可以查询真实零售数据。你可以问销售总览、月度趋势、哪个国家销售额最高、畅销商品或退款情况。',
    };
  }
}