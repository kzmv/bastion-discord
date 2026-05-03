import type { EventEmitter } from 'events';
import type { ChildProcess } from 'child_process';

export interface OutputChunk {
  content: string;
  type: 'text' | 'tool_use' | 'info' | 'error';
}

export interface AgentQuestion {
  questionId: string;
  text: string;
  options?: string[];  // for select questions
  timeout?: number;    // ms, if provided
}

export interface HarnessCommunicator extends EventEmitter {
  send(message: string): Promise<void>;
  interrupt(): Promise<void>;
  loadSession(sessionPath: string): Promise<void>;
  respondToQuestion(questionId: string, answer: string): Promise<void>;
  getSessionPath(): string | null;
  attach(process: ChildProcess): void;
  detach(): void;

  on(event: 'output', listener: (chunk: OutputChunk) => void): this;
  on(event: 'question', listener: (q: AgentQuestion) => void): this;
  on(event: 'done', listener: () => void): this;
  on(event: 'error', listener: (err: Error) => void): this;
  on(event: 'exit', listener: (code: number | null) => void): this;
}

export interface CommunicatorFactory {
  create(
    harnessType: 'gemini-acp' | 'pi-agent-rpc',
    harnessPath: string,
    cwd: string,
    sessionPath?: string
  ): Promise<HarnessCommunicator>;
}
