import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import type { ThreadSessionsFile, ThreadSession, DMSession, ResumeEntry } from './types.js';

interface ThreadSessionState {
  version: 1;
  threads: Map<string, ThreadSession>;
}

type Action =
  | { type: 'CREATE'; payload: ThreadSession }
  | { type: 'UPDATE_PATH'; threadId: string; path: string }
  | { type: 'UPDATE_NAME'; threadId: string; name: string }
  | { type: 'UPDATE_ACTIVITY'; threadId: string }
  | { type: 'DELETE'; threadId: string };

export class ThreadSessionStore {
  private state: ThreadSessionState = { version: 1, threads: new Map() };
  private dmState = new Map<string, DMSession>();
  private filePath: string | null = null;
  private persistTimer: NodeJS.Timeout | null = null;
  private isInitialized = false;

  initialize(filePath: string): void {
    if (this.isInitialized) return;
    this.filePath = filePath;

    try {
      const raw = JSON.parse(readFileSync(filePath, 'utf-8')) as any;
      if (raw.version !== 1) {
        console.warn('Unknown thread-sessions.json version:', raw.version);
      } else {
        for (const [threadId, data] of Object.entries(raw.threads as ThreadSessionsFile['threads'])) {
          this.state.threads.set(threadId, {
            threadId,
            channelId: data.channelId,
            // Support legacy 'sessionId' field for migration
            harnessSessionPath: (data as any).harnessSessionPath || (data as any).sessionId || null,
            harnessType: data.harnessType,
            processSessionId: null,
            name: data.name || 'Untitled Session',
            dateCreated: new Date(data.dateCreated),
            dateUpdated: new Date(data.dateUpdated),
          });
        }
        for (const [userId, data] of Object.entries(raw.dmSessions ?? {})) {
          const d = data as any;
          this.dmState.set(userId, {
            userId,
            harnessSessionPath: d.harnessSessionPath || null,
            harnessType: d.harnessType,
            processSessionId: null,
            name: d.name || 'Untitled DM Session',
            dateCreated: new Date(d.dateCreated),
            dateUpdated: new Date(d.dateUpdated),
          });
        }
        console.log(`ThreadSessionStore: loaded ${this.state.threads.size} thread sessions, ${this.dmState.size} DM sessions`);
      }
    } catch {
      console.log('ThreadSessionStore: starting fresh (no persistence file)');
    }

    this.isInitialized = true;
  }

  getById(threadId: string): ThreadSession | undefined {
    return this.state.threads.get(threadId);
  }

  getAll(): ThreadSession[] {
    return Array.from(this.state.threads.values());
  }

  dispatch(action: Action): void {
    if (!this.isInitialized) throw new Error('ThreadSessionStore not initialized');
    const now = new Date();

    switch (action.type) {
      case 'CREATE':
        this.state.threads.set(action.payload.threadId, action.payload);
        break;
      case 'UPDATE_PATH': {
        const s = this.state.threads.get(action.threadId);
        if (s) { s.harnessSessionPath = action.path; s.dateUpdated = now; }
        break;
      }
      case 'UPDATE_NAME': {
        const s = this.state.threads.get(action.threadId);
        if (s) { s.name = action.name; s.dateUpdated = now; }
        break;
      }
      case 'UPDATE_ACTIVITY': {
        const s = this.state.threads.get(action.threadId);
        if (s) { s.dateUpdated = now; }
        break;
      }
      case 'DELETE':
        this.state.threads.delete(action.threadId);
        break;
    }

    this.schedulePersist();
  }

  private schedulePersist(): void {
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => this.persist(), 100);
  }

  persistDMSession(userId: string, session: DMSession): void {
    this.dmState.set(userId, session);
    this.schedulePersist();
  }

  archiveDMSession(userId: string, session: DMSession): void {
    // Archive with unique key so user can have multiple sessions in history
    const archiveKey = `${userId}-${session.dateCreated.getTime()}`;
    this.dmState.set(archiveKey, session);
    this.schedulePersist();
  }

  getPersistedDMSessions(): Map<string, DMSession> {
    return this.dmState;
  }

  getRecentEntries(limit: number): ResumeEntry[] {
    const threads: ResumeEntry[] = Array.from(this.state.threads.values()).map(t => ({
      kind: 'thread',
      id: t.threadId,
      name: t.name,
      harnessType: t.harnessType,
      harnessSessionPath: t.harnessSessionPath,
      dateUpdated: t.dateUpdated,
    }));
    const dms: ResumeEntry[] = Array.from(this.dmState.entries()).map(([key, d]) => ({
      kind: 'dm',
      id: key, // Use the full key (userId or userId-timestamp for archived)
      name: d.name,
      harnessType: d.harnessType,
      harnessSessionPath: d.harnessSessionPath,
      dateUpdated: d.dateUpdated,
    }));
    return [...threads, ...dms]
      .sort((a, b) => b.dateUpdated.getTime() - a.dateUpdated.getTime())
      .slice(0, limit);
  }

  private persist(): void {
    if (!this.filePath) return;
    const data: ThreadSessionsFile = { version: 1, threads: {}, dmSessions: {} };
    for (const [threadId, t] of this.state.threads) {
      data.threads[threadId] = {
        harnessSessionPath: t.harnessSessionPath ?? '',
        channelId: t.channelId,
        harnessType: t.harnessType,
        name: t.name,
        dateCreated: t.dateCreated.toISOString(),
        dateUpdated: t.dateUpdated.toISOString(),
      };
    }
    for (const [userId, d] of this.dmState) {
      data.dmSessions![userId] = {
        harnessSessionPath: d.harnessSessionPath ?? '',
        harnessType: d.harnessType,
        name: d.name,
        dateCreated: d.dateCreated.toISOString(),
        dateUpdated: d.dateUpdated.toISOString(),
      };
    }
    try {
      mkdirSync(dirname(this.filePath), { recursive: true });
      writeFileSync(this.filePath, JSON.stringify(data, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to persist thread sessions:', err);
    }
  }
}

export const threadSessionStore = new ThreadSessionStore();

export function deriveSessionName(message: string): string {
  return message
    .replace(/\s+/g, ' ')
    .replace(/\n/g, ' ')
    .trim()
    .slice(0, 50);
}
