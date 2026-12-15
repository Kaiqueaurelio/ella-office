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
// Personagens customizados: um sprite próprio por agente, todos distintos.
const { CHARACTERS, spritePixels, KAIQUE, kaiquePng, kaiqueWokaPng } = await import('./workadventure-characters.mjs');
assert.equal(CHARACTERS.length, 32, '32 personagens customizados');
assert.deepEqual(CHARACTERS.map((c) => c.id), agents.map((a) => a.id), 'ordem dos sprites = ordem dos agentes');
const hashes = new Set(CHARACTERS.map((c) => Buffer.from(spritePixels(c)).toString('base64')));
assert.equal(hashes.size, 32, '32 sprites visualmente distintos, nenhum repetido');
const charTileset = map.tilesets.find((t) => t.name === 'ella-office-characters');
assert.ok(charTileset && charTileset.image === 'characters.png' && charTileset.tilecount === 32, 'tileset de personagens no mapa');
const charLayer = map.layers.find((l) => l.name === 'characters');
assert.ok(charLayer, 'camada characters no mapa');
const furniture = map.layers.find((l) => l.name === 'furniture').data;
agents.forEach((a, idx) => {
  const i = a.y * map.width + a.x;
  assert.equal(charLayer.data[i], charTileset.firstgid + idx, `sprite próprio de ${a.id} na mesa`);
  assert.equal(furniture[i], 0, `sem bonequinho genérico atrás de ${a.id}`);
  assert.ok(a.look && a.appearance && a.appearance.shirt, `aparência registrada de ${a.id}`);
});
assert.equal(charLayer.data.filter(Boolean).length, 32, 'exatamente 32 personagens no mapa');
assert.equal(KAIQUE.id, 'kaique', 'personagem do Kaique definido');
assert.ok(kaiquePng().length > 100 && kaiqueWokaPng().length > 100, 'PNGs do Kaique gerados');
const entry = readFileSync(path.join(root, 'workadventure/index.html'), 'utf8');
assert.ok(entry.includes('Entrar como Kaique') && entry.includes('kaique.png'), 'entrada pronta do Kaique');
assert.ok(entry.includes('Adicionar à Tela de Início'), 'instrução pra ficar salvo no aparelho');
// Visual organizado: tileset detalhado, móveis/placas/logos e caminho livre.
const { TILE, TILE_COUNT } = await import('./workadventure-tiles.mjs');
assert.ok(TILE_COUNT >= 120, 'tileset detalhado com móveis, placas e logos');
for (const name of ['decodeLogo', 'podkaLogo', 'onAir', 'signBigBoss', 'signDiretoria',
  'signAtendimento', 'deskMonitor', 'sofaLeft', 'bookshelf', 'plantBig', 'hangingLamp',
  'meetingMid', 'podcastTable', 'reception', 'coffee', 'fountain']) {
  assert.ok(TILE[name], `tile ${name}`);
  assert.ok(map.layers.some((l) => l.data && l.data.includes(TILE[name])), `${name} usado no mapa`);
}
assert.ok(furniture.filter(Boolean).length >= 700, 'escritório mobiliado, sem sala vazia');
for (const room of ['verde', 'recepcao', 'cafe', 'foco']) {
  assert.ok(objects.some((o) => o.name === room), `ambiente ${room}`);
}
const colliding = new Set();
for (const ts of map.tilesets) {
  for (const t of ts.tiles || []) {
    if ((t.properties || []).some((p) => p.name === 'collides' && p.value)) colliding.add(ts.firstgid + t.id);
  }
}
const blocked = new Set();
for (const layer of map.layers) {
  if (!layer.data || layer.name === 'overhead') continue;
  layer.data.forEach((gid, i) => { if (colliding.has(gid)) blocked.add(`${i % map.width},${Math.floor(i / map.width)}`); });
}
const seen = new Set(['7,8']);
const queue = [[7, 8]];
while (queue.length) {
  const [x, y] = queue.shift();
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx, ny = y + dy, key = `${nx},${ny}`;
    if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height || blocked.has(key) || seen.has(key)) continue;
    seen.add(key); queue.push([nx, ny]);
  }
}
for (const a of agents) assert.ok(seen.has(`${a.x},${a.y}`), `caminho livre até ${a.id}`);
for (const o of objects.filter((o) => !o.name.startsWith('agent-') && !o.name.startsWith('dept-'))) {
  let reachable = 0;
  for (let y = o.y / 32; y < (o.y + o.height) / 32; y++) {
    for (let x = o.x / 32; x < (o.x + o.width) / 32; x++) if (seen.has(`${x},${y}`)) reachable++;
  }
  assert.ok(reachable > 20, `sala ${o.name} acessível andando`);
}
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
