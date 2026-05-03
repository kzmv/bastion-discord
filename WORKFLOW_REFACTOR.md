# Workflow Analysis & Refactor Proposal

## Current State Machine (Flag-Based Patch-Through)

### Entry Points to executeDMTurn()

```
┌─────────────────────────────────────────────────────────────────┐
│ Entry Point          │ harnessSessionPath │ isResume │ createDMSession? │
├─────────────────────────────────────────────────────────────────┤
│ DM Message (fresh)   │ undefined          │ false    │ No (gets existing)│
│ DM Message (timeout) │ undefined          │ false    │ Yes (archives)  │
│ /new (no msg)        │ undefined          │ false    │ Yes (kills, new)│
│ /new (with msg)      │ undefined          │ false    │ Yes (kills, new)│
│ /resume              │ entry.path         │ true     │ No (uses saved) │
│ Select menu          │ entry.path         │ true     │ No (uses saved) │
└─────────────────────────────────────────────────────────────────┘
```

### Current Decision Logic in executeDMTurn()

```typescript
// Pseudocode of current flag-based flow
function executeDMTurn(..., harnessSessionPath?, isResume = false) {
    let session = getDMSession(userId) ?? createDMSession(...)
    
    let process = getProcess(session.processSessionId)
    
    if (!process || !process.isAlive) {
        // NO ACTIVE PROCESS - complex branching
        if (!isResume && session) {
            session = createDMSession(...) // SIDE EFFECT: archives old
        }
        
        // Path resolution scattered across multiple conditions
        const resolvedPath = harnessSessionPath ?? 
            (isResume ? session.harnessSessionPath : undefined)
            
        process = spawn(..., { harnessSessionPath: resolvedPath })
        
    } else if (harnessSessionPath && harnessSessionPath !== session.harnessSessionPath) {
        // LIVE PROCESS, DIFFERENT SESSION
        loadSession(harnessSessionPath)
    }
    // else: LIVE PROCESS, SAME SESSION - just send
}
```

### Problems with Current Approach

1. **Mixed Concerns**: One function handles session lifecycle, process spawning, and turn execution
2. **Implicit State Transitions**: `createDMSession()` has hidden side effect of archiving
3. **Flag Proliferation**: `isResume` boolean changes behavior in non-obvious ways
4. **Scattered Path Resolution**: Logic for "which session to use" is spread across conditions
5. **Hidden Archive Logic**: Session history creation is implicit, not explicit
6. **No Clear States**: The code doesn't explicitly model states like "Fresh", "Continued", "Resumed"

---

## Proposed Clean State Machine

### Explicit States

```mermaid
stateDiagram-v2
    [*] --> NoSession : First DM ever
    [*] --> HasSession : Previous session exists
    
    NoSession --> ActiveTurn : Send message
    HasSession --> ActiveTurn : Process alive
    HasSession --> FreshSession : Process dead, not resuming
    HasSession --> ResumedSession : /resume or explicit path
    
    FreshSession --> ActiveTurn : After spawn (no path)
    ResumedSession --> ActiveTurn : After spawn (with path)
    
    ActiveTurn --> SessionSaved : Turn completes
    SessionSaved --> HasSession : Ready for next
    
    HasSession --> [*] : Timeout /idle
    SessionSaved --> [*] : Timeout /idle
```

### Clean Separation of Concerns

```typescript
// ============================================
// LAYER 1: Session Lifecycle (Explicit)
// ============================================

enum SessionIntent {
  FRESH,      // Start new, archive old if exists
  CONTINUE,   // Use existing (process alive)
  RESUME,     // Load specific saved session
}

interface SessionResolution {
  intent: SessionIntent;
  session: DMSession;
  targetPath: string | undefined;  // undefined = new session
}

function resolveSession(
  userId: string, 
  explicitPath?: string,
  forceFresh: boolean = false
): SessionResolution {
  const existing = getDMSession(userId);
  const process = existing?.processSessionId 
    ? processManager.getBySessionId(existing.processSessionId)
    : undefined;
  
  // EXPLICIT RESUME - user selected a session
  if (explicitPath) {
    return {
      intent: SessionIntent.RESUME,
      session: existing ?? createDMSession(userId, config.harness.type),
      targetPath: explicitPath
    };
  }
  
  // CONTINUE - process alive, keep going
  if (process?.isAlive && !forceFresh) {
    return {
      intent: SessionIntent.CONTINUE,
      session: existing!,
      targetPath: existing!.harnessSessionPath ?? undefined
    };
  }
  
  // FRESH - no process or force fresh (/new)
  if (existing?.harnessSessionPath) {
    archiveSession(existing);  // EXPLICIT, not hidden
  }
  
  return {
    intent: SessionIntent.FRESH,
    session: createDMSession(userId, config.harness.type),
    targetPath: undefined
  };
}

// ============================================
// LAYER 2: Process Management (Explicit)
// ============================================

interface ProcessResolution {
  process: ManagedProcess;
  wasSpawned: boolean;
}

async function resolveProcess(
  session: DMSession,
  targetPath: string | undefined,
  config: ResolvedConfig
): Promise<ProcessResolution> {
  const existing = session.processSessionId
    ? processManager.getBySessionId(session.processSessionId)
    : undefined;
  
  // LIVE PROCESS - use it (maybe load different session)
  if (existing?.isAlive) {
    if (targetPath && targetPath !== session.harnessSessionPath) {
      await existing.communicator.loadSession(targetPath);
      setDMSessionPath(session.userId, targetPath);
    }
    return { process: existing, wasSpawned: false };
  }
  
  // SPAWN NEW
  const processSessionId = `dm-${session.userId}-${Date.now()}`;
  const process = await processManager.spawn(processSessionId, {
    cwd: config.harness.cwd,
    harnessPath: config.harness.path,
    harnessType: config.harness.type,
    harnessSessionPath: targetPath,  // undefined = new session
  });
  setDMProcessSessionId(session.userId, processSessionId);
  
  return { process, wasSpawned: true };
}

// ============================================
// LAYER 3: Turn Execution (Single Responsibility)
// ============================================

async function executeDMTurn(
  userId: string,
  dmChannel: DMChannel,
  message: string,
  config: ResolvedConfig,
  explicitPath?: string,
  forceFresh: boolean = false
): Promise<void> {
  // 1. RESOLVE SESSION (what are we working with?)
  const { intent, session, targetPath } = resolveSession(userId, explicitPath, forceFresh);
  
  // 2. RESOLVE PROCESS (get or spawn)
  const { process, wasSpawned } = await resolveProcess(session, targetPath, config);
  
  // 3. EXECUTE TURN (only job: send message, handle response)
  await runTurn(process, session, message, dmChannel, config, {
    onFirstTurn: wasSpawned && !targetPath  // Only save path after first turn of new session
  });
}
```

### Entry Point Mapping (Clean)

```
┌────────────────────────────────────────────────────────────────┐
│ Entry Point    │ explicitPath │ forceFresh │ Intent Result     │
├────────────────────────────────────────────────────────────────┤
│ DM Message     │ undefined    │ false      │ CONTINUE or FRESH │
│ /new           │ undefined    │ true       │ FRESH             │
│ /resume        │ entry.path   │ false      │ RESUME            │
│ Select menu    │ entry.path   │ false      │ RESUME            │
└────────────────────────────────────────────────────────────────┘
```

### Benefits of Clean Architecture

1. **Explicit State Names**: `FRESH`, `CONTINUE`, `RESUME` vs boolean flags
2. **Single Responsibility**: Each layer does one thing
3. **Explicit Side Effects**: `archiveSession()` is called explicitly, not hidden in `createDMSession()`
4. **Testable Units**: Can test session resolution, process resolution, and turn execution independently
5. **Clear Data Flow**: `resolveSession()` → `resolveProcess()` → `runTurn()` - no interleaved logic
6. **No Hidden Archive**: Session archival is an explicit operation with clear trigger conditions

---

## Extension: Structured Message Direction

The clean state machine fits naturally with a message-oriented architecture. Discord handlers become **message producers** rather than direct callers:

```typescript
// ============================================
// MESSAGE TYPES (Transport-Agnostic)
// ============================================

enum TurnIntent {
  FRESH = 'fresh',       // New session, archive old
  CONTINUE = 'continue', // Existing session, process alive
  RESUME = 'resume',     // Load specific saved session
}

interface TurnRequest {
  type: 'turn';
  intent: TurnIntent;
  userId: string;
  channelId: string;
  message: string;
  // Contextual data
  explicitPath?: string;     // For RESUME
  forceFresh?: boolean;      // For FRESH (/new)
}

interface ProcessRequest {
  type: 'process';
  action: 'spawn' | 'use' | 'load';
  sessionId: string;
  targetPath?: string;
}

// ============================================
// DISCORD LAYER: Producers (No Business Logic)
// ============================================

// new.ts - Just builds a message
function handleNew(interaction): void {
  bus.publish({
    type: 'turn',
    intent: TurnIntent.FRESH,
    userId: interaction.user.id,
    channelId: interaction.channelId,
    message: interaction.options.getString('message') ?? '',
    forceFresh: true,
  });
}

// resume.ts - Just builds a message
function handleResume(interaction, entry): void {
  bus.publish({
    type: 'turn',
    intent: TurnIntent.RESUME,
    userId: interaction.user.id,
    channelId: interaction.channelId,
    message: interaction.options.getString('message') ?? '',
    explicitPath: entry.harnessSessionPath,
  });
}

// dm-message.ts - Simple intent detection
function handleDMMessage(msg): void {
  const session = getDMSession(msg.author.id);
  const process = getProcess(session?.processSessionId);
  
  const intent = process?.isAlive ? TurnIntent.CONTINUE : TurnIntent.FRESH;
  
  bus.publish({
    type: 'turn',
    intent,
    userId: msg.author.id,
    channelId: msg.channelId,
    message: msg.content,
  });
}

// ============================================
// TURN ENGINE: Consumer (Pure Business Logic)
// ============================================

class TurnEngine {
  async handle(request: TurnRequest): Promise<void> {
    // Layer 1: Session Resolution
    const session = this.resolveSession(request);
    
    // Layer 2: Process Resolution
    const process = await this.resolveProcess(session, request);
    
    // Layer 3: Execute
    await this.runTurn(process, session, request);
  }
  
  private resolveSession(req: TurnRequest): SessionResolution {
    switch (req.intent) {
      case TurnIntent.FRESH:
        return this.startFresh(req.userId);
      case TurnIntent.CONTINUE:
        return this.continueExisting(req.userId);
      case TurnIntent.RESUME:
        return this.resumeSaved(req.userId, req.explicitPath!);
    }
  }
}
```

### Benefits of Message Direction

1. **Transport Agnostic**: Same engine works with Discord, WebSocket, HTTP API, CLI, etc.
2. **Async Queue**: Turn requests can be queued, retried, rate-limited
3. **Observable Flow**: Every step produces events (SessionResolved, ProcessSpawned, TurnStarted...)
4. **Testable**: Send message objects, assert on side effects
5. **No Discord Leaks**: Business logic never imports `discord.js`

### Migration Path

1. **Phase 1**: Extract `resolveSession()` and `resolveProcess()` as internal helpers
2. **Phase 2**: Replace `isResume` with `SessionIntent` at call sites
3. **Phase 3**: Move archive logic out of `createDMSession()` into explicit `archiveSession()` calls
4. **Phase 4**: Simplify `executeDMTurn()` to orchestration only

### Files to Modify

| File | Current | Proposed |
|------|---------|----------|
| `dm-message.ts` | 113 lines, mixed concerns | ~40 lines orchestration |
| `commands/new.ts` | Calls `createDMSession` directly | Calls `executeDMTurn(..., forceFresh=true)` |
| `commands/resume.ts` | Passes `isResume=true` | Passes `explicitPath` only |
| `dm-session.ts` | `createDMSession` archives | New `archiveSession()` export |
