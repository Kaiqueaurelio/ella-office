// /api/chat — chat real entre pessoas presentes.
// Canais: geral (todos), perto (quem estava perto ao enviar) e
// privado (só remetente e destinatário). Histórico em data/chat.json
// no repositório privado; sem token, memória com aviso configPending.
import { randomUUID } from 'node:crypto';
import { requireSession, sendJson, readBody, cleanString } from './_auth.js';
import { loadJson, updateJson, readPresence } from './_store.js';

const FILE = 'data/chat.json';
const NEAR_RADIUS = 5 * 32;

function identity(session) {
  return session.role === 'owner'
    ? { id: 'kaique', name: 'Kaique', role: 'owner' }
    : { id: session.guestId, name: session.name, role: 'guest' };
}

function visibleTo(message, me) {
  if (message.channel === 'geral') return true;
  if (message.fromId === me.id) return true;
  return Array.isArray(message.recipientIds) && message.recipientIds.includes(me.id);
}

export default async function handler(req, res) {
  try {
    const session = await requireSession(req, res);
    if (!session) return;
    const me = identity(session);
    const { data, persisted } = await loadJson(FILE, { messages: [] });
    const messages = Array.isArray(data.messages) ? data.messages : [];

    if (req.method === 'GET') {
      const since = Number(new URL(req.url, 'http://localhost').searchParams.get('since')) || 0;
      return sendJson(res, 200, {
        messages: messages.filter((m) => m.at > since && visibleTo(m, me)).slice(-100),
        configPending: !persisted,
      });
    }
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method_not_allowed' });

    const body = await readBody(req);
    const text = cleanString(body.text, 1000);
    const channel = ['geral', 'perto', 'privado'].includes(body.channel) ? body.channel : 'geral';
    if (!text) return sendJson(res, 400, { error: 'empty_message' });

    let recipientIds = [];
    if (channel === 'privado') {
      const toId = cleanString(body.toId, 80);
      if (!toId || toId === me.id) {
        return sendJson(res, 400, { error: 'invalid_recipient', message: 'Escolha quem vai receber.' });
      }
      recipientIds = [toId];
    } else if (channel === 'perto') {
      const people = await readPresence();
      const mine = people.find((p) => p.id === me.id);
      const x = mine ? mine.x : Number(body.x) || 0;
      const y = mine ? mine.y : Number(body.y) || 0;
      recipientIds = people
        .filter((p) => p.id !== me.id && Math.hypot(p.x - x, p.y - y) <= NEAR_RADIUS)
        .map((p) => p.id);
    }

    const message = {
      id: randomUUID().slice(0, 12), channel, text,
      fromId: me.id, fromName: me.name, recipientIds, at: Date.now(),
    };
    const saved = await updateJson(FILE, { messages: [] }, (raw) => {
      const current = Array.isArray(raw.messages) ? raw.messages : [];
      const next = current.some((m) => m.id === message.id)
        ? current : [...current, message].slice(-500);
      return { data: { messages: next } };
    }, 'Mensagem de chat do Ella Office');
    return sendJson(res, 201, { ok: true, message, configPending: !saved.persisted });
  } catch {
    return sendJson(res, 500, { error: 'chat_failed' });
  }
}
