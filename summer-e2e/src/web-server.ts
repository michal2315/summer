import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, request, Server } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { config, CLIENT_DIST } from './config';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

/**
 * What production does with nginx, in a few lines: serves the built client (unknown paths → index.html, for the
 * Angular router) and forwards /api to the server, so the app is same-origin exactly as it is when deployed.
 */
export function startWebServer(): Promise<Server> {
  const server = createServer((req, res) => {
    const url = req.url ?? '/';
    if (url.startsWith('/api')) {
      const upstream = request(
        { host: '127.0.0.1', port: config.apiPort, path: url, method: req.method, headers: req.headers },
        (up) => {
          res.writeHead(up.statusCode ?? 502, up.headers);
          up.pipe(res);
        },
      );
      upstream.on('error', () => res.writeHead(502).end());
      req.pipe(upstream);
      return;
    }
    const path = decodeURIComponent(url.split('?')[0]);
    let file = normalize(join(CLIENT_DIST, path));
    if (!file.startsWith(CLIENT_DIST + sep) || !existsSync(file) || statSync(file).isDirectory()) {
      file = join(CLIENT_DIST, 'index.html');
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    // 127.0.0.1 explicitly: on "localhost" another app on the same port (IPv4 vs IPv6) can silently answer instead.
    server.listen(config.webPort, '127.0.0.1', () => resolve(server));
  });
}
