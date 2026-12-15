#!/usr/bin/env node
// Testes locais da integração LiveKit (sem rede e sem segredo real):
// - configuração ausente/parcial/inválida => não configurado (WebRTC);
// - token JWT assinado com os grants certos da sala;
// - /api/livekit exige sessão, não vaza key/secret e gera identidade
//   por aba para dono e convidado;
// - cliente mantém o fallback WebRTC e só assina quem está perto.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { livekitConfig, createLiveKitToken, LIVEKIT_ROOM } from '../api/_livekit.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;
function ok(name, fn) {
  fn();
  passed += 1;
  console.log(`ok  ${name}`);
}
async function okAsync(name, fn) {
  await fn();
  passed += 1;
  console.log(`ok  ${name}`);
}

/* ===== Configuração ===== */

ok('sem variáveis => não configurado', () => {
  assert.equal(livekitConfig({}).configured, false);
});

ok('configuração parcial => não configurado', () => {
  assert.equal(livekitConfig({ LIVEKIT_URL: 'wss://x.livekit.cloud' }).configured, false);
  assert.equal(livekitConfig({
    LIVEKIT_URL: 'wss://x.livekit.cloud', LIVEKIT_API_KEY: 'key',
  }).configured, false);
});

ok('URL que não é ws/wss => não configurado', () => {
  assert.equal(livekitConfig({
    LIVEKIT_URL: 'https://x.livekit.cloud',
    LIVEKIT_API_KEY: 'key', LIVEKIT_API_SECRET: 'secret',
  }).configured, false);
  assert.equal(livekitConfig({
    LIVEKIT_URL: 'não é url',
    LIVEKIT_API_KEY: 'key', LIVEKIT_API_SECRET: 'secret',
  }).configured, false);
});

ok('configuração completa => configurado, URL sem barra final', () => {
  const config = livekitConfig({
    LIVEKIT_URL: 'wss://decode-ella.livekit.cloud/',
    LIVEKIT_API_KEY: 'key', LIVEKIT_API_SECRET: 'secret',
  });
  assert.equal(config.configured, true);
  assert.equal(config.url, 'wss://decode-ella.livekit.cloud');
});

/* ===== Token ===== */

function decodeJwt(token) {
  const [header, payload, signature] = token.split('.');
  return {
    header: JSON.parse(Buffer.from(header, 'base64url').toString('utf8')),
    payload: JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')),
    unsigned: `${header}.${payload}`,
    signature,
  };
}

ok('token tem grants da sala e assinatura HS256 válida', () => {
  const { token, expiresAt } = createLiveKitToken({
    apiKey: 'test-key', apiSecret: 'test-secret',
    identity: 'kaique:aba-1', name: 'Kaique',
    metadata: { personId: 'kaique', role: 'owner' },
    nowSeconds: 1_700_000_000,
  });
  const { header, payload, unsigned, signature } = decodeJwt(token);
  assert.deepEqual(header, { alg: 'HS256', typ: 'JWT' });
  assert.equal(payload.iss, 'test-key');
  assert.equal(payload.sub, 'kaique:aba-1');
  assert.equal(payload.name, 'Kaique');
  assert.equal(payload.nbf, 1_700_000_000);
  assert.ok(payload.exp > payload.nbf);
  assert.equal(expiresAt, payload.exp * 1000);
  assert.equal(payload.video.roomJoin, true);
  assert.equal(payload.video.room, LIVEKIT_ROOM);
  assert.equal(payload.video.canPublish, true);
  assert.equal(payload.video.canSubscribe, true);
  assert.equal(payload.video.canPublishData, false);
  assert.deepEqual(JSON.parse(payload.metadata), { personId: 'kaique', role: 'owner' });
  const expected = createHmac('sha256', 'test-secret').update(unsigned).digest('base64url');
  assert.equal(signature, expected);
  assert.ok(!token.includes('test-secret'));
});

/* ===== Endpoint /api/livekit ===== */

// Sessão de teste: mesmo formato de cookie do _auth.js, com segredo
// só deste teste. Definido antes de importar o handler.
process.env.SITE_PASSWORD_HASH = 'hash-de-teste';
process.env.SESSION_SECRET = 'segredo-de-sessao-de-teste';
delete process.env.LIVEKIT_URL;
delete process.env.LIVEKIT_API_KEY;
delete process.env.LIVEKIT_API_SECRET;

function sessionCookie(payload) {
  const body = Buffer.from(JSON.stringify({
    ...payload, iat: Date.now(), exp: Date.now() + 60 * 60 * 1000,
  })).toString('base64url');
  const signature = createHmac('sha256', process.env.SESSION_SECRET)
    .update(body).digest('base64url');
  return `decode_session=${body}.${signature}`;
}

const { default: handler } = await import('../api/_livekit-handler.js');

async function callHandler({ method = 'POST', cookie = null, body = {} } = {}) {
  const req = {
    method,
    headers: cookie ? { cookie } : {},
    body,
  };
  let status = 0;
  let text = '';
  const res = {
    writeHead(code) { status = code; },
    end(chunk) { text = chunk || ''; },
  };
  await handler(req, res);
  return { status, data: text ? JSON.parse(text) : {}, text };
}

await okAsync('sem sessão => 401, nenhum token', async () => {
  const res = await callHandler();
  assert.equal(res.status, 401);
  assert.equal(res.data.token, undefined);
});

await okAsync('GET => 405', async () => {
  const res = await callHandler({
    method: 'GET', cookie: sessionCookie({ role: 'owner' }),
  });
  assert.equal(res.status, 405);
});

await okAsync('sem LiveKit configurado => configured:false (fallback WebRTC)', async () => {
  const res = await callHandler({ cookie: sessionCookie({ role: 'owner' }) });
  assert.equal(res.status, 200);
  assert.equal(res.data.configured, false);
  assert.equal(res.data.transport, 'webrtc');
  assert.equal(res.data.token, undefined);
});

process.env.LIVEKIT_URL = 'wss://decode-ella.livekit.cloud';
process.env.LIVEKIT_API_KEY = 'chave-de-teste';
process.env.LIVEKIT_API_SECRET = 'segredo-livekit-de-teste';

await okAsync('dono recebe token da sala, sem vazar key/secret', async () => {
  const res = await callHandler({
    cookie: sessionCookie({ role: 'owner' }),
    body: { clientId: 'aba-123' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.configured, true);
  assert.equal(res.data.transport, 'livekit');
  assert.equal(res.data.url, 'wss://decode-ella.livekit.cloud');
  assert.equal(res.data.room, LIVEKIT_ROOM);
  assert.equal(res.data.identity, 'kaique:aba-123');
  assert.ok(res.data.token);
  assert.ok(!res.text.includes('segredo-livekit-de-teste'));
  assert.ok(!res.text.includes('chave-de-teste'));
  const { payload } = decodeJwt(res.data.token);
  assert.equal(payload.sub, 'kaique:aba-123');
  assert.deepEqual(JSON.parse(payload.metadata), { personId: 'kaique', role: 'owner' });
});

await okAsync('convidado recebe token com a identidade dele', async () => {
  const res = await callHandler({
    cookie: sessionCookie({
      role: 'guest', guestId: 'convidado-1', inviteId: 'convite-1', name: 'Maria',
    }),
    body: { clientId: 'aba-9' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.identity, 'convidado-1:aba-9');
  const { payload } = decodeJwt(res.data.token);
  assert.equal(payload.name, 'Maria');
  assert.deepEqual(JSON.parse(payload.metadata),
    { personId: 'convidado-1', role: 'guest' });
});

await okAsync('clientId com caracteres estranhos é limpo', async () => {
  const res = await callHandler({
    cookie: sessionCookie({ role: 'owner' }),
    body: { clientId: 'aba/../x y' },
  });
  assert.equal(res.data.identity, 'kaique:abaxy');
});

/* ===== Cliente: fallback e proximidade ===== */

const appJs = readFileSync(path.join(root, 'js/app.js'), 'utf8');

ok('cliente sonda /api/livekit e mantém o WebRTC como fallback', () => {
  assert.ok(appJs.includes("api('/api/livekit'"));
  assert.ok(appJs.includes("voice.transport = 'webrtc'"));
  assert.ok(appJs.includes('fallbackToWebRTC'));
  assert.ok(appJs.includes("api('/api/voice'")); // sinalização atual intacta
  assert.ok(appJs.includes('createVoicePeer')); // peers diretos intactos
});

ok('cliente só assina trilhas de quem está perto', () => {
  assert.ok(appJs.includes('autoSubscribe: false'));
  assert.ok(appJs.includes('setSubscribed(true)'));
  assert.ok(appJs.includes('setSubscribed(false)'));
  assert.ok(appJs.includes('Track.Source.ScreenShare'));
  assert.ok(appJs.includes('Track.Source.Camera'));
  assert.ok(appJs.includes('Track.Source.Microphone'));
});

ok('nenhum segredo LiveKit no cliente nem no .env.example', () => {
  assert.ok(!appJs.includes('LIVEKIT_API_SECRET'));
  assert.ok(!appJs.includes('LIVEKIT_API_KEY'));
  const envExample = readFileSync(path.join(root, '.env.example'), 'utf8');
  assert.ok(/^LIVEKIT_URL=$/m.test(envExample));
  assert.ok(/^LIVEKIT_API_KEY=$/m.test(envExample));
  assert.ok(/^LIVEKIT_API_SECRET=$/m.test(envExample));
});

console.log(`\n${passed} testes LiveKit passaram.`);
