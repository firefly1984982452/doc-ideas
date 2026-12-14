import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { openYearbooks } from './local-yearbooks.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 4173);
let yearbooks = await openYearbooks(ROOT);
const TYPES = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.jpg', 'image/jpeg'],
  ['.gif', 'image/gif'],
  ['.png', 'image/png'],
  ['.mp4', 'video/mp4'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.md', 'text/markdown; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.webmanifest', 'application/manifest+json; charset=utf-8'],
  ['.xml', 'application/xml; charset=utf-8']
]);

createServer(async (request, response) => {
  try {
    const requestPath = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const isIndex = requestPath === '/' || requestPath === '/index.html';
    const entering = request.headers['sec-fetch-mode'] === 'navigate' && isIndex;
    if (!['127.0.0.1', 'localhost'].includes(request.headers.host?.split(':')[0]) ||
        (!entering && request.headers['sec-fetch-site'] === 'cross-site')) throw new Error('non-local request');
    // Refresh the in-memory collection on a page reload, never during the public build.
    if (isIndex) yearbooks = await openYearbooks(ROOT);
    const local = await yearbooks?.(requestPath);
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (local?.text !== undefined) {
      response.writeHead(200, {
        'Content-Type': TYPES.get(local.type || path.extname(requestPath)),
        'Cache-Control': 'no-store'
      });
      response.end(local.text);
      return;
    }
    let target = path.resolve(ROOT, '.' + requestPath);
    if (!target.startsWith(ROOT + path.sep) && target !== ROOT) throw new Error('unsafe path');
    if (path.relative(ROOT, target).split(path.sep).some(part => part.startsWith('.'))) {
      throw new Error('hidden file');
    }
    if (local?.file) target = local.file;
    let details = await stat(target);
    if (details.isDirectory()) {
      target = path.join(target, 'index.html');
      details = await stat(target);
    }
    response.writeHead(200, {
      'Content-Type': TYPES.get(path.extname(target)) || 'application/octet-stream',
      'Content-Length': details.size,
      'Cache-Control': local ? 'no-store' : 'no-cache'
    });
    createReadStream(target).pipe(response);
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Not found');
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Doc Ideas is available at http://127.0.0.1:${PORT}`);
});
