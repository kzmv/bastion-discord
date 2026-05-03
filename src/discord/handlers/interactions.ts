import {
  ButtonInteraction, StringSelectMenuInteraction,
  TextChannel, ThreadChannel, ThreadAutoArchiveDuration, Guild,
} from 'discord.js';
import type { ResolvedConfig } from '../../config.js';
import {
  getDMSession, createDMSession, setDMSessionPath,
  getThreadSession, createThreadSession, allThreadSessions,
  threadSessionStore,
} from '../../session-registry/index.js';
import { processManager } from '../../process-management/index.js';
import { executeDMTurn } from './dm-message.js';

export async function handleButton(
  interaction: ButtonInteraction,
  guild: Guild,
  config: ResolvedConfig,
): Promise<void> {
  const parts = interaction.customId.split(':');
  const [action, questionId] = parts;

  if (!action.startsWith('q-')) return;

  const session = interaction.channel?.isDMBased()
    ? getDMSession(interaction.user.id)
    : getThreadSession(interaction.channelId);

  const proc = session?.processSessionId
    ? processManager.getBySessionId(session.processSessionId)
    : undefined;

  if (!proc?.isAlive) {
    await interaction.reply({ content: 'No active session.', ephemeral: true });
    return;
  }

  const answer = action === 'q-allow' ? 'yes' : 'no';
  await proc.communicator.respondToQuestion(questionId, answer);
  await interaction.update({
    content: `${interaction.message.content}\n${action === 'q-allow' ? '✅ Allowed' : '❌ Denied'}`,
    components: [],
  });
}

export async function handleSelectMenu(
  interaction: StringSelectMenuInteraction,
  guild: Guild,
  config: ResolvedConfig,
): Promise<void> {
  if (!interaction.customId.startsWith('resume-select:')) return;

  // customId format: resume-select:<userId>:<message>
  const parts = interaction.customId.split(':');
  const message = parts.slice(2).join(':') || undefined;

  // value format: kind:id  (kind = 'thread' | 'dm')
  const value = interaction.values[0];
  const colonIdx = value.indexOf(':');
  const kind = value.slice(0, colonIdx) as 'thread' | 'dm';
  const id = value.slice(colonIdx + 1);

  const isDM = interaction.channel?.isDMBased() ?? false;

  // Resolve the ResumeEntry
  const entries = threadSessionStore.getRecentEntries(100);
  const entry = entries.find(e => e.kind === kind && e.id === id);
  if (!entry) {
    await interaction.update({ content: 'Session not found.', components: [] });
    return;
  }

  if (isDM) {
    const suffix = message ? ` — sending your message now` : ` — send a message to continue`;
    await interaction.update({ content: `✅ Resumed **${entry.name}** in this DM${suffix}`, components: [] });
    if (message) {
      await executeDMTurn(
        interaction.user.id,
        interaction.channel as any,
        message,
        config,
        entry.harnessSessionPath ?? undefined,
      );
    } else {
      let dmSession = getDMSession(interaction.user.id);
      if (!dmSession) dmSession = createDMSession(interaction.user.id, config.harness.type);
      if (entry.harnessSessionPath) setDMSessionPath(interaction.user.id, entry.harnessSessionPath);
    }
    return;
  }

  // Channel/thread: check for existing thread with same harness session
  if (entry.harnessSessionPath) {
    const existing = allThreadSessions().find(s => s.harnessSessionPath === entry.harnessSessionPath);
    if (existing) {
      const existingThread = await guild.channels.fetch(existing.threadId).catch(() => null);
      if (existingThread) {
        await interaction.update({ content: `Session already has a thread: ${existingThread}`, components: [] });
        if (message) await (existingThread as ThreadChannel).send(message);
        return;
      }
    }
  }

  const channel = interaction.channel as TextChannel;
  const thread = await channel.threads.create({
    name: entry.name.slice(0, 100),
    autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek,
    reason: 'bastion-discord: /resume select',
  });
  createThreadSession(thread.id, channel.id, entry.harnessType, entry.harnessSessionPath ?? undefined);
  await interaction.update({ content: `Resumed in ${thread}`, components: [] });
  if (message) await thread.send(message);
}
