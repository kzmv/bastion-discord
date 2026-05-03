import type { Message, DMChannel, Guild } from 'discord.js';
import type { ResolvedConfig } from '../../config.js';
import {
  getDMSession, createDMSession, setDMSessionPath, setDMSessionName,
  setDMProcessSessionId, killDMProcess, updateDMActivity,
} from '../../session-registry/index.js';
import { processManager } from '../../process-management/index.js';
import { postWorking, updateToolLines, editDone, editError, postQuestion } from '../utils.js';
import { isAuthorized } from '../auth.js';

export async function executeDMTurn(
  userId: string,
  dmChannel: DMChannel,
  message: string,
  config: ResolvedConfig,
  harnessSessionPath?: string,
): Promise<void> {
  let session = getDMSession(userId);
  if (!session) session = createDMSession(userId, config.harness.type);

  const statusMsg = await postWorking(dmChannel);
  let outputBuffer = '';
  const toolLines: string[] = [];

  const onIdle = async () => {
    await killDMProcess(userId);
    dmChannel.send('💤 Session timed out. Send a message to start a new session.').catch(() => {});
  };

  try {
    let managedProcess = session.processSessionId
      ? processManager.getBySessionId(session.processSessionId)
      : undefined;

    if (!managedProcess || !managedProcess.isAlive) {
      const resolvedPath = harnessSessionPath ?? session.harnessSessionPath ?? undefined;
      const processSessionId = `dm-${userId}-${Date.now()}`;
      managedProcess = await processManager.spawn(processSessionId, {
        cwd: config.harness.cwd,
        harnessPath: config.harness.path,
        harnessType: config.harness.type,
        harnessSessionPath: resolvedPath,
      });
      setDMProcessSessionId(userId, processSessionId);
      if (resolvedPath && resolvedPath !== session.harnessSessionPath) {
        setDMSessionPath(userId, resolvedPath);
        session = getDMSession(userId)!;
      }
    } else if (harnessSessionPath && harnessSessionPath !== session.harnessSessionPath) {
      await managedProcess.communicator.loadSession(harnessSessionPath);
      setDMSessionPath(userId, harnessSessionPath);
      session = getDMSession(userId)!;
    }

    updateDMActivity(userId);
    processManager.clearIdleTimeout(managedProcess);

    const communicator = managedProcess.communicator;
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
      processManager.setIdleTimeout(managedProcess!, config.harness.ephemeralTimeoutMs, onIdle);
      await editDone(dmChannel, statusMsg, outputBuffer || '*(no output)*');
    });

    communicator.on('error', async (err) => { await editError(statusMsg, err.message); });

    await communicator.send(message);
  } catch (err) {
    await editError(statusMsg, (err as Error).message);
  }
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
