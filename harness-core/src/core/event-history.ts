import type { ChatMessage } from './types.js';
import type { SessionEvent } from './session-store.js';

export function toChatMessages(events: readonly SessionEvent[]): ChatMessage[] {
  return events.map((event): ChatMessage => {
    switch (event.type) {
      case 'user_message':
        return { role: 'user', content: event.content };
      case 'assistant_message':
        return { role: 'assistant', content: event.content };
      case 'assistant_tool_calls':
        return { role: 'assistant', content: '', toolCalls: event.toolCalls };
      case 'tool_result':
        return {
          role: 'tool',
          toolCallId: event.callId,
          name: event.name,
          content: event.content,
          isError: event.isError,
        };
    }
  });
}
