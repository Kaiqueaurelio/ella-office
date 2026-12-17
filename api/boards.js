// /api/boards — objetos interativos persistentes do Ella Office:
// quadro branco da reunião, mural de avisos, painel de posts e atalhos.
// Leitura para dono e convidado (quadro de reunião ativa é privado).
// Quadro colaborativo: dono e convidado desenham (traço a traço, com
// autor); anotação, mural, posts, atalhos e apagar o quadro são do dono.
import { requireSession, requireOwner, sendJson, readBody, cleanString } from './_auth.js';
import { loadJson, updateJson } from './_store.js';

const FILE = 'data/boards.json';
const FALLBACK = {
  whiteboard: { text: '', strokes: [], meetingId: null, updatedAt: null, rev: 0 },
  notices: '',
  posts: [],
  ideas: [],
  furniture: [],
  tv: { on: false, source: '', url: '', title: '', by: '', at: null },
  roomNames: {},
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

const FURNITURE_TYPES = ['chair', 'armchair', 'sofa', 'hammock', 'puff', 'bench',
  'table', 'desk', 'shelf', 'plant', 'tv', 'art', 'lamp', 'wall', 'rug', 'door'];
function sanitizeFurniture(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 300).map((f) => {
    if (!f || !FURNITURE_TYPES.includes(f.type)) return null;
    const clamp = (v, min, max, def) => {
      const n = Math.round(Number(v));
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
    };
    return {
      id: cleanString(f.id, 80) || `movel-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      type: f.type,
      x: clamp(f.x, 0, 85, 2), y: clamp(f.y, 0, 77, 2),
      w: clamp(f.w, 1, 12, 1), h: clamp(f.h, 1, 12, 1),
      rot: f.rot === 90 ? 90 : 0,
      custom: true,
    };
  }).filter(Boolean);
}

function sanitizeBoards(body, current) {
  const next = structuredClone(current);
  if (!next.whiteboard || typeof next.whiteboard !== 'object') {
    next.whiteboard = structuredClone(FALLBACK.whiteboard);
  }
  if (body.whiteboard && typeof body.whiteboard === 'object') {
    const submitted = Array.isArray(body.whiteboard.strokes)
      ? body.whiteboard.strokes.slice(-600).map((st) => sanitizeStroke(st, st && st.author)).filter(Boolean)
      : [];
    // Salvar anotação não apaga traço que chegou depois da tela abrir:
    // junta por id. Apagar de verdade exige clearStrokes explícito.
    const byId = new Map();
    if (!body.whiteboard.clearStrokes) {
      for (const st of (Array.isArray(next.whiteboard.strokes) ? next.whiteboard.strokes : [])) {
        const clean = sanitizeStroke(st, st && st.author);
        if (clean) byId.set(clean.id, clean);
      }
    }
    for (const st of submitted) byId.set(st.id, st);
    next.whiteboard = {
      text: cleanString(body.whiteboard.text, 4000),
      strokes: [...byId.values()].slice(-600),
      meetingId: cleanString(body.whiteboard.meetingId, 80) || null,
      updatedAt: new Date().toISOString(),
      rev: (Number(next.whiteboard.rev) || 0) + 1,
    };
  }
  if (typeof body.notices === 'string') next.notices = cleanString(body.notices, 4000);
  if (Array.isArray(body.ideas)) {
    next.ideas = body.ideas.slice(-120).map((idea) => ({
      id: cleanString(idea.id, 80) || `idea-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title: cleanString(idea.title, 160),
      detail: cleanString(idea.detail, 2000),
      author: cleanString(idea.author, 60) || 'Kaique',
      at: cleanString(idea.at, 40) || new Date().toISOString(),
      status: ['nova', 'em_analise', 'virando_tarefa', 'arquivada'].includes(idea.status)
        ? idea.status : 'nova',
      taskId: Number.isInteger(Number(idea.taskId)) && Number(idea.taskId) > 0
        ? Number(idea.taskId) : null,
    })).filter((idea) => idea.title);
  }
  if (Array.isArray(body.posts)) {
    next.posts = body.posts.slice(0, 60).map((post) => ({
      id: cleanString(post.id, 40) || `post-${Date.now()}`,
      title: cleanString(post.title, 160),
      when: cleanString(post.when, 60),
      channel: cleanString(post.channel, 40),
      status: ['programado', 'publicado', 'rascunho'].includes(post.status) ? post.status : 'programado',
    })).filter((post) => post.title);
  }
  if (Array.isArray(body.furniture)) next.furniture = sanitizeFurniture(body.furniture);
  if (body.roomNames && typeof body.roomNames === 'object') {
    next.roomNames = {};
    for (const [id, name] of Object.entries(body.roomNames).slice(0, 40)) {
      const clean = cleanString(name, 60);
      if (/^[a-z0-9-]{2,40}$/.test(id) && clean) next.roomNames[id] = clean;
    }
  }
  if (body.tv && typeof body.tv === 'object') {
    const url = cleanString(body.tv.url, 500);
    next.tv = {
      on: Boolean(body.tv.on),
      source: ['youtube', 'video', 'image', 'screen'].includes(body.tv.source) ? body.tv.source : '',
      url: /^https:\/\//.test(url) ? url : '',
      title: cleanString(body.tv.title, 160),
      by: cleanString(body.tv.by, 60) || 'Kaique',
      at: new Date().toISOString(),
    };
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
      // Quadro de Ideias é interno da Decode: convidado não recebe.
      if (session.role === 'guest') visible.ideas = [];
      return sendJson(res, 200, { boards: visible, configPending: !persisted });
    }
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method_not_allowed' });
    const body = await readBody(req);
    // Traço colaborativo: dono e convidado desenham, um traço por vez,
    // sem apagar o desenho dos outros. A atualização condicional relê
    // e reaplica se outra pessoa gravar no meio (sem traço perdido).
    if (body.whiteboardStroke) {
      if (session.role === 'guest' && boards.whiteboard && boards.whiteboard.meetingId) {
        return sendJson(res, 403, {
          error: 'whiteboard_private',
          message: 'O quadro está ligado a uma reunião em andamento e é privado para os participantes.',
        });
      }
      const stroke = sanitizeStroke(body.whiteboardStroke, session.name || 'Convidado');
      if (!stroke) return sendJson(res, 400, { error: 'invalid_stroke' });
      let privateNow = false;
      const updated = await updateJson(FILE, FALLBACK, (raw) => {
        const current = { ...structuredClone(FALLBACK), ...raw };
        if (session.role === 'guest' && current.whiteboard?.meetingId) {
          privateNow = true;
          return { data: current, result: null, changed: false };
        }
        const next = structuredClone(current);
        if (!next.whiteboard || typeof next.whiteboard !== 'object') {
          next.whiteboard = structuredClone(FALLBACK.whiteboard);
        }
        const strokes = Array.isArray(next.whiteboard.strokes) ? next.whiteboard.strokes : [];
        if (!strokes.some((st) => st && st.id === stroke.id)) strokes.push(stroke);
        next.whiteboard.strokes = strokes.slice(-600);
        next.whiteboard.updatedAt = new Date().toISOString();
        next.whiteboard.rev = (Number(next.whiteboard.rev) || 0) + 1;
        return { data: next, result: next.whiteboard.rev };
      }, 'Traço no quadro colaborativo do Ella Office');
      if (privateNow) {
        return sendJson(res, 403, {
          error: 'whiteboard_private',
          message: 'O quadro está ligado a uma reunião em andamento e é privado para os participantes.',
        });
      }
      return sendJson(res, 200, {
        ok: true, stroke, rev: updated.result,
        boards: updated.data, configPending: !updated.persisted,
      });
    }
    if (!(await requireOwner(req, res))) return;
    const updated = await updateJson(FILE, FALLBACK, (raw) => {
      const current = { ...structuredClone(FALLBACK), ...raw };
      return { data: sanitizeBoards(body, current) };
    }, 'Atualiza objetos do Ella Office');
    return sendJson(res, 200, {
      ok: true, boards: updated.data, configPending: !updated.persisted,
    });
  } catch {
    return sendJson(res, 500, { error: 'boards_failed' });
  }
}
