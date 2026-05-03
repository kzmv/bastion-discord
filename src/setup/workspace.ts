import { mkdir, access } from 'fs/promises';
import { join } from 'path';
import type { HarnessType } from './types.js';

const HARNESS_DIRS: Record<HarnessType, string[]> = {
  'gemini-acp': ['.gemini/skills'],
  'pi-agent-rpc': ['.pi/agent/prompts', '.pi/agent/skills'],
};

const HARNESS_ROOT: Record<HarnessType, string> = {
  'gemini-acp': '.gemini',
  'pi-agent-rpc': '.pi',
};

export async function needsInit(type: HarnessType, cwd: string): Promise<boolean> {
  try {
    await access(join(cwd, HARNESS_ROOT[type]));
    return false;
  } catch {
    return true;
  }
}

export async function initWorkspace(type: HarnessType, cwd: string): Promise<void> {
  const dirs = HARNESS_DIRS[type].map(d => join(cwd, d));
  for (const dir of dirs) {
    await mkdir(dir, { recursive: true });
    console.log(`[setup] created ${dir}`);
  }
  console.log(`[setup] ${HARNESS_ROOT[type]} workspace ready in ${cwd}`);
}

export async function ensureWorkspace(type: HarnessType, cwd: string): Promise<void> {
  if (await needsInit(type, cwd)) {
    console.log(`[setup] No ${HARNESS_ROOT[type]} directory found in ${cwd}, initializing...`);
    await initWorkspace(type, cwd);
  }
}

// Run as standalone script: npm run setup
if (process.argv[1]?.endsWith('workspace.ts') || process.argv[1]?.endsWith('workspace.js')) {
  const { loadConfig } = await import('../config.js');
  const config = await loadConfig();
  console.log(`[setup] harness: ${config.harness.type} | cwd: ${config.harness.cwd}`);
  await initWorkspace(config.harness.type, config.harness.cwd);
  console.log('[setup] Done.');
}
