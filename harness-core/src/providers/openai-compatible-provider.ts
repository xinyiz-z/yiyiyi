import type {
  ChatMessage,
  ModelProvider,
  ModelReply,
  ToolDescription,
} from '../core/types.js';

export interface OpenAICompatibleProviderOptions {
  apiKey: string;
  baseUrl: string;
  model: string;
}

type WireToolCall = {
  id?: string;
  function?: { name?: string; arguments?: string };
};

type WireResponse = {
  choices?: Array<{
    message?: {
      content?: string | null;
      tool_calls?: WireToolCall[];
    };
  }>;
};

function endpointFromBaseUrl(baseUrl: string): string {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error('LLM_BASE_URL must be a valid HTTP or HTTPS URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('LLM_BASE_URL must use HTTP or HTTPS');
  }
  if (url.search || url.hash) {
    throw new Error('LLM_BASE_URL cannot include a query or fragment');
  }
  if (!url.pathname || url.pathname === '/') url.pathname = '/v1';
  return url.toString().replace(/\/+$/, '') + '/chat/completions';
}

function toWireMessage(message: ChatMessage): Record<string, unknown> {
  if (message.role === 'assistant' && message.toolCalls?.length) {
    return {
      role: 'assistant',
      content: message.content || null,
      tool_calls: message.toolCalls.map((call) => ({
        id: call.id,
        type: 'function',
        function: {
          name: call.name,
          arguments: JSON.stringify(call.input),
        },
      })),
    };
  }
  if (message.role === 'tool') {
    if (!message.toolCallId) {
      throw new Error('Tool history is missing its tool call ID');
    }
    return {
      role: 'tool',
      tool_call_id: message.toolCallId,
      name: message.name,
      content: message.isError
        ? 'Tool error: ' + message.content
        : message.content,
    };
  }
  return { role: message.role, content: message.content };
}

export class OpenAICompatibleProvider implements ModelProvider {
  private readonly endpoint: string;

  constructor(private readonly options: OpenAICompatibleProviderOptions) {
    if (!options.apiKey.trim()) throw new Error('LLM_API_KEY is required');
    if (!options.model.trim()) throw new Error('LLM_MODEL is required');
    this.endpoint = endpointFromBaseUrl(options.baseUrl);
  }

  async generate(
    messages: readonly ChatMessage[],
    tools: readonly ToolDescription[],
    signal: AbortSignal,
  ): Promise<ModelReply> {
    signal.throwIfAborted();
    const requestSignal = AbortSignal.any([
      signal,
      AbortSignal.timeout(60_000),
    ]);
    const response = await fetch(this.endpoint, {
      method: 'POST',
      redirect: 'error',
      headers: {
        authorization: 'Bearer ' + this.options.apiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: this.options.model,
        messages: messages.map(toWireMessage),
        tools: tools.map((tool) => ({
          type: 'function',
          function: {
            name: tool.name,
            description: tool.description,
            parameters: tool.parameters,
          },
        })),
        tool_choice: 'auto',
      }),
      signal: requestSignal,
    });

    if (!response.ok) {
      throw new Error('Model API returned HTTP ' + response.status);
    }

    let payload: WireResponse;
    try {
      payload = (await response.json()) as WireResponse;
    } catch {
      throw new Error('Model API returned invalid JSON');
    }
    const message = payload.choices?.[0]?.message;
    if (!message) throw new Error('Model API response has no assistant message');

    const calls = message.tool_calls ?? [];
    if (calls.length > 0) {
      return {
        type: 'tool_calls',
        toolCalls: calls.map((call) => {
          const name = call.function?.name;
          const args = call.function?.arguments;
          if (!call.id || !name || args === undefined) {
            throw new Error('Model API returned an incomplete tool call');
          }
          let input: unknown;
          try {
            input = JSON.parse(args) as unknown;
          } catch {
            throw new Error('Model API returned invalid tool arguments');
          }
          return { id: call.id, name, input };
        }),
      };
    }

    return { type: 'message', content: message.content ?? '' };
  }
}