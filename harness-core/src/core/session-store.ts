export type NewSessionEvent =
  | { type: 'user_message'; content: string }
  | { type: 'assistant_message'; content: string }
  | {
      type: 'assistant_tool_calls';
      toolCalls: Array<{ id: string; name: string; input: unknown }>;
    }
  | {
      type: 'tool_result';
      callId: string;
      name: string;
      content: string;
      isError: boolean;
    };

export type SessionEvent = NewSessionEvent & {
  sessionId: string;
  sequence: number;
  createdAt: string;
};

export interface SessionStore {
  append(sessionId: string, event: NewSessionEvent): Promise<SessionEvent>;
  read(sessionId: string): Promise<SessionEvent[]>;
}
