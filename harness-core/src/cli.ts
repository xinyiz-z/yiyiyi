import { createInterface } from 'node:readline/promises';
import { resolve } from 'node:path';
import { AgentLoop } from './core/agent-loop.js';
import { createProviderFromEnvironment } from './providers/provider-factory.js';
import { JsonlSessionStore } from './session/jsonl-store.js';
import { calculatorTool } from './tools/calculator.js';
import { retailAnalyticsTool } from './tools/retail-analytics.js';
import { ToolRegistry } from './tools/tool-registry.js';

async function readQuestion(): Promise<string> {
  const terminal = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    return await terminal.question('你: ');
  } finally {
    terminal.close();
  }
}

async function main(): Promise<void> {
  const [, , requestedSessionId, ...questionParts] = process.argv;
  const sessionId = requestedSessionId || 'demo';
  const question = questionParts.join(' ').trim() || (await readQuestion());
  const sessions = new JsonlSessionStore(
    resolve(process.cwd(), 'data', 'sessions'),
  );
  const tools = new ToolRegistry();
  tools.register(calculatorTool);
  tools.register(retailAnalyticsTool);
  const loop = new AgentLoop(
    createProviderFromEnvironment(),
    tools,
    sessions,
    { maxToolRounds: 5 },
  );
  const controller = new AbortController();
  const handleInterrupt = () => {
    controller.abort(new Error('Run cancelled by Ctrl+C'));
  };
  process.once('SIGINT', handleInterrupt);

  try {
    const answer = await loop.run(
      sessionId,
      question,
      controller.signal,
    );
    console.log('Agent: ' + answer);
    console.log('Session: ' + sessionId);
  } finally {
    process.off('SIGINT', handleInterrupt);
  }
}

main().catch((error: unknown) => {
  const message =
    error instanceof Error ? error.message : 'Unknown runtime error';
  console.error('Error: ' + message);
  process.exitCode = 1;
});