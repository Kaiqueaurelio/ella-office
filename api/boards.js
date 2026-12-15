// /api/boards — objetos interativos persistentes do Ella Office:
// quadro branco da reunião, mural de avisos, painel de posts e atalhos.
// Leitura para dono e convidado (quadro de reunião ativa é privado).
// Quadro colaborativo: dono e convidado desenham (traço a traço, com
// autor); anotação, mural, posts, atalhos e apagar o quadro são do dono.
import { requireSession, requireOwner, sendJson, readBody, cleanString } from './_auth.js';
import { loadJson, saveJson } from './_store.js';

const FILE = 'data/boards.json';
const FALLBACK = {
  whiteboard: { text: '', strokes: [], meetingId: null, updatedAt: null, rev: 0 },
  notices: '',
  posts: [],
  links: {
    instagram: 'https://www.instagram.com/decode.analytics',
    whatsapp: 'https://wa.me/5511954749920',
    catalog: '',
  },
};

function sanitizeStroke(stroke, author) {
  if (!stroke || typeof stroke !== 'object') return null;
  const points = Array.isArray(stroke.points)
    ? stroke.points.slice(0, 400).map((pt) => [
      Math.min(1, Math.max(0, Number(pt && pt[0]) || 0)),
      Math.min(1, Math.max(0, Number(pt && pt[1]) || 0)),
    ]) : [];
  if (points.length < 2) return null;
  return {
    id: cleanString(stroke.id, 80) || `stroke-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    color: /^#[0-9a-f]{6}$/i.test(stroke.color || '') ? stroke.color : '#16233c',
    width: Math.min(12, Math.max(1, Number(stroke.width) || 3)),
    author: cleanString(author, 60) || 'Kaique',
    at: new Date().toISOString(),
    points,
  };
}

function sanitizeBoards(body, current) {
  const next = structuredClone(current);
  if (!next.whiteboard || typeof next.whiteboard !== 'object') {
    next.whiteboard = structuredClone(FALLBACK.whiteboard);
  }
  if (body.whiteboard && typeof body.whiteboard === 'object') {
    next.whiteboard = {
      text: cleanString(body.whiteboard.text, 4000),
      strokes: Array.isArray(body.whiteboard.strokes)
        ? body.whiteboard.strokes.slice(-600).map((st) => sanitizeStroke(st, st && st.author)).filter(Boolean)
        : [],
      meetingId: cleanString(body.whiteboard.meetingId, 80) || null,
      updatedAt: new Date().toISOString(),
      rev: (Number(next.whiteboard.rev) || 0) + 1,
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
        visible.whiteboard = { text: '', strokes: [], meetingId: null, rev: 0, private: true };
      }
      return sendJson(res, 200, { boards: visible, configPending: !persisted });
    }
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method_not_allowed' });
    const body = await readBody(req);
    // Traço colaborativo: dono e convidado desenham, um traço por vez,
    // sem apagar o desenho dos outros. Quadro ligado a reunião ativa
    // continua privado: convidado não vê nem desenha nele.
    if (body.whiteboardStroke) {
      if (session.role === 'guest' && boards.whiteboard && boards.whiteboard.meetingId) {
        return sendJson(res, 403, {
          error: 'whiteboard_private',
          message: 'O quadro está ligado a uma reunião em andamento e é privado para os participantes.',
        });
      }
      const stroke = sanitizeStroke(body.whiteboardStroke, session.name || 'Convidado');
      if (!stroke) return sendJson(res, 400, { error: 'invalid_stroke' });
      const next = structuredClone(boards);
      if (!next.whiteboard || typeof next.whiteboard !== 'object') {
        next.whiteboard = structuredClone(FALLBACK.whiteboard);
      }
      const strokes = Array.isArray(next.whiteboard.strokes) ? next.whiteboard.strokes : [];
      if (!strokes.some((st) => st && st.id === stroke.id)) strokes.push(stroke);
      next.whiteboard.strokes = strokes.slice(-600);
      next.whiteboard.updatedAt = new Date().toISOString();
      next.whiteboard.rev = (Number(next.whiteboard.rev) || 0) + 1;
      const savedStroke = await saveJson(FILE, next, 'Traço no quadro colaborativo do Ella Office');
      return sendJson(res, 200, {
        ok: true, stroke, rev: next.whiteboard.rev,
        boards: next, configPending: !savedStroke.persisted,
      });
    }
    if (!(await requireOwner(req, res))) return;
    const next = sanitizeBoards(body, boards);
    const saved = await saveJson(FILE, next, 'Atualiza objetos do Ella Office');
    return sendJson(res, 200, { ok: true, boards: next, configPending: !saved.persisted });
  } catch {
    return sendJson(res, 500, { error: 'boards_failed' });
  }
}
