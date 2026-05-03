import type { HarnessCommunicator } from '../communication/types.js';

export interface ProcessConfig {
  cwd: string;
  harnessPath: string;
  harnessType: 'gemini-acp' | 'pi-agent-rpc';
  harnessSessionPath?: string;  // If provided, resume from this path
}

export interface ManagedProcess {
  readonly sessionId: string;
  readonly harnessType: 'gemini-acp' | 'pi-agent-rpc';
  readonly communicator: HarnessCommunicator;
  readonly startTime: Date;
  isAlive: boolean;
  _idleTimer: NodeJS.Timeout | null;
  _onIdleCallback: (() => void) | null;
}

export interface ProcessManager {
  spawn(sessionId: string, config: ProcessConfig): Promise<ManagedProcess>;
  kill(process: ManagedProcess): Promise<void>;
  killAll(): Promise<void>;
  getBySessionId(sessionId: string): ManagedProcess | undefined;
  isRunning(sessionId: string): boolean;
  setIdleTimeout(process: ManagedProcess, ms: number, onTimeout: () => void): void;
  clearIdleTimeout(process: ManagedProcess): void;
  resetIdleTimeout(process: ManagedProcess, ms: number, onTimeout: () => void): void;
}
