import type { ThreadSession } from './types.js';
import { threadSessionStore, deriveSessionName } from './store.js';
import { processManager } from '../process-management/index.js';
import { loadDMSession } from './dm-session.js';

export function initialize(persistencePath: string): void {
  threadSessionStore.initialize(persistencePath);
  for (const [userId, session] of threadSessionStore.getPersistedDMSessions()) {
    loadDMSession(userId, session);
  }
}

export function getThreadSession(threadId: string): ThreadSession | undefined {
  return threadSessionStore.getById(threadId);
}

export function createThreadSession(
  threadId: string,
  channelId: string,
  harnessType: 'gemini-acp' | 'pi-agent-rpc',
  harnessSessionPath?: string,
  initialMessage?: string
): ThreadSession {
  const now = new Date();
  const session: ThreadSession = {
    threadId,
    channelId,
    harnessSessionPath: harnessSessionPath ?? null,
    harnessType,
    processSessionId: null,
    name: initialMessage ? deriveSessionName(initialMessage) : 'Untitled Session',
    dateCreated: now,
    dateUpdated: now,
  };
  threadSessionStore.dispatch({ type: 'CREATE', payload: session });
  return session;
}

export function setThreadSessionPath(threadId: string, path: string): void {
  threadSessionStore.dispatch({ type: 'UPDATE_PATH', threadId, path });
}

export function setThreadSessionName(threadId: string, name: string): void {
  threadSessionStore.dispatch({ type: 'UPDATE_NAME', threadId, name });
}

export function setThreadProcessSessionId(threadId: string, sessionId: string): void {
  const s = threadSessionStore.getById(threadId);
  if (s) {
    s.processSessionId = sessionId;
    s.dateUpdated = new Date();
  }
}

export function updateThreadActivity(threadId: string): void {
  threadSessionStore.dispatch({ type: 'UPDATE_ACTIVITY', threadId });
}

export async function deleteThreadSession(threadId: string): Promise<void> {
  const s = threadSessionStore.getById(threadId);
  if (s?.processSessionId) {
    const proc = processManager.getBySessionId(s.processSessionId);
    if (proc) await processManager.kill(proc);
  }
  threadSessionStore.dispatch({ type: 'DELETE', threadId });
}

export function allThreadSessions(): ThreadSession[] {
  return threadSessionStore.getAll();
}

export function getRecentSessions(limit: number = 10): ThreadSession[] {
  return threadSessionStore
    .getAll()
    .sort((a, b) => b.dateUpdated.getTime() - a.dateUpdated.getTime())
    .slice(0, limit);
}
