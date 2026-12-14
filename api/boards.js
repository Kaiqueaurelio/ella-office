// /api/boards — objetos interativos persistentes do Ella Office:
// quadro branco da reunião, mural de avisos, painel de posts e atalhos.
// Leitura para dono e convidado (quadro de reunião ativa é privado);
// escrita só do Kaique.
import { requireSession, requireOwner, sendJson, readBody, cleanString } from './_auth.js';
import { loadJson, saveJson } from './_store.js';

const FILE = 'data/boards.json';
const FALLBACK = {
  whiteboard: { text: '', strokes: [], meetingId: null, updatedAt: null },
  notices: '',
  posts: [],
  links: {
    instagram: 'https://www.instagram.com/decode.analytics',
    whatsapp: 'https://wa.me/5511954749920',
    catalog: '',
  },
};

function sanitizeBoards(body, current) {
  const next = structuredClone(current);
  if (body.whiteboard && typeof body.whiteboard === 'object') {
    next.whiteboard = {
      text: cleanString(body.whiteboard.text, 4000),
      strokes: Array.isArray(body.whiteboard.strokes)
        ? body.whiteboard.strokes.slice(0, 300).map((stroke) => ({
          color: /^#[0-9a-f]{6}$/i.test(stroke.color || '') ? stroke.color : '#16233c',
          points: Array.isArray(stroke.points)
            ? stroke.points.slice(0, 400).map((p) => [
              Math.min(1, Math.max(0, Number(p[0]) || 0)),
              Math.min(1, Math.max(0, Number(p[1]) || 0)),
            ]) : [],
        })).filter((s) => s.points.length > 1)
        : [],
      meetingId: cleanString(body.whiteboard.meetingId, 80) || null,
      updatedAt: new Date().toISOString(),
    };
  }
  if (typeof body.notices === 'string') next.notices = cleanString(body.notices, 4000);
  if (Array.isArray(body.posts)) {
    next.posts = body.posts.slice(0, 60).map((post) => ({
      id: cleanString(post.id, 40) || `post-${Date.now()}`,
      title: cleanString(post.title, 160),
      when: cleanString(post.when, 60),
      channel: cleanString(post.channel, 40),
      status: ['programado', 'publicado', 'rascunho'].includes(post.status) ? post.status : 'programado',
    })).filter((post) => post.title);
  }
  if (body.links && typeof body.links === 'object') {
    for (const key of ['instagram', 'whatsapp', 'catalog']) {
      const url = cleanString(body.links[key], 300);
      next.links[key] = /^https:\/\//.test(url) ? url : '';
    }
  }
  return next;
}

export default async function handler(req, res) {
  try {
    const session = await requireSession(req, res);
    if (!session) return;
    const { data, persisted } = await loadJson(FILE, FALLBACK);
    const boards = { ...structuredClone(FALLBACK), ...data };

    if (req.method === 'GET') {
      const visible = structuredClone(boards);
      if (session.role === 'guest' && visible.whiteboard.meetingId) {
        visible.whiteboard = { text: '', strokes: [], meetingId: null, private: true };
      }
      return sendJson(res, 200, { boards: visible, configPending: !persisted });
    }
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method_not_allowed' });
    if (!(await requireOwner(req, res))) return;
    const body = await readBody(req);
    const next = sanitizeBoards(body, boards);
    const saved = await saveJson(FILE, next, 'Atualiza objetos do Ella Office');
    return sendJson(res, 200, { ok: true, boards: next, configPending: !saved.persisted });
  } catch {
    return sendJson(res, 500, { error: 'boards_failed' });
  }
}
