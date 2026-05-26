import type { DMSession } from './types.js';
import { processManager } from '../process-management/index.js';
import { threadSessionStore, deriveSessionName } from './store.js';
import type { HarnessType } from '../setup/types.js';

const dmSessions = new Map<string, DMSession>();

export function getDMSession(userId: string): DMSession | undefined {
  return dmSessions.get(userId);
}

export function archiveSession(userId: string, session: DMSession): void {
  if (session.harnessSessionPath) {
    threadSessionStore.archiveDMSession(userId, session);
  }
}

export function createDMSession(userId: string, harnessType: HarnessType): DMSession {
  const now = new Date();
  const session: DMSession = {
    userId,
    harnessSessionPath: null,
    harnessType,
    processSessionId: null,
    name: 'Untitled DM Session',
    dateCreated: now,
    dateUpdated: now,
  };
  dmSessions.set(userId, session);
  threadSessionStore.persistDMSession(userId, session);
  return session;
}

export function setDMSessionPath(userId: string, path: string): void {
  const s = dmSessions.get(userId);
  if (s) {
    s.harnessSessionPath = path;
    s.dateUpdated = new Date();
    threadSessionStore.persistDMSession(userId, s);
  }
}

export function setDMSessionName(userId: string, message: string): void {
  const s = dmSessions.get(userId);
  if (s && s.name === 'Untitled DM Session') {
    s.name = deriveSessionName(message);
    s.dateUpdated = new Date();
    threadSessionStore.persistDMSession(userId, s);
  }
}

export function updateDMActivity(userId: string): void {
  const s = dmSessions.get(userId);
  if (s) {
    s.dateUpdated = new Date();
    threadSessionStore.persistDMSession(userId, s);
  }
}

export function setDMProcessSessionId(userId: string, sessionId: string): void {
  const s = dmSessions.get(userId);
  if (s) s.processSessionId = sessionId;
}

export async function killDMProcess(userId: string): Promise<void> {
  const s = dmSessions.get(userId);
  if (s?.processSessionId) {
    const proc = processManager.getBySessionId(s.processSessionId);
    if (proc) await processManager.kill(proc);
    s.processSessionId = null;
  }
}

export async function deleteDMSession(userId: string): Promise<void> {
  await killDMProcess(userId);
  dmSessions.delete(userId);
}

export function loadDMSession(userId: string, session: DMSession): void {
  dmSessions.set(userId, session);
}

export function allDMSessions(): DMSession[] {
  return Array.from(dmSessions.values());
}
