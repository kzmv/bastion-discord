import { spawn } from 'child_process';
import { Writable, Readable } from 'stream';
import { EventEmitter } from 'events';
import * as acp from '@agentclientprotocol/sdk';
import type { ChildProcess } from 'child_process';
import type { HarnessCommunicator, OutputChunk } from './types.js';
import { log } from '../debug.js';

export class GeminiACPCommunicator extends EventEmitter implements HarnessCommunicator, acp.Client {
  private proc: ChildProcess;
  private connection!: acp.ClientSideConnection;
  private sessionId = '';
  private _sessionPath: string | null = null;
  private _alive = true;
  private cwd = '';

  private constructor(proc: ChildProcess) {
    super();
    this.proc = proc;
  }

  static async create(
    harnessPath: string, cwd: string, sessionPath?: string,
  ): Promise<GeminiACPCommunicator> {
    log('gemini-acp', `spawn  cmd=${harnessPath} --acp  cwd=${cwd}  sessionPath=${sessionPath ?? 'none'}`);
    const proc = spawn(harnessPath, ['--acp'], { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    log('gemini-acp', `process pid=${proc.pid}`);

    const comm = new GeminiACPCommunicator(proc);
    comm.cwd = cwd;

    proc.on('error', (err) => log('gemini-acp', `SPAWN ERROR: ${err.message}`));
    proc.on('close', (code, signal) => {
      log('gemini-acp', `process closed  code=${code}  signal=${signal}`);
      comm._alive = false;
      comm.emit('exit', code);
    });
    proc.stderr?.on('data', (chunk: Buffer) => {
      log('harness-stderr', chunk.toString().trimEnd());
      comm.emit('output', { content: chunk.toString(), type: 'info' } satisfies OutputChunk);
    });

    const input = Writable.toWeb(proc.stdin!) as WritableStream;
    const output = Readable.toWeb(proc.stdout!) as ReadableStream<Uint8Array>;
    const stream = acp.ndJsonStream(input, output);
    comm.connection = new acp.ClientSideConnection((_agent) => comm, stream);

    log('gemini-acp', `initialize ...`);
    await comm.connection.initialize({
      protocolVersion: acp.PROTOCOL_VERSION,
      clientCapabilities: {},
    });
    log('gemini-acp', `initialize ok`);

    if (sessionPath) {
      log('gemini-acp', `loadSession  id=${sessionPath}`);
      await comm.connection.loadSession({ sessionId: sessionPath, cwd, mcpServers: [] });
      comm.sessionId = sessionPath;
      comm._sessionPath = sessionPath;
      log('gemini-acp', `loadSession ok`);
    } else {
      log('gemini-acp', `newSession ...`);
      const res = await comm.connection.newSession({ cwd, mcpServers: [] });
      comm.sessionId = res.sessionId;
      comm._sessionPath = res.sessionId;
      log('gemini-acp', `newSession ok  sessionId=${res.sessionId}`);
    }

    return comm;
  }

  // ── acp.Client callbacks ────────────────────────────────────────────────────

  async requestPermission(
    params: acp.RequestPermissionRequest,
  ): Promise<acp.RequestPermissionResponse> {
    log('gemini-acp', `requestPermission  title="${params.toolCall.title}"  auto-approving`);
    const allowOption = params.options.find(o => o.kind === 'allow_once')
      ?? params.options.find(o => o.kind === 'allow_always')
      ?? params.options[0];
    return { outcome: { outcome: 'selected', optionId: allowOption.optionId } };
  }

  async sessionUpdate(params: acp.SessionNotification): Promise<void> {
    const u = params.update;
    log('gemini-acp', `sessionUpdate  type=${u.sessionUpdate}`);
    switch (u.sessionUpdate) {
      case 'agent_message_chunk':
        if (u.content.type === 'text') {
          this.emit('output', { content: u.content.text, type: 'text' } satisfies OutputChunk);
        }
        break;
      case 'tool_call':
        this.emit('output', {
          content: `${u.title}`,
          type: 'tool_use',
        } satisfies OutputChunk);
        break;
    }
  }

  async loadSession(sessionPath: string): Promise<void> {
    log('gemini-acp', `loadSession  id=${sessionPath}`);
    await this.connection.loadSession({ sessionId: sessionPath, cwd: this.cwd, mcpServers: [] });
    this.sessionId = sessionPath;
    this._sessionPath = sessionPath;
    log('gemini-acp', `loadSession ok`);
  }

  // ── HarnessCommunicator ─────────────────────────────────────────────────────

  attach(_proc: ChildProcess): void { /* managed internally */ }

  detach(): void {
    log('gemini-acp', `detach`);
    if (!this.proc.killed) this.proc.kill();
    this._alive = false;
  }

  async send(message: string): Promise<void> {
    log('gemini-acp', `prompt  len=${message.length}`);
    const res = await this.connection.prompt({
      sessionId: this.sessionId,
      prompt: [{ type: 'text', text: message }],
    });
    log('gemini-acp', `prompt done  stopReason=${res.stopReason}`);
    this.emit('done');
  }

  async interrupt(): Promise<void> {
    log('gemini-acp', `cancel`);
    await this.connection.cancel({ sessionId: this.sessionId });
  }

  async respondToQuestion(_questionId: string, _answer: string): Promise<void> {
    // ACP handles interaction via requestPermission; no separate question RPC
  }

  getSessionPath(): string | null { return this._sessionPath; }

  get isAlive(): boolean { return this._alive; }
}
