import { randomUUID } from 'node:crypto';
import type {
  ChatMessage,
  ModelProvider,
  ModelReply,
  ToolDescription,
} from '../core/types.js';

const arithmeticPattern =
  /(-?\d+(?:\.\d+)?)\s*([+\-*\/])\s*(-?\d+(?:\.\d+)?)/;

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
        content: '计算器返回：' + latest.content,
      };
    }

    const latestUser = [...messages].reverse().find((message) => {
      return message.role === 'user';
    });
    const expression = arithmeticPattern.exec(latestUser?.content ?? '');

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

    return {
      type: 'message',
      content:
        '这是一个本地 ScriptedProvider 示例。试试输入“计算 12 * 3”，观察模型如何请求工具。',
    };
  }
}
