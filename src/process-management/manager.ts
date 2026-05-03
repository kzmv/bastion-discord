import { createCommunicator } from '../communication/index.js';
import { ManagedProcessImpl } from './managed-process.js';
import type { ProcessManager, ProcessConfig, ManagedProcess } from './types.js';
import { log } from '../debug.js';

export class ProcessManagerImpl implements ProcessManager {
  private processes = new Map<string, ManagedProcess>();

  async spawn(sessionId: string, config: ProcessConfig): Promise<ManagedProcess> {
    const existing = this.processes.get(sessionId);
    if (existing) await this.kill(existing);

    log('proc-mgr', `spawn  id=${sessionId}  type=${config.harnessType}  path=${config.harnessPath}  cwd=${config.cwd}  sessionPath=${config.harnessSessionPath ?? 'none'}`);
    const communicator = await createCommunicator(
      config.harnessType,
      config.harnessPath,
      config.cwd,
      config.harnessSessionPath
    );
    log('proc-mgr', `communicator ready  id=${sessionId}`);

    const managed = new ManagedProcessImpl(sessionId, config.harnessType, communicator);
    this.processes.set(sessionId, managed);

    communicator.on('exit', (code) => {
      log('proc-mgr', `process exited  id=${sessionId}  code=${code}`);
      this.clearIdleTimeout(managed);
      managed.isAlive = false;
      // Keep in map — removed explicitly when session is deleted
    });

    return managed;
  }

  async kill(process: ManagedProcess): Promise<void> {
    log('proc-mgr', `kill  id=${process.sessionId}  wasAlive=${process.isAlive}`);
    this.clearIdleTimeout(process);
    if (process.isAlive) {
      try { await process.communicator.interrupt(); } catch { /* ignore */ }
      process.communicator.detach();
    }
    process.isAlive = false;
    this.processes.delete(process.sessionId);
  }

  async killAll(): Promise<void> {
    await Promise.all(Array.from(this.processes.values()).map(p => this.kill(p)));
  }

  getBySessionId(sessionId: string): ManagedProcess | undefined {
    return this.processes.get(sessionId);
  }

  isRunning(sessionId: string): boolean {
    return this.processes.get(sessionId)?.isAlive ?? false;
  }

  setIdleTimeout(process: ManagedProcess, ms: number, onTimeout: () => void): void {
    this.clearIdleTimeout(process);
    process._onIdleCallback = onTimeout;
    process._idleTimer = setTimeout(async () => {
      if (process.isAlive) await this.kill(process);
      onTimeout();
    }, ms);
  }

  clearIdleTimeout(process: ManagedProcess): void {
    if (process._idleTimer) {
      clearTimeout(process._idleTimer);
      process._idleTimer = null;
    }
    process._onIdleCallback = null;
  }

  resetIdleTimeout(process: ManagedProcess, ms: number, onTimeout: () => void): void {
    this.setIdleTimeout(process, ms, onTimeout);
  }
}

export const processManager = new ProcessManagerImpl();
