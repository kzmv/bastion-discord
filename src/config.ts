import { readFileSync } from 'fs';
import { resolve, join } from 'path';
import { which } from './setup/which.js';
import type { BastionConfig, HarnessType } from './setup/types.js';

export interface ResolvedConfig {
  discord: { token: string; clientId: string; guildId: string; defaultChannelId?: string };
  harness: {
    type: HarnessType;
    path: string;
    cwd: string;
    idleTimeoutMs: number;
    ephemeralTimeoutMs: number;
  };
  access: { allowedRoles: string[] };
  sessionStorePath: string;
  redirectServer: { port: number; baseUrl: string } | null;
}

export async function loadConfig(): Promise<ResolvedConfig> {
  const configFlag = process.argv.indexOf('--config');
  const configPath = configFlag !== -1 ? process.argv[configFlag + 1] : '.bastion.json';

  let raw: BastionConfig;
  try {
    raw = JSON.parse(readFileSync(resolve(configPath), 'utf-8'));
  } catch (e) {
    throw new Error(`Cannot read config file "${configPath}": ${(e as Error).message}`);
  }

  if (!raw.discord?.token)    throw new Error('config.discord.token is required');
  if (!raw.discord?.clientId) throw new Error('config.discord.clientId is required');
  if (!raw.discord?.guildId)  throw new Error('config.discord.guildId is required');
  if (!raw.harness?.type)     throw new Error('config.harness.type is required');

  const validTypes: HarnessType[] = ['gemini-acp', 'pi-agent-rpc'];
  if (!validTypes.includes(raw.harness.type)) {
    throw new Error(`config.harness.type must be one of: ${validTypes.join(', ')}`);
  }

  const binaryName = raw.harness.type === 'gemini-acp' ? 'gemini' : 'pi';
  const harnessPath = raw.harness.path ?? await which(binaryName);
  if (!harnessPath) {
    throw new Error(`Cannot find '${binaryName}' binary. Set config.harness.path explicitly.`);
  }

  return {
    discord: { token: raw.discord.token, clientId: raw.discord.clientId, guildId: raw.discord.guildId, defaultChannelId: raw.discord.defaultChannelId },
    harness: {
      type: raw.harness.type,
      path: harnessPath,
      cwd: raw.harness.cwd ?? process.cwd(),
      idleTimeoutMs: raw.harness.idleTimeoutMs ?? 1800000,
      ephemeralTimeoutMs: raw.harness.ephemeralTimeoutMs ?? 60000,
    },
    access: { allowedRoles: raw.access?.allowedRoles ?? [] },
    sessionStorePath: join(raw.harness?.cwd ?? process.cwd(), '.bastion', 'thread-sessions.json'),
    redirectServer: raw.redirectServer
      ? (() => {
          if (!raw.redirectServer!.baseUrl) throw new Error('config.redirectServer.baseUrl is required (use your Tailscale hostname/IP)');
          return { port: raw.redirectServer!.port ?? 7878, baseUrl: raw.redirectServer!.baseUrl };
        })()
      : null,
  };
}
