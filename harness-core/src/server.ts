import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { AgentLoop } from './core/agent-loop.js';
import type { SessionEvent } from './core/session-store.js';
import { createProviderFromEnvironment } from './providers/provider-factory.js';
import { JsonlSessionStore } from './session/jsonl-store.js';
import { calculatorTool } from './tools/calculator.js';
import { loadRetailDataset, retailAnalyticsTool, retailOverview } from './tools/retail-analytics.js';
import { ToolRegistry } from './tools/tool-registry.js';

class HttpError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
  }
}

const webRoot = fileURLToPath(new URL('./web/', import.meta.url));
const sessionStore = new JsonlSessionStore(
  fileURLToPath(new URL('../data/sessions/', import.meta.url)),
);
const tools = new ToolRegistry();
tools.register(calculatorTool);
tools.register(retailAnalyticsTool);
const provider = createProviderFromEnvironment();
const agent = new AgentLoop(provider, tools, sessionStore, {
  maxToolRounds: 5,
});
const activeSessions = new Set<string>();
const staticFiles: Record<string, [string, string]> = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
};

function sendJson(
  response: ServerResponse,
  statusCode: number,
  payload: unknown,
): void {
  response.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  response.end(JSON.stringify(payload));
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    length += buffer.length;
    if (length > 32_768) throw new HttpError('Request body is too large', 413);
    chunks.push(buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw new HttpError('Request body must be valid JSON', 400);
  }
}

function requestInput(value: unknown): { sessionId: string; message: string } {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError('Request body must be an object', 400);
  }
  const body = value as Record<string, unknown>;
  if (
    typeof body.sessionId !== 'string' ||
    !/^[A-Za-z0-9_-]{1,64}$/.test(body.sessionId)
  ) {
    throw new HttpError('sessionId is invalid', 400);
  }
  if (
    typeof body.message !== 'string' ||
    body.message.trim().length === 0 ||
    body.message.length > 16_000
  ) {
    throw new HttpError('message must contain 1 to 16000 characters', 400);
  }
  return { sessionId: body.sessionId, message: body.message.trim() };
}

async function handleChat(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const { sessionId, message } = requestInput(await readJson(request));
  if (activeSessions.has(sessionId)) {
    throw new HttpError('This session already has a running turn', 409);
  }
  activeSessions.add(sessionId);
  const controller = new AbortController();
  const cancelOnDisconnect = () => {
    if (!response.writableEnded) {
      controller.abort(new Error('Browser disconnected'));
    }
  };
  response.once('close', cancelOnDisconnect);

  try {
    const previousEvents = await sessionStore.read(sessionId);
    const answer = await agent.run(
      sessionId,
      message,
      AbortSignal.any([controller.signal, AbortSignal.timeout(120_000)]),
    );
    const allEvents = await sessionStore.read(sessionId);
    const events: SessionEvent[] = allEvents.slice(previousEvents.length);
    sendJson(response, 200, { answer, events });
  } finally {
    response.off('close', cancelOnDisconnect);
    activeSessions.delete(sessionId);
  }
}

async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const url = new URL(request.url ?? '/', 'http://localhost');

  if (request.method === 'GET' && url.pathname === '/api/retail/overview') {
    const data = await loadRetailDataset();
    sendJson(response, 200, retailOverview(data));
    return;
  }

  if (request.method === 'GET' && url.pathname === '/api/health') {
    sendJson(response, 200, {
      status: 'ok',
      provider: process.env.LLM_API_KEY?.trim()
        ? 'OpenAI-compatible API'
        : 'Scripted demo',
    });
    return;
  }

  if (request.method === 'GET') {
    const sessionMatch = /^\/api\/sessions\/([A-Za-z0-9_-]{1,64})$/.exec(
      url.pathname,
    );
    if (sessionMatch) {
      const events = await sessionStore.read(sessionMatch[1]);
      sendJson(response, 200, { events });
      return;
    }
  }

  if (request.method === 'POST' && url.pathname === '/api/chat') {
    await handleChat(request, response);
    return;
  }

  if (request.method === 'GET') {
    const file = staticFiles[url.pathname];
    if (file) {
      const content = await readFile(join(webRoot, file[0]));
      response.writeHead(200, {
        'content-type': file[1],
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
      response.end(content);
      return;
    }
  }

  throw new HttpError('Not found', 404);
}

const host = process.env.HARNESS_HOST?.trim() || '127.0.0.1';
const port = Number(process.env.HARNESS_PORT || 4311);
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error('HARNESS_PORT must be between 1 and 65535');
}

const server = createServer((request, response) => {
  void handleRequest(request, response).catch((error: unknown) => {
    if (response.headersSent) {
      response.destroy();
      return;
    }
    const statusCode = error instanceof HttpError ? error.statusCode : 500;
    const message =
      error instanceof Error ? error.message : 'Unexpected server error';
    sendJson(response, statusCode, { error: message });
  });
});

server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code === 'EADDRINUSE') {
    console.error(
      'Port ' + port + ' is already in use; set HARNESS_PORT to choose another port',
    );
  } else {
    console.error(error.message);
  }
  process.exitCode = 1;
});

server.listen(port, host, () => {
  console.log('Harness Core is ready at http://' + host + ':' + port);
  console.log('Provider: ' + (process.env.LLM_API_KEY?.trim() ? 'API' : 'offline demo'));
});
