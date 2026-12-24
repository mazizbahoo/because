import http from 'node:http';
import { readFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import type { AddressInfo } from 'node:net';
// @ts-expect-error plain JavaScript data module
import { api } from '../fixtures/api.mjs';

const root = resolve(import.meta.dirname, '..', '..');
const types: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.map': 'application/json',
};

export interface FixtureServer { url: string; requests: string[]; close(): Promise<void> }

/** `?delay=50` holds an API answer back; `?status=500` changes its status; `?csp=1` adds a strict policy to a page. */
export async function startServer(more: object = {}): Promise<FixtureServer> {
  const entries: Record<string, unknown> = { ...api, ...more };
  const requests: string[] = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    requests.push(url.pathname + url.search);
    const send = (body: string | Buffer, type: string, status = 200) => {
      res.writeHead(status, {
        'content-type': `${type}; charset=utf-8`,
        ...(url.searchParams.has('csp') && type === 'text/html'
          ? { 'content-security-policy': "default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self'; require-trusted-types-for 'script'" }
          : {}),
      });
      res.end(body);
    };
    if (url.pathname.startsWith('/api/')) {
      const entry = entries[url.pathname];
      const value = typeof entry === 'function' ? entry(url.searchParams) : entry;
      const text = typeof value === 'string' ? value : JSON.stringify(value ?? { error: 'not found' });
      const status = value === undefined ? 404 : Number(url.searchParams.get('status') ?? 200);
      setTimeout(() => send(text, 'application/json', status), Number(url.searchParams.get('delay') ?? 0));
      return;
    }
    const path =
      url.pathname === '/because.js' ? 'dist/because.js'
      : url.pathname.startsWith('/fixtures/') ? join('tests', url.pathname)
      : url.pathname.startsWith('/built/') ? join('tests/fixtures/.built', url.pathname.slice(7))
      : url.pathname.startsWith('/bench/') ? join('bench/.built', url.pathname.slice(6))
      : url.pathname.startsWith('/site/') ? join('dist', url.pathname)
      : join('tests/fixtures', url.pathname);
    try { send(readFileSync(join(root, path)), types[extname(path)] ?? 'application/octet-stream'); }
    catch { send('not found', 'text/plain', 404); }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    requests,
    close: () => new Promise((done) => { server.close(() => done()); server.closeAllConnections(); }),
  };
}
