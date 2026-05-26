import type { Message, DMChannel, Guild } from 'discord.js';
import type { ResolvedConfig } from '../../config.js';
import type { DMSession } from '../../session-registry/types.js';
import type { ManagedProcess } from '../../process-management/types.js';
import type { HarnessType } from '../../setup/types.js';
import {
  getDMSession, createDMSession, setDMSessionPath, setDMSessionName,
  setDMProcessSessionId, killDMProcess, updateDMActivity, archiveSession,
} from '../../session-registry/index.js';
import { processManager } from '../../process-management/index.js';
import { postWorking, updateToolLines, editDone, editError, postQuestion } from '../utils.js';
import { isAuthorized } from '../auth.js';

// ============================================
// LAYER 0: Intent Types (Explicit State Machine)
// ============================================

enum SessionIntent {
  FRESH = 'fresh',
  CONTINUE = 'continue',
  RESUME = 'resume',
}

// ============================================
// LAYER 1: Session Resolution (Explicit Logic)
// ============================================

function resolveSession(
  userId: string,
  harnessType: HarnessType,
  explicitPath?: string,
  forceFresh: boolean = false,
): { intent: SessionIntent; session: DMSession; targetPath: string | undefined } {
  const existing = getDMSession(userId);
  const process = existing?.processSessionId
    ? processManager.getBySessionId(existing.processSessionId)
    : undefined;

  // EXPLICIT RESUME - user selected a saved session
  if (explicitPath) {
    return {
      intent: SessionIntent.RESUME,
      session: existing ?? createDMSession(userId, harnessType),
      targetPath: explicitPath,
    };
  }

  // CONTINUE - process alive, keep going
  if (process?.isAlive && !forceFresh) {
    return {
      intent: SessionIntent.CONTINUE,
      session: existing!,
      targetPath: existing!.harnessSessionPath ?? undefined,
    };
  }

  // FRESH - no process or force fresh (/new)
  // EXPLICIT archive before creating new session
  if (existing?.harnessSessionPath) {
    archiveSession(userId, existing);
  }

  return {
    intent: SessionIntent.FRESH,
    session: createDMSession(userId, harnessType),
    targetPath: undefined,
  };
}

// ============================================
// LAYER 2: Process Management
// ============================================

interface ProcessResolution {
  process: ManagedProcess;
  wasSpawned: boolean;
}

/**
 * Resolve or spawn a process for the given session and target path.
 */
async function resolveProcess(
  session: DMSession,
  targetPath: string | undefined,
  config: ResolvedConfig,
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
// LAYER 3: Turn Execution (Orchestration)
// ============================================

interface TurnContext {
  userId: string;
  dmChannel: DMChannel;
  message: string;
  config: ResolvedConfig;
}

async function runTurn(
  process: ManagedProcess,
  session: DMSession,
  ctx: TurnContext,
  options: { onFirstTurn: boolean },
): Promise<void> {
  const { userId, dmChannel, message, config } = ctx;
  const statusMsg = await postWorking(dmChannel);
  let outputBuffer = '';
  const toolLines: string[] = [];

  const onIdle = async () => {
    await killDMProcess(userId);
    dmChannel.send('💤 Session timed out. Use `/list` to see your sessions and `/resume` to continue. Or send a message to start fresh.').catch(() => {});
  };

  const communicator = process.communicator;
  communicator.removeAllListeners('output');
  communicator.removeAllListeners('question');
  communicator.removeAllListeners('done');
  communicator.removeAllListeners('error');

  communicator.on('output', (chunk) => {
    if (chunk.type === 'text') outputBuffer += chunk.content;
    if (chunk.type === 'tool_use') {
      toolLines.push(`🔧 ${chunk.content}`);
      updateToolLines(statusMsg, toolLines);
    }
  });

  communicator.on('question', async (q) => { await postQuestion(dmChannel, q); });

  communicator.on('done', async () => {
    const currentSession = getDMSession(userId);
    if (currentSession && !currentSession.harnessSessionPath) {
      const path = communicator.getSessionPath();
      if (path) setDMSessionPath(userId, path);
    }
    if (currentSession && currentSession.name === 'Untitled DM Session' && message) {
      setDMSessionName(userId, message);
    }
    processManager.setIdleTimeout(process, config.harness.ephemeralTimeoutMs, onIdle);
    await editDone(dmChannel, statusMsg, outputBuffer || '*(no output)*', config.redirectServer?.baseUrl);
  });

  communicator.on('error', async (err) => { await editError(statusMsg, err.message); });

  await communicator.send(message);
}

// ============================================
// PUBLIC API
// ============================================

export async function executeDMTurn(
  userId: string,
  dmChannel: DMChannel,
  message: string,
  config: ResolvedConfig,
  explicitPath?: string,
  forceFresh: boolean = false,
): Promise<void> {
  // 1. RESOLVE SESSION (what are we working with?)
  const { intent, session, targetPath } = resolveSession(
    userId,
    config.harness.type,
    explicitPath,
    forceFresh,
  );

  // 2. RESOLVE PROCESS (get or spawn)
  const { process, wasSpawned } = await resolveProcess(session, targetPath, config);

  // 3. EXECUTE TURN (only job: send message, handle response)
  await runTurn(process, session, { userId, dmChannel, message, config }, {
    onFirstTurn: wasSpawned && !targetPath,
  });
}

export async function handleDMMessage(
  msg: Message,
  guild: Guild,
  config: ResolvedConfig,
): Promise<void> {
  if (!await isAuthorized(guild, msg.author.id, config.access.allowedRoles)) {
    await msg.reply('Not authorized. You must be a guild member to use this bot.');
    return;
  }
  await executeDMTurn(msg.author.id, msg.channel as DMChannel, msg.content, config);
}
