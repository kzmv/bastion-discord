# Agent Guide — bastion-discord

A Discord bot that bridges Discord interactions (slash commands, threads, DMs) to locally-running AI coding harnesses (`gemini-cli` via ACP or `pi-agent` via RPC).

For full module diagrams and data flow see **[ARCHITECTURE.md](./ARCHITECTURE.md)**.

---

## Project Structure

```
src/
├── index.ts                    Bootstrap: load config → init sessions → start Discord client
├── config.ts                   Load & validate .bastion.json → ResolvedConfig
├── debug.ts                    log() + debugLog() — only active when --debug flag is set
├── prompt-cache.ts             Scan harness prompt/skill dirs from disk (60s TTL cache)
│
├── setup/
│   ├── types.ts                Shared domain types: BastionConfig, HarnessType, AgentQuestion, PromptEntry
│   ├── which.ts                Shell binary lookup (used by config to auto-detect harness path)
│   └── workspace.ts            Harness workspace initialisation (npm run setup)
│
├── discord/
│   ├── client.ts               Discord.js client, event wiring, command registration on startup
│   ├── auth.ts                 isAuthorized() — guild role check
│   ├── utils.ts                Discord embed helpers: postWorking, editDone, editError, postQuestion
│   ├── command-definitions.ts  Slash command schemas (SlashCommandBuilder definitions)
│   └── handlers/
│       ├── dm-message.ts       executeDMTurn() — unified DM turn engine; handleDMMessage() wrapper
│       ├── thread-message.ts   handleThreadMessage() — guild thread turn engine
│       ├── interactions.ts     Button (q-allow/q-deny) and select-menu (resume-select) handlers
│       ├── thread-delete.ts    Cleans session registry when a thread is deleted
│       ├── thread-update.ts    Syncs session name when a thread is renamed
│       └── commands/
│           ├── index.ts        Command router (switch on commandName)
│           ├── autocomplete.ts Autocomplete router (delegates to per-command handlers)
│           ├── utils.ts        getThreadableChannel() shared helper
│           ├── new.ts          /new — create thread (guild) or reset DM session
│           ├── list.ts         /list — search/list recent sessions
│           ├── resume.ts       /resume + resumeEntry() + autocompleteResume()
│           ├── thread.ts       /thread — promote DM session to guild thread
│           ├── end.ts          /end — kill process, retain session path
│           ├── stop.ts         /stop — interrupt current agent turn
│           └── call.ts         /call + autocompleteCall() — dispatch named prompt
│
├── session-registry/
│   ├── types.ts                DMSession, ThreadSession, ThreadSessionsFile, ResumeEntry
│   ├── store.ts                ThreadSessionStore — in-memory state + JSON persistence
│   ├── dm-session.ts           DM session CRUD (getDMSession, createDMSession, killDMProcess, …)
│   ├── thread-session.ts       Thread session CRUD + store initialisation
│   └── index.ts                Public re-exports
│
├── process-management/
│   ├── types.ts                ProcessConfig, ManagedProcess, ProcessManager interfaces
│   ├── managed-process.ts      ManagedProcessImpl — wraps communicator + idle timer state
│   ├── manager.ts              ProcessManagerImpl — spawn, kill, idle timeout management
│   └── index.ts                Public re-exports + singleton processManager
│
└── communication/
    ├── types.ts                HarnessCommunicator interface, OutputChunk, AgentQuestion
    ├── index.ts                createCommunicator() factory + re-exports
    ├── base-stdio.ts           Abstract StdioCommunicator base (attach/detach, line buffering)
    ├── gemini-acp.ts           GeminiACPCommunicator — gemini-cli via ACP SDK
    └── pi-agent-rpc.ts         PiAgentRPCCommunicator — pi-agent via JSON-RPC over stdio
```

---

## Key Invariants

**Session state is always mutated through store functions** — never by direct object field assignment. Use `setDMSessionPath`, `setThreadSessionName`, `updateDMActivity`, etc. These update the in-memory map and schedule a debounced JSON write.

**`processSessionId` is runtime-only** — never persisted. After a restart all sessions have `processSessionId = null`; processes are re-spawned transparently on the first incoming message.

**`harnessSessionPath` is the durable link** — it's a harness-side file path that survives restarts and cross-context resumes. Passing it to `processManager.spawn` causes the harness to load that session's conversation history on startup.

**Idle timeout fires only after a completed turn** — `clearIdleTimeout` is called at the start of every turn before `communicator.send`. The countdown only restarts when `done` fires. A hung harness never triggers an idle kill.

**All DM interactions share one code path** — `/new`, `/resume`, the select-menu, and raw DM messages all call `executeDMTurn()`. No duplicated spawn logic.

---

## Adding a New Command

1. Add the command definition to `src/discord/command-definitions.ts`
2. Create `src/discord/handlers/commands/<name>.ts` exporting `handle<Name>` (and `autocomplete<Name>` if needed)
3. Add a `case` to the router in `src/discord/handlers/commands/index.ts`
4. If it has autocomplete, add a `case` in `src/discord/handlers/commands/autocomplete.ts`

---

## Adding a New Harness Type

1. Add the type literal to `HarnessType` in `src/setup/types.ts`
2. Implement `HarnessCommunicator` (extend `StdioCommunicator` or implement from scratch)
3. Register it in the `createCommunicator` factory in `src/communication/index.ts`
4. Add workspace dirs to `HARNESS_DIRS` / `HARNESS_ROOT` in `src/setup/workspace.ts`
5. Add prompt/skill discovery logic to `src/prompt-cache.ts`

---

## Running

```bash
npm start                          # production
npm run dev                        # watch mode (tsx)
npm run debug                      # with --debug trace logs
npm run setup                      # initialise harness workspace dirs
./start.sh                         # start in detached tmux session
./start.sh ~/.bastion-other.json   # with custom config
```

Config file: `.bastion.json` (copy from `.bastion.example.json`).  
Session store: `.bastion/thread-sessions.json` (relative to `harness.cwd`).
