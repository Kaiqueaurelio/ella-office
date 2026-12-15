// /api/presence — presença ao vivo (heartbeat + polling curto).
// Só gente de verdade conectada aparece; expira em 15s sem heartbeat.
import { requireSession, sendJson, readBody, cleanString } from './_auth.js';
import { store, activePresence } from './_store.js';

const EMOTES = ['👋', '❤️', '👍', '🎉', '🤔', '☕'];

function identity(session) {
  return session.role === 'owner'
    ? { id: 'kaique', name: 'Kaique', role: 'owner' }
    : { id: session.guestId, name: session.name, role: 'guest' };
}

export default async function handler(req, res) {
  try {
    const session = await requireSession(req, res);
    if (!session) return;
    const me = identity(session);

    if (req.method === 'GET') {
      return sendJson(res, 200, { people: activePresence(), me: me.id });
    }
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method_not_allowed' });

    const body = await readBody(req);
    if (body.action === 'leave') {
      store.presence.delete(me.id);
      return sendJson(res, 200, { ok: true, people: activePresence() });
    }
    const prev = store.presence.get(me.id) || {};
    const emote = EMOTES.includes(body.emote) ? body.emote : prev.emote;
    const person = {
      ...me,
      x: Number.isFinite(body.x) ? body.x : prev.x || 0,
      y: Number.isFinite(body.y) ? body.y : prev.y || 0,
      dir: cleanString(body.dir, 10) || prev.dir || 'down',
      moving: Boolean(body.moving),
      status: cleanString(body.status, 30) || prev.status || 'disponivel',
      room: cleanString(body.room, 60) || prev.room || null,
      appearance: session.role === 'guest'
        ? session.appearance
        : (body.appearance && typeof body.appearance === 'object' ? body.appearance : prev.appearance),
      emote: EMOTES.includes(body.emote) ? emote : (Date.now() - (prev.emoteAt || 0) < 4000 ? prev.emote : null),
      emoteAt: EMOTES.includes(body.emote) ? Date.now() : prev.emoteAt || 0,
      at: Date.now(),
    };
    store.presence.set(me.id, person);
    return sendJson(res, 200, { ok: true, people: activePresence(), me: me.id });
  } catch {
    return sendJson(res, 500, { error: 'presence_failed' });
  }
}
