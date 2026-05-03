import { spawn } from 'child_process';

export function which(binary: string): Promise<string | null> {
  return new Promise((resolve) => {
    const p = spawn('which', [binary], { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    p.stdout.on('data', (d: Buffer) => (out += d.toString()));
    p.on('close', (code) => resolve(code === 0 ? out.trim() : null));
  });
}
