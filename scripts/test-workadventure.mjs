#!/usr/bin/env node
// Testes da sala WorkAdventure: mapa com 32 agentes, script e ponte sanitizada.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const map = JSON.parse(readFileSync(path.join(root, 'workadventure/decode-ella-office.tmj'), 'utf8'));
const agents = JSON.parse(readFileSync(path.join(root, 'workadventure/agents.json'), 'utf8'));
assert.equal(agents.length, 32, '32 agentes representados');
const objects = map.layers.find((l) => l.name === 'floorLayer').objects;
const agentAreas = objects.filter((o) => o.name.startsWith('agent-'));
assert.equal(agentAreas.length, 32, '32 áreas de agente no mapa');
for (const room of ['big-boss', 'diretoria', 'podka', 'reuniao', 'mesas', 'descanso', 'refeitorio']) {
  assert.ok(objects.some((o) => o.name === room), `sala ${room}`);
}
assert.equal(map.tilesets[0].image, 'tileset.png');
const script = readFileSync(path.join(root, 'workadventure/script.js'), 'utf8');
assert.ok(script.includes('ella-office.vercel.app/api/ella'), 'script usa a ponte');
assert.ok(!/ELLA_API_TOKEN|Bearer/.test(script), 'script sem token');

process.env.ELLA_API_TOKEN = process.env.ELLA_API_TOKEN || 'test-only';
const handler = (await import('../api/ella.js')).default;
async function call(method, url, body) {
  const req = { method, url, headers: {}, body };
  let out = null;
  const res = {
    writeHead(status, headers) { out = { status, headers }; },
    end(text) { out.body = text ? JSON.parse(text) : null; },
  };
  await handler(req, res);
  return out;
}
const status = await call('GET', '/api/ella?wa=status');
assert.equal(status.status, 200);
assert.equal(status.body.agents.length, 32);
assert.ok(status.headers['Access-Control-Allow-Origin'] === '*');
const serialized = JSON.stringify(status.body);
assert.ok(!/currentStep|resultUrl|"title"/.test(serialized), 'status sanitizado, sem dado privado');
const bad = await call('POST', '/api/ella?wa=delegate', { agentId: 'ninguem', title: 'teste' });
assert.equal(bad.status, 400, 'agente inválido recusado sem criar tarefa');
const unauth = await call('GET', '/api/ella');
assert.equal(unauth.status, 401, 'API protegida continua protegida');
console.log('workadventure: mapa 32 agentes, ponte sanitizada e API protegida OK');
