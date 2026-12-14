// Autenticação por senha do Ella Office.
// - Senha guardada só como hash scrypt (env SITE_PASSWORD_HASH ou
//   data/config.json no repositório privado). A senha em si nunca é
//   gravada nem logada.
// - Sessão: cookie httpOnly assinado com HMAC-SHA256, validade de 30 dias.
import { scrypt, randomBytes, timingSafeEqual, createHmac, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { tokenConfigured, getFile } from './_github.js';

const scryptAsync = promisify(scrypt);
const COOKIE_NAME = 'decode_session';
const SESSION_DAYS = 30;
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const derived = await scryptAsync(password, salt, SCRYPT.keylen, {
    N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p,
  });
  return [
    'scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p,
    salt.toString('base64'),
    Buffer.from(derived).toString('base64'),
  ].join('$');
}

export async function verifyPassword(password, stored) {
  try {
    const parts = String(stored || '').split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const [, N, r, p, saltB64, hashB64] = parts;
    const expected = Buffer.from(hashB64, 'base64');
    const derived = Buffer.from(await scryptAsync(
      password, Buffer.from(saltB64, 'base64'), expected.length,
      { N: Number(N), r: Number(r), p: Number(p) },
    ));
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

// Hash configurado: env SITE_PASSWORD_HASH tem prioridade; senão,
// data/config.json no repositório (lido via Contents API, com cache curto).
let configCache = { hash: null, at: 0 };

export async function getPasswordHash() {
  if (process.env.SITE_PASSWORD_HASH) return process.env.SITE_PASSWORD_HASH;
  if (!tokenConfigured()) return null;
  const now = Date.now();
  if (configCache.hash && now - configCache.at < 60_000) return configCache.hash;
  try {
    const file = await getFile('data/config.json');
    if (!file) return null;
    const parsed = JSON.parse(file.content || '{}');
    const hash = typeof parsed.passwordHash === 'string' && parsed.passwordHash
      ? parsed.passwordHash : null;
    if (hash) configCache = { hash, at: now };
    return hash;
  } catch {
    return null;
  }
}

export function rememberPasswordHash(hash) {
  configCache = { hash, at: Date.now() };
}

function sessionSecret(passwordHash) {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  return createHash('sha256').update(`decode-escritorio-session:${passwordHash}`).digest('hex');
}

function sign(payloadB64, passwordHash) {
  return createHmac('sha256', sessionSecret(passwordHash)).update(payloadB64).digest('base64url');
}

export function createSessionCookie(req, passwordHash) {
  const payload = Buffer.from(JSON.stringify({
    role: 'owner',
    iat: Date.now(),
    exp: Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000,
  })).toString('base64url');
  const value = `${payload}.${sign(payload, passwordHash)}`;
  const proto = req.headers['x-forwarded-proto'] || '';
  const secure = proto.includes('https') ? '; Secure' : '';
  return `${COOKIE_NAME}=${value}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_DAYS * 24 * 60 * 60}${secure}`;
}

export function clearSessionCookie() {
  return `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`;
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
  }
  return out;
}

export async function isAuthenticated(req) {
  const hash = await getPasswordHash();
  if (!hash) return false;
  const value = parseCookies(req)[COOKIE_NAME];
  if (!value) return false;
  const [payload, signature] = value.split('.');
  if (!payload || !signature) return false;
  const expected = sign(payload, hash);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    // Convidado NÃO é dono: tarefas, aprovações e configurações ficam fora.
    if (data.role === 'guest') return false;
    return typeof data.exp === 'number' && data.exp > Date.now();
  } catch {
    return false;
  }
}

export function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

// Exige sessão válida. Sem senha configurada ou sem cookie válido,
// responde 401 e retorna false (nenhum dado real é exposto).
export async function requireAuth(req, res) {
  if (await isAuthenticated(req)) return true;
  sendJson(res, 401, { error: 'unauthorized', message: 'Faça login para continuar.' });
  return false;
}

// Lê o corpo JSON tanto na Vercel (req.body já parseado) quanto no
// servidor local de desenvolvimento (stream cru).
export async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body) {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) return {};
  try { return JSON.parse(text); } catch { return {}; }
}

export function cleanString(value, max = 500) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/* ===== Sessões com papel (dono / convidado) ===== */

export function createGuestCookie(req, passwordHash, guest) {
  const payload = Buffer.from(JSON.stringify({
    role: 'guest',
    guestId: guest.guestId,
    inviteId: guest.inviteId,
    name: guest.name,
    appearance: guest.appearance,
    iat: Date.now(),
    exp: guest.exp,
  })).toString('base64url');
  const value = `${payload}.${sign(payload, passwordHash)}`;
  const proto = req.headers['x-forwarded-proto'] || '';
  const secure = proto.includes('https') ? '; Secure' : '';
  const maxAge = Math.max(60, Math.floor((guest.exp - Date.now()) / 1000));
  return `${COOKIE_NAME}=${value}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

// Retorna { role: 'owner' } ou { role:'guest', guestId, inviteId, name,
// appearance } ou null. Sessões antigas sem papel são do dono.
export async function getSession(req) {
  const hash = await getPasswordHash();
  if (!hash) return null;
  const value = parseCookies(req)[COOKIE_NAME];
  if (!value) return null;
  const [payload, signature] = value.split('.');
  if (!payload || !signature) return null;
  const expected = sign(payload, hash);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (typeof data.exp !== 'number' || data.exp <= Date.now()) return null;
    if (data.role === 'guest') {
      return {
        role: 'guest', guestId: data.guestId, inviteId: data.inviteId,
        name: data.name, appearance: data.appearance,
      };
    }
    return { role: 'owner', name: 'Kaique' };
  } catch {
    return null;
  }
}

export async function requireOwner(req, res) {
  const session = await getSession(req);
  if (session && session.role === 'owner') return session;
  sendJson(res, 403, {
    error: 'owner_only',
    message: 'Isso é só para o Kaique. Convidados veem o mapa, o chat e os emotes.',
  });
  return null;
}

export async function requireSession(req, res) {
  const session = await getSession(req);
  if (session) return session;
  sendJson(res, 401, { error: 'unauthorized', message: 'Faça login ou entre por um convite.' });
  return null;
}
