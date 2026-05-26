# Architecture

`bastion-discord` is a single-process Discord bot that bridges Discord (slash commands, threads, DMs) to locally-running AI coding harnesses. This document describes the core modules, their responsibilities, and how they interact.

## Module Map

```mermaid
graph TD
    subgraph Entry
        IDX[src/index.ts]
    end

    subgraph Discord["Discord Layer (src/discord/)"]
        CLT[client.ts]
        CMD[discord/handlers/commands/]
        INT[discord/handlers/interactions.ts]
        DMH[discord/handlers/dm-message.ts]
        THM[discord/handlers/thread-message.ts]
        THD[discord/handlers/thread-delete.ts]
        THU[discord/handlers/thread-update.ts]
        DU[discord-utils.ts]
    end

    subgraph Sessions["Session Registry"]
        SR[session-registry/]
        ST[store.ts]
        DMS[dm-session.ts]
        THS[thread-session.ts]
    end

    subgraph Processes["Process Management"]
        PM[process-management/manager.ts]
        MP[ManagedProcess]
    end

    subgraph Harness["Harness Communication"]
        CI[communication/index.ts]
        ACP[gemini-acp.ts]
        RPC[pi-agent-rpc.ts]
        STDIO[base-stdio.ts]
    end

    subgraph Config["Config & Auth"]
        CFG[config.ts]
        AC[access-control.ts]
        PC[prompt-cache.ts]
    end

    IDX --> CLT
    CLT --> CMD
    CLT --> INT
    CLT --> DMH
    CLT --> THM
    CLT --> THD
    CLT --> THU

    CMD --> DMH
    CMD --> SR
    CMD --> PM
    INT --> DMH
    INT --> SR
    DMH --> SR
    DMH --> PM
    DMH --> DU
    THM --> SR
    THM --> PM
    THM --> DU

    SR --> ST
    SR --> DMS
    SR --> THS
    ST -->|persist JSON| FS[(thread-sessions.json)]

    PM --> MP
    MP --> CI
    CI --> ACP
    CI --> RPC
    RPC --> STDIO

    CMD --> CFG
    CMD --> AC
    DMH --> AC
    THM --> AC
```

---

## Core Modules

### `src/index.ts` — Entry Point

Bootstraps the bot: loads config, initialises the session registry, registers Discord event handlers, and wires everything together. Handles:

- `raw` — captures `MESSAGE_CREATE` for uncached DM channels (first-ever DM from a user)
- `MessageCreate` — routes cached DM and thread messages
- `InteractionCreate` — routes slash commands, autocomplete, buttons, select menus
- `ThreadDelete` / `ThreadUpdate` — keeps session registry in sync with Discord state
- `SIGINT` — graceful shutdown (kills all processes)

---

### `src/discord/handlers/commands/` — Slash Commands

One file per command. Each file owns both its command handler and its autocomplete handler (where applicable).

```mermaid
graph LR
    IDX[index.ts\nrouter] --> NEW[new.ts]
    IDX --> LIST[list.ts]
    IDX --> RESUME[resume.ts]
    IDX --> THREAD[thread.ts]
    IDX --> END[end.ts]
    IDX --> STOP[stop.ts]
    IDX --> CALL[call.ts]
    AUTO[autocomplete.ts\nrouter] --> RESUME
    AUTO --> CALL
    UTILS[utils.ts\ngetThreadableChannel] -.->|shared| NEW
    UTILS -.->|shared| RESUME
    UTILS -.->|shared| THREAD
```

| File | Command | Surface | Responsibility |
|---|---|---|---|
| `new.ts` | `/new` | Guild channel or DM | Create thread + session (guild) or fresh DM session |
| `list.ts` | `/list` | Any | List recent sessions from store |
| `resume.ts` | `/resume` | Guild channel or DM | Fuzzy search + select menu → resume in thread or DM |
| `thread.ts` | `/thread` | DM only | Promote DM session to a guild thread |
| `end.ts` | `/end` | Thread or DM | Kill process; retain session path in store |
| `stop.ts` | `/stop` | Thread or DM | Interrupt current agent turn |
| `call.ts` | `/call` | Thread or DM | Dispatch named prompt trigger string to harness |
| `autocomplete.ts` | — | — | Routes autocomplete to `resume.ts` / `call.ts` |
| `utils.ts` | — | — | `getThreadableChannel` shared helper |

**Shared code paths:** `/new` (DM), `/resume` (DM), and the select-menu interaction all call `executeDMTurn` from `dm-message.ts`. There is no duplicated process spawn logic.

---

### `src/discord/handlers/dm-message.ts` — DM Turn Engine

The single code path for all DM turns. Refactored into three explicit layers with a state-machine approach.

#### Architecture Layers

```mermaid
graph TD
    subgraph L1["Layer 1: Session Resolution"]
        RS[resolveSession]
        SI[SessionIntent<br/>FRESH / CONTINUE / RESUME]
        RS --> SI
    end

    subgraph L2["Layer 2: Process Management"]
        RP[resolveProcess]
        SP[spawn / reuse]
        RP --> SP
    end

    subgraph L3["Layer 3: Turn Execution"]
        RT[runTurn]
        EV[event handling]
        RT --> EV
    end

    ED[executeDMTurn] --> L1
    L1 --> L2
    L2 --> L3
```

#### SessionIntent States

| Intent | Trigger | Archive Old? | Path Used |
|--------|---------|--------------|-----------|
| `FRESH` | DM message (dead process) or `/new` | Yes | undefined (new session) |
| `CONTINUE` | DM message (live process) | No | existing path |
| `RESUME` | `/resume` or select menu | No | explicitPath |

#### Entry Point Mapping

```
┌─────────────────┬──────────────┬────────────┬─────────────────┐
│ Entry Point     │ explicitPath │ forceFresh │ Intent Result   │
├─────────────────┼──────────────┼────────────┼─────────────────┤
│ DM Message      │ undefined    │ false      │ CONTINUE/FRESH  │
│ /new            │ undefined    │ true       │ FRESH           │
│ /resume         │ entry.path   │ false      │ RESUME          │
│ Select menu     │ entry.path   │ false      │ RESUME          │
└─────────────────┴──────────────┴────────────┴─────────────────┘
```

#### Turn Flow

```mermaid
sequenceDiagram
    participant Caller as /new · /resume · DM message · select menu
    participant DM as executeDMTurn()
    participant L1 as resolveSession()
    participant L2 as resolveProcess()
    participant L3 as runTurn()
    participant SR as Session Registry
    participant PM as ProcessManager
    participant H as Harness Process

    Caller->>DM: userId, message, config<br/>[explicitPath], [forceFresh]
    DM->>L1: resolveSession(userId, type, explicitPath?, forceFresh?)
    L1->>SR: getDMSession / archiveSession / createDMSession
    L1-->>DM: { intent, session, targetPath }

    DM->>L2: resolveProcess(session, targetPath, config)
    alt no live process
        L2->>PM: spawn(processSessionId, { harnessSessionPath: targetPath })
        PM->>H: start process
    else live process, different path
        L2->>H: communicator.loadSession(targetPath)
        L2->>SR: setDMSessionPath(userId, targetPath)
    end
    L2-->>DM: { process, wasSpawned }

    DM->>L3: runTurn(process, session, ctx, { onFirstTurn })
    L3->>PM: clearIdleTimeout()
    L3->>H: communicator.send(message)
    H-->>L3: output chunks (streaming)
    H-->>L3: done event
    L3->>SR: setDMSessionPath (first turn)
    L3->>SR: setDMSessionName (first turn)
    L3->>PM: setIdleTimeout(ephemeralTimeoutMs)
    L3-->>DM: Discord message edited
    DM-->>Caller: complete
```

**Key design principles:**
- **Explicit states**: `FRESH`, `CONTINUE`, `RESUME` replace boolean `isResume` flag
- **Explicit side effects**: `archiveSession()` is called explicitly before `createDMSession()` for FRESH intents
- **Single responsibility**: Each layer does one thing; no interleaved logic
- **Clear data flow**: `resolveSession()` → `resolveProcess()` → `runTurn()`

**Idle timeout rule:** the countdown only starts after `done`. Any new message arriving clears it immediately — so the process is never killed mid-turn or while the user is actively chatting.

---

### `src/discord/handlers/thread-message.ts` — Thread Turn Engine

Mirrors `executeDMTurn` for guild threads. Key differences:
- Uses `idleTimeoutMs` (default 30 min) vs DM's `ephemeralTimeoutMs` (default 60 sec)
- On `done`: updates thread name in Discord if session is still `'Untitled Session'`
- Session is keyed by `threadId`; process is spawned with the thread's `harnessSessionPath`

---

### `src/discord/handlers/interactions.ts` — Buttons & Select Menus

Handles two interaction types:

- **`q-allow` / `q-deny` buttons** — respond to harness `AgentQuestion` prompts (tool permission requests)
- **`resume-select` select menu** — from `/resume` when multiple sessions match; DM path delegates to `executeDMTurn`, guild path creates a new thread

---

### `src/session-registry/` — Session State

Manages the lifecycle and persistence of session metadata. Does **not** manage processes.

```mermaid
erDiagram
    DMSession {
        string userId PK
        string harnessSessionPath "null until first turn"
        string harnessType
        string processSessionId "null on startup, runtime only"
        string name
        date dateCreated
        date dateUpdated
    }
    ThreadSession {
        string threadId PK
        string channelId
        string harnessSessionPath "null until first agent_end"
        string harnessType
        string processSessionId "null on startup, runtime only"
        string name
        date dateCreated
        date dateUpdated
    }
    ThreadSessionStore ||--o{ DMSession : "dmState map"
    ThreadSessionStore ||--o{ ThreadSession : "threads map"
    ThreadSessionStore }|--|| JSON : "persists to thread-sessions.json"
```

**Key invariants:**
- `harnessSessionPath` is the harness-side session identifier (a file path). It is the stable cross-restart link between a Discord context and a harness session.
- `processSessionId` is runtime-only — never persisted. On restart all sessions have `processSessionId = null`; processes are re-spawned on first message.
- All field mutations go through store functions (`setDMSessionPath`, `setDMSessionName`, etc.) — never direct object mutation.

---

### `src/process-management/` — Process Lifecycle

Manages OS-level harness processes. One `ManagedProcess` per active session.

```mermaid
stateDiagram-v2
    [*] --> Alive : spawn()
    Alive --> Alive : send() / output events
    Alive --> IdleCountdown : done event → setIdleTimeout()
    IdleCountdown --> Alive : new message → clearIdleTimeout() + send()
    IdleCountdown --> Dead : timeout fires → kill()
    Alive --> Dead : kill() / process exit
    Dead --> [*]
```

| Component | Responsibility |
|---|---|
| `ProcessManagerImpl` | Spawn, kill, lookup by sessionId, idle timer management |
| `ManagedProcess` | Holds `communicator`, `isAlive`, idle timer state |

`ProcessManager` is a singleton exported from `process-management/index.ts`. It is the only place where processes are spawned or killed (except `kill()` called by session deletion helpers).

---

### `src/communication/` — Harness Protocol Adapters

Abstracts over two harness protocols behind a common `HarnessCommunicator` interface.

```mermaid
classDiagram
    class HarnessCommunicator {
        <<interface>>
        +send(message) Promise~void~
        +interrupt() Promise~void~
        +loadSession(path) Promise~void~
        +respondToQuestion(id, answer) Promise~void~
        +getSessionPath() string|null
        +attach(proc) void
        +detach() void
        +on(output) EventEmitter
        +on(done) EventEmitter
        +on(question) EventEmitter
        +on(error) EventEmitter
        +on(exit) EventEmitter
    }

    class StdioCommunicator {
        <<abstract>>
        #proc ChildProcess
        #_sessionPath string|null
        +attach(proc)
        +detach()
        #handleLine(line)*
        #fetchSessionPath()*
    }

    class GeminiACPCommunicator {
        -connection ClientSideConnection
        -sessionId string
        -cwd string
        +create(path, cwd, sessionPath$) Promise
        +loadSession(path)
        +send(message)
        +interrupt()
    }

    class PiAgentRPCCommunicator {
        -cmdId number
        -pending Map
        +create(path, cwd, sessionPath$) Promise
        +loadSession(path) uses switch_session RPC
        +send(message) uses prompt RPC
        +interrupt() uses abort RPC
    }

    HarnessCommunicator <|.. GeminiACPCommunicator
    HarnessCommunicator <|.. StdioCommunicator
    StdioCommunicator <|-- PiAgentRPCCommunicator
```

**`loadSession`** is the key post-spawn operation. It rehydrates a live process with a different session's context — used by `/resume` when a process is already alive but the user selects a different session. `GeminiACPCommunicator` uses `connection.loadSession` (ACP protocol); `PiAgentRPCCommunicator` uses the `switch_session` RPC command.

---

### `src/config.ts` — Configuration

Loads and validates `.bastion.json`. Key resolved fields:

| Field | Default | Purpose |
|---|---|---|
| `discord.token` | — | Bot token |
| `discord.guildId` | — | Guild for access control + guild-scoped commands |
| `discord.defaultChannelId` | `null` | Fallback channel for `/thread` |
| `harness.type` | — | `gemini-acp` or `pi-agent-rpc` |
| `harness.path` | auto-detected | Binary path |
| `harness.cwd` | `process.cwd()` | Harness working directory |
| `harness.idleTimeoutMs` | `1800000` (30 min) | Thread process idle kill |
| `harness.ephemeralTimeoutMs` | `60000` (60 sec) | DM process idle kill |
| `access.allowedRoles` | `[]` (all) | Guild role IDs for authorization |

---

### `src/access-control.ts` — Authorization

Single function `isAuthorized(guild, userId, allowedRoles)`. If `allowedRoles` is empty, all guild members are permitted. Called at the top of every command and message handler before any work is done.

---

## Data Flow: Full Turn (Thread)

```mermaid
sequenceDiagram
    participant U as User
    participant D as Discord
    participant B as Bot (index.ts)
    participant TH as handleThreadMessage
    participant SR as Session Registry
    participant PM as ProcessManager
    participant H as Harness (gemini/pi)

    U->>D: sends message in thread
    D->>B: MessageCreate event
    B->>TH: handleThreadMessage(msg, guild, config)
    TH->>SR: getThreadSession(threadId)
    TH->>PM: getBySessionId / spawn if dead
    TH->>PM: clearIdleTimeout()
    TH->>H: communicator.send(message)
    loop streaming output
        H-->>TH: output chunk (text / tool_use)
        TH-->>D: edit status message
    end
    H-->>TH: done event
    TH->>SR: setThreadSessionPath (first turn)
    TH->>SR: setThreadSessionName (first turn)
    TH->>PM: setIdleTimeout(idleTimeoutMs)
    TH-->>D: edit message → ✅ Done
    D-->>U: sees response
```

---

## Session Persistence

Sessions survive bot restarts. On startup, `initializeSessionRegistry` loads `thread-sessions.json` into memory. `processSessionId` is always `null` after a restart — processes are re-spawned transparently on the first incoming message.

```
.bastion/
└── thread-sessions.json
    ├── threads: { [threadId]: { harnessSessionPath, channelId, name, ... } }
    └── dmSessions: { [userId]: { harnessSessionPath, name, ... } }
```

The `harnessSessionPath` written here is the harness's own session file path. Passing it to `processManager.spawn` causes the harness to load that session's context (conversation history, model state) on startup.
