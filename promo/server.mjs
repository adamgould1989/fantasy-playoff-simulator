// Tiny local server for the promo page: serves this folder and saves the recorded video.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const outDir = process.argv[2] || root;
const types = { '.html': 'text/html', '.jpg': 'image/jpeg', '.js': 'text/javascript' };

http
  .createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'POST' && url.pathname === '/save') {
      const name = path.basename(url.searchParams.get('name') || 'promo.webm');
      const file = path.join(outDir, name);
      const out = fs.createWriteStream(file);
      req.pipe(out);
      out.on('finish', () => {
        console.log('saved', file, fs.statSync(file).size);
        res.end('ok');
      });
      return;
    }
    const file = path.join(root, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(root) || !fs.existsSync(file)) {
      res.statusCode = 404;
      return res.end('not found');
    }
    res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  })
  .listen(5310, '127.0.0.1', () => console.log('promo server on http://127.0.0.1:5310'));
