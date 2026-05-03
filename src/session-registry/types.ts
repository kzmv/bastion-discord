export interface DMSession {
  userId: string;
  harnessSessionPath: string | null;   // Persisted after first turn
  harnessType: 'gemini-acp' | 'pi-agent-rpc';
  processSessionId: string | null;     // Reference to ProcessManager entry
  name: string;                        // First 50 chars of first message
  dateCreated: Date;
  dateUpdated: Date;
}

export interface ThreadSession {
  threadId: string;
  channelId: string;
  harnessSessionPath: string | null;   // Persisted; set after first agent_end
  harnessType: 'gemini-acp' | 'pi-agent-rpc';
  processSessionId: string | null;     // Not persisted; null on startup
  name: string;                        // First 50 chars of first message
  dateCreated: Date;
  dateUpdated: Date;
}

export interface ThreadSessionsFile {
  version: 1;
  threads: {
    [threadId: string]: {
      harnessSessionPath: string;
      channelId: string;
      harnessType: 'gemini-acp' | 'pi-agent-rpc';
      name: string;
      dateCreated: string;   // ISO string
      dateUpdated: string;   // ISO string
    };
  };
  dmSessions?: {
    [userId: string]: {
      harnessSessionPath: string;
      harnessType: 'gemini-acp' | 'pi-agent-rpc';
      name: string;
      dateCreated: string;
      dateUpdated: string;
    };
  };
}

// Unified type for /resume — covers both thread and DM sessions
export interface ResumeEntry {
  kind: 'thread' | 'dm';
  id: string;           // threadId for threads, userId for DMs
  name: string;
  harnessType: 'gemini-acp' | 'pi-agent-rpc';
  harnessSessionPath: string | null;
  dateUpdated: Date;
  threadId?: string;    // set if there is already an active thread for this session
}
