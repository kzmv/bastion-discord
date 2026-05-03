import { ChatInputCommandInteraction, Guild, TextChannel, ThreadChannel, ThreadAutoArchiveDuration } from 'discord.js';
import type { ResolvedConfig } from '../../../config.js';
import { getDMSession, allThreadSessions, createThreadSession } from '../../../session-registry/index.js';
import { isAuthorized } from '../../auth.js';

export async function handleThread(interaction: ChatInputCommandInteraction, guild: Guild, config: ResolvedConfig): Promise<void> {
  if (!await isAuthorized(guild, interaction.user.id, config.access.allowedRoles)) {
    await interaction.reply({ content: 'Not authorized.', ephemeral: true }); return;
  }
  if (!interaction.channel?.isDMBased()) {
    await interaction.reply({ content: 'Use /thread inside a DM to promote the session to a server thread.', ephemeral: true }); return;
  }
  const session = getDMSession(interaction.user.id);
  if (!session?.harnessSessionPath) {
    await interaction.reply({ content: 'No active DM session with a saved path yet. Send a message first.', ephemeral: true }); return;
  }
  const channelId = interaction.options.getString('channel-id') ?? config.discord.defaultChannelId;
  if (!channelId) {
    await interaction.reply({ content: 'No channel specified and no `discord.defaultChannelId` set in config.', ephemeral: true }); return;
  }
  await interaction.deferReply({ ephemeral: true });
  const channel = await guild.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased()) {
    await interaction.editReply({ content: `Channel \`${channelId}\` not found or is not a text channel.` }); return;
  }
  const existing = allThreadSessions().find(s => s.harnessSessionPath === session.harnessSessionPath);
  if (existing) {
    const existingThread = await guild.channels.fetch(existing.threadId).catch(() => null);
    if (existingThread) {
      await interaction.editReply({ content: `Session already has a thread: ${existingThread}` });
      const message = interaction.options.getString('message');
      if (message) await (existingThread as ThreadChannel).send(message);
      return;
    }
  }
  const message = interaction.options.getString('message');
  const threadName = (message ?? session.name).replace(/\s+/g, ' ').trim().slice(0, 100);
  const thread = await (channel as TextChannel).threads.create({
    name: threadName,
    autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek,
    reason: `bastion-discord: /thread by ${interaction.user.tag}`,
  });
  createThreadSession(thread.id, channel.id, session.harnessType, session.harnessSessionPath);
  await interaction.editReply({ content: `Session promoted to thread: ${thread}` });
  if (message) await thread.send(message);
}
