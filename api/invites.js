// /api/invites — convites temporários gerados pelo Kaique.
// Token guardado só como hash; expira e pode ser revogado.
// Convidado entra com nome/cor e NÃO acessa tarefas nem configurações.
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import {
  requireOwner, sendJson, readBody, cleanString,
  getPasswordHash, createGuestCookie,
} from './_auth.js';
import { loadJson, updateJson } from './_store.js';

const FILE = 'data/invites.json';
const hashToken = (token) => createHash('sha256').update(String(token)).digest('hex');

async function loadInvites() {
  const { data, persisted } = await loadJson(FILE, { invites: [] });
  return { invites: Array.isArray(data.invites) ? data.invites : [], persisted };
}

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      if (!(await requireOwner(req, res))) return;
      const { invites, persisted } = await loadInvites();
      return sendJson(res, 200, {
        invites: invites.map(({ tokenHash, ...rest }) => rest),
        configPending: !persisted,
      });
    }
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method_not_allowed' });
    const body = await readBody(req);
    const action = cleanString(body.action, 20);

    if (action === 'join') {
      const token = cleanString(body.token, 200);
      const name = cleanString(body.name, 40);
      if (!token || !name) {
        return sendJson(res, 400, { error: 'invalid_join', message: 'Informe seu nome para entrar.' });
      }
      const { invites } = await loadInvites();
      const invite = invites.find((i) => i.tokenHash === hashToken(token));
      if (!invite || invite.revoked || invite.expiresAt <= Date.now()) {
        return sendJson(res, 403, {
          error: 'invite_invalid',
          message: 'Este convite expirou ou foi revogado. Peça um novo para o Kaique.',
        });
      }
      const passwordHash = await getPasswordHash();
      if (!passwordHash) return sendJson(res, 409, { error: 'setup_pending' });
      const appearance = {
        shirt: /^#[0-9a-f]{6}$/i.test(body.shirt || '') ? body.shirt : '#2e8b6e',
        hair: /^#[0-9a-f]{6}$/i.test(body.hair || '') ? body.hair : '#2b1a12',
        skin: /^#[0-9a-f]{6}$/i.test(body.skin || '') ? body.skin : '#c98a5e',
        hairStyle: ['curto', 'longo', 'cacheado', 'coque', 'bone'].includes(body.hairStyle)
          ? body.hairStyle : 'curto',
      };
      const guest = {
        guestId: `convidado-${randomUUID().slice(0, 8)}`,
        inviteId: invite.id, name, appearance, exp: invite.expiresAt,
      };
      return sendJson(res, 200, { ok: true, name, appearance },
        { 'Set-Cookie': createGuestCookie(req, passwordHash, guest) });
    }

    if (!(await requireOwner(req, res))) return;

    if (action === 'create') {
      const hours = Math.min(168, Math.max(1, Number(body.expiresHours) || 24));
      const token = randomBytes(24).toString('base64url');
      const invite = {
        id: randomUUID().slice(0, 8),
        label: cleanString(body.label, 60) || 'Convidado',
        tokenHash: hashToken(token),
        createdAt: Date.now(),
        expiresAt: Date.now() + hours * 60 * 60 * 1000,
        revoked: false,
      };
      const updated = await updateJson(FILE, { invites: [] }, (raw) => {
        const current = Array.isArray(raw.invites) ? raw.invites : [];
        const next = [...current.filter((i) => i.expiresAt > Date.now()), invite];
        return { data: { invites: next }, result: next };
      }, 'Cria convite do Ella Office');
      const invites = (updated.result || []).map(({ tokenHash, ...rest }) => rest);
      return sendJson(res, 201, {
        ok: true, invite: { ...invite, tokenHash: undefined }, invites, token,
        path: `/?convite=${token}`, configPending: !updated.persisted,
      });
    }

    if (action === 'revoke') {
      const id = cleanString(body.id, 40);
      const updated = await updateJson(FILE, { invites: [] }, (raw) => {
        const current = Array.isArray(raw.invites) ? raw.invites : [];
        const next = current.map((i) => (i.id === id ? { ...i, revoked: true } : i));
        return { data: { invites: next }, result: next };
      }, 'Revoga convite do Ella Office');
      const invites = (updated.result || []).map(({ tokenHash, ...rest }) => rest);
      return sendJson(res, 200, { ok: true, invites, configPending: !updated.persisted });
    }

    return sendJson(res, 400, { error: 'invalid_action' });
  } catch {
    return sendJson(res, 500, { error: 'invites_failed' });
  }
}
