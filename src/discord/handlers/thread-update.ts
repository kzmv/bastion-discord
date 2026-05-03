import type { AnyThreadChannel } from 'discord.js';
import { getThreadSession, setThreadSessionName } from '../../session-registry/index.js';

export function handleThreadUpdate(oldThread: AnyThreadChannel, newThread: AnyThreadChannel): void {
  if (oldThread.name === newThread.name) return;
  const session = getThreadSession(newThread.id);
  if (!session) return;
  setThreadSessionName(newThread.id, newThread.name);
}
