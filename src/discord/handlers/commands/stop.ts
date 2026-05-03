import { ChatInputCommandInteraction, Guild } from 'discord.js';
import type { ResolvedConfig } from '../../../config.js';
import { getThreadSession, getDMSession } from '../../../session-registry/index.js';
import { processManager } from '../../../process-management/index.js';
import { isAuthorized } from '../../auth.js';

export async function handleStop(interaction: ChatInputCommandInteraction, guild: Guild, config: ResolvedConfig): Promise<void> {
  if (!await isAuthorized(guild, interaction.user.id, config.access.allowedRoles)) {
    await interaction.reply({ content: 'Not authorized.', ephemeral: true }); return;
  }
  const session = interaction.channel?.isThread()
    ? getThreadSession(interaction.channelId)
    : interaction.channel?.isDMBased()
      ? getDMSession(interaction.user.id)
      : null;
  if (session === null) {
    await interaction.reply({ content: 'Use /stop inside a session thread or DM.', ephemeral: true }); return;
  }
  const proc = session?.processSessionId ? processManager.getBySessionId(session.processSessionId) : undefined;
  if (!proc?.isAlive) {
    await interaction.reply({ content: 'No active process to interrupt.', ephemeral: true }); return;
  }
  await proc.communicator.interrupt();
  await interaction.reply({ content: '⏹️ Interrupted.', ephemeral: true });
}
