import { ChatInputCommandInteraction, Guild, ThreadAutoArchiveDuration } from 'discord.js';
import type { ResolvedConfig } from '../../../config.js';
import { getDMSession, deleteDMSession, createThreadSession } from '../../../session-registry/index.js';
import { isAuthorized } from '../../auth.js';
import { executeDMTurn } from '../dm-message.js';
import { getThreadableChannel } from './utils.js';

export async function handleNew(interaction: ChatInputCommandInteraction, guild: Guild, config: ResolvedConfig): Promise<void> {
  if (!await isAuthorized(guild, interaction.user.id, config.access.allowedRoles)) {
    await interaction.reply({ content: 'Not authorized.', ephemeral: true }); return;
  }
  if (interaction.channel?.isDMBased()) {
    await interaction.deferReply({ ephemeral: true });
    const existing = getDMSession(interaction.user.id);
    if (existing) await deleteDMSession(interaction.user.id);
    const message = interaction.options.getString('message') ?? undefined;
    const suffix = message ? ' — sending your message now' : '. Send a message to begin.';
    await interaction.editReply({ content: `✅ New DM session started${suffix}` });
    if (message) {
      await executeDMTurn(interaction.user.id, interaction.channel as any, message, config);
    }
    return;
  }
  if (!interaction.channel?.isTextBased()) {
    await interaction.reply({ content: 'Use /new in a server text channel.', ephemeral: true }); return;
  }
  await interaction.deferReply({ ephemeral: true });
  const message = interaction.options.getString('message') ?? undefined;
  const targetChannel = await getThreadableChannel(interaction);
  if (!targetChannel) { await interaction.editReply({ content: 'Could not resolve channel.' }); return; }
  const threadName = message
    ? message.replace(/\s+/g, ' ').trim().slice(0, 50)
    : `session · ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`;
  const thread = await targetChannel.threads.create({
    name: threadName,
    autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek,
    reason: `bastion-discord: /new by ${interaction.user.tag}`,
  });
  createThreadSession(thread.id, targetChannel.id, config.harness.type);
  await interaction.editReply({ content: `Session thread created: ${thread}` });
  if (message) await thread.send(message);
}
