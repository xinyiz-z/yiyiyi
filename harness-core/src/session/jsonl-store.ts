import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type {
  NewSessionEvent,
  SessionEvent,
  SessionStore,
} from '../core/session-store.js';

export class JsonlSessionStore implements SessionStore {
  private readonly directory: string;
  private readonly pendingWrites = new Map<string, Promise<void>>();

  constructor(directory: string) {
    this.directory = resolve(directory);
  }

  async read(sessionId: string): Promise<SessionEvent[]> {
    const file = this.filePath(sessionId);
    try {
      const contents = await readFile(file, 'utf8');
      return contents
        .split(/\r?\n/)
        .filter((line) => line.length > 0)
        .map((line) => JSON.parse(line) as SessionEvent);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
  }

  async append(
    sessionId: string,
    event: NewSessionEvent,
  ): Promise<SessionEvent> {
    const file = this.filePath(sessionId);
    const previous = this.pendingWrites.get(sessionId) ?? Promise.resolve();
    let release: () => void = () => undefined;
    const current = new Promise<void>((resolveWrite) => {
      release = resolveWrite;
    });
    this.pendingWrites.set(sessionId, current);

    await previous;
    try {
      await mkdir(this.directory, { recursive: true });
      const existing = await this.read(sessionId);
      const persisted: SessionEvent = {
        ...event,
        sessionId,
        sequence: existing.length + 1,
        createdAt: new Date().toISOString(),
      };
      await appendFile(file, JSON.stringify(persisted) + '\n', 'utf8');
      return persisted;
    } finally {
      release();
      if (this.pendingWrites.get(sessionId) === current) {
        this.pendingWrites.delete(sessionId);
      }
    }
  }

  private filePath(sessionId: string): string {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(sessionId)) {
      throw new Error('Session ID may contain only letters, digits, _ and -');
    }
    return join(this.directory, sessionId + '.jsonl');
  }
}
