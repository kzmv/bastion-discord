export type { HarnessCommunicator, OutputChunk, AgentQuestion, CommunicatorFactory } from './types.js';
export { StdioCommunicator } from './base-stdio.js';
export { GeminiACPCommunicator } from './gemini-acp.js';
export { PiAgentRPCCommunicator } from './pi-agent-rpc.js';

export async function createCommunicator(
  harnessType: 'gemini-acp' | 'pi-agent-rpc',
  harnessPath: string,
  cwd: string,
  sessionPath?: string
): Promise<import('./types.js').HarnessCommunicator> {
  if (harnessType === 'gemini-acp') {
    const { GeminiACPCommunicator } = await import('./gemini-acp.js');
    return GeminiACPCommunicator.create(harnessPath, cwd, sessionPath);
  } else {
    const { PiAgentRPCCommunicator } = await import('./pi-agent-rpc.js');
    return PiAgentRPCCommunicator.create(harnessPath, cwd, sessionPath);
  }
}
