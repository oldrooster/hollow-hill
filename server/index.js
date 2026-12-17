import { createServer } from 'node:http';
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { attachWorlds } from './worlds.js';

// Serves the built game from dist/ and links players together. Set PORT to change the port.

const DIST = join(import.meta.dirname, '..', 'dist');
const PORT = Number(process.env.PORT ?? 8083);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json',
};

// Every file is read once at the start, so a request can only ever reach something in this list.
const files = new Map();
for (const entry of readdirSync(DIST, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const path = join(entry.parentPath, entry.name), type = TYPES[extname(path)] ?? 'application/octet-stream', body = readFileSync(path);
  const url = `/${relative(DIST, path).split(sep).join('/')}`;
  files.set(url, {
    body, type,
    zipped: /^text|json|svg/.test(type) ? gzipSync(body, { level: 9 }) : null,
    // Names under /assets/ change with their contents, so browsers may keep those forever.
    // The page itself is always checked, so updates show up straight away.
    cache: url.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
}
files.set('/', files.get('/index.html'));

const http = createServer((req, res) => {
  const file = files.get(req.url.split('?')[0]);
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
  if (!file) return res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
  const zip = file.zipped && /\bgzip\b/.test(req.headers['accept-encoding'] ?? ''), body = zip ? file.zipped : file.body;
  res.writeHead(200, {
    'Content-Type': file.type, 'Content-Length': body.length, 'Cache-Control': file.cache, 'X-Content-Type-Options': 'nosniff',
    ...(file.zipped && { Vary: 'Accept-Encoding' }), ...(zip && { 'Content-Encoding': 'gzip' }),
  }).end(req.method === 'HEAD' ? undefined : body);
});
const worlds = attachWorlds(http);
http.on('upgrade', (req, socket) => { if (!req.url.split('?')[0].endsWith('/play')) socket.destroy(); });
http.listen(PORT, () => console.log(`Hollow Hill is running on port ${PORT}`));

for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => {
  worlds.close();
  http.close(() => process.exit(0));
  http.closeAllConnections();
});
