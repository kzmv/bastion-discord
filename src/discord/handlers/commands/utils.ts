import { ChatInputCommandInteraction, TextChannel, ThreadChannel } from 'discord.js';

export async function getThreadableChannel(interaction: ChatInputCommandInteraction): Promise<TextChannel | null> {
  const ch = interaction.channel;
  if (!ch) return null;
  if (ch.isThread()) {
    const parent = (ch as ThreadChannel).parent
      ?? await interaction.guild?.channels.fetch((ch as ThreadChannel).parentId!);
    return (parent as TextChannel) ?? null;
  }
  return ch as TextChannel;
}
