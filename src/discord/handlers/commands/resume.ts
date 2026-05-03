import {
  ChatInputCommandInteraction, AutocompleteInteraction, Guild,
  ThreadChannel, ThreadAutoArchiveDuration,
  ActionRowBuilder, StringSelectMenuBuilder,
} from 'discord.js';
import type { ResolvedConfig } from '../../../config.js';
import {
  getDMSession, createDMSession, setDMSessionPath,
  allThreadSessions, createThreadSession,
  threadSessionStore,
} from '../../../session-registry/index.js';
import type { ResumeEntry } from '../../../session-registry/index.js';
import { isAuthorized } from '../../auth.js';
import { executeDMTurn } from '../dm-message.js';
import { getThreadableChannel } from './utils.js';

export async function handleResume(interaction: ChatInputCommandInteraction, guild: Guild, config: ResolvedConfig): Promise<void> {
  if (!await isAuthorized(guild, interaction.user.id, config.access.allowedRoles)) {
    await interaction.reply({ content: 'Not authorized.', ephemeral: true }); return;
  }
  await interaction.deferReply({ ephemeral: true });
  const query = interaction.options.getString('query') ?? '';
  const message = interaction.options.getString('message') ?? undefined;
  const isDM = interaction.channel?.isDMBased() ?? false;

  const allEntries = threadSessionStore.getRecentEntries(20);
  const filtered = query
    ? allEntries.filter(s => s.name.toLowerCase().includes(query.toLowerCase()) || s.id.includes(query))
    : allEntries;
  const top = filtered.slice(0, 10);
  if (top.length === 0) { await interaction.editReply({ content: 'No sessions found.' }); return; }

  if (top.length === 1) {
    await resumeEntry(top[0], interaction, guild, config, isDM, message);
    return;
  }
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`resume-select:${interaction.user.id}:${message ?? ''}`)
    .setPlaceholder('Select a session')
    .addOptions(top.map(s => ({
      label: (s.kind === 'dm' ? '💬 ' : '🧵 ') + s.name.slice(0, 95),
      description: `${s.dateUpdated.toISOString().slice(0, 16)} · ${s.harnessType}`,
      value: `${s.kind}:${s.id}`,
    })));
  await interaction.editReply({
    content: 'Select a session to resume:',
    components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)],
  });
}

export async function resumeEntry(
  entry: ResumeEntry,
  interaction: ChatInputCommandInteraction,
  guild: Guild,
  config: ResolvedConfig,
  isDM: boolean,
  message?: string,
): Promise<void> {
  if (isDM) {
    const suffix = message ? ` — sending your message now` : ` — send a message to continue`;
    await interaction.editReply({ content: `✅ Resumed **${entry.name}** in this DM${suffix}` });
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

  if (entry.harnessSessionPath) {
    const existing = allThreadSessions().find(s => s.harnessSessionPath === entry.harnessSessionPath);
    if (existing) {
      const existingThread = await guild.channels.fetch(existing.threadId).catch(() => null);
      if (existingThread) {
        await interaction.editReply({ content: `Session already has a thread: ${existingThread}` });
        if (message) await (existingThread as ThreadChannel).send(message);
        return;
      }
    }
  }

  const targetChannel = await getThreadableChannel(interaction);
  if (!targetChannel) { await interaction.editReply({ content: 'Could not resolve channel.' }); return; }
  const thread = await targetChannel.threads.create({
    name: entry.name.slice(0, 100),
    autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek,
    reason: `bastion-discord: /resume by ${interaction.user.tag}`,
  });
  createThreadSession(thread.id, targetChannel.id, entry.harnessType, entry.harnessSessionPath ?? undefined);
  await interaction.editReply({ content: `Resumed session in ${thread}` });
  if (message) await thread.send(message);
}

export async function autocompleteResume(interaction: AutocompleteInteraction): Promise<void> {
  const entries = threadSessionStore.getRecentEntries(25);
  const q = interaction.options.getFocused().toLowerCase();
  const filtered = q ? entries.filter(s => s.name.toLowerCase().includes(q)) : entries;
  await interaction.respond(filtered.slice(0, 25).map(s => {
    const date = s.dateUpdated.toISOString().slice(0, 16).replace('T', ' ');
    const prefix = s.kind === 'dm' ? '💬 ' : '🧵 ';
    return { name: `${prefix}${s.name} (${date})`.slice(0, 100), value: `${s.kind}:${s.id}` };
  }));
}
