import type { HarnessCommunicator } from '../communication/types.js';
import type { ManagedProcess as IManagedProcess } from './types.js';

export class ManagedProcessImpl implements IManagedProcess {
  public readonly sessionId: string;
  public readonly harnessType: 'gemini-acp' | 'pi-agent-rpc';
  public readonly communicator: HarnessCommunicator;
  public readonly startTime: Date;
  public isAlive = true;
  public _idleTimer: NodeJS.Timeout | null = null;
  public _onIdleCallback: (() => void) | null = null;

  constructor(
    sessionId: string,
    harnessType: 'gemini-acp' | 'pi-agent-rpc',
    communicator: HarnessCommunicator
  ) {
    this.sessionId = sessionId;
    this.harnessType = harnessType;
    this.communicator = communicator;
    this.startTime = new Date();

    communicator.on('exit', () => {
      this.isAlive = false;
    });
  }
}
