// A small web server for playing and testing locally. No dependencies.
//   npm start                 http://localhost:8080
//   npm start -- 9000         another port
//   npm start -- --lan        also reachable from a phone on the same network
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.md': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
};

/** Resolves with the listening server. Port 0 picks a free one. `root` is the folder to serve. */
export function serve(port = 8080, host = '127.0.0.1', root = ROOT) {
  const server = http.createServer((req, res) => {
    const say = (code, text) => { res.writeHead(code, { 'content-type': 'text/plain' }); res.end(text); };
    let name;
    try { name = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { say(400, 'Bad address'); return; }
    const file = path.join(root, name.endsWith('/') ? `${name}index.html` : name);
    const inside = path.relative(root, file);
    // Only the project, and nothing hidden in it such as .git.
    if (inside.startsWith('..') || path.isAbsolute(inside) || inside.split(path.sep).some((p) => p.startsWith('.'))) { say(404, 'Not found'); return; }
    fs.stat(file, (err, stat) => {
      if (err || !stat.isFile()) { say(404, 'Not found'); return; }
      // The offline worker compares these to tell whether anything changed.
      const etag = `"${stat.size.toString(16)}-${Math.round(stat.mtimeMs).toString(16)}"`;
      const headers = { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache', etag };
      if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return; }
      res.writeHead(200, headers);
      fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
    });
  });
  return new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, () => resolve(server)); });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const lan = args.includes('--lan');
  const port = Number(args.find((a) => /^\d+$/.test(a))) || 8080;
  serve(port, lan ? '0.0.0.0' : '127.0.0.1').then(() => {
    console.log(`Ladders & Fangs: http://localhost:${port}`);
    if (lan) for (const a of Object.values(os.networkInterfaces()).flat()) if (a.family === 'IPv4' && !a.internal) console.log(`From a phone: http://${a.address}:${port}`);
  }, (err) => {
    console.error(err.code === 'EADDRINUSE' ? `Port ${port} is taken. Try: npm start -- ${port + 1}` : err.message);
    process.exit(1);
  });
}
