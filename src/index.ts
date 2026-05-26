import { loadConfig } from './config.js';
import { initializeSessionRegistry } from './session-registry/index.js';
import { startDiscordClient } from './discord/client.js';
import { startRedirectServer } from './redirect-server.js';

process.on('uncaughtException', (err) => console.error('[UNCAUGHT]', err));
process.on('unhandledRejection', (err) => console.error('[UNHANDLED REJECTION]', err));

const config = await loadConfig();
initializeSessionRegistry(config.sessionStorePath);
if (config.redirectServer) {
  startRedirectServer(config.redirectServer.port);
}
await startDiscordClient(config);
