export const DEBUG = process.argv.includes('--debug');

export function log(tag: string, ...args: unknown[]): void {
  if (!DEBUG) return;
  const ts = new Date().toISOString().slice(11, 23);
  console.log(`[${ts}] [${tag}]`, ...args);
}

export function debugLog(prefix: string, direction: '→' | '←', data: string): void {
  if (DEBUG) console.log(`[debug:${prefix}] ${direction} ${data.trimEnd()}`);
}
