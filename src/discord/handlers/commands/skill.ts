import { ChatInputCommandInteraction, AutocompleteInteraction, Guild } from 'discord.js';
import type { ResolvedConfig } from '../../../config.js';
import { getThreadSession, getDMSession } from '../../../session-registry/index.js';
import { processManager } from '../../../process-management/index.js';
import { getPrompts, filterPrompts } from '../../../prompt-cache.js';
import { isAuthorized } from '../../auth.js';

export async function handleSkill(interaction: ChatInputCommandInteraction, guild: Guild, config: ResolvedConfig): Promise<void> {
  if (!await isAuthorized(guild, interaction.user.id, config.access.allowedRoles)) {
    await interaction.reply({ content: 'Not authorized.', ephemeral: true }); return;
  }
  const name = interaction.options.getString('name', true);
  const prompts = await getPrompts(config);
  const entry = prompts.find(p => p.name === name && p.type === 'skill');
  if (!entry) { await interaction.reply({ content: `Unknown skill: ${name}`, ephemeral: true }); return; }
  const session = interaction.channel?.isThread()
    ? getThreadSession(interaction.channelId)
    : interaction.channel?.isDMBased()
      ? getDMSession(interaction.user.id)
      : null;
  if (session === null) {
    await interaction.reply({ content: 'Use /skill inside a session thread or DM.', ephemeral: true }); return;
  }
  await interaction.deferReply({ ephemeral: true });
  if (!session) { await interaction.editReply({ content: 'No active session. Send a message first.' }); return; }
  const proc = session.processSessionId ? processManager.getBySessionId(session.processSessionId) : undefined;
  if (!proc?.isAlive) { await interaction.editReply({ content: 'Process not running. Send a message first.' }); return; }
  await proc.communicator.send(entry.triggerString);
  await interaction.editReply({ content: `🛠️ Invoking skill: \`${entry.name}\`` });
}

export async function autocompleteSkill(interaction: AutocompleteInteraction, config: ResolvedConfig): Promise<void> {
  const prompts = await getPrompts(config);
  const skills = prompts.filter(p => p.type === 'skill');
  const filtered = filterPrompts(skills, interaction.options.getFocused());
  await interaction.respond(filtered.slice(0, 25).map(p => ({ name: p.name, value: p.name })));
}
