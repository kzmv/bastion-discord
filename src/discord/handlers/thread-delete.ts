import type { AnyThreadChannel } from 'discord.js';
import { deleteThreadSession } from '../../session-registry/index.js';

export async function handleThreadDelete(thread: AnyThreadChannel): Promise<void> {
  await deleteThreadSession(thread.id);
}
