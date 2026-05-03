import { Client, GatewayIntentBits, Partials, Events, REST, Routes, Guild } from 'discord.js';
import type { ResolvedConfig } from '../config.js';
import { processManager } from '../process-management/index.js';
import { handleDMMessage } from './handlers/dm-message.js';
import { handleThreadMessage } from './handlers/thread-message.js';
import { handleCommand, handleAutocomplete } from './handlers/commands/index.js';
import { handleButton, handleSelectMenu } from './handlers/interactions.js';
import { handleThreadDelete } from './handlers/thread-delete.js';
import { handleThreadUpdate } from './handlers/thread-update.js';
import { commandDefinitions } from './command-definitions.js';

export async function startDiscordClient(config: ResolvedConfig): Promise<void> {
  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
      GatewayIntentBits.DirectMessages,
    ],
    partials: [Partials.Channel, Partials.Message, Partials.User],
  });

  let guild: Guild;

  client.once(Events.ClientReady, async (c) => {
    guild = await c.guilds.fetch(config.discord.guildId);

    const rest = new REST({ version: '10' }).setToken(config.discord.token);
    await rest.put(
      Routes.applicationGuildCommands(config.discord.clientId, config.discord.guildId),
      { body: commandDefinitions },
    );
    await rest.put(
      Routes.applicationCommands(config.discord.clientId),
      { body: commandDefinitions },
    );

    const cmdList = commandDefinitions.map((c: any) => `/${c.name}`).sort().join('  ');
    console.log(`bastion-discord ready as ${c.user.tag} | guild: ${guild.name} | harness: ${config.harness.type}`);
    console.log(`commands: ${cmdList}`);
  });

  client.on(Events.Error, (err) => console.error('[CLIENT ERROR]', err));

  client.on('raw', async (packet: any) => {
    if (packet.t !== 'MESSAGE_CREATE') return;
    if (packet.d?.guild_id) return;
    if (packet.d?.author?.bot) return;
    if (!guild) return;

    const channelId: string = packet.d?.channel_id;
    const messageId: string = packet.d?.id;

    if (!client.channels.cache.has(channelId)) {
      // Channel not cached — fetch it so discord.js can cache it for future messages,
      // then dispatch directly since MessageCreate will not fire for uncached DM channels
      try {
        const channel = await client.channels.fetch(channelId);
        const msg = await (channel as any).messages.fetch(messageId);
        await handleDMMessage(msg, guild, config);
      } catch (e) {
        console.error('[RAW] DM dispatch failed:', e);
      }
    }
  });

  client.on(Events.MessageCreate, async (msg) => {
    if (msg.author.bot) return;
    if (!guild) return;
    if (msg.channel.isDMBased()) {
      await handleDMMessage(msg as any, guild, config);
    } else if (msg.channel.isThread()) {
      await handleThreadMessage(msg, guild, config);
    }
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    if (!guild) {
      if (interaction.isRepliable()) {
        await interaction.reply({ content: 'Bot is initializing, please try again in a moment.', ephemeral: true }).catch(() => {});
      }
      return;
    }
    if (interaction.isChatInputCommand()) {
      await handleCommand(interaction, guild, config);
    } else if (interaction.isAutocomplete()) {
      await handleAutocomplete(interaction, config);
    } else if (interaction.isButton()) {
      await handleButton(interaction, guild, config);
    } else if (interaction.isStringSelectMenu()) {
      await handleSelectMenu(interaction, guild, config);
    }
  });

  client.on(Events.ThreadDelete, async (thread) => {
    await handleThreadDelete(thread);
  });

  client.on(Events.ThreadUpdate, (oldThread, newThread) => {
    handleThreadUpdate(oldThread, newThread);
  });

  await client.login(config.discord.token);

  process.on('SIGINT', async () => {
    console.log('Shutting down...');
    await processManager.killAll();
    await client.destroy();
    process.exit(0);
  });
}
