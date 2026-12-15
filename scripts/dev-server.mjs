#!/usr/bin/env node
// Servidor local de desenvolvimento: serve os arquivos estáticos e
// adapta os handlers de /api/*.js (os mesmos da Vercel) para teste local.
// Uso: npm run dev   (porta 3000, ou PORT=xxxx)
// Lê variáveis de um .env local se existir (nunca commite esse arquivo).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT || 3000);

// .env local simples (KEY=valor por linha), só para desenvolvimento.
const envPath = path.join(root, '.env');
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match && !(match[1] in process.env)) {
      process.env[match[1]] = match[2].replace(/^["']|["']$/g, '');
    }
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const apiHandlers = {};
async function loadHandler(name) {
  if (!apiHandlers[name]) {
    const file = path.join(root, 'api', `${name}.js`);
    if (!existsSync(file)) return null;
    apiHandlers[name] = (await import(pathToFileURL(file).href)).default;
  }
  return apiHandlers[name];
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);

    if (pathname.startsWith('/api/')) {
      const name = pathname.slice('/api/'.length).replace(/\.js$/, '');
      if (!/^[a-z][a-z-]*$/.test(name)) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'not_found' }));
      }
      const handler = await loadHandler(name);
      if (!handler) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'not_found' }));
      }
      return await handler(req, res);
    }

    const relative = pathname === '/' ? 'index.html' : pathname.slice(1);
    const filePath = path.resolve(root, relative);
    if (!filePath.startsWith(root) || relative.startsWith('api/') || relative === '.env') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Não encontrado');
    }
    const content = await readFile(filePath);
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    return res.end(content);
  } catch {
    if (!res.headersSent) res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Não encontrado');
  }
});

server.listen(port, () => {
  console.log(`Escritório de IA da Decode rodando em http://localhost:${port}`);
});
