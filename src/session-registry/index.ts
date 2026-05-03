export type { DMSession, ThreadSession, ThreadSessionsFile } from './types.js';

export {
  getDMSession, createDMSession, setDMSessionPath, setDMSessionName,
  updateDMActivity, setDMProcessSessionId, killDMProcess, deleteDMSession,
  loadDMSession, allDMSessions, archiveSession,
} from './dm-session.js';

export {
  initialize as initializeSessionRegistry,
  getThreadSession, createThreadSession,
  setThreadSessionPath, setThreadSessionName,
  setThreadProcessSessionId, updateThreadActivity,
  deleteThreadSession, allThreadSessions, getRecentSessions,
} from './thread-session.js';

export { threadSessionStore, deriveSessionName } from './store.js';
export type { ResumeEntry } from './types.js';
