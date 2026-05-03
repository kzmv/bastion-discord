import { spawn } from 'child_process';
import { StdioCommunicator } from './base-stdio.js';
import { debugLog } from '../debug.js';
import type { OutputChunk, AgentQuestion } from './types.js';

interface RpcCommand { id?: number | string; type: string; [key: string]: any; }
interface RpcResponse { type: 'response'; id: number; success: boolean; data?: any; error?: string; }
interface RpcEvent { type: string; [key: string]: any; }

export class PiAgentRPCCommunicator extends StdioCommunicator {
  private cmdId = 0;
  private pending = new Map<number, (r: RpcResponse) => void>();

  static async create(harnessPath: string, cwd: string, sessionPath?: string): Promise<PiAgentRPCCommunicator> {
    const args = ['--mode', 'rpc'];
    if (sessionPath) args.push('--session', sessionPath);
    const proc = spawn(harnessPath, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    const comm = new PiAgentRPCCommunicator();
    comm.attach(proc);
    return comm;
  }

  private cmd(obj: Omit<RpcCommand, 'id'>): Promise<RpcResponse> {
    const id = ++this.cmdId;
    return new Promise((resolve) => {
      this.pending.set(id, resolve);
      const line = JSON.stringify({ ...obj, id });
      debugLog('pi-agent', '→', line);
      this.proc!.stdin!.write(line + '\n');
    });
  }

  private notify(obj: RpcCommand): void {
    const line = JSON.stringify(obj);
    debugLog('pi-agent', '→', line);
    this.proc!.stdin!.write(line + '\n');
  }

  protected handleLine(line: string): void {
    debugLog('pi-agent', '←', line);
    try {
      const msg = JSON.parse(line) as RpcResponse | RpcEvent;
      if (msg.type === 'response' && 'id' in msg && msg.id !== undefined) {
        if (this.pending.has(msg.id)) {
          this.pending.get(msg.id)!(msg as RpcResponse);
          this.pending.delete(msg.id);
        }
        return;
      }
      this.handleEvent(msg as RpcEvent);
    } catch { /* ignore */ }
  }

  private handleEvent(event: RpcEvent): void {
    switch (event.type) {
      case 'message_update':
        if (event.assistantMessageEvent?.type === 'text_delta') {
          this.emit('output', { content: event.assistantMessageEvent.delta ?? '', type: 'text' } satisfies OutputChunk);
        }
        break;
      case 'tool_execution_start':
        this.emit('output', {
          content: `${event.toolName}: ${JSON.stringify(event.args ?? {})}`,
          type: 'tool_use',
        } satisfies OutputChunk);
        break;
      case 'agent_end':
        this.fetchSessionPath().finally(() => this.emit('done'));
        break;
      case 'extension_ui_request':
        this.emit('question', {
          questionId: event.id,
          text: event.message ?? '',
          options: event.options,
          timeout: event.timeout,
        } satisfies AgentQuestion);
        break;
    }
  }

  async send(message: string): Promise<void> { this.notify({ type: 'prompt', message }); }
  async interrupt(): Promise<void> { this.notify({ type: 'abort' }); }
  async loadSession(sessionPath: string): Promise<void> {
    const res = await this.cmd({ type: 'switch_session', sessionPath });
    if (!res.success) throw new Error(`switch_session failed: ${(res as any).error}`);
    this._sessionPath = sessionPath;
  }
  async respondToQuestion(questionId: string, answer: string): Promise<void> {
    this.notify({ type: 'extension_ui_response', id: questionId, value: answer });
  }
  getSessionPath(): string | null { return this._sessionPath; }

  protected async fetchSessionPath(): Promise<string | null> {
    try {
      const id = ++this.cmdId;
      const res = await Promise.race([
        new Promise<RpcResponse>((resolve) => {
          this.pending.set(id, resolve);
          this.proc!.stdin!.write(JSON.stringify({ type: 'get_state', id }) + '\n');
        }),
        new Promise<undefined>((resolve) => setTimeout(() => { this.pending.delete(id); resolve(undefined); }, 3000)),
      ]);
      this._sessionPath = res?.data?.sessionFile ?? null;
    } catch { this._sessionPath = null; }
    return this._sessionPath;
  }
}
