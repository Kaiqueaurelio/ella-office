// /api/presence — presença ao vivo compartilhada entre instâncias.
// Heartbeat grava no armazenamento comum (Blob) com atualização
// condicional; expira em 15s e "leave" deixa uma marca temporária da
// aba para um heartbeat atrasado não ressuscitar quem já saiu.
import { requireSession, sendJson, readBody, cleanString } from './_auth.js';
import {
  store, updateJson, readPresence, prunePresenceState, PRESENCE_FILE,
} from './_store.js';

const EMOTES = ['👋', '❤️', '👍', '🎉', '🤔', '☕'];
const FALLBACK = { people: {}, left: {} };

function identity(session) {
  return session.role === 'owner'
    ? { id: 'kaique', name: 'Kaique', role: 'owner' }
    : { id: session.guestId, name: session.name, role: 'guest' };
}

function cleanAppearance(input, fallback = {}) {
  const color = (value, old, def) => (/^#[0-9a-f]{6}$/i.test(value || '')
    ? value : (/^#[0-9a-f]{6}$/i.test(old || '') ? old : def));
  return {
    shirt: color(input?.shirt, fallback.shirt, '#2e8b6e'),
    hair: color(input?.hair, fallback.hair, '#2b1a12'),
    skin: color(input?.skin, fallback.skin, '#c98a5e'),
    hairStyle: ['curto', 'longo', 'cacheado', 'coque', 'bone'].includes(input?.hairStyle)
      ? input.hairStyle
      : (['curto', 'longo', 'cacheado', 'coque', 'bone'].includes(fallback.hairStyle)
        ? fallback.hairStyle : 'curto'),
  };
}

function syncLocal(people) {
  store.presence.clear();
  for (const person of people) store.presence.set(person.id, person);
}

export default async function handler(req, res) {
  try {
    const session = await requireSession(req, res);
    if (!session) return;
    const me = identity(session);

    if (req.method === 'GET') {
      return sendJson(res, 200, { people: await readPresence(), me: me.id });
    }
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method_not_allowed' });

    const body = await readBody(req);
    const clientId = cleanString(body.clientId, 80) || 'aba-sem-id';
    const leaveKey = `${me.id}:${clientId}`;

    const updated = await updateJson(PRESENCE_FILE, FALLBACK, (raw) => {
      const now = Date.now();
      const state = prunePresenceState(raw, now);

      if (body.action === 'leave') {
        const current = state.people[me.id];
        if (!current || !current.clientId || current.clientId === clientId) {
          delete state.people[me.id];
        }
        state.left[leaveKey] = now;
        return { data: state, result: { left: true } };
      }

      if (state.left[leaveKey]) {
        return { data: state, result: { left: true }, changed: false };
      }

      const prev = state.people[me.id] || {};
      const sessionAppearance = session.role === 'guest' ? session.appearance : null;
      const requestedAppearance = body.appearance && typeof body.appearance === 'object'
        ? body.appearance : null;
      const appearance = session.role === 'guest'
        ? cleanAppearance(
          { ...sessionAppearance, shirt: requestedAppearance?.shirt || sessionAppearance?.shirt },
          sessionAppearance || prev.appearance,
        )
        : cleanAppearance(requestedAppearance || prev.appearance, prev.appearance);

      state.people[me.id] = {
        ...me,
        clientId,
        x: Number.isFinite(body.x) ? body.x : prev.x || 0,
        y: Number.isFinite(body.y) ? body.y : prev.y || 0,
        dir: cleanString(body.dir, 10) || prev.dir || 'down',
        moving: Boolean(body.moving),
        status: cleanString(body.status, 30) || prev.status || 'disponivel',
        room: cleanString(body.room, 60) || prev.room || null,
        appearance,
        // Mídia ligada (só booleanos): o cliente usa para conectar na
        // sala LiveKit só quando alguém perto tem voz/câmera/tela,
        // economizando os minutos do plano gratuito.
        media: {
          mic: Boolean(body.media && body.media.mic),
          camera: Boolean(body.media && body.media.camera),
          screen: Boolean(body.media && body.media.screen),
        },
        emote: EMOTES.includes(body.emote)
          ? body.emote
          : (now - (prev.emoteAt || 0) < 4000 ? prev.emote : null),
        emoteAt: EMOTES.includes(body.emote) ? now : prev.emoteAt || 0,
        pose: ['lie', 'sit'].includes(body.pose) ? body.pose : null,
        at: now,
      };
      return { data: state, result: { left: false } };
    }, 'Atualiza presença do Ella Office');

    const people = Object.values(prunePresenceState(updated.data).people);
    syncLocal(people);
    return sendJson(res, 200, {
      ok: true, people, me: me.id,
      left: Boolean(updated.result?.left), configPending: !updated.persisted,
    });
  } catch {
    return sendJson(res, 500, { error: 'presence_failed' });
  }
}
