// /api/voice — sinalização WebRTC de proximidade (voz, câmera e tela).
// As filas ficam no armazenamento comum com atualização condicional,
// para oferta/resposta não se perderem entre instâncias serverless.
// Mídia vai direto entre navegadores; nada é gravado.
import { randomUUID } from 'node:crypto';
import { requireSession, sendJson, readBody, cleanString } from './_auth.js';
import { updateJson } from './_store.js';
import livekitHandler from './_livekit-handler.js';

const FILE = 'data/voice-signals.json';
const FALLBACK = { queues: {} };
const TYPES = ['offer', 'answer', 'ice', 'bye'];

function identity(session) {
  return session.role === 'owner'
    ? { id: 'kaique', name: 'Kaique' }
    : { id: session.guestId, name: session.name };
}

function prune(state, now = Date.now()) {
  const queues = state && typeof state.queues === 'object' && state.queues
    ? state.queues : {};
  for (const [id, queue] of Object.entries(queues)) {
    const fresh = (Array.isArray(queue) ? queue : [])
      .filter((signal) => signal && now - Number(signal.at || 0) < 30_000)
      .slice(-80);
    if (fresh.length) queues[id] = fresh;
    else delete queues[id];
  }
  return { queues };
}

export default async function handler(req, res) {
  // /api/livekit chega aqui por rewrite (vercel.json).
  if (new URL(req.url || '', 'http://localhost').searchParams.get('livekit') === '1') {
    return livekitHandler(req, res);
  }
  try {
    const session = await requireSession(req, res);
    if (!session) return;
    const me = identity(session);

    if (req.method === 'GET') {
      const updated = await updateJson(FILE, FALLBACK, (raw) => {
        const state = prune(raw);
        const signals = state.queues[me.id] || [];
        if (!signals.length) {
          return { data: state, result: signals, changed: false };
        }
        delete state.queues[me.id];
        return { data: state, result: signals };
      }, 'Entrega sinais de proximidade do Ella Office');
      return sendJson(res, 200, {
        signals: updated.result || [], me: me.id,
        configPending: !updated.persisted,
      });
    }
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method_not_allowed' });

    const body = await readBody(req);
    const to = cleanString(body.to, 80);
    const type = cleanString(body.type, 10);
    if (!to || to === me.id || !TYPES.includes(type)) {
      return sendJson(res, 400, { error: 'invalid_signal' });
    }
    const payload = body.payload && typeof body.payload === 'object' ? body.payload : null;
    if (JSON.stringify(payload || {}).length > 20000) {
      return sendJson(res, 413, { error: 'payload_too_large' });
    }
    const signal = {
      id: randomUUID(), from: me.id, fromName: me.name, type, payload, at: Date.now(),
    };
    const updated = await updateJson(FILE, FALLBACK, (raw) => {
      const state = prune(raw);
      const queue = state.queues[to] || [];
      if (!queue.some((item) => item.id === signal.id)) queue.push(signal);
      state.queues[to] = queue.slice(-80);
      return { data: state, result: { ok: true } };
    }, 'Sinal de proximidade do Ella Office');
    return sendJson(res, 200, { ok: true, configPending: !updated.persisted });
  } catch {
    return sendJson(res, 500, { error: 'voice_failed' });
  }
}
