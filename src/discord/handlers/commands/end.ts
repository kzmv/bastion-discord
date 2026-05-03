import { ChatInputCommandInteraction, Guild } from 'discord.js';
import type { ResolvedConfig } from '../../../config.js';
import { getDMSession, killDMProcess, getThreadSession } from '../../../session-registry/index.js';
import { processManager } from '../../../process-management/index.js';
import { isAuthorized } from '../../auth.js';

export async function handleEnd(interaction: ChatInputCommandInteraction, guild: Guild, config: ResolvedConfig): Promise<void> {
  if (!await isAuthorized(guild, interaction.user.id, config.access.allowedRoles)) {
    await interaction.reply({ content: 'Not authorized.', ephemeral: true }); return;
  }
  if (interaction.channel?.isDMBased()) {
    const s = getDMSession(interaction.user.id);
    if (!s) { await interaction.reply({ content: 'No active DM session.', ephemeral: true }); return; }
    await killDMProcess(interaction.user.id);
    await interaction.reply({ content: '🛑 Process killed. Session path retained.', ephemeral: true }); return;
  }
  if (!interaction.channel?.isThread()) {
    await interaction.reply({ content: 'Use /end inside a session thread.', ephemeral: true }); return;
  }
  const session = getThreadSession(interaction.channelId);
  if (!session) { await interaction.reply({ content: 'No session linked to this thread.', ephemeral: true }); return; }
  if (session.processSessionId) {
    const proc = processManager.getBySessionId(session.processSessionId);
    if (proc) await processManager.kill(proc);
  }
  await interaction.reply({ content: '🛑 Process killed. Session path retained.', ephemeral: true });
}
