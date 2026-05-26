import { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { buildRedirectUrl } from '../redirect-server.js';
import type { Message, DMChannel, ThreadChannel } from 'discord.js';
import type { AgentQuestion } from '../setup/types.js';

type MessageTarget = DMChannel | ThreadChannel;
const SIZE_BEFORE_CONVERTING_TO_FILE = 3500;

interface ObsidianLink { label: string; url: string }

function extractObsidianLinks(content: string): { text: string; links: ObsidianLink[] } {
  const links: ObsidianLink[] = [];
  // Match bare <obsidian://...> or plain obsidian://... URIs, optionally preceded by "Label: "
  const pattern = /<?(obsidian:\/\/[^\s>)]+)>?/g;
  const text = content.replace(pattern, (_, uri) => {
    const fileParam = new URL(uri).searchParams.get('file');
    const label = fileParam ? decodeURIComponent(fileParam) : uri;
    links.push({ label, url: uri });
    return '';
  }).replace(/\n{3,}/g, '\n\n').trim();
  return { text, links };
}

export async function postWorking(channel: MessageTarget): Promise<Message> {
  return channel.send({
    embeds: [new EmbedBuilder().setTitle('⏳ Working...').setColor(0xFFA500)],
  });
}

export async function updateToolLines(msg: Message, toolLines: string[]): Promise<void> {
  const desc = toolLines.slice(-5).join('\n');
  await msg.edit({
    embeds: [
      new EmbedBuilder()
        .setTitle('⏳ Working...')
        .setDescription(desc || null)
        .setColor(0xFFA500),
    ],
  }).catch(() => {});
}

export async function editDone(
  channel: MessageTarget,
  msg: Message,
  content: string,
  redirectBaseUrl?: string | null,
): Promise<void> {
  const { text, links } = extractObsidianLinks(content);

  const linkSection = links.length > 0
    ? '\n\n' + links.map(({ label, url }) => {
        const href = redirectBaseUrl ? buildRedirectUrl(redirectBaseUrl, url) : url;
        return `[${label}](${href})`;
      }).join('\n')
    : '';

  if (content.length <= SIZE_BEFORE_CONVERTING_TO_FILE) {
    await msg.edit({
      embeds: [
        new EmbedBuilder()
          .setTitle('✅ Done')
          .setDescription((text || '*(no output)*') + linkSection)
          .setColor(0x57F287),
      ],
      components: [],
    });
  } else {
    await msg.edit({
      embeds: [
        new EmbedBuilder()
          .setTitle('✅ Done')
          .setDescription('Response attached as file.' + linkSection)
          .setColor(0x57F287),
      ],
      components: [],
    });
    await channel.send({
      files: [{ attachment: Buffer.from(content, 'utf-8'), name: 'response.txt' }],
    });
  }
}

export async function editError(msg: Message, error: string): Promise<void> {
  await msg.edit({
    embeds: [
      new EmbedBuilder()
        .setTitle('❌ Error')
        .setDescription(error.slice(0, 1900))
        .setColor(0xED4245),
    ],
    components: [],
  }).catch(() => {});
}

export async function postQuestion(
  channel: MessageTarget,
  question: AgentQuestion,
): Promise<Message> {
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`q-allow:${question.questionId}`)
      .setLabel('Allow')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`q-deny:${question.questionId}`)
      .setLabel('Deny')
      .setStyle(ButtonStyle.Danger),
  );
  return channel.send({ content: `❓ **${question.text}**`, components: [row] });
}
