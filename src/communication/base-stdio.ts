import { EventEmitter } from 'events';
import type { ChildProcess } from 'child_process';
import type { HarnessCommunicator, OutputChunk } from './types.js';
import { debugLog, log } from '../debug.js';

export abstract class StdioCommunicator
  extends EventEmitter
  implements HarnessCommunicator
{
  protected proc: ChildProcess | null = null;
  protected buffer = '';
  protected _sessionPath: string | null = null;
  protected isAttached = false;

  abstract send(message: string): Promise<void>;
  abstract interrupt(): Promise<void>;
  abstract loadSession(sessionPath: string): Promise<void>;
  abstract respondToQuestion(questionId: string, answer: string): Promise<void>;
  abstract getSessionPath(): string | null;
  protected abstract handleLine(line: string): void;
  protected abstract fetchSessionPath(): Promise<string | null>;

  attach(process: ChildProcess): void {
    if (this.isAttached) {
      throw new Error('Communicator already attached to a process');
    }
    this.proc = process;
    this.isAttached = true;

    process.stdout!.on('data', (chunk: Buffer) => {
      this.buffer += chunk.toString('utf-8');
      const lines = this.buffer.split('\n');
      this.buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        this.handleLine(line);
      }
    });

    process.stderr!.on('data', (chunk: Buffer) => {
      const text = chunk.toString();
      log('harness-stderr', text.trimEnd());
      this.emit('output', { content: text, type: 'info' } satisfies OutputChunk);
    });

    process.on('close', (code, signal) => {
      log('base-stdio', `process closed  code=${code}  signal=${signal}`);
      this.isAttached = false;
      this.proc = null;
      this.emit('exit', code);
    });
  }

  detach(): void {
    if (this.proc) {
      this.proc.stdout?.removeAllListeners('data');
      this.proc.stderr?.removeAllListeners('data');
      this.proc.removeAllListeners('close');
    }
    this.isAttached = false;
    this.proc = null;
  }
}
