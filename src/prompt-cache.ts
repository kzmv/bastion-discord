import { readdir } from 'fs/promises';
import { join } from 'path';
import { homedir } from 'os';
import type { ResolvedConfig } from './config.js';
import type { PromptEntry } from './setup/types.js';

let cache: PromptEntry[] = [];
let lastFetch = 0;
const TTL_MS = 60_000;

async function listPromptsFromDisk(config: ResolvedConfig): Promise<PromptEntry[]> {
  const cwd = config.harness.cwd;
  const results: PromptEntry[] = [];
  const seen = new Set<string>();

  if (config.harness.type === 'gemini-acp') {
    const dirs = [join(cwd, '.gemini', 'skills'), join(homedir(), '.gemini', 'skills')];
    for (const d of dirs) {
      try {
        const entries = await readdir(d, { withFileTypes: true });
        for (const e of entries.filter(e => e.isDirectory())) {
          if (!seen.has(e.name)) {
            seen.add(e.name);
            results.push({ name: e.name, triggerString: `/skill:${e.name}`, type: 'skill' });
          }
        }
      } catch {}
    }
  } else {
    const promptDirs = [
      join(cwd, '.pi', 'agent', 'prompts'),
      join(homedir(), '.pi', 'agent', 'prompts'),
    ];
    const skillDirs = [
      join(cwd, '.pi', 'agent', 'skills'),
      join(homedir(), '.pi', 'agent', 'skills'),
    ];
    for (const d of promptDirs) {
      try {
        const entries = await readdir(d, { withFileTypes: true });
        for (const e of entries.filter(e => e.isFile() && e.name.endsWith('.md'))) {
          const name = e.name.slice(0, -3);
          if (!seen.has(name)) { seen.add(name); results.push({ name, triggerString: `/${name}`, type: 'prompt' }); }
        }
      } catch {}
    }
    for (const d of skillDirs) {
      try {
        const entries = await readdir(d, { withFileTypes: true });
        for (const e of entries.filter(e => e.isDirectory())) {
          const name = `skill:${e.name}`;
          if (!seen.has(name)) { seen.add(name); results.push({ name, triggerString: `/${name}`, type: 'skill' }); }
        }
      } catch {}
    }
  }
  return results;
}

export async function getPrompts(config: ResolvedConfig): Promise<PromptEntry[]> {
  if (Date.now() - lastFetch > TTL_MS) {
    try { cache = await listPromptsFromDisk(config); } catch { cache = []; }
    lastFetch = Date.now();
  }
  return cache;
}

export function filterPrompts(entries: PromptEntry[], query: string): PromptEntry[] {
  const q = query.toLowerCase();
  const filtered = q ? entries.filter(e => e.name.toLowerCase().includes(q)) : entries;
  return filtered.slice(0, 25);
}
