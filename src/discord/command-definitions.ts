import { SlashCommandBuilder } from 'discord.js';

export const commandDefinitions = [
  new SlashCommandBuilder()
    .setName('new')
    .setDescription('Start a new agent session in a thread')
    .setDMPermission(true)
    .addStringOption(o =>
      o.setName('message')
        .setDescription('Initial message to send once the session starts')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('list')
    .setDescription('List recent sessions or search by name')
    .setDMPermission(true)
    .addStringOption(o =>
      o.setName('query')
        .setDescription('Filter sessions by name (fuzzy match)')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('resume')
    .setDescription('Resume a previous session in a new thread')
    .setDMPermission(true)
    .addStringOption(o =>
      o.setName('query')
        .setDescription('Search term or session name')
        .setRequired(false)
        .setAutocomplete(true)
    )
    .addStringOption(o =>
      o.setName('message')
        .setDescription('Message to send once the session is resumed')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('thread')
    .setDescription('Promote the current DM session into a server thread')
    .setDMPermission(true)
    .addStringOption(o =>
      o.setName('channel-id')
        .setDescription('Channel ID to create the thread in (uses config default if omitted)')
        .setRequired(false)
    )
    .addStringOption(o =>
      o.setName('message')
        .setDescription('Initial message to send in the new thread')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('end')
    .setDescription('Kill the active process for this thread (session path retained)')
    .setDMPermission(true),

  new SlashCommandBuilder()
    .setName('stop')
    .setDescription('Abort the current agent turn')
    .setDMPermission(true),

  new SlashCommandBuilder()
    .setName('call')
    .setDescription('Invoke a saved harness prompt or skill')
    .setDMPermission(true)
    .addStringOption(o =>
      o.setName('name')
        .setDescription('Prompt or skill name')
        .setRequired(true)
        .setAutocomplete(true)
    ),

  new SlashCommandBuilder()
    .setName('skill')
    .setDescription('Invoke a specialized agent skill')
    .setDMPermission(true)
    .addStringOption(o =>
      o.setName('name')
        .setDescription('Skill name')
        .setRequired(true)
        .setAutocomplete(true)
    ),
].map(c => c.toJSON());
