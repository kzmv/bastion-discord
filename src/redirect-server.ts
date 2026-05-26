import { createServer } from 'http';

export function startRedirectServer(port: number): void {
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://localhost:${port}`);

    if (url.pathname !== '/open') {
      res.writeHead(404).end('Not found');
      return;
    }

    const file = url.searchParams.get('file');
    if (!file) {
      res.writeHead(400).end('Missing file parameter');
      return;
    }

    const vault = url.searchParams.get('vault') ?? 'kzmv-vault';
    const obsidianUri = `obsidian://open?vault=${encodeURIComponent(vault)}&file=${encodeURIComponent(file)}`;

    res.writeHead(302, { Location: obsidianUri }).end();
  });

  server.listen(port, '0.0.0.0', () => {
    console.log(`[redirect-server] Listening on 0.0.0.0:${port}`);
  });
}

export function buildRedirectUrl(baseUrl: string, obsidianUri: string): string {
  const parsed = new URL(obsidianUri);
  const file = parsed.searchParams.get('file') ?? '';
  const vault = parsed.searchParams.get('vault') ?? 'kzmv-vault';
  const base = baseUrl.replace(/[:/]+$/, '');
  return `${base}/open?vault=${encodeURIComponent(vault)}&file=${encodeURIComponent(file)}`;
}
