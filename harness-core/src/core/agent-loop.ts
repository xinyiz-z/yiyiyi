import type { SessionStore } from './session-store.js';
import { toChatMessages } from './event-history.js';
import type { ModelProvider, ToolCall } from './types.js';
import type { ToolRegistry } from '../tools/tool-registry.js';

export interface AgentLoopOptions {
  maxToolRounds?: number;
}

export class AgentLoop {
  private readonly maxToolRounds: number;

  constructor(
    private readonly provider: ModelProvider,
    private readonly tools: ToolRegistry,
    private readonly sessions: SessionStore,
    options: AgentLoopOptions = {},
  ) {
    this.maxToolRounds = options.maxToolRounds ?? 5;
    if (!Number.isInteger(this.maxToolRounds) || this.maxToolRounds < 1) {
      throw new Error('maxToolRounds must be a positive integer');
    }
  }

  async run(
    sessionId: string,
    input: string,
    signal: AbortSignal,
  ): Promise<string> {
    const userInput = input.trim();
    if (!userInput) throw new Error('Input cannot be empty');
    signal.throwIfAborted();

    await this.sessions.append(sessionId, {
      type: 'user_message',
      content: userInput,
    });
    const messages = toChatMessages(await this.sessions.read(sessionId));
    const descriptions = this.tools.listDescriptions();
    let toolRounds = 0;

    while (true) {
      signal.throwIfAborted();
      const reply = await this.provider.generate(messages, descriptions, signal);

      if (reply.type === 'message') {
        await this.sessions.append(sessionId, {
          type: 'assistant_message',
          content: reply.content,
        });
        return reply.content;
      }

      if (reply.toolCalls.length === 0) {
        throw new Error('The model returned an empty tool call batch');
      }
      if (toolRounds >= this.maxToolRounds) {
        throw new Error('The agent exceeded its tool round limit');
      }

      await this.sessions.append(sessionId, {
        type: 'assistant_tool_calls',
        toolCalls: reply.toolCalls,
      });
      messages.push({
        role: 'assistant',
        content: '',
        toolCalls: reply.toolCalls,
      });
      toolRounds += 1;

      for (const call of reply.toolCalls) {
        signal.throwIfAborted();
        const result = await this.runTool(sessionId, call, signal);
        messages.push({
          role: 'tool',
          toolCallId: call.id,
          name: call.name,
          content: result.content,
          isError: result.isError,
        });
      }
    }
  }

  private async runTool(
    sessionId: string,
    call: ToolCall,
    signal: AbortSignal,
  ): Promise<{ content: string; isError: boolean }> {
    try {
      const content = await this.tools.execute(
        call,
        { sessionId },
        signal,
      );
      await this.sessions.append(sessionId, {
        type: 'tool_result',
        callId: call.id,
        name: call.name,
        content,
        isError: false,
      });
      return { content, isError: false };
    } catch (error) {
      if (signal.aborted) throw error;
      const content =
        error instanceof Error ? error.message : 'Unknown tool error';
      await this.sessions.append(sessionId, {
        type: 'tool_result',
        callId: call.id,
        name: call.name,
        content,
        isError: true,
      });
      return { content, isError: true };
    }
  }
}
