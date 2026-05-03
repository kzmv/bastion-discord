import { ChatInputCommandInteraction, Guild } from 'discord.js';
import type { ResolvedConfig } from '../../../config.js';
import { threadSessionStore } from '../../../session-registry/index.js';
import { isAuthorized } from '../../auth.js';

export async function handleList(interaction: ChatInputCommandInteraction, guild: Guild, config: ResolvedConfig): Promise<void> {
  if (!await isAuthorized(guild, interaction.user.id, config.access.allowedRoles)) {
    await interaction.reply({ content: 'Not authorized.', ephemeral: true }); return;
  }
  await interaction.deferReply({ ephemeral: true });
  const query = interaction.options.getString('query') ?? '';
  const allEntries = threadSessionStore.getRecentEntries(25);
  const filtered = query
    ? allEntries.filter(s => s.name.toLowerCase().includes(query.toLowerCase()))
    : allEntries;
  if (filtered.length === 0) { await interaction.editReply({ content: 'No sessions found.' }); return; }
  const lines = filtered.slice(0, 15).map(s => {
    const date = s.dateUpdated.toISOString().slice(0, 16).replace('T', ' ');
    const icon = s.kind === 'dm' ? '💬' : '🧵';
    return `${icon} **${s.name.slice(0, 50)}** — \`${date}\` · ${s.harnessType}`;
  });
  await interaction.editReply({
    content: query ? `Sessions matching "${query}":\n${lines.join('\n')}` : `Recent sessions:\n${lines.join('\n')}`,
  });
}
