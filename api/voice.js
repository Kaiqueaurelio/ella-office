// /api/voice — sinalização WebRTC da voz por proximidade.
// Só repassa ofertas/respostas/candidatos entre pessoas presentes
// (dono e convidados autenticados). Áudio vai direto entre navegadores
// (peer-to-peer), nada é gravado nem passa pelo servidor.
import { requireSession, sendJson, readBody, cleanString } from './_auth.js';
import { store } from './_store.js';

if (!store.voiceSignals) store.voiceSignals = new Map();

function identity(session) {
  return session.role === 'owner'
    ? { id: 'kaique', name: 'Kaique' }
    : { id: session.guestId, name: session.name };
}

const TYPES = ['offer', 'answer', 'ice', 'bye'];

export default async function handler(req, res) {
  try {
    const session = await requireSession(req, res);
    if (!session) return;
    const me = identity(session);

    if (req.method === 'GET') {
      const queue = store.voiceSignals.get(me.id) || [];
      store.voiceSignals.delete(me.id);
      const now = Date.now();
      return sendJson(res, 200, {
        signals: queue.filter((s) => now - s.at < 30000),
        me: me.id,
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
    const queue = store.voiceSignals.get(to) || [];
    queue.push({ from: me.id, fromName: me.name, type, payload, at: Date.now() });
    store.voiceSignals.set(to, queue.slice(-60));
    return sendJson(res, 200, { ok: true });
  } catch {
    return sendJson(res, 500, { error: 'voice_failed' });
  }
}
