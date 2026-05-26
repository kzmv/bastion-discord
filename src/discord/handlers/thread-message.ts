import type { Message, ThreadChannel, Guild } from 'discord.js';
import type { ResolvedConfig } from '../../config.js';
import {
  getThreadSession, setThreadSessionPath, setThreadSessionName,
  setThreadProcessSessionId, updateThreadActivity, deriveSessionName,
} from '../../session-registry/index.js';
import { processManager } from '../../process-management/index.js';
import { postWorking, updateToolLines, editDone, editError, postQuestion } from '../utils.js';
import { isAuthorized } from '../auth.js';

export async function handleThreadMessage(
  msg: Message,
  guild: Guild,
  config: ResolvedConfig,
): Promise<void> {
  if (!await isAuthorized(guild, msg.author.id, config.access.allowedRoles)) {
    await msg.reply({ content: 'Not authorized.' });
    return;
  }

  const thread = msg.channel as ThreadChannel;
  const session = getThreadSession(thread.id);

  if (!session) {
    await thread.send('⚠️ No session linked to this thread. Use `/resume` to re-attach.');
    return;
  }

  const statusMsg = await postWorking(thread);
  let outputBuffer = '';
  const toolLines: string[] = [];

  const onIdle = () => {
    thread.send('💤 Session timed out due to inactivity. Send a message to resume.').catch(() => {});
  };

  try {
    let managedProcess = session.processSessionId
      ? processManager.getBySessionId(session.processSessionId)
      : undefined;

    if (!managedProcess || !managedProcess.isAlive) {
      const processSessionId = `thread-${session.threadId}-${Date.now()}`;
      managedProcess = await processManager.spawn(processSessionId, {
        cwd: config.harness.cwd,
        harnessPath: config.harness.path,
        harnessType: config.harness.type,
        harnessSessionPath: session.harnessSessionPath ?? undefined,
      });
      setThreadProcessSessionId(session.threadId, processSessionId);
    }

    updateThreadActivity(session.threadId);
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

    communicator.on('question', async (q) => { await postQuestion(thread, q); });

    communicator.on('done', async () => {
      if (!session.harnessSessionPath) {
        const path = communicator.getSessionPath();
        if (path) setThreadSessionPath(session.threadId, path);
      }
      if (session.name === 'Untitled Session' && msg.content) {
        const derived = deriveSessionName(msg.content);
        setThreadSessionName(session.threadId, derived);
        thread.setName(derived.slice(0, 100)).catch(() => {});
      }
      processManager.setIdleTimeout(managedProcess!, config.harness.idleTimeoutMs, onIdle);
      await editDone(thread, statusMsg, outputBuffer || '*(no output)*', config.redirectServer?.baseUrl);
    });

    communicator.on('error', async (err) => { await editError(statusMsg, err.message); });

    await communicator.send(msg.content);
  } catch (err) {
    await editError(statusMsg, (err as Error).message);
  }
}
