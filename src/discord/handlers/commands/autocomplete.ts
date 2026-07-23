import { AutocompleteInteraction } from 'discord.js';
import type { ResolvedConfig } from '../../../config.js';
import { autocompleteResume } from './resume.js';
import { autocompleteCall } from './call.js';
import { autocompleteSkill } from './skill.js';

export async function handleAutocomplete(interaction: AutocompleteInteraction, config: ResolvedConfig): Promise<void> {
  switch (interaction.commandName) {
    case 'resume': return autocompleteResume(interaction);
    case 'call':   return autocompleteCall(interaction, config);
    case 'skill':  return autocompleteSkill(interaction, config);
  }
}
