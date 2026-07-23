export type HarnessType = 'gemini-acp' | 'pi-agent-rpc';

export interface BastionConfig {
  discord: {
    token: string;
    clientId: string;
    guildId: string;
    defaultChannelId?: string;
  };
  harness: {
    type: HarnessType;
    path?: string | null;
    cwd?: string | null;
    idleTimeoutMs?: number;
    ephemeralTimeoutMs?: number;
  };
  access?: {
    allowedRoles?: string[];
  };
  redirectServer?: {
    port?: number;
    baseUrl: string;
  };
}

export interface AgentQuestion {
  questionId: string;
  text: string;
  options?: string[];
  timeout?: number;
}

export interface PromptEntry {
  name: string;
  description?: string;
  triggerString: string;
  type: 'prompt' | 'skill';
}
