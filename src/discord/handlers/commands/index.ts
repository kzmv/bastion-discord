import { ChatInputCommandInteraction, AutocompleteInteraction, Guild } from 'discord.js';
import type { ResolvedConfig } from '../../../config.js';
import { handleNew } from './new.js';
import { handleList } from './list.js';
import { handleResume } from './resume.js';
import { handleThread } from './thread.js';
import { handleEnd } from './end.js';
import { handleStop } from './stop.js';
import { handleCall } from './call.js';
import { handleSkill } from './skill.js';

export { handleAutocomplete } from './autocomplete.js';
export { resumeEntry } from './resume.js';

export async function handleCommand(
  interaction: ChatInputCommandInteraction,
  guild: Guild,
  config: ResolvedConfig,
): Promise<void> {
  switch (interaction.commandName) {
    case 'new':    return handleNew(interaction, guild, config);
    case 'list':   return handleList(interaction, guild, config);
    case 'resume': return handleResume(interaction, guild, config);
    case 'thread': return handleThread(interaction, guild, config);
    case 'end':    return handleEnd(interaction, guild, config);
    case 'stop':   return handleStop(interaction, guild, config);
    case 'call':   return handleCall(interaction, guild, config);
    case 'skill':  return handleSkill(interaction, guild, config);
  }
}
