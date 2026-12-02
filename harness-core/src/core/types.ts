export interface ToolCall {
  id: string;
  name: string;
  input: unknown;
}

export interface ToolDescription {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'tool';
  content: string;
  toolCallId?: string;
  name?: string;
  toolCalls?: ToolCall[];
  isError?: boolean;
}

export type ModelReply =
  | { type: 'message'; content: string }
  | { type: 'tool_calls'; toolCalls: ToolCall[] };

export interface ModelProvider {
  generate(
    messages: readonly ChatMessage[],
    tools: readonly ToolDescription[],
    signal: AbortSignal,
  ): Promise<ModelReply>;
}

export interface ToolContext {
  sessionId: string;
}

export interface AgentTool extends ToolDescription {
  execute(
    input: unknown,
    context: ToolContext,
    signal: AbortSignal,
  ): Promise<string>;
}