// Ella Office — mapa 2D, agentes, tarefas e reuniões.
// Sem dependências: canvas + fetch para as rotas /api.
import { SEED_AGENTS, DEPARTMENTS } from './agents-seed.js';

/* ================= Constantes e estado ================= */

const TILE = 32;
const WORLD_W = 64;
const WORLD_H = 42;
const LS = {
  pos: 'decode-office:pos-v2',
  status: 'decode-office:kaique-status',
  localAgents: 'decode-office:local-agents',
  localDeleted: 'decode-office:local-deleted',
  meetings: 'decode-office:meetings',
};
const STATUS_INFO = {
  livre: { label: 'Livre', color: '#2e9e5b' },
  trabalhando: { label: 'Trabalhando', color: '#2f6fb2' },
  aguardando: { label: 'Aguardando aprovação', color: '#e08a2e' },
};
const TASK_STATUS = {
  a_fazer: 'A fazer',
  em_andamento: 'Em andamento',
  aguardando_aprovacao: 'Aguardando aprovação',
  concluida: 'Concluída',
};
const PRIORITY_LABEL = { baixa: 'Baixa', media: 'Média', alta: 'Alta', urgente: 'Urgente' };

const $ = (sel) => document.querySelector(sel);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

const state = {
  agents: [],          // agentes com posição no mapa
  tasks: [],
  configPending: false,
  meetings: [],
  activeMeetingId: null,
  nearAgent: null,
  pendingOpenAgentId: null,
  panelAgentId: null,
  role: 'owner',
  myId: 'kaique',
  guestName: null,
  people: [],
  chatMessages: [],
  chatSince: 0,
  chatUnread: 0,
  followId: null,
};

const kaique = {
  // Nasce na Sala do Big Boss, ao lado da Diretoria da Ella.
  x: 23 * TILE, y: 11 * TILE, dir: 'down', walkPhase: 0, moving: false, path: [],
  appearance: { shirt: '#0b1e3a', hair: '#1c1c1c', skin: '#c68863', hairStyle: 'curto' },
};
const camera = { x: kaique.x, y: kaique.y, zoom: 1 };
// Enquadramento inicial híbrido: ao entrar, a câmera mostra a faixa
// norte inteira no computador (Diretoria + Atendimento + Marketing, sem
// cortar cabeças/nomes) e a coluna Diretoria + Sala do Big Boss no
// celular. Sai do enquadramento no primeiro movimento/teleporte/zoom.
let introFrame = true;
let cameraManual = false; // pan arrastando o mapa no computador
function frameInitial() {
  const rect = canvas.parentElement.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const wide = rect.width >= 1100;
  const frame = wide
    ? { x: 0, y: 24, w: WORLD_W * TILE, h: 648 }
    : { x: 32, y: 24, w: 992, h: 648 };
  camera.zoom = Math.min(1.15, Math.max(0.42,
    Math.min(rect.width / frame.w, rect.height / frame.h)));
  const viewW = rect.width / camera.zoom;
  const viewH = rect.height / camera.zoom;
  const clampCam = (v, view, world) => (view >= world
    ? world / 2
    : Math.min(world - view / 2, Math.max(view / 2, v)));
  camera.x = clampCam(frame.x + frame.w / 2, viewW, WORLD_W * TILE);
  camera.y = clampCam(frame.y + frame.h / 2, viewH, WORLD_H * TILE);
}
// Foto real da Ella (mesma imagem do login/HUD), desenhada na Diretoria.
const ellaPhoto = new Image();
ellaPhoto.src = window.ELLA_AVATAR_DATA_URI || '';
const keys = new Set();
const joystickVec = { x: 0, y: 0 };

/* ================= Planta do escritório ================= */

const ROOMS = [
  { id: 'diretoria', name: 'Diretoria', department: 'Diretoria', x: 2, y: 2, w: 14, h: 12, rug: '#b9a7e6', doorSide: 'bottom' },
  // Lado a lado com a Diretoria, parede compartilhada e um pouco maior
  // que a sala da Ella (15x12 contra 14x12) — nunca menor.
  { id: 'big-boss', name: 'Sala do Big Boss', department: null, x: 16, y: 2, w: 15, h: 12, rug: '#8ea6d8', doorSide: 'bottom' },
  { id: 'atendimento', name: 'Atendimento e Vendas', department: 'Atendimento e Vendas', x: 31, y: 2, w: 15, h: 12, rug: '#f2c4ce', doorSide: 'bottom' },
  { id: 'marketing', name: 'Marketing e Conteúdo', department: 'Marketing e Conteúdo', x: 46, y: 2, w: 16, h: 12, rug: '#f6d8a8', doorSide: 'bottom' },
  { id: 'producao', name: 'Produção e Personalizados', department: 'Produção e Personalizados', x: 2, y: 20, w: 20, h: 12, rug: '#b5dfc0', doorSide: 'top' },
  { id: 'tecnologia', name: 'Tecnologia e Projetos', department: 'Tecnologia e Projetos', x: 24, y: 20, w: 18, h: 12, rug: '#a9cdf0', doorSide: 'top' },
  { id: 'financeiro', name: 'Financeiro e Organização', department: 'Financeiro e Organização', x: 44, y: 20, w: 18, h: 12, rug: '#d9e6a3', doorSide: 'top' },
  { id: 'recepcao', name: 'Recepção', department: null, x: 2, y: 34, w: 28, h: 7, rug: '#c9d6ea', doorSide: 'top' },
  { id: 'comum', name: 'Área comum · Copa', department: null, x: 32, y: 34, w: 30, h: 7, rug: '#f2ddba', doorSide: 'top' },
];
const roomByDept = Object.fromEntries(ROOMS.filter((r) => r.department).map((r) => [r.department, r]));

// Móveis com colisão (retângulos em tiles) e decoração desenhada depois.
const furniture = []; // {type, x, y, w, h, ...} em tiles
const blocked = Array.from({ length: WORLD_H }, () => new Array(WORLD_W).fill(false));

function blockRect(x, y, w, h) {
  for (let ty = y; ty < y + h; ty++) {
    for (let tx = x; tx < x + w; tx++) {
      if (tx >= 0 && ty >= 0 && tx < WORLD_W && ty < WORLD_H) blocked[ty][tx] = true;
    }
  }
}

function doorTiles(room) {
  const cx = room.x + Math.floor(room.w / 2);
  const y = room.doorSide === 'bottom' ? room.y + room.h - 1 : room.y;
  return [{ x: cx - 1, y }, { x: cx, y }];
}

function buildMap() {
  // Borda externa do prédio.
  blockRect(0, 0, WORLD_W, 1);
  blockRect(0, WORLD_H - 1, WORLD_W, 1);
  blockRect(0, 0, 1, WORLD_H);
  blockRect(WORLD_W - 1, 0, 1, WORLD_H);

  for (const room of ROOMS) {
    const doors = new Set(doorTiles(room).map((d) => `${d.x},${d.y}`));
    for (let tx = room.x; tx < room.x + room.w; tx++) {
      for (const ty of [room.y, room.y + room.h - 1]) {
        if (!doors.has(`${tx},${ty}`)) blocked[ty][tx] = true;
      }
    }
    for (let ty = room.y; ty < room.y + room.h; ty++) {
      blocked[ty][room.x] = true;
      blocked[ty][room.x + room.w - 1] = true;
    }
  }

  // Mesas dos departamentos (6 por sala) + mesa de reunião da Diretoria.
  for (const room of ROOMS) {
    if (!room.department || room.id === 'diretoria') continue;
    const cols = [room.x + 2, room.x + 6, room.x + 10].filter((x) => x + 2 < room.x + room.w - 1);
    const rows = [room.y + 4, room.y + 8];
    for (const dy of rows) {
      for (const dx of cols) {
        furniture.push({ type: 'desk', x: dx, y: dy, w: 2, h: 1 });
        blockRect(dx, dy, 2, 1);
      }
    }
    // Estante e planta nos cantos.
    furniture.push({ type: 'shelf', x: room.x + 1, y: room.y + 1, w: 3, h: 1 });
    blockRect(room.x + 1, room.y + 1, 3, 1);
    furniture.push({ type: 'plant', x: room.x + room.w - 2, y: room.y + 1, w: 1, h: 1 });
    blockRect(room.x + room.w - 2, room.y + 1, 1, 1);
    furniture.push({ type: 'board', x: room.x + room.w - 6, y: room.y + 1, w: 4, h: 1 });
  }

  const dir = roomByDept.Diretoria;
  furniture.push({ type: 'meeting-table', x: dir.x + 5, y: dir.y + 5, w: 8, h: 3 });
  blockRect(dir.x + 5, dir.y + 5, 8, 3);
  furniture.push({ type: 'desk', x: dir.x + 1, y: dir.y + 2, w: 2, h: 1 }); // mesa da Ella
  blockRect(dir.x + 1, dir.y + 2, 2, 1);
  furniture.push({ type: 'shelf', x: dir.x + 1, y: dir.y + 9, w: 4, h: 1 });
  blockRect(dir.x + 1, dir.y + 9, 4, 1);
  furniture.push({ type: 'board', x: dir.x + 11, y: dir.y + 1, w: 5, h: 1 });
  furniture.push({ type: 'plant', x: dir.x + dir.w - 2, y: dir.y + dir.h - 2, w: 1, h: 1 });
  blockRect(dir.x + dir.w - 2, dir.y + dir.h - 2, 1, 1);
  furniture.push({ type: 'sofa', x: dir.x + 11, y: dir.y + 9, w: 4, h: 1 });
  blockRect(dir.x + 11, dir.y + 9, 4, 1);

  // Sala do Big Boss: mesa grande do Kaique com computador, estante,
  // quadro, sofá e planta — colada na Diretoria, porta alinhada com a dela.
  const boss = ROOMS.find((r) => r.id === 'big-boss');
  furniture.push({ type: 'boss-desk', x: boss.x + 4, y: boss.y + 3, w: 6, h: 2 });
  blockRect(boss.x + 4, boss.y + 3, 6, 2);
  furniture.push({ type: 'shelf', x: boss.x + 1, y: boss.y + 1, w: 3, h: 1 });
  blockRect(boss.x + 1, boss.y + 1, 3, 1);
  furniture.push({ type: 'board', x: boss.x + 8, y: boss.y + 1, w: 5, h: 1 });
  furniture.push({ type: 'sofa', x: boss.x + 9, y: boss.y + 9, w: 4, h: 1 });
  blockRect(boss.x + 9, boss.y + 9, 4, 1);
  furniture.push({ type: 'plant', x: boss.x + boss.w - 2, y: boss.y + 1, w: 1, h: 1 });
  blockRect(boss.x + boss.w - 2, boss.y + 1, 1, 1);

  furniture.push({ type: 'shelf', x: boss.x + 1, y: boss.y + 9, w: 4, h: 1 });
  blockRect(boss.x + 1, boss.y + 9, 4, 1);
  furniture.push({ type: 'plant', x: boss.x + 1, y: boss.y + 6, w: 1, h: 1 });
  blockRect(boss.x + 1, boss.y + 6, 1, 1);

  // Porta direta na parede compartilhada Diretoria <-> Sala do Big Boss.
  blocked[dir.y + 7][boss.x] = false;
  blocked[dir.y + 8][boss.x] = false;

  // Recepção: balcão e sofá. Área comum: mesa da copa, sofá, geladeira.
  const rec = ROOMS.find((r) => r.id === 'recepcao');
  furniture.push({ type: 'counter', x: rec.x + 11, y: rec.y + 2, w: 6, h: 1 });
  blockRect(rec.x + 11, rec.y + 2, 6, 1);
  furniture.push({ type: 'sofa', x: rec.x + 2, y: rec.y + 4, w: 5, h: 1 });
  blockRect(rec.x + 2, rec.y + 4, 5, 1);
  furniture.push({ type: 'plant', x: rec.x + rec.w - 2, y: rec.y + 1, w: 1, h: 1 });
  blockRect(rec.x + rec.w - 2, rec.y + 1, 1, 1);

  const comum = ROOMS.find((r) => r.id === 'comum');
  furniture.push({ type: 'copa-table', x: comum.x + 4, y: comum.y + 3, w: 5, h: 2 });
  blockRect(comum.x + 4, comum.y + 3, 5, 2);
  furniture.push({ type: 'sofa', x: comum.x + 14, y: comum.y + 4, w: 6, h: 1 });
  blockRect(comum.x + 14, comum.y + 4, 6, 1);
  furniture.push({ type: 'fridge', x: comum.x + comum.w - 3, y: comum.y + 1, w: 2, h: 1 });
  blockRect(comum.x + comum.w - 3, comum.y + 1, 2, 1);
  furniture.push({ type: 'plant', x: comum.x + 1, y: comum.y + 1, w: 1, h: 1 });
  blockRect(comum.x + 1, comum.y + 1, 1, 1);

  // Plantas no corredor.
  for (const px of [30, 58]) {
    furniture.push({ type: 'plant', x: px, y: 15, w: 1, h: 1 });
    blockRect(px, 15, 1, 1);
  }
}
buildMap();

function isBlockedTile(tx, ty) {
  if (tx < 0 || ty < 0 || tx >= WORLD_W || ty >= WORLD_H) return true;
  return blocked[ty][tx];
}

function canStandAt(px, py) {
  const r = 9;
  const feetY = py + 12;
  return !isBlockedTile(Math.floor((px - r) / TILE), Math.floor(feetY / TILE))
    && !isBlockedTile(Math.floor((px + r) / TILE), Math.floor(feetY / TILE))
    && !isBlockedTile(Math.floor(px / TILE), Math.floor((feetY - 6) / TILE));
}

// BFS em grade: caminho de tiles do ponto A ao B (desvia de paredes/móveis).
function findPath(fromX, fromY, toX, toY) {
  let start = { x: Math.floor(fromX / TILE), y: Math.floor((fromY + 12) / TILE) };
  let goal = { x: Math.floor(toX / TILE), y: Math.floor((toY + 12) / TILE) };
  const nearestFree = (t) => {
    if (!isBlockedTile(t.x, t.y)) return t;
    for (let radius = 1; radius < 8; radius++) {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const c = { x: t.x + dx, y: t.y + dy };
          if (!isBlockedTile(c.x, c.y)) return c;
        }
      }
    }
    return t;
  };
  start = nearestFree(start);
  goal = nearestFree(goal);
  const key = (x, y) => y * WORLD_W + x;
  const prev = new Map([[key(start.x, start.y), null]]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift();
    if (cur.x === goal.x && cur.y === goal.y) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (isBlockedTile(nx, ny) || prev.has(key(nx, ny))) continue;
      prev.set(key(nx, ny), cur);
      queue.push({ x: nx, y: ny });
    }
  }
  if (!prev.has(key(goal.x, goal.y))) return [];
  const tiles = [];
  let cur = goal;
  while (cur) {
    tiles.push(cur);
    cur = prev.get(key(cur.x, cur.y));
  }
  tiles.reverse();
  return tiles.slice(1).map((t) => ({
    x: t.x * TILE + TILE / 2,
    y: t.y * TILE + TILE / 2 - 12,
  }));
}

// Lugares ao redor da mesa de reunião (Ella na cabeceira, lado oeste).
function meetingSeats() {
  const dir = roomByDept.Diretoria;
  const tx = dir.x + 5;
  const ty = dir.y + 5;
  const seats = [{ x: (tx - 1) * TILE + 16, y: (ty + 1) * TILE + 4, head: true }];
  for (let i = 0; i < 7; i++) seats.push({ x: (tx + i) * TILE + 16, y: (ty - 1) * TILE + 4 });
  for (let i = 0; i < 7; i++) seats.push({ x: (tx + i) * TILE + 16, y: (ty + 3) * TILE + 4 });
  seats.push({ x: (tx + 8) * TILE + 16, y: (ty + 1) * TILE + 4 });
  for (let i = 0; i < 7; i++) seats.push({ x: (tx + i) * TILE + 16, y: (ty - 2) * TILE + 4 });
  for (let i = 0; i < 7; i++) seats.push({ x: (tx + i) * TILE + 16, y: (ty + 4) * TILE + 4 });
  return seats;
}

function homePosition(agent, indexInDept) {
  const room = roomByDept[agent.department] || ROOMS.find((r) => r.id === 'comum');
  if (agent.id === 'ella') {
    // Ao lado da mesa dela, corpo inteiro visível (não atrás da mesa).
    return { x: (room.x + 5) * TILE + 24, y: (room.y + 3) * TILE + 26 };
  }
  const desks = furniture.filter((f) => f.type === 'desk'
    && f.x > room.x && f.x < room.x + room.w && f.y > room.y && f.y < room.y + room.h);
  if (indexInDept < desks.length) {
    const desk = desks[indexInDept];
    // Em frente à mesa: corpo inteiro visível, desenhado depois do móvel.
    return { x: desk.x * TILE + 32, y: (desk.y + 1) * TILE + 30 };
  }
  // Agente extra: lugar livre encostado na parede sul/norte da sala.
  const extra = indexInDept - desks.length;
  const tx = room.x + 2 + (extra % Math.max(1, room.w - 4));
  const ty = room.doorSide === 'bottom' ? room.y + room.h - 2 : room.y + 1;
  return { x: tx * TILE + 16, y: ty * TILE + 4 };
}

/* ================= Status derivado das tarefas reais ================= */

function agentStatus(agentId) {
  const mine = state.tasks.filter((t) => t.agentId === agentId && t.status !== 'concluida');
  if (mine.some((t) => t.status === 'aguardando_aprovacao')) return 'aguardando';
  if (mine.length) return 'trabalhando';
  return 'livre';
}

/* ===== Trabalho visível: agente fazendo a tarefa + ronda da Ella =====
   Tudo derivado do status REAL das tarefas: nada de conclusão simulada.
   Em andamento = na mesa digitando com balão da tarefa; aguardando =
   balão de espera; concluída = comemoração breve e volta ao idle. */
const celebrateUntil = new Map();
const ellaRound = { queue: [], phase: 'idle', pauseUntil: 0, current: null };

function currentTask(agentId) {
  const mine = state.tasks.filter((t) => t.agentId === agentId && t.status !== 'concluida');
  return mine.find((t) => t.status === 'em_andamento')
    || mine.find((t) => t.status === 'aguardando_aprovacao')
    || mine[0] || null;
}

function workStation(agent, task) {
  const text = `${task?.title || ''} ${task?.description || ''}`.toLowerCase();
  if (/reuni[aã]o|meeting/.test(text)) return meetingSeats()[1];
  if (/quadro|whiteboard|mural/.test(text)) {
    const b = furniture.find((f) => f.type === 'board' && f.x > 30);
    if (b) return { x: (b.x + 2) * TILE, y: (b.y + 2) * TILE };
  }
  if (/cat[aá]logo|produto|recep[cç][aã]o|balc[aã]o/.test(text)) {
    const c = furniture.find((f) => f.type === 'counter');
    if (c) return { x: (c.x + 3) * TILE, y: (c.y + 3) * TILE };
  }
  return { x: agent.homeX, y: agent.homeY };
}

function sendAgentToWork(agent, task) {
  if (!agent || agent.id === 'ella') return;
  const spot = workStation(agent, task);
  if (Math.hypot(agent.x - spot.x, agent.y - spot.y) > 24) {
    agent.path = findPath(agent.x, agent.y, spot.x, spot.y);
  }
}

function queueEllaRound(agentId, title) {
  if (agentId === 'ella' || state.activeMeetingId) return;
  if (ellaRound.queue.some((q) => q.agentId === agentId && q.title === title)) return;
  ellaRound.queue.push({ agentId, title });
}

function syncWorkVisuals(prevTasks, initial = false) {
  const prev = new Map((prevTasks || []).map((t) => [t.id, t]));
  for (const task of state.tasks) {
    const before = prev.get(task.id);
    const agent = state.agents.find((a) => a.id === task.agentId);
    if (initial) {
      if (task.status === 'em_andamento' || task.status === 'aguardando_aprovacao') {
        if (agent && agent.id !== 'ella') {
          const spot = workStation(agent, task);
          agent.x = spot.x; agent.y = spot.y;
        }
        if (task.status === 'em_andamento') queueEllaRound(task.agentId, task.title);
      }
      continue;
    }
    const isNew = !before;
    const transferred = before && before.agentId !== task.agentId;
    const started = before && before.status !== 'em_andamento' && task.status === 'em_andamento';
    const finished = before && before.status !== 'concluida' && task.status === 'concluida';
    if (finished && agent) celebrateUntil.set(agent.id, Date.now() + 3500);
    if ((isNew || transferred || started) && task.status !== 'concluida') {
      sendAgentToWork(agent, task);
      queueEllaRound(task.agentId, task.title);
      if (transferred) {
        const old = state.agents.find((a) => a.id === before.agentId);
        if (old && old.id !== 'ella') {
          celebrateUntil.set(old.id, Date.now() + 1500);
          old.path = findPath(old.x, old.y, old.homeX, old.homeY);
        }
      }
    }
  }
}

function updateEllaRound(dt) {
  const ella = state.agents.find((a) => a.id === 'ella');
  if (!ella || state.activeMeetingId) return;
  if (ellaRound.phase === 'idle') {
    const next = ellaRound.queue.shift();
    if (!next) return;
    const agent = state.agents.find((a) => a.id === next.agentId);
    if (!agent) return;
    ellaRound.current = { ...next, agentName: agent.name.split(' ')[0] };
    ellaRound.phase = 'go';
    ella.path = findPath(ella.x, ella.y, agent.x - 52, agent.y + 6);
    if (!ella.path.length) ellaRound.phase = 'pause', ellaRound.pauseUntil = Date.now() + 2600;
  } else if (ellaRound.phase === 'go') {
    if (!ella.path.length) {
      ellaRound.phase = 'pause';
      ellaRound.pauseUntil = Date.now() + 3200;
      ella.dir = 'right';
    }
  } else if (ellaRound.phase === 'pause') {
    if (Date.now() >= ellaRound.pauseUntil) {
      ellaRound.phase = 'return';
      ella.path = findPath(ella.x, ella.y, ella.homeX, ella.homeY);
    }
  } else if (ellaRound.phase === 'return') {
    if (!ella.path.length) {
      ellaRound.phase = 'idle';
      ellaRound.current = null;
      ella.dir = 'down';
    }
  }
}

function agentBalloonText(agent) {
  if (agent.id === 'ella' && ellaRound.current && ellaRound.phase !== 'return') {
    return `Delegando para ${ellaRound.current.agentName}: ${ellaRound.current.title}`;
  }
  if ((celebrateUntil.get(agent.id) || 0) > Date.now()) return '🎉 Tarefa concluída!';
  const task = currentTask(agent.id);
  if (!task) return null;
  if (task.status === 'em_andamento') return `Fazendo: ${task.title}`;
  if (task.status === 'aguardando_aprovacao') return `Aguardando aprovação: ${task.title}`;
  if (task.status === 'a_fazer') return `Fazendo: ${task.title}`; // delegado sem aprovação: já vai fazendo na hora
  return null;
}

function agentTasks(agentId) {
  return state.tasks.filter((t) => t.agentId === agentId);
}

/* ================= Desenho do mapa ================= */

const canvas = $('#map');
const ctx = canvas.getContext('2d');
const minimap = $('#minimap');
const mmCtx = minimap.getContext('2d');

function resizeCanvas() {
  const rect = canvas.parentElement.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(rect.width * dpr));
  canvas.height = Math.max(1, Math.round(rect.height * dpr));
  canvas.dataset.dpr = dpr;
}
window.addEventListener('resize', () => {
  resizeCanvas();
  // Redimensionar/rotacionar antes de andar mantém o enquadramento
  // inicial cabendo no novo tamanho; depois de andar, a câmera segue
  // o Kaique normalmente e a posição/painéis não são tocados.
  if (introFrame && !$('#app').hidden) frameInitial();
});

function currentRoom() {
  return roomAtTile(Math.floor(kaique.x / TILE), Math.floor(kaique.y / TILE)) || null;
}

function roomAtTile(tx, ty) {
  return ROOMS.find((r) => tx > r.x && tx < r.x + r.w - 1 && ty > r.y && ty < r.y + r.h - 1);
}

function drawFloor(view) {
  // Grama do lado de fora.
  ctx.fillStyle = '#33502e';
  ctx.fillRect(view.x, view.y, view.w, view.h);
  const x0 = Math.max(0, Math.floor(view.x / TILE));
  const y0 = Math.max(0, Math.floor(view.y / TILE));
  const x1 = Math.min(WORLD_W - 1, Math.ceil((view.x + view.w) / TILE));
  const y1 = Math.min(WORLD_H - 1, Math.ceil((view.y + view.h) / TILE));
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const room = roomAtTile(tx, ty);
      const inside = tx >= 1 && ty >= 1 && tx < WORLD_W - 1 && ty < WORLD_H - 1;
      if (!inside) continue;
      if (room) {
        // Piso de madeira com tábuas alternadas.
        ctx.fillStyle = (tx + ty) % 2 === 0 ? '#c99a63' : '#bf8f57';
        ctx.fillRect(tx * TILE, ty * TILE, TILE, TILE);
        ctx.fillStyle = 'rgba(120,72,30,.35)';
        ctx.fillRect(tx * TILE, ty * TILE + TILE - 2, TILE, 2);
      } else {
        // Corredor em piso claro quadriculado.
        ctx.fillStyle = (tx + ty) % 2 === 0 ? '#d8dee9' : '#c7d0df';
        ctx.fillRect(tx * TILE, ty * TILE, TILE, TILE);
      }
    }
  }
  // Tapetes coloridos por sala.
  for (const room of ROOMS) {
    ctx.fillStyle = room.rug;
    const rx = (room.x + 1.6) * TILE;
    const ry = (room.y + 2.2) * TILE;
    const rw = (room.w - 3.2) * TILE;
    const rh = (room.h - 3.4) * TILE;
    ctx.beginPath();
    ctx.roundRect(rx, ry, rw, rh, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
}

function drawWalls(view, signsOnly = false) {
  const x0 = Math.max(0, Math.floor(view.x / TILE));
  const y0 = Math.max(0, Math.floor(view.y / TILE));
  const x1 = Math.min(WORLD_W - 1, Math.ceil((view.x + view.w) / TILE));
  const y1 = Math.min(WORLD_H - 1, Math.ceil((view.y + view.h) / TILE));
  for (let ty = signsOnly ? y1 + 1 : y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const isWall = blocked[ty][tx]
        && !furniture.some((f) => tx >= f.x && tx < f.x + f.w && ty >= f.y && ty < f.y + f.h);
      if (!isWall) continue;
      ctx.fillStyle = '#24365c';
      ctx.fillRect(tx * TILE, ty * TILE, TILE, TILE);
      ctx.fillStyle = '#31497a';
      ctx.fillRect(tx * TILE, ty * TILE, TILE, 9);
      ctx.fillStyle = 'rgba(34,211,238,.5)';
      ctx.fillRect(tx * TILE, ty * TILE + 9, TILE, 2);
    }
  }
  if (!signsOnly) return;
  // Placas com o nome de cada sala.
  ctx.textAlign = 'center';
  for (const room of ROOMS) {
    const cy = room.y * TILE + 17;
    // Placa legível também no enquadramento inicial afastado (zoom < 1):
    // a fonte cresce em unidades do mundo para manter ~13px na tela.
    const signScale = Math.min(1.7, Math.max(1, 0.92 / camera.zoom));
    ctx.font = `700 ${13 * signScale}px "Segoe UI", Arial, sans-serif`;
    const w = ctx.measureText(room.name).width + 22 * signScale;
    // A placa da Diretoria fica mais à direita para o cartão da Ella
    // (canto superior esquerdo) não cobrir o rótulo da sala.
    const signOffset = room.id === 'diretoria' ? 292 : 10;
    const cx = room.x * TILE + signOffset + w / 2;
    ctx.fillStyle = '#0b1e3a';
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, cy - 12 * signScale, w, 23 * signScale, 7 * signScale);
    ctx.fill();
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(cx - w / 2, cy + 8 * signScale, w, 3 * signScale);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(room.name, cx, cy + 3 * signScale);
  }
}

function drawFurnitureItem(f) {
  const x = f.x * TILE;
  const y = f.y * TILE;
  const w = f.w * TILE;
  const h = f.h * TILE;
  if (f.type === 'desk' || f.type === 'counter' || f.type === 'boss-desk') {
    ctx.fillStyle = f.type === 'counter' ? '#0b1e3a' : '#8a5a33';
    ctx.beginPath(); ctx.roundRect(x + 2, y + 5, w - 4, h - 8, 5); ctx.fill();
    ctx.fillStyle = f.type === 'counter' ? '#22d3ee' : '#a06a3c';
    ctx.fillRect(x + 2, y + 5, w - 4, 5);
    if (f.type === 'desk' || f.type === 'boss-desk') {
      // Monitor e teclado.
      ctx.fillStyle = '#17233b';
      ctx.fillRect(x + w / 2 - 13, y - 4, 26, 17);
      ctx.fillStyle = '#7dd7f0';
      ctx.fillRect(x + w / 2 - 10, y - 1, 20, 11);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + w / 2 - 7, y + 2, 14, 2);
      ctx.fillRect(x + w / 2 - 7, y + 6, 9, 2);
      ctx.fillStyle = '#e8edf5';
      ctx.fillRect(x + w / 2 - 12, y + 16, 24, 7);
      if (f.type === 'boss-desk') {
        // Cadeira de chefia atrás da mesa e placa do Big Boss.
        ctx.fillStyle = '#17233b';
        ctx.beginPath(); ctx.roundRect(x + w / 2 - 14, y - 26, 28, 20, 7); ctx.fill();
        ctx.fillStyle = '#22d3ee';
        ctx.font = '800 10px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('BIG BOSS', x + w / 2, y + 30);
      }
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 11px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('DECODE', x + w / 2, y + 21);
    }
  } else if (f.type === 'meeting-table') {
    ctx.fillStyle = '#6e4525';
    ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 12); ctx.fill();
    ctx.fillStyle = '#8a5a33';
    ctx.beginPath(); ctx.roundRect(x + 10, y + 10, w - 20, h - 20, 9); ctx.fill();
    ctx.fillStyle = '#0b1e3a';
    ctx.beginPath(); ctx.roundRect(x + w / 2 - 30, y + h / 2 - 13, 60, 26, 6); ctx.fill();
    ctx.fillStyle = '#22d3ee';
    ctx.font = '800 13px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DECODE', x + w / 2, y + h / 2 + 5);
    // Cadeiras ao redor.
    ctx.fillStyle = '#24365c';
    for (const seat of meetingSeats()) {
      ctx.beginPath(); ctx.roundRect(seat.x - 11, seat.y + 2, 22, 12, 4); ctx.fill();
    }
  } else if (f.type === 'shelf') {
    ctx.fillStyle = '#6e4525';
    ctx.fillRect(x + 2, y + 3, w - 4, h - 5);
    const colors = ['#d64545', '#2f6fb2', '#2e9e5b', '#e08a2e', '#7c3aed', '#22d3ee'];
    for (let i = 0; i < f.w * 4; i++) {
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(x + 6 + i * 7, y + 8, 5, 15);
    }
  } else if (f.type === 'plant') {
    ctx.fillStyle = '#b45a2e';
    ctx.fillRect(x + 9, y + 19, 14, 10);
    ctx.fillStyle = '#2e7d46';
    for (const [dx, dy, r] of [[16, 12, 10], [9, 16, 7], [23, 16, 7], [16, 6, 7]]) {
      ctx.beginPath(); ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#3da35d';
    ctx.beginPath(); ctx.arc(x + 13, y + 9, 5, 0, Math.PI * 2); ctx.fill();
  } else if (f.type === 'sofa') {
    ctx.fillStyle = '#44546a';
    ctx.beginPath(); ctx.roundRect(x + 2, y + 4, w - 4, h - 6, 8); ctx.fill();
    ctx.fillStyle = '#5a6d86';
    for (let i = 0; i < f.w; i++) {
      ctx.beginPath(); ctx.roundRect(x + 5 + i * TILE, y + 8, TILE - 8, h - 14, 5); ctx.fill();
    }
  } else if (f.type === 'board') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 3, y + 2, w - 6, 24);
    ctx.strokeStyle = '#94a7c4'; ctx.lineWidth = 2;
    ctx.strokeRect(x + 3, y + 2, w - 6, 24);
    ctx.strokeStyle = '#2f6fb2';
    ctx.beginPath();
    ctx.moveTo(x + 10, y + 20); ctx.lineTo(x + 26, y + 12);
    ctx.lineTo(x + 42, y + 16); ctx.lineTo(x + 62, y + 7);
    ctx.stroke();
  } else if (f.type === 'copa-table') {
    ctx.fillStyle = '#a06a3c';
    ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 10); ctx.fill();
    ctx.fillStyle = '#ffffff';
    for (const [dx, dy] of [[28, 22], [76, 22], [124, 22], [52, 44], [100, 44]]) {
      ctx.beginPath(); ctx.arc(x + dx, y + dy, 7, 0, Math.PI * 2); ctx.fill();
    }
  } else if (f.type === 'fridge') {
    ctx.fillStyle = '#dfe6f0';
    ctx.beginPath(); ctx.roundRect(x + 4, y + 1, w - 8, h - 2, 5); ctx.fill();
    ctx.fillStyle = '#94a7c4';
    ctx.fillRect(x + 4, y + 11, w - 8, 2);
    ctx.fillRect(x + w - 14, y + 14, 3, 10);
  }
}

// Sprite pixel de uma pessoa. (x, y) é o centro do corpo.
function drawPerson(c, x, y, appearance, options = {}) {
  const { dir = 'down', walkPhase = 0, moving = false, isElla = false, scale = 1 } = options;
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  // Sombra.
  c.fillStyle = 'rgba(0,0,0,.22)';
  c.beginPath(); c.ellipse(0, 17, 12, 4, 0, 0, Math.PI * 2); c.fill();
  const step = moving ? Math.sin(walkPhase) * 4 : 0;
  // Pernas (jeans) e tênis branco.
  c.fillStyle = '#2c4a7c';
  c.fillRect(-8, 6, 6, 9 + step * 0.4);
  c.fillRect(2, 6, 6, 9 - step * 0.4);
  c.fillStyle = '#ffffff';
  c.fillRect(-9, 14 + step * 0.4, 8, 4);
  c.fillRect(1, 14 - step * 0.4, 8, 4);
  // Cabelo longo atrás do corpo.
  if (appearance.hairStyle === 'longo') {
    c.fillStyle = appearance.hair;
    c.fillRect(-10, -16, 20, 26);
  }
  // Torso (camisa/regata).
  c.fillStyle = appearance.shirt;
  c.beginPath(); c.roundRect(-9, -8, 18, 16, 4); c.fill();
  // Braços.
  c.fillStyle = appearance.skin;
  c.fillRect(-13, -6 + step * 0.5, 5, 12);
  c.fillRect(8, -6 - step * 0.5, 5, 12);
  c.fillStyle = appearance.shirt;
  c.fillRect(-13, -7 + step * 0.5, 5, 6);
  c.fillRect(8, -7 - step * 0.5, 5, 6);
  if (isElla) { // relógio dourado no pulso
    c.fillStyle = '#d4af37';
    c.fillRect(8, 3 - step * 0.5, 5, 3);
  }
  // Cabeça.
  c.fillStyle = appearance.skin;
  c.beginPath(); c.roundRect(-8, -24, 16, 17, 6); c.fill();
  // Cabelo.
  c.fillStyle = appearance.hair;
  if (appearance.hairStyle === 'cacheado') {
    for (const [dx, dy, r] of [[-7, -22, 6], [0, -25, 7], [7, -22, 6], [-9, -16, 5], [9, -16, 5]]) {
      c.beginPath(); c.arc(dx, dy, r, 0, Math.PI * 2); c.fill();
    }
  } else {
    c.beginPath(); c.roundRect(-8, -26, 16, 9, 5); c.fill();
    if (appearance.hairStyle === 'longo') {
      c.fillRect(-10, -20, 4, 18);
      c.fillRect(6, -20, 4, 18);
    }
  }
  // Rosto (de frente ou de lado; de costas não mostra).
  if (dir !== 'up') {
    const look = dir === 'left' ? -2.5 : dir === 'right' ? 2.5 : 0;
    c.fillStyle = isElla ? '#2e7d46' : '#17233b'; // olhos verdes da Ella
    c.fillRect(-4.5 + look, -15, 3, 3.4);
    c.fillRect(1.5 + look, -15, 3, 3.4);
    if (isElla) { // sardas
      c.fillStyle = 'rgba(160,90,50,.8)';
      for (const [dx, dy] of [[-5, -11], [-2.5, -10.4], [2.5, -10.4], [5, -11]]) {
        c.fillRect(dx + look, dy, 1.4, 1.4);
      }
    }
    c.fillStyle = '#a34a3a';
    c.fillRect(-2 + look, -9.5, 4, 1.8);
  }
  if (isElla) { // colar de coração
    c.fillStyle = '#d4af37';
    c.beginPath(); c.arc(0, -4, 2.4, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

/* Personagens de corpo inteiro no estilo da Ella (assets/chars/<id>.webp,
   fundo transparente). Carregamento preguiçoso por personagem. */
const charImages = new Map();
function loadCharImage(id) {
  if (!charImages.has(id)) {
    const img = new Image();
    img.decoding = 'async';
    img.src = (window.CHAR_AVATARS && window.CHAR_AVATARS[id]) || `/assets/chars/${id}.webp`;
    if (img.decode) img.decode().catch(() => {});
    charImages.set(id, img);
  }
  return charImages.get(id);
}
// Pré-carrega TODOS os personagens já na abertura (data URI embutido):
// assim ninguém entra como bonequinho pixel esperando imagem preguiçosa.
for (const id of Object.keys(window.CHAR_AVATARS || {})) loadCharImage(id);
function charImage(id) {
  if (!/^[a-z0-9-]+$/.test(id || '')) return null;
  const img = loadCharImage(id);
  return img.complete && img.naturalWidth ? img : null;
}
const CHAR_HEIGHT = 96;
const ELLA_HEIGHT = 106;
const KAIQUE_HEIGHT = 104;

// Desenha o personagem com animação: ciclo de passos (balanço + sobe/desce)
// andando, virada para esquerda/direita conforme a direção e idle sutil
// parado. (x, y) é o centro do corpo; os pés ficam em y + 20.
// Balanço vertical do personagem (andar/idle). O rótulo do nome usa o
// mesmo valor para acompanhar a cabeça sem afastar após andar.
function charBob(entity, x) {
  return entity.moving ? Math.abs(Math.sin(entity.walkPhase || 0)) * 4.5
    : Math.sin(performance.now() / 650 + x * 0.01) * 1.1;
}

function drawCharacter(c, x, y, id, options = {}) {
  const { dir = 'down', walkPhase = 0, moving = false, height = 92 } = options;
  const img = charImage(id);
  if (!img) return false;
  const w = height * (img.naturalWidth / img.naturalHeight);
  const bob = charBob({ moving, walkPhase }, x);
  const sway = moving ? Math.sin(walkPhase) * 0.045 : 0;
  c.save();
  c.fillStyle = 'rgba(0,0,0,.25)';
  c.beginPath(); c.ellipse(x, y + 21, w * 0.34, 4.5, 0, 0, Math.PI * 2); c.fill();
  c.translate(x, y + 20 - bob);
  c.rotate(sway);
  if (dir === 'left') c.scale(-1, 1);
  c.imageSmoothingEnabled = true;
  c.drawImage(img, -w / 2, -height, w, height);
  c.restore();
  c.imageSmoothingEnabled = false;
  return true;
}

function drawNamePlate(x, y, name, status, highlight) {
  // Nome legível em qualquer zoom: no enquadramento inicial afastado a
  // plaquinha cresce em unidades do mundo para manter ~11px na tela.
  const s = Math.min(1.8, Math.max(1, 0.92 / camera.zoom));
  ctx.font = `700 ${11 * s}px "Segoe UI", Arial, sans-serif`;
  const w = ctx.measureText(name).width + 26 * s;
  ctx.fillStyle = highlight ? 'rgba(11,30,58,.96)' : 'rgba(11,30,58,.82)';
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - 17 * (s - 1), w, 17 * s, 8 * s); ctx.fill();
  if (status) {
    ctx.fillStyle = STATUS_INFO[status].color;
    ctx.beginPath(); ctx.arc(x - w / 2 + 10 * s, y - 17 * (s - 1) + 8.5 * s, 4 * s, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.fillText(name, x - w / 2 + (status ? 18 : 10) * s, y - 17 * (s - 1) + 12.5 * s);
}

function drawBalloon(x, y, text) {
  const bs = Math.min(1.9, Math.max(1, 0.95 / camera.zoom));
  ctx.font = `600 ${11 * bs}px "Segoe UI", Arial, sans-serif`;
  const w = Math.min(230 * bs, ctx.measureText(text).width + 20 * bs);
  ctx.fillStyle = 'rgba(255,255,255,.96)';
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - 24 * bs, w, 22 * bs, 9 * bs); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - 5, y - 3); ctx.lineTo(x + 5, y - 3); ctx.lineTo(x, y + 4);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#17233b';
  ctx.textAlign = 'center';
  ctx.fillText(text, x, y - 9 * bs, w - 12 * bs);
}

function render() {
  const dpr = Number(canvas.dataset.dpr || 1);
  const viewW = canvas.width / dpr / camera.zoom;
  const viewH = canvas.height / dpr / camera.zoom;
  const view = { x: camera.x - viewW / 2, y: camera.y - viewH / 2, w: viewW, h: viewH };

  ctx.setTransform(dpr * camera.zoom, 0, 0, dpr * camera.zoom,
    -view.x * dpr * camera.zoom, -view.y * dpr * camera.zoom);
  ctx.imageSmoothingEnabled = false;

  drawFloor(view);
  // Cadeiras das mesas (atrás dos agentes).
  ctx.fillStyle = '#24365c';
  for (const f of furniture) {
    if (f.type !== 'desk') continue;
    ctx.beginPath();
    ctx.roundRect(f.x * TILE + 20, (f.y - 1) * TILE + 16, 24, 13, 4);
    ctx.fill();
  }

  // Entidades e móveis altos ordenados por Y (profundidade).
  const drawables = [];
  for (const f of furniture) {
    drawables.push({ y: (f.y + f.h) * TILE, draw: () => drawFurnitureItem(f) });
  }
  for (const agent of state.agents) {
    drawables.push({
      y: agent.y + 18,
      draw: () => {
        const isElla = agent.id === 'ella';
        const drew = drawCharacter(ctx, agent.x, agent.y, agent.id, {
          dir: agent.dir, walkPhase: agent.walkPhase, moving: agent.moving,
          height: isElla ? ELLA_HEIGHT : CHAR_HEIGHT,
        });
        if (!drew) {
          drawPerson(ctx, agent.x, agent.y, agent.appearance, {
            dir: agent.dir, walkPhase: agent.walkPhase, moving: agent.moving,
            isElla,
          });
        }
        const near = state.nearAgent && state.nearAgent.id === agent.id;
        const workBalloon = agentBalloonText(agent);
        if (workBalloon) {
          drawBalloon(agent.x, agent.y - (isElla ? ELLA_HEIGHT : CHAR_HEIGHT) - 18,
            workBalloon.length > 46 ? `${workBalloon.slice(0, 45)}…` : workBalloon);
        } else if (near && agent.balloon) {
          drawBalloon(agent.x, agent.y - (isElla ? ELLA_HEIGHT : CHAR_HEIGHT) + 8, agent.balloon);
        }
        // Digitando na mesa: teclado + pontinhos animados quando a
        // tarefa real está em andamento e o agente já chegou à estação.
        const taskNow = currentTask(agent.id);
        if (!agent.moving && taskNow && (taskNow.status === 'em_andamento' || taskNow.status === 'a_fazer')) {
          const t = performance.now() / 180;
          ctx.save();
          ctx.fillStyle = '#24365c';
          ctx.beginPath(); ctx.roundRect(agent.x - 17, agent.y + 8, 34, 9, 3); ctx.fill();
          ctx.fillStyle = '#22d3ee';
          for (let i = 0; i < 3; i++) {
            const on = Math.floor(t + i) % 3 === 0;
            ctx.globalAlpha = on ? 1 : 0.35;
            ctx.beginPath(); ctx.arc(agent.x - 9 + i * 9, agent.y + 12.5, 2.4, 0, Math.PI * 2); ctx.fill();
          }
          ctx.restore();
        }
      },
    });
  }
  for (const person of state.people) {
    if (person.id === state.myId) continue;
    drawables.push({
      y: person.y + 18,
      draw: () => {
        drawPerson(ctx, person.x, person.y, person.appearance || {}, {
          dir: person.dir, moving: person.moving, walkPhase: performance.now() / 90,
        });
        if (voice.peers.get(person.id) && voice.peers.get(person.id).speaking) {
          ctx.save();
          ctx.strokeStyle = '#2e9e5b'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.ellipse(person.x, person.y + 21, 24, 7, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.restore();
        }
        
        if (person.emote && Date.now() - (person.emoteAt || 0) < 4000) {
          ctx.save();
          ctx.font = '26px sans-serif'; ctx.textAlign = 'center';
          ctx.fillText(person.emote, person.x, person.y - 62);
          ctx.restore();
        }
      },
    });
  }
  drawables.push({
    y: kaique.y + 18,
    draw: () => {
      const drewKaique = !isGuest() && drawCharacter(ctx, kaique.x, kaique.y, 'kaique', {
        dir: kaique.dir, walkPhase: kaique.walkPhase, moving: kaique.moving, height: KAIQUE_HEIGHT,
      });
      if (!drewKaique) {
        drawPerson(ctx, kaique.x, kaique.y, kaique.appearance, {
          dir: kaique.dir, walkPhase: kaique.walkPhase, moving: kaique.moving,
        });
      }

    },
  });
  drawWalls(view);
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.draw();
  drawWalls(view, true);
  // Nomes por último, alinhados acima da cabeça de cada personagem.
  for (const agent of state.agents) {
    const h = agent.id === 'ella' ? ELLA_HEIGHT : CHAR_HEIGHT;
    const near = state.nearAgent && state.nearAgent.id === agent.id;
    drawNamePlate(agent.x, agent.y + 20 - charBob(agent, agent.x) - h - 24, agent.name.split(' ')[0], agentStatus(agent.id), near);
  }
  for (const person of state.people) {
    if (person.id === state.myId) continue;
    drawNamePlate(person.x, person.y - 52, person.name, null, false);
  }
  drawNamePlate(kaique.x, kaique.y + 20 - charBob(kaique, kaique.x) - KAIQUE_HEIGHT - 24,
    isGuest() ? (state.guestName || 'Convidado') : 'Kaique', null, true);
  drawMinimap(view);
}

function drawMinimap(view) {
  const sx = minimap.width / (WORLD_W * TILE);
  const sy = minimap.height / (WORLD_H * TILE);
  mmCtx.fillStyle = 'rgba(51,80,46,.55)';
  mmCtx.fillRect(0, 0, minimap.width, minimap.height);
  for (const room of ROOMS) {
    mmCtx.fillStyle = room.rug;
    mmCtx.fillRect(room.x * TILE * sx, room.y * TILE * sy, room.w * TILE * sx, room.h * TILE * sy);
    mmCtx.strokeStyle = '#24365c';
    mmCtx.strokeRect(room.x * TILE * sx, room.y * TILE * sy, room.w * TILE * sx, room.h * TILE * sy);
  }
  for (const agent of state.agents) {
    mmCtx.fillStyle = STATUS_INFO[agentStatus(agent.id)].color;
    mmCtx.beginPath();
    mmCtx.arc(agent.x * sx, agent.y * sy, 2, 0, Math.PI * 2);
    mmCtx.fill();
  }
  const kImg = isGuest() ? null : charImage('kaique');
  if (kImg) {
    const mx = kaique.x * sx; const my = kaique.y * sy;
    mmCtx.save();
    mmCtx.beginPath(); mmCtx.arc(mx, my, 7, 0, Math.PI * 2); mmCtx.clip();
    mmCtx.fillStyle = '#0b1e3a'; mmCtx.fillRect(mx - 7, my - 7, 14, 14);
    // Recorte da cabeça do avatar do Kaique no minimapa.
    mmCtx.drawImage(kImg, kImg.naturalWidth * 0.22, 0, kImg.naturalWidth * 0.56,
      kImg.naturalHeight * 0.24, mx - 7, my - 7, 14, 14);
    mmCtx.restore();
    mmCtx.strokeStyle = '#22d3ee'; mmCtx.lineWidth = 1.6;
    mmCtx.beginPath(); mmCtx.arc(mx, my, 7, 0, Math.PI * 2); mmCtx.stroke();
  } else {
    mmCtx.fillStyle = '#ffffff';
    mmCtx.strokeStyle = '#0b1e3a';
    mmCtx.beginPath();
    mmCtx.arc(kaique.x * sx, kaique.y * sy, 3.4, 0, Math.PI * 2);
    mmCtx.fill(); mmCtx.stroke();
  }
  mmCtx.strokeStyle = 'rgba(255,255,255,.8)';
  mmCtx.strokeRect(view.x * sx, view.y * sy, view.w * sx, view.h * sy);
}

/* ================= Movimento ================= */

function followPath(entity, dt, speed) {
  if (!entity.path || !entity.path.length) { entity.moving = false; return true; }
  const target = entity.path[0];
  const dx = target.x - entity.x;
  const dy = target.y - entity.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) {
    entity.path.shift();
    return followPath(entity, dt, speed);
  }
  const step = Math.min(dist, speed * dt);
  entity.x += (dx / dist) * step;
  entity.y += (dy / dist) * step;
  entity.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
  entity.moving = true;
  entity.walkPhase += dt * 11;
  return false;
}

let savePosTimer = 0;
function update(dt) {
  // Kaique: teclado/joystick têm prioridade sobre o clique-para-andar.
  let vx = joystickVec.x;
  let vy = joystickVec.y;
  if (keys.has('a') || keys.has('arrowleft')) vx -= 1;
  if (keys.has('d') || keys.has('arrowright')) vx += 1;
  if (keys.has('w') || keys.has('arrowup')) vy -= 1;
  if (keys.has('s') || keys.has('arrowdown')) vy += 1;
  if (vx || vy) {
    introFrame = false;
    cameraManual = false;
    kaique.path = [];
    state.pendingOpenAgentId = null;
    const len = Math.hypot(vx, vy);
    const speed = 185;
    const nx = kaique.x + (vx / len) * speed * dt;
    const ny = kaique.y + (vy / len) * speed * dt;
    if (canStandAt(nx, kaique.y)) kaique.x = nx;
    if (canStandAt(kaique.x, ny)) kaique.y = ny;
    kaique.dir = Math.abs(vx) > Math.abs(vy) ? (vx > 0 ? 'right' : 'left') : (vy > 0 ? 'down' : 'up');
    kaique.moving = true;
    kaique.walkPhase += dt * 11;
  } else if (kaique.path.length) {
    const arrived = followPath(kaique, dt, 200);
    if (arrived && state.pendingOpenAgentId) {
      const agent = state.agents.find((a) => a.id === state.pendingOpenAgentId);
      state.pendingOpenAgentId = null;
      if (agent) openAgentPanel(agent.id);
    }
  } else {
    kaique.moving = false;
  }

  updateEllaRound(dt);
  for (const agent of state.agents) {
    if (agent.path && agent.path.length) {
      const arrived = followPath(agent, dt, 145);
      if (arrived) {
        agent.dir = agent.seatDir || 'down';
        agent.moving = false;
      }
    } else {
      agent.moving = false;
    }
  }

  // Seguir pessoa/agente: recalcula o caminho de tempos em tempos.
  if (state.followId) {
    const target = state.people.find((p) => p.id === state.followId)
      || state.agents.find((a) => a.id === state.followId);
    if (!target) state.followId = null;
    else if (Math.hypot(target.x - kaique.x, target.y - kaique.y) > 70 && !kaique.path.length) {
      kaique.path = findPath(kaique.x, kaique.y, target.x, target.y + 44);
    }
  }

  // Câmera seguindo o Kaique, sem sair do mapa.
  const dpr = Number(canvas.dataset.dpr || 1);
  const viewW = canvas.width / dpr / camera.zoom;
  const viewH = canvas.height / dpr / camera.zoom;
  const clampCam = (v, view, world) => (view >= world
    ? world / 2
    : Math.min(world - view / 2, Math.max(view / 2, v)));
  // No enquadramento inicial a câmera fica parada mostrando a faixa
  // norte/Diretoria+Big Boss; ao primeiro movimento ela passa a seguir.
  const targetX = (introFrame || cameraManual) ? camera.x : clampCam(kaique.x, viewW, WORLD_W * TILE);
  const targetY = (introFrame || cameraManual) ? camera.y : clampCam(kaique.y, viewH, WORLD_H * TILE);
  camera.x += (targetX - camera.x) * Math.min(1, dt * 7);
  camera.y += (targetY - camera.y) * Math.min(1, dt * 7);

  // Agente mais perto (para o prompt "Pressione E").
  let nearest = null;
  let nearestDist = 62;
  for (const agent of state.agents) {
    const d = Math.hypot(agent.x - kaique.x, agent.y - kaique.y);
    if (d < nearestDist) { nearestDist = d; nearest = agent; }
  }
  state.nearAgent = nearest;
  $('#prompt').hidden = !nearest || !$('#panel').hidden;
  if (nearest) {
    $('#prompt').innerHTML = `Pressione <strong>E</strong> ou toque para falar com <strong>${esc(nearest.name.split(' ')[0])}</strong>`;
  }

  savePosTimer += dt;
  if (savePosTimer > 1.5) {
    savePosTimer = 0;
    try { localStorage.setItem(LS.pos, JSON.stringify({ x: kaique.x, y: kaique.y })); } catch { /* sem storage */ }
  }
}

let lastFrame = 0;
function loop(timestamp) {
  const dt = Math.min(0.05, (timestamp - lastFrame) / 1000 || 0.016);
  lastFrame = timestamp;
  if (!$('#app').hidden) {
    update(dt);
    render();
  }
  requestAnimationFrame(loop);
}

/* ================= Entrada: teclado, mouse, toque, zoom ================= */

function screenToWorld(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const viewW = rect.width / camera.zoom;
  const viewH = rect.height / camera.zoom;
  return {
    x: camera.x - viewW / 2 + (clientX - rect.left) / camera.zoom,
    y: camera.y - viewH / 2 + (clientY - rect.top) / camera.zoom,
  };
}

function goToAgent(agentId, openOnArrive = true) {
  const agent = state.agents.find((a) => a.id === agentId);
  if (!agent) return;
  // Anda até um tile livre ao lado do agente.
  const spots = [[0, 44], [-44, 20], [44, 20], [0, -44]];
  let best = null;
  for (const [dx, dy] of spots) {
    const path = findPath(kaique.x, kaique.y, agent.x + dx, agent.y + dy);
    if (path.length && (!best || path.length < best.length)) best = path;
  }
  if (best) {
    introFrame = false;
    kaique.path = best;
    state.pendingOpenAgentId = openOnArrive ? agentId : null;
  } else if (openOnArrive) {
    openAgentPanel(agentId);
  }
}

function bindInput() {
  window.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    const key = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
    keys.add(key);
    if (key === 'e' && state.nearAgent) openAgentPanel(state.nearAgent.id);
    if (key === 'escape') closePanel();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  let downAt = null;
  let panDrag = null;
  canvas.addEventListener('pointerdown', (e) => {
    downAt = { x: e.clientX, y: e.clientY, time: Date.now() };
    panDrag = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId };
  });
  canvas.addEventListener('pointermove', (e) => {
    // Arrastar o mapa com o mouse (computador): pressionou e moveu,
    // a câmera acompanha; clique curto continua sendo andar/falar.
    if (!panDrag || e.pointerId !== panDrag.id) return;
    const dx = e.clientX - panDrag.x;
    const dy = e.clientY - panDrag.y;
    if (!panDrag.moved && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < (e.pointerType === 'touch' ? 14 : 7)) return;
    panDrag.moved = true;
    panDrag.x = e.clientX; panDrag.y = e.clientY;
    introFrame = false;
    cameraManual = true;
    camera.x -= dx / camera.zoom;
    camera.y -= dy / camera.zoom;
    clampCameraToWorld();
    canvas.classList.add('panning');
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!downAt) return;
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
    const wasPan = panDrag && panDrag.moved;
    downAt = null; panDrag = null;
    canvas.classList.remove('panning');
    if (wasPan || moved > 14) return; // foi arrasto/pinça, não clique
    const world = screenToWorld(e.clientX, e.clientY);
    const clicked = state.agents
      .map((a) => ({ a, d: Math.hypot(a.x - world.x, a.y - 6 - world.y) }))
      .filter(({ d }) => d < 30)
      .sort((p, q) => p.d - q.d)[0];
    if (clicked) {
      openAgentPanel(clicked.a.id);
      return;
    }
    const furnitureHit = furniture.find((f) => ['board', 'meeting-table', 'sofa', 'counter'].includes(f.type)
      && world.x >= f.x * TILE && world.x <= (f.x + f.w) * TILE
      && world.y >= f.y * TILE - 14 && world.y <= (f.y + f.h) * TILE);
    if (furnitureHit) {
      if (furnitureHit.type === 'board') openObjectsPanel('quadro');
      else if (furnitureHit.type === 'meeting-table') {
        if (isGuest()) toast('A mesa de reunião é privada durante a reunião. Use o Chat para falar com quem está presente.');
        else openMeetingsPanel();
      } else if (furnitureHit.type === 'counter') openObjectsPanel('atalhos');
      else openObjectsPanel('mural');
      return;
    }
    introFrame = false;
    cameraManual = false;
    kaique.path = findPath(kaique.x, kaique.y, world.x, world.y);
    state.pendingOpenAgentId = null;
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    // Zoom centrado no cursor: o ponto do mapa sob o mouse fica parado.
    const before = screenToWorld(e.clientX, e.clientY);
    setZoom(camera.zoom * (e.deltaY < 0 ? 1.12 : 0.89));
    const after = screenToWorld(e.clientX, e.clientY);
    camera.x += before.x - after.x;
    camera.y += before.y - after.y;
    clampCameraToWorld();
    cameraManual = true;
  }, { passive: false });

  // Pinça para zoom no celular.
  const pointers = new Map();
  let pinchDist = 0;
  canvas.addEventListener('pointerdown', (e) => pointers.set(e.pointerId, e));
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, e);
    if (pointers.size === 2) {
      const [p1, p2] = [...pointers.values()];
      const dist = Math.hypot(p1.clientX - p2.clientX, p1.clientY - p2.clientY);
      if (pinchDist) setZoom(camera.zoom * (dist / pinchDist));
      pinchDist = dist;
    }
  });
  const endPointer = (e) => { pointers.delete(e.pointerId); pinchDist = 0; };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  // Joystick virtual.
  const joy = $('#joystick');
  const knob = $('#joystick-knob');
  let joyId = null;
  const joyMove = (e) => {
    const rect = joy.getBoundingClientRect();
    let dx = e.clientX - (rect.left + rect.width / 2);
    let dy = e.clientY - (rect.top + rect.height / 2);
    const len = Math.hypot(dx, dy);
    const max = rect.width / 2 - 8;
    if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    joystickVec.x = dx / max;
    joystickVec.y = dy / max;
    if (Math.hypot(joystickVec.x, joystickVec.y) < 0.18) { joystickVec.x = 0; joystickVec.y = 0; }
  };
  joy.addEventListener('pointerdown', (e) => { joyId = e.pointerId; joy.setPointerCapture(joyId); joyMove(e); });
  joy.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) joyMove(e); });
  const joyEnd = () => {
    joyId = null;
    joystickVec.x = 0; joystickVec.y = 0;
    knob.style.transform = 'translate(-50%, -50%)';
  };
  joy.addEventListener('pointerup', joyEnd);
  joy.addEventListener('pointercancel', joyEnd);

  // Painéis arrastáveis pela barra de título no computador.
  const panel = $('#panel');
  const panelHead = panel.querySelector('.panel-head');
  let panelDrag = null;
  panelHead.addEventListener('pointerdown', (e) => {
    if (window.innerWidth <= 720 || e.target.closest('button')) return;
    const stage = canvas.parentElement.getBoundingClientRect();
    const rect = panel.getBoundingClientRect();
    panelDrag = { dx: e.clientX - rect.left, dy: e.clientY - rect.top, stage };
    panel.style.left = `${rect.left - stage.left}px`;
    panel.style.top = `${rect.top - stage.top}px`;
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
    panel.style.height = `${rect.height}px`;
    panelHead.setPointerCapture(e.pointerId);
  });
  panelHead.addEventListener('pointermove', (e) => {
    if (!panelDrag) return;
    const stage = panelDrag.stage;
    const maxX = stage.width - 80;
    const maxY = stage.height - 48;
    panel.style.left = `${Math.min(maxX, Math.max(-panel.offsetWidth + 120, e.clientX - stage.left - panelDrag.dx))}px`;
    panel.style.top = `${Math.min(maxY, Math.max(0, e.clientY - stage.top - panelDrag.dy))}px`;
  });
  const panelDragEnd = () => { panelDrag = null; };
  panelHead.addEventListener('pointerup', panelDragEnd);
  panelHead.addEventListener('pointercancel', panelDragEnd);

  $('#zoom-in').addEventListener('click', () => setZoom(camera.zoom * 1.2));
  $('#zoom-out').addEventListener('click', () => setZoom(camera.zoom / 1.2));
}

function clampCameraToWorld() {
  const rect = canvas.parentElement.getBoundingClientRect();
  const viewW = rect.width / camera.zoom;
  const viewH = rect.height / camera.zoom;
  const clampCam = (v, view, world) => (view >= world
    ? world / 2
    : Math.min(world - view / 2, Math.max(view / 2, v)));
  camera.x = clampCam(camera.x, viewW, WORLD_W * TILE);
  camera.y = clampCam(camera.y, viewH, WORLD_H * TILE);
}

function setZoom(z) {
  introFrame = false;
  camera.zoom = Math.min(2.4, Math.max(0.42, z));
}

/* ================= API ================= */

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  let data = {};
  try { data = await res.json(); } catch { /* resposta sem JSON */ }
  return { status: res.status, ok: res.ok, data };
}

let toastTimer = null;
function toast(message, kind = '') {
  const el = $('#toast');
  el.textContent = message;
  el.className = `toast ${kind}`;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 5200);
}

function readLocal(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}
function writeLocal(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* sem storage */ }
}

// Mescla agentes do servidor com os guardados só neste navegador.
function mergeAgents(serverAgents) {
  const localAgents = readLocal(LS.localAgents, []);
  const deleted = new Set(readLocal(LS.localDeleted, []));
  const byId = new Map(serverAgents.map((a) => [a.id, { ...a, localOnly: false }]));
  for (const local of localAgents) {
    byId.set(local.id, { ...local, localOnly: true });
  }
  return [...byId.values()].filter((a) => a.id === 'ella' || !deleted.has(a.id));
}

function setAgents(list) {
  const previous = new Map(state.agents.map((a) => [a.id, a]));
  const perDept = {};
  state.agents = list.map((agent) => {
    const index = perDept[agent.department] || 0;
    perDept[agent.department] = index + 1;
    const home = homePosition(agent, agent.id === 'ella' ? 0 : index);
    const old = previous.get(agent.id);
    return {
      ...agent,
      homeX: home.x, homeY: home.y,
      x: old ? old.x : home.x,
      y: old ? old.y : home.y,
      dir: old ? old.dir : 'down',
      walkPhase: old ? old.walkPhase : 0,
      moving: false,
      path: old ? old.path : [],
      seatDir: old ? old.seatDir : 'down',
    };
  });
  updateEllaHud();
}

function updateEllaHud() {
  const status = agentStatus('ella');
  $('#ella-status').textContent = `Diretoria · ${STATUS_INFO[status].label}`;
  $('#ella-dot').className = `status-dot ${status}`;
  const approvals = state.tasks.filter((t) => t.status === 'aguardando_aprovacao').length;
  const badge = $('#approvals-count');
  badge.textContent = approvals;
  badge.hidden = approvals === 0;
}

async function loadOfficeData() {
  const [agentsRes, tasksRes, meetingsRes, configRes] = await Promise.all([
    api('/api/agents'), api('/api/tasks'), api('/api/meetings'), api('/api/config'),
  ]);
  if (agentsRes.status === 401 || (!isGuest() && tasksRes.status === 401)) {
    showAuth('login');
    return false;
  }
  const serverAgents = agentsRes.ok && Array.isArray(agentsRes.data.agents)
    ? agentsRes.data.agents : SEED_AGENTS;
  setAgents(mergeAgents(serverAgents));

  state.tasks = tasksRes.ok && Array.isArray(tasksRes.data.tasks) ? tasksRes.data.tasks : [];
  syncWorkVisuals([], true);
  state.configPending = !isGuest() && Boolean(
    (tasksRes.data && tasksRes.data.configPending)
    || (configRes.ok && !configRes.data.storageConfigured),
  );
  $('#config-note').textContent = state.configPending
    ? 'Configuração pendente: armazenamento do servidor não configurado — tarefas ainda não salvam.'
    : '';

  const serverMeetings = meetingsRes.ok && Array.isArray(meetingsRes.data.meetings)
    ? meetingsRes.data.meetings : [];
  const localMeetings = readLocal(LS.meetings, []);
  const byId = new Map(localMeetings.map((m) => [m.id, m]));
  for (const m of serverMeetings) byId.set(m.id, m);
  state.meetings = [...byId.values()].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const active = state.meetings.find((m) => m.status === 'em_andamento');
  state.activeMeetingId = active ? active.id : null;

  updateEllaHud();
  return true;
}

async function refreshTasks() {
  const prevTasks = state.tasks;
  const res = await api('/api/tasks');
  if (res.ok) {
    state.tasks = res.data.tasks || [];
    syncWorkVisuals(prevTasks);
    state.configPending = Boolean(res.data.configPending);
    updateEllaHud();
  }
  return res;
}

/* ================= Painéis ================= */

function openPanel(title, html) {
  $('#panel-title').textContent = title;
  $('#panel-body').innerHTML = html;
  $('#panel').hidden = false;
  $('#panel-body').scrollTop = 0;
}
function closePanel() {
  $('#panel').hidden = true;
  state.panelAgentId = null;
}

function taskCardHtml(task, { showAgent = true } = {}) {
  const statusTag = {
    a_fazer: '', em_andamento: 'blue', aguardando_aprovacao: 'warn', concluida: 'ok',
  }[task.status];
  const actions = [];
  if (task.status === 'aguardando_aprovacao') {
    actions.push(`<button class="btn btn-primary btn-small" data-task-action="approve" data-id="${task.id}">Aprovar</button>`);
    actions.push(`<button class="btn btn-small" data-task-action="return" data-id="${task.id}">Devolver</button>`);
  } else if (task.status === 'a_fazer') {
    actions.push(`<button class="btn btn-small" data-task-action="start" data-id="${task.id}">Começar</button>`);
    actions.push(`<button class="btn btn-small" data-task-action="done" data-id="${task.id}">Concluir</button>`);
  } else if (task.status === 'em_andamento') {
    actions.push(`<button class="btn btn-small" data-task-action="review" data-id="${task.id}">Enviar p/ aprovação</button>`);
    actions.push(`<button class="btn btn-small" data-task-action="done" data-id="${task.id}">Concluir</button>`);
  } else if (task.status === 'concluida') {
    actions.push(`<button class="btn btn-small" data-task-action="reopen" data-id="${task.id}">Reabrir</button>`);
  }
  return `
    <article class="task-card">
      <strong>${esc(task.title)}</strong>
      <div class="meta">
        <span class="tag ${statusTag}">${TASK_STATUS[task.status] || esc(task.status)}</span>
        <span>Prioridade ${PRIORITY_LABEL[task.priority] || esc(task.priority)}</span>
        ${showAgent && task.agentName ? `<span>com ${esc(task.agentName)}</span>` : ''}
        ${task.url ? `<a href="${esc(task.url)}" target="_blank" rel="noopener">Issue #${task.id}</a>` : ''}
      </div>
      ${task.description ? `<p class="muted">${esc(task.description)}</p>` : ''}
      ${task.result ? `<p><strong>Resultado:</strong> ${esc(task.result)}</p>` : ''}
      <div class="actions">${actions.join('')}</div>
      ${task.status !== 'concluida' && !isGuest() ? `<div class="actions">
        <select data-transfer-select="${task.id}" aria-label="Passar para outro agente">
          ${state.agents.map((a) => `<option value="${esc(a.id)}" ${a.id === task.agentId ? 'selected' : ''}>${esc(a.name)} · ${esc(a.department)}</option>`).join('')}
        </select>
        <button class="btn btn-small" data-transfer="${task.id}" type="button">Passar tarefa</button>
      </div>` : ''}
    </article>`;
}

async function handleTaskAction(action, id, button) {
  const statusByAction = {
    approve: 'concluida', done: 'concluida', return: 'em_andamento',
    start: 'em_andamento', review: 'aguardando_aprovacao', reopen: 'a_fazer',
  };
  const status = statusByAction[action];
  if (!status) return;
  button.disabled = true;
  const res = await api('/api/tasks', {
    method: 'PATCH',
    body: JSON.stringify({ id: Number(id), status }),
  });
  if (res.ok) {
    toast(`Tarefa atualizada: ${TASK_STATUS[status]}.`);
    await refreshTasks();
    reopenCurrentPanel();
  } else if (res.data.error === 'config_pending') {
    toast('Não salvou: armazenamento do servidor não configurado.', 'error');
    button.disabled = false;
  } else {
    toast(res.data.message || 'Não consegui atualizar a tarefa.', 'error');
    button.disabled = false;
  }
}

let currentPanel = null; // {kind, agentId}
function reopenCurrentPanel() {
  if (!currentPanel || $('#panel').hidden) return;
  if (currentPanel.kind === 'agent') openAgentPanel(currentPanel.agentId, true);
  else if (currentPanel.kind === 'tasks') openTasksPanel();
  else if (currentPanel.kind === 'approvals') openApprovalsPanel();
  else if (currentPanel.kind === 'participants') openParticipantsPanel();
  else if (currentPanel.kind === 'meetings') openMeetingsPanel();
}

function bindTaskButtons(container) {
  container.querySelectorAll('[data-task-action]').forEach((btn) => {
    btn.addEventListener('click', () => handleTaskAction(btn.dataset.taskAction, btn.dataset.id, btn));
  });
  container.querySelectorAll('[data-transfer]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const select = container.querySelector(`[data-transfer-select="${btn.dataset.transfer}"]`);
      const agent = state.agents.find((a) => a.id === (select && select.value));
      if (!agent) return;
      btn.disabled = true;
      const res = await api('/api/tasks', {
        method: 'PATCH',
        body: JSON.stringify({
          id: Number(btn.dataset.transfer), agentId: agent.id,
          agentName: agent.name, department: agent.department,
        }),
      });
      if (res.ok) {
        toast(`Tarefa passada para ${agent.name}. Pela autorização geral, qualquer agente pode assumir.`);
        await refreshTasks();
        reopenCurrentPanel();
      } else {
        toast(res.data.message || 'Não consegui passar a tarefa.', 'warn');
        btn.disabled = false;
      }
    });
  });
}

function configPendingNotice() {
  return state.configPending
    ? `<div class="notice warn"><strong>Configuração pendente.</strong> O armazenamento do servidor ainda não foi configurado, então tarefas novas <strong>não são salvas</strong>.</div>`
    : '';
}

function openAgentPanel(agentId, keepScroll = false) {
  const agent = state.agents.find((a) => a.id === agentId);
  if (!agent) return;
  currentPanel = { kind: 'agent', agentId };
  state.panelAgentId = agentId;
  const status = agentStatus(agentId);
  const mine = agentTasks(agentId);
  const heroSrc = (window.CHAR_AVATARS || {})[agent.id];
  const hero = heroSrc
    ? `<img src="${heroSrc}" alt="${esc(agent.name)}">`
    : `<canvas id="agent-preview" width="64" height="64"></canvas>`;
  if (isGuest()) {
    openPanel(agent.name, `
      <div class="agent-hero">${hero}
        <div><span class="tag">${esc(agent.department)}</span>
        <p style="margin:8px 0 0">${esc(agent.role)}</p></div>
      </div>
      <p class="muted">Você está visitando o Ella Office. Para conversar com as pessoas presentes, use o Chat. Tarefas e configurações são só do Kaique.</p>
      <button class="btn btn-primary btn-block" id="guest-open-chat" type="button">Abrir o chat</button>
    `);
    $('#guest-open-chat').addEventListener('click', () => openChatPanel());
    return;
  }
  openPanel(agent.name, `
    <div class="agent-hero">${hero}
      <div>
        <span class="tag">${esc(agent.department)}</span>
        <span class="tag ${status === 'aguardando' ? 'warn' : status === 'trabalhando' ? 'blue' : 'ok'}">${STATUS_INFO[status].label}</span>
        <span class="tag ok" title="Autorização geral do Kaique em 14/12/2026">✓ autorizado para qualquer tarefa</span>
        ${agent.localOnly ? '<span class="tag warn">só neste navegador</span>' : ''}
        <p style="margin:8px 0 0">${esc(agent.role)}</p>
      </div>
    </div>
    ${currentTask(agentId) ? `<p class="notice info">▶ <strong>Fazendo agora:</strong> ${esc(currentTask(agentId).title)} <span class="muted">(${TASK_STATUS[currentTask(agentId).status] || currentTask(agentId).status})</span></p>` : ''}
    ${agent.balloon ? `<p class="balloon-quote">“${esc(agent.balloon)}”</p>` : ''}
    ${configPendingNotice()}
    <h3>Tarefas de ${esc(agent.name.split(' ')[0])} (${mine.filter((t) => t.status !== 'concluida').length} abertas)</h3>
    ${mine.length ? mine.map((t) => taskCardHtml(t, { showAgent: false })).join('')
      : '<p class="muted">Nenhuma tarefa registrada para este agente ainda.</p>'}
    <h3>Nova tarefa para ${esc(agent.name.split(' ')[0])}</h3>
    <form id="new-task-form">
      <label for="task-title">Título</label>
      <input id="task-title" type="text" required maxlength="200" placeholder="O que precisa ser feito?">
      <label for="task-desc">Descrição</label>
      <textarea id="task-desc" rows="3" maxlength="4000" placeholder="Detalhes, contexto, prazo…"></textarea>
      <label for="task-department">Departamento da tarefa (qualquer um: autorização geral)</label>
      <select id="task-department">
        ${DEPARTMENTS.map((d) => `<option value="${esc(d)}" ${d === agent.department ? 'selected' : ''}>${esc(d)}</option>`).join('')}
      </select>
      <label for="task-priority">Prioridade</label>
      <select id="task-priority">
        <option value="baixa">Baixa</option>
        <option value="media" selected>Média</option>
        <option value="alta">Alta</option>
        <option value="urgente">Urgente</option>
      </select>
      <div id="task-form-feedback"></div>
      <button type="submit" class="btn btn-primary btn-block">Delegar tarefa</button>
    </form>
    ${agent.id !== 'ella' ? `
      <div class="row-actions">
        <button id="edit-agent" class="btn btn-small" type="button">Editar agente</button>
        <button id="delete-agent" class="btn btn-small btn-danger" type="button">Excluir agente</button>
      </div>` : '<p class="muted" style="margin-top:16px">A Ella é a diretora do escritório: coordena os agentes, preside as reuniões e traz as aprovações para você.</p>'}
  `);
  if (keepScroll) { /* mantém posição aproximada */ }
  const preview = $('#agent-preview');
  if (preview) drawPerson(preview.getContext('2d'), 32, 38, agent.appearance, { scale: 1.15 });

  bindTaskButtons($('#panel-body'));

  $('#new-task-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const feedback = $('#task-form-feedback');
    const submit = e.target.querySelector('button[type="submit"]');
    submit.disabled = true;
    const res = await api('/api/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: $('#task-title').value.trim(),
        description: $('#task-desc').value.trim(),
        priority: $('#task-priority').value,
        agentId: agent.id,
        agentName: agent.name,
        department: $('#task-department') ? $('#task-department').value : agent.department,
      }),
    });
    if (res.status === 201) {
      toast(`Tarefa delegada para ${agent.name.split(' ')[0]} e registrada na Issue #${res.data.task.id}.`);
      await refreshTasks();
      openAgentPanel(agentId);
    } else if (res.data.error === 'config_pending') {
      feedback.innerHTML = `<div class="notice error"><strong>A tarefa NÃO foi salva.</strong> ${esc(res.data.message || 'Armazenamento do servidor não configurado.')}</div>`;
      submit.disabled = false;
    } else {
      feedback.innerHTML = `<div class="notice error">${esc(res.data.message || 'Não consegui criar a tarefa. Tente de novo.')}</div>`;
      submit.disabled = false;
    }
  });

  const editBtn = $('#edit-agent');
  if (editBtn) editBtn.addEventListener('click', () => openAgentForm(agent));
  const deleteBtn = $('#delete-agent');
  if (deleteBtn) deleteBtn.addEventListener('click', () => deleteAgent(agent));
}

function openTasksPanel() {
  currentPanel = { kind: 'tasks' };
  const open = state.tasks.filter((t) => t.status !== 'concluida');
  const done = state.tasks.filter((t) => t.status === 'concluida');
  openPanel('Tarefas do escritório', `
    ${configPendingNotice()}
    <p class="muted">As tarefas são Issues do GitHub: é essa fila que a Ella lê e executa. O status aqui vem direto das Issues.</p>
    <div class="notice"><strong>Autorização geral (14/12/2026):</strong> todos os agentes podem fazer qualquer tipo de tarefa, não só as do departamento deles — a Ella coordena e executa em nome do agente. Continuam precisando do ok do Kaique: senha/código de verificação, gasto, publicação ou mensagem externa fora das autorizações combinadas e compromissos.</div>
    <div class="row-actions" style="margin:0 0 14px">
      <button id="refresh-tasks" class="btn btn-small" type="button">Atualizar agora</button>
    </div>
    <h3>Abertas (${open.length})</h3>
    ${open.length ? open.map((t) => taskCardHtml(t)).join('') : '<p class="muted">Nenhuma tarefa aberta. Fale com um agente no mapa para delegar a primeira.</p>'}
    <h3>Concluídas recentes (${done.length})</h3>
    ${done.length ? done.slice(0, 15).map((t) => taskCardHtml(t)).join('') : '<p class="muted">Nada concluído ainda.</p>'}
  `);
  bindTaskButtons($('#panel-body'));
  $('#refresh-tasks').addEventListener('click', async (e) => {
    e.target.disabled = true;
    await refreshTasks();
    openTasksPanel();
  });
}

function openApprovalsPanel() {
  currentPanel = { kind: 'approvals' };
  const waiting = state.tasks.filter((t) => t.status === 'aguardando_aprovacao');
  openPanel('Aprovações', `
    ${configPendingNotice()}
    <p class="muted">Trabalhos que os agentes terminaram e estão esperando o seu ok, Kaique. Aprovar conclui a tarefa; devolver manda de volta para andamento.</p>
    ${waiting.length ? waiting.map((t) => taskCardHtml(t)).join('')
      : '<p class="muted">Nada aguardando aprovação agora.</p>'}
  `);
  bindTaskButtons($('#panel-body'));
}

function openParticipantsPanel() {
  currentPanel = { kind: 'participants' };
  const groups = DEPARTMENTS.map((dept) => {
    const members = state.agents.filter((a) => a.department === dept);
    if (!members.length) return '';
    return `<div class="participant-group"><h3>${esc(dept)}</h3>${
      members.map((a) => {
        const status = agentStatus(a.id);
        return `<button class="participant" type="button" data-go-agent="${esc(a.id)}">
          ${(window.CHAR_AVATARS || {})[a.id] ? `<img class="participant-avatar" src="${window.CHAR_AVATARS[a.id]}" alt="" loading="lazy">` : ''}
          <span class="status-dot ${status}"></span>
          <span class="who"><strong>${esc(a.name)}</strong><span>${currentTask(a.id) ? `▶ Fazendo agora: ${esc(currentTask(a.id).title)}` : esc(a.role)}</span></span>
          <span class="muted" style="font-size:12px">${STATUS_INFO[status].label}</span>
        </button>`;
      }).join('')
    }</div>`;
  }).join('');
  openPanel(`Participantes (${state.agents.length})`, `
    <p class="muted">Toque em alguém para andar até a mesa dele. O status vem das tarefas reais registradas.</p>
    ${groups}
  `);
  $('#panel-body').querySelectorAll('[data-go-agent]').forEach((btn) => {
    btn.addEventListener('click', () => {
      closePanel();
      goToAgent(btn.dataset.goAgent);
    });
  });
}

/* ================= Cadastrar / editar / excluir agente ================= */

function openAgentForm(existing = null) {
  currentPanel = { kind: 'agent-form' };
  const a = existing || {
    name: '', department: 'Atendimento e Vendas', role: '', balloon: '',
    appearance: { shirt: '#2f6fb2', hair: '#1c1c1c', skin: '#f2c9a4', hairStyle: 'curto' },
  };
  openPanel(existing ? `Editar ${existing.name}` : 'Cadastrar agente', `
    ${configPendingNotice()}
    <form id="agent-form">
      <label for="agent-name">Nome</label>
      <input id="agent-name" type="text" required maxlength="60" value="${esc(a.name)}" placeholder="Ex.: Marina">
      <label for="agent-dept">Departamento</label>
      <select id="agent-dept">
        ${DEPARTMENTS.filter((d) => d !== 'Diretoria').map((d) =>
          `<option value="${esc(d)}" ${d === a.department ? 'selected' : ''}>${esc(d)}</option>`).join('')}
      </select>
      <label for="agent-role">Função</label>
      <textarea id="agent-role" rows="2" required maxlength="300" placeholder="O que esse agente faz, em uma frase curta.">${esc(a.role)}</textarea>
      <label for="agent-balloon">Frase do balão</label>
      <input id="agent-balloon" type="text" maxlength="80" value="${esc(a.balloon)}" placeholder="Ex.: Já estou cuidando disso.">
      <div class="appearance-grid">
        <div><label for="agent-shirt">Cor da camisa</label><input id="agent-shirt" type="color" value="${esc(a.appearance.shirt)}"></div>
        <div><label for="agent-hair">Cor do cabelo</label><input id="agent-hair" type="color" value="${esc(a.appearance.hair)}"></div>
        <div><label for="agent-skin">Tom de pele</label><input id="agent-skin" type="color" value="${esc(a.appearance.skin)}"></div>
        <div><label for="agent-hairstyle">Cabelo</label>
          <select id="agent-hairstyle">
            <option value="curto" ${a.appearance.hairStyle === 'curto' ? 'selected' : ''}>Curto</option>
            <option value="longo" ${a.appearance.hairStyle === 'longo' ? 'selected' : ''}>Longo</option>
            <option value="cacheado" ${a.appearance.hairStyle === 'cacheado' ? 'selected' : ''}>Cacheado</option>
          </select>
        </div>
      </div>
      <div class="preview-row">
        <canvas id="agent-form-preview" width="72" height="72"></canvas>
        <p class="muted">Prévia do agente no mapa. Ele ganha uma mesa no departamento escolhido.</p>
      </div>
      <div id="agent-form-feedback"></div>
      <button type="submit" class="btn btn-primary btn-block">${existing ? 'Salvar alterações' : 'Cadastrar agente'}</button>
    </form>
  `);

  const drawPreview = () => {
    const c = $('#agent-form-preview').getContext('2d');
    c.clearRect(0, 0, 72, 72);
    drawPerson(c, 36, 42, readAppearance(), { scale: 1.25 });
  };
  const readAppearance = () => ({
    shirt: $('#agent-shirt').value,
    hair: $('#agent-hair').value,
    skin: $('#agent-skin').value,
    hairStyle: $('#agent-hairstyle').value,
  });
  ['agent-shirt', 'agent-hair', 'agent-skin', 'agent-hairstyle'].forEach((id) => {
    document.getElementById(id).addEventListener('input', drawPreview);
  });
  drawPreview();

  $('#agent-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const feedback = $('#agent-form-feedback');
    const submit = e.target.querySelector('button[type="submit"]');
    const name = $('#agent-name').value.trim();
    const slug = name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const agent = {
      id: existing ? existing.id : slug,
      name,
      department: $('#agent-dept').value,
      role: $('#agent-role').value.trim(),
      balloon: $('#agent-balloon').value.trim() || 'Oi!',
      appearance: readAppearance(),
    };
    if (!existing && state.agents.some((x) => x.id === agent.id)) {
      feedback.innerHTML = '<div class="notice error">Já existe um agente com esse nome. Escolha outro nome.</div>';
      return;
    }
    submit.disabled = true;
    const res = await api('/api/agents', {
      method: existing ? 'PUT' : 'POST',
      body: JSON.stringify(agent),
    });
    if (res.ok) {
      // Salvo no servidor: limpa qualquer cópia local desse agente.
      writeLocal(LS.localAgents, readLocal(LS.localAgents, []).filter((x) => x.id !== agent.id));
      writeLocal(LS.localDeleted, readLocal(LS.localDeleted, []).filter((x) => x !== agent.id));
      await loadOfficeData();
      toast(`${agent.name} ${existing ? 'atualizado' : 'cadastrado'} e salvo no servidor.`);
      openAgentPanel(agent.id);
    } else if (res.data.error === 'config_pending') {
      const local = readLocal(LS.localAgents, []).filter((x) => x.id !== agent.id);
      local.push(agent);
      writeLocal(LS.localAgents, local);
      writeLocal(LS.localDeleted, readLocal(LS.localDeleted, []).filter((x) => x !== agent.id));
      await loadOfficeData();
      feedback.innerHTML = `<div class="notice warn"><strong>Guardado só neste navegador.</strong> Sem o armazenamento do servidor configurado, ${esc(agent.name)} não foi salvo no servidor — ele aparece aqui neste aparelho, mas não em outros.</div>`;
      toast(`${agent.name} ficou só neste navegador (configuração pendente).`, 'warn');
      submit.disabled = false;
    } else {
      feedback.innerHTML = `<div class="notice error">${esc(res.data.message || 'Não consegui salvar o agente.')}</div>`;
      submit.disabled = false;
    }
  });
}

async function deleteAgent(agent) {
  if (agent.id === 'ella') return;
  if (!window.confirm(`Excluir ${agent.name} do escritório?`)) return;
  const res = await api(`/api/agents?id=${encodeURIComponent(agent.id)}`, { method: 'DELETE' });
  if (res.ok) {
    writeLocal(LS.localAgents, readLocal(LS.localAgents, []).filter((x) => x.id !== agent.id));
    await loadOfficeData();
    toast(`${agent.name} foi excluído do servidor.`);
    closePanel();
  } else if (res.data.error === 'config_pending' || agent.localOnly) {
    writeLocal(LS.localAgents, readLocal(LS.localAgents, []).filter((x) => x.id !== agent.id));
    const deleted = readLocal(LS.localDeleted, []);
    if (!deleted.includes(agent.id)) deleted.push(agent.id);
    writeLocal(LS.localDeleted, deleted);
    await loadOfficeData();
    toast(`${agent.name} foi removido só neste navegador — a exclusão não foi salva no servidor.`, 'warn');
    closePanel();
  } else {
    toast(res.data.message || 'Não consegui excluir o agente.', 'error');
  }
}

/* ================= Reuniões ================= */

function saveMeetingsLocal() {
  writeLocal(LS.meetings, state.meetings);
}

async function syncMeeting(meeting, { quiet = false } = {}) {
  const res = await api('/api/meetings', { method: 'POST', body: JSON.stringify(meeting) });
  if (!res.ok && !quiet) {
    if (res.data.error === 'config_pending') {
      toast('Reunião guardada só neste navegador: não sincronizou com o servidor.', 'warn');
    } else {
      toast('Não consegui sincronizar a reunião com o servidor; ela ficou guardada neste navegador.', 'warn');
    }
  }
  return res.ok;
}

function participantsChecklistHtml(selected = new Set()) {
  return DEPARTMENTS.map((dept) => {
    const members = state.agents.filter((a) => a.department === dept && a.id !== 'ella');
    if (!members.length) return '';
    return `<div class="dept">${esc(dept)}</div>` + members.map((a) => `
      <label><input type="checkbox" name="participant" value="${esc(a.id)}" ${selected.has(a.id) ? 'checked' : ''}>
      ${esc(a.name)} <span class="muted">— ${esc(a.role)}</span></label>`).join('');
  }).join('');
}

function openMeetingsPanel() {
  currentPanel = { kind: 'meetings' };
  const active = state.meetings.find((m) => m.id === state.activeMeetingId);
  const history = state.meetings.filter((m) => m.id !== state.activeMeetingId);
  openPanel('Reuniões', `
    ${configPendingNotice()}
    ${active ? activeMeetingHtml(active) : `
      <h3>Nova reunião na Diretoria</h3>
      <p class="muted">A Ella preside, na cabeceira da mesa. Quem você marcar caminha até a Diretoria e senta ao redor da mesa.</p>
      <form id="meeting-form">
        <label for="meeting-title">Título</label>
        <input id="meeting-title" type="text" required maxlength="200" placeholder="Ex.: Planejamento da semana">
        <label for="meeting-agenda">Pauta</label>
        <textarea id="meeting-agenda" rows="3" maxlength="4000" placeholder="O que vai ser discutido?"></textarea>
        <label>Participantes (a Ella entra automaticamente)</label>
        <div class="check-list">${participantsChecklistHtml()}</div>
        <div class="row-actions">
          <button type="submit" class="btn btn-primary" data-start="1">Criar e iniciar</button>
          <button type="submit" class="btn" data-start="0">Só criar</button>
        </div>
      </form>`}
    <h3>Histórico (${history.length})</h3>
    ${history.length ? history.map((m) => `
      <article class="task-card">
        <strong>${esc(m.title)}</strong>
        <div class="meta">
          <span class="tag ${m.status === 'concluida' ? 'ok' : ''}">${m.status === 'concluida' ? 'Concluída' : 'Agendada'}</span>
          <span>${new Date(m.createdAt).toLocaleString('pt-BR')}</span>
          <span>${(m.participants || []).length} participantes</span>
        </div>
        ${m.agenda ? `<p class="muted">${esc(m.agenda)}</p>` : ''}
        ${(m.decisions || []).length ? `<p><strong>Decisões:</strong></p><ul>${m.decisions.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}
        ${m.status === 'agendada' ? `<div class="actions"><button class="btn btn-primary btn-small" data-start-meeting="${esc(m.id)}">Iniciar agora</button></div>` : ''}
      </article>`).join('')
      : '<p class="muted">Nenhuma reunião registrada ainda. Crie a primeira acima — nada aqui é inventado.</p>'}
  `);

  const form = $('#meeting-form');
  if (form) {
    let startNow = true;
    form.querySelectorAll('button[type="submit"]').forEach((btn) => {
      btn.addEventListener('click', () => { startNow = btn.dataset.start === '1'; });
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const participants = [...form.querySelectorAll('input[name="participant"]:checked')]
        .map((input) => input.value);
      const meeting = {
        id: `reuniao-${Date.now()}`,
        title: $('#meeting-title').value.trim(),
        agenda: $('#meeting-agenda').value.trim(),
        participants: ['ella', ...participants],
        decisions: [],
        status: 'agendada',
        createdAt: new Date().toISOString(),
        startedAt: null,
        endedAt: null,
      };
      state.meetings.unshift(meeting);
      saveMeetingsLocal();
      await syncMeeting(meeting);
      if (startNow) startMeeting(meeting.id);
      else { toast('Reunião criada. Inicie quando quiser pelo histórico.'); openMeetingsPanel(); }
    });
  }
  $('#panel-body').querySelectorAll('[data-start-meeting]').forEach((btn) => {
    btn.addEventListener('click', () => startMeeting(btn.dataset.startMeeting));
  });
  bindActiveMeeting(active);
}

function activeMeetingHtml(meeting) {
  const names = (meeting.participants || [])
    .map((id) => state.agents.find((a) => a.id === id))
    .filter(Boolean);
  return `
    <h3>Reunião em andamento: ${esc(meeting.title)}</h3>
    ${meeting.agenda ? `<p><strong>Pauta:</strong> ${esc(meeting.agenda)}</p>` : ''}
    <p class="muted">Na mesa: ${names.map((a) => esc(a.name)).join(', ')}. Vá até a Diretoria para acompanhar de perto.</p>
    <div class="row-actions" style="margin-top:0">
      <button id="goto-meeting" class="btn btn-small" type="button">Ir até a Diretoria</button>
    </div>
    <h3>Decisões registradas</h3>
    ${(meeting.decisions || []).length ? meeting.decisions.map((d, i) => `
      <article class="task-card">
        <strong>${esc(d)}</strong>
        <div class="actions">
          <select data-decision-agent="${i}" aria-label="Responsável pela tarefa">
            ${names.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('')}
          </select>
          <button class="btn btn-small" type="button" data-decision-task="${i}">Virar tarefa</button>
        </div>
      </article>`).join('')
      : '<p class="muted">Nenhuma decisão registrada ainda.</p>'}
    <form id="decision-form">
      <label for="decision-text">Nova decisão</label>
      <input id="decision-text" type="text" required maxlength="500" placeholder="O que ficou decidido?">
      <button type="submit" class="btn btn-block">Registrar decisão</button>
    </form>
    <button id="end-meeting" class="btn btn-primary btn-block" type="button">Concluir reunião (todos voltam às mesas)</button>
  `;
}

function bindActiveMeeting(meeting) {
  if (!meeting) return;
  const gotoBtn = $('#goto-meeting');
  if (gotoBtn) gotoBtn.addEventListener('click', () => { closePanel(); goToAgent('ella', false); });
  const form = $('#decision-form');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = $('#decision-text').value.trim();
      if (!text) return;
      meeting.decisions = [...(meeting.decisions || []), text];
      saveMeetingsLocal();
      await syncMeeting(meeting, { quiet: true });
      openMeetingsPanel();
    });
  }
  $('#panel-body').querySelectorAll('[data-decision-task]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const i = Number(btn.dataset.decisionTask);
      const select = document.querySelector(`[data-decision-agent="${i}"]`);
      const agent = state.agents.find((a) => a.id === (select ? select.value : 'ella'));
      btn.disabled = true;
      const res = await api('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: meeting.decisions[i],
          description: `Decisão da reunião "${meeting.title}"${meeting.agenda ? ` — pauta: ${meeting.agenda}` : ''}`,
          priority: 'media',
          agentId: agent.id,
          agentName: agent.name,
          department: agent.department,
        }),
      });
      if (res.status === 201) {
        toast(`Decisão virou tarefa para ${agent.name.split(' ')[0]} (Issue #${res.data.task.id}).`);
        await refreshTasks();
      } else if (res.data.error === 'config_pending') {
        toast('A tarefa NÃO foi salva: armazenamento do servidor não configurado.', 'error');
      } else {
        toast(res.data.message || 'Não consegui criar a tarefa.', 'error');
      }
      btn.disabled = false;
    });
  });
  const endBtn = $('#end-meeting');
  if (endBtn) endBtn.addEventListener('click', () => endMeeting(meeting.id));
}

function startMeeting(meetingId) {
  const meeting = state.meetings.find((m) => m.id === meetingId);
  if (!meeting) return;
  meeting.status = 'em_andamento';
  meeting.startedAt = new Date().toISOString();
  if (!meeting.participants.includes('ella')) meeting.participants.unshift('ella');
  state.activeMeetingId = meeting.id;
  saveMeetingsLocal();
  syncMeeting(meeting, { quiet: true });

  const seats = meetingSeats();
  const ordered = ['ella', ...meeting.participants.filter((id) => id !== 'ella')];
  ordered.forEach((agentId, i) => {
    const agent = state.agents.find((a) => a.id === agentId);
    const seat = seats[i];
    if (!agent || !seat) return;
    agent.path = findPath(agent.x, agent.y, seat.x, seat.y);
    agent.seatDir = i === 0 ? 'right' : (seat.y < (roomByDept.Diretoria.y + 6) * TILE ? 'down' : 'up');
  });
  $('#kaique-status').value = 'em_reuniao';
  writeLocal(LS.status, 'em_reuniao');
  toast(`Reunião "${meeting.title}" começou: todo mundo a caminho da Diretoria.`);
  openMeetingsPanel();
}

function endMeeting(meetingId) {
  const meeting = state.meetings.find((m) => m.id === meetingId);
  if (!meeting) return;
  meeting.status = 'concluida';
  meeting.endedAt = new Date().toISOString();
  state.activeMeetingId = null;
  saveMeetingsLocal();
  syncMeeting(meeting);
  for (const agentId of meeting.participants || []) {
    const agent = state.agents.find((a) => a.id === agentId);
    if (!agent) continue;
    agent.path = findPath(agent.x, agent.y, agent.homeX, agent.homeY);
    agent.seatDir = 'down';
  }
  $('#kaique-status').value = 'disponivel';
  writeLocal(LS.status, 'disponivel');
  toast('Reunião concluída. Todo mundo voltando às mesas.');
  openMeetingsPanel();
}

/* ================= Busca e HUD ================= */

function bindHud() {
  $('#panel-close').addEventListener('click', closePanel);
  $('#btn-tasks').addEventListener('click', openTasksPanel);
  $('#btn-approvals').addEventListener('click', openApprovalsPanel);
  $('#btn-meetings').addEventListener('click', openMeetingsPanel);
  $('#btn-new-agent').addEventListener('click', () => openAgentForm());
  $('#btn-participants').addEventListener('click', openParticipantsPanel);
  $('#btn-chat').addEventListener('click', () => openChatPanel());
  $('#btn-rooms').addEventListener('click', openRoomsPanel);
  $('#btn-invites').addEventListener('click', openInvitesPanel);
  $('#btn-objects').addEventListener('click', () => openObjectsPanel());
  const voiceBtn = $('#btn-voice');
  if (voiceBtn) voiceBtn.addEventListener('click', toggleVoice);
  $('#ella-hud').addEventListener('click', () => openAgentPanel('ella'));

  const statusSelect = $('#kaique-status');
  statusSelect.value = readLocal(LS.status, 'disponivel');
  if (!['disponivel', 'focado', 'em_reuniao'].includes(statusSelect.value)) {
    statusSelect.value = 'disponivel';
  }
  statusSelect.addEventListener('change', () => writeLocal(LS.status, statusSelect.value));

  const search = $('#agent-search');
  const results = $('#search-results');
  search.addEventListener('input', () => {
    const q = search.value.trim().toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (!q) { results.hidden = true; return; }
    const roomMatches = ROOMS.filter((r) => r.name.toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q));
    const matches = state.agents.filter((a) => {
      const hay = `${a.name} ${a.department} ${a.role}`.toLowerCase()
        .normalize('NFD').replace(/[̀-ͯ]/g, '');
      return hay.includes(q);
    }).slice(0, 8);
    results.innerHTML = (matches.length || roomMatches.length)
      ? roomMatches.map((r) => `<button type="button" data-search-room="${esc(r.id)}">
          <span>${esc(r.name)}</span><small>Sala · teleportar</small></button>`).join('')
        + matches.map((a) => `<button type="button" data-search-agent="${esc(a.id)}">
          <span>${esc(a.name)}</span><small>${esc(a.department)}</small></button>`).join('')
      : '<button type="button" disabled><span>Nada encontrado</span></button>';
    results.hidden = false;
    results.querySelectorAll('[data-search-room]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const room = ROOMS.find((r) => r.id === btn.dataset.searchRoom);
        if (!room) return;
        kaique.x = room.id === 'big-boss' ? 23 * TILE : (room.x + Math.floor(room.w / 2)) * TILE;
        kaique.y = room.id === 'big-boss' ? 11 * TILE : (room.y + room.h - 2) * TILE + 14;
        kaique.path = [];
        introFrame = false;
        cameraManual = false;
        camera.x = kaique.x; camera.y = kaique.y;
        results.hidden = true;
        search.value = '';
        search.blur();
        heartbeat();
      });
    });
    results.querySelectorAll('[data-search-agent]').forEach((btn) => {
      btn.addEventListener('click', () => {
        results.hidden = true;
        search.value = '';
        search.blur();
        goToAgent(btn.dataset.searchAgent);
      });
    });
  });
  search.addEventListener('blur', () => setTimeout(() => { results.hidden = true; }, 180));

  $('#btn-logout').addEventListener('click', async () => {
    await api('/api/auth', { method: 'POST', body: JSON.stringify({ action: 'logout' }) });
    window.location.reload();
  });
}



/* ================= Objetos interativos ================= */

async function loadBoards() {
  const res = await api('/api/boards');
  return res.ok ? res.data.boards : null;
}

async function saveBoards(patch) {
  const res = await api('/api/boards', { method: 'POST', body: JSON.stringify(patch) });
  if (!res.ok) toast(res.data.message || 'Não consegui salvar.', 'warn');
  else if (res.data.configPending) toast('Salvo só na memória do servidor: pode cair num redeploy.', 'warn');
  else toast('Salvo.');
  return res;
}

async function openObjectsPanel(section = 'quadro') {
  currentPanel = { kind: 'objects', section };
  const boards = await loadBoards();
  if (!boards) return toast('Não consegui carregar os objetos.', 'warn');
  const owner = !isGuest();
  const tabs = [['quadro', 'Quadro branco'], ['mural', 'Mural'], ['agenda', 'Agenda do dia'], ['posts', 'TV de posts'], ['atalhos', 'Atalhos']];
  let body = `<div class="chat-tabs">${tabs.map(([id, label]) =>
    `<button class="btn btn-small ${id === section ? 'btn-primary' : ''}" data-object-tab="${id}" type="button">${label}</button>`).join('')}</div>`;

  if (section === 'quadro') {
    body += boards.whiteboard.private
      ? '<p class="muted">O quadro está ligado a uma reunião em andamento e é privado para os participantes.</p>'
      : `<p class="muted">Quadro da sala de reunião${boards.whiteboard.meetingId ? ' (ligado à reunião ativa)' : ''}. ${owner ? 'Desenhe, escreva e salve.' : 'Você pode ver o que foi registrado.'}</p>
        <canvas id="whiteboard" class="whiteboard" width="520" height="300"></canvas>
        ${owner ? `<label for="wb-text">Anotação do quadro</label>
          <textarea id="wb-text" rows="3" maxlength="4000">${esc(boards.whiteboard.text)}</textarea>
          <div class="actions">
            <button class="btn" id="wb-clear" type="button">Apagar desenho</button>
            <button class="btn btn-primary" id="wb-save" type="button">Salvar quadro</button>
          </div>` : `<p>${esc(boards.whiteboard.text) || '<span class="muted">Sem anotação.</span>'}</p>`}`;
  } else if (section === 'mural') {
    body += owner
      ? `<label for="notices-text">Avisos do escritório</label>
         <textarea id="notices-text" rows="7" maxlength="4000" placeholder="Escreva os avisos que todo mundo deve ver…">${esc(boards.notices)}</textarea>
         <button class="btn btn-primary btn-block" id="notices-save" type="button">Salvar mural</button>`
      : `<p>${esc(boards.notices) || '<span class="muted">Nenhum aviso no mural.</span>'}</p>`;
  } else if (section === 'agenda') {
    const today = new Date().toDateString();
    const todaysMeetings = state.meetings.filter((m) =>
      new Date(m.createdAt).toDateString() === today || m.status === 'em_andamento' || m.status === 'agendada');
    const openTasks = state.tasks.filter((t) => t.status !== 'concluida');
    body += `<h3>Reuniões de hoje / agendadas</h3>
      ${todaysMeetings.length ? todaysMeetings.map((m) => `<div class="chat-msg"><small>${esc(m.status)}</small>${esc(m.title)}</div>`).join('')
        : '<p class="muted">Nenhuma reunião registrada para hoje.</p>'}
      <h3>Tarefas abertas (${openTasks.length})</h3>
      ${isGuest() ? '<p class="muted">Tarefas são só do Kaique.</p>'
        : openTasks.length ? openTasks.slice(0, 20).map((t) => `<div class="chat-msg"><small>${esc(t.agentName)} · ${esc(t.status)}</small>${esc(t.title)}</div>`).join('')
        : '<p class="muted">Nenhuma tarefa aberta registrada.</p>'}
      <p class="muted">A agenda vem só de reuniões e tarefas reais registradas — nada inventado.</p>`;
  } else if (section === 'posts') {
    body += `${boards.posts.length ? boards.posts.map((post) => `<div class="chat-msg post-row">
        <span><small>${esc(post.when)} · ${esc(post.channel)} · ${esc(post.status)}</small>${esc(post.title)}</span>
        ${owner ? `<button class="btn btn-small btn-danger" data-del-post="${esc(post.id)}" type="button">Remover</button>` : ''}
      </div>`).join('') : '<p class="muted">Nenhum post programado registrado no painel.</p>'}
      ${owner ? `<form id="post-form">
        <label for="post-title">Post</label><input id="post-title" maxlength="160" required placeholder="Tema do post">
        <label for="post-when">Quando</label><input id="post-when" maxlength="60" placeholder="Ex.: amanhã 18h30">
        <label for="post-channel">Canal</label><input id="post-channel" maxlength="40" placeholder="Instagram, LinkedIn…">
        <button class="btn btn-primary btn-block" type="submit">Adicionar ao painel</button>
      </form>` : ''}`;
  } else {
    const links = boards.links || {};
    body += `<div class="shortcut-grid">
      ${links.instagram ? `<a class="btn" href="${esc(links.instagram)}" target="_blank" rel="noopener">Instagram</a>` : ''}
      ${links.whatsapp ? `<a class="btn" href="${esc(links.whatsapp)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
      ${links.catalog ? `<a class="btn" href="${esc(links.catalog)}" target="_blank" rel="noopener">Catálogo</a>` : ''}
      </div>
      ${owner ? `<form id="links-form">
        <label for="link-instagram">Instagram</label><input id="link-instagram" value="${esc(links.instagram || '')}">
        <label for="link-whatsapp">WhatsApp</label><input id="link-whatsapp" value="${esc(links.whatsapp || '')}">
        <label for="link-catalog">Catálogo</label><input id="link-catalog" value="${esc(links.catalog || '')}" placeholder="https://…">
        <button class="btn btn-primary btn-block" type="submit">Salvar atalhos</button>
      </form>` : ''}`;
  }

  openPanel('Objetos do escritório', body);
  $('#panel-body').querySelectorAll('[data-object-tab]').forEach((btn) => {
    btn.addEventListener('click', () => openObjectsPanel(btn.dataset.objectTab));
  });

  const wb = $('#whiteboard');
  if (wb) {
    const wctx = wb.getContext('2d');
    let strokes = structuredClone(boards.whiteboard.strokes || []);
    const redraw = () => {
      wctx.fillStyle = '#fff'; wctx.fillRect(0, 0, wb.width, wb.height);
      wctx.lineWidth = 3; wctx.lineCap = 'round';
      for (const stroke of strokes) {
        wctx.strokeStyle = stroke.color; wctx.beginPath();
        stroke.points.forEach(([x, y], i) => {
          const px = x * wb.width; const py = y * wb.height;
          if (i === 0) wctx.moveTo(px, py); else wctx.lineTo(px, py);
        });
        wctx.stroke();
      }
    };
    redraw();
    if (owner) {
      let drawing = null;
      const point = (e) => {
        const rect = wb.getBoundingClientRect();
        return [(e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height];
      };
      wb.addEventListener('pointerdown', (e) => { drawing = { color: '#16233c', points: [point(e)] }; strokes.push(drawing); wb.setPointerCapture(e.pointerId); });
      wb.addEventListener('pointermove', (e) => { if (drawing) { drawing.points.push(point(e)); redraw(); } });
      wb.addEventListener('pointerup', () => { drawing = null; });
      $('#wb-clear').addEventListener('click', () => { strokes = []; redraw(); });
      $('#wb-save').addEventListener('click', async () => {
        await saveBoards({ whiteboard: {
          text: $('#wb-text').value, strokes,
          meetingId: state.activeMeetingId || null,
        } });
      });
    }
  }
  const noticesSave = $('#notices-save');
  if (noticesSave) noticesSave.addEventListener('click', () => saveBoards({ notices: $('#notices-text').value }));
  const postForm = $('#post-form');
  if (postForm) postForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const posts = [...boards.posts, {
      id: `post-${Date.now()}`, title: $('#post-title').value,
      when: $('#post-when').value, channel: $('#post-channel').value, status: 'programado',
    }];
    await saveBoards({ posts });
    openObjectsPanel('posts');
  });
  $('#panel-body').querySelectorAll('[data-del-post]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await saveBoards({ posts: boards.posts.filter((p) => p.id !== btn.dataset.delPost) });
      openObjectsPanel('posts');
    });
  });
  const linksForm = $('#links-form');
  if (linksForm) linksForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    await saveBoards({ links: {
      instagram: $('#link-instagram').value,
      whatsapp: $('#link-whatsapp').value,
      catalog: $('#link-catalog').value,
    } });
    openObjectsPanel('atalhos');
  });
}

/* ================= Presença, chat, emotes e convites ================= */

const isGuest = () => state.role === 'guest';

async function heartbeat(extra = {}) {
  const res = await api('/api/presence', {
    method: 'POST',
    body: JSON.stringify({
      x: kaique.x, y: kaique.y, dir: kaique.dir, moving: kaique.moving,
      status: $('#kaique-status').value, appearance: kaique.appearance,
      room: currentRoom() ? currentRoom().name : 'Corredor', ...extra,
    }),
  });
  if (res.ok) { state.people = res.data.people || []; state.myId = res.data.me || state.myId; }
  return res;
}

async function pollChat() {
  const res = await api(`/api/chat?since=${state.chatSince}`);
  if (!res.ok) return;
  const fresh = res.data.messages || [];
  if (fresh.length) {
    state.chatMessages = [...state.chatMessages, ...fresh].slice(-200);
    state.chatSince = Math.max(state.chatSince, ...fresh.map((m) => m.at));
    const mine = fresh.filter((m) => m.fromId !== state.myId);
    if (mine.length && (!currentPanel || currentPanel.kind !== 'chat')) {
      state.chatUnread += mine.length;
      const badge = $('#chat-count');
      badge.textContent = state.chatUnread;
      badge.hidden = false;
      toast(`${mine[mine.length - 1].fromName}: ${mine[mine.length - 1].text.slice(0, 80)}`);
    }
    if (currentPanel && currentPanel.kind === 'chat') openChatPanel(currentPanel.channel, currentPanel.toId);
  }
}

function startSocial() {
  heartbeat();
  pollChat();
  setInterval(() => heartbeat(), 2500);
  setInterval(pollChat, 3000);
  window.addEventListener('beforeunload', () => {
    navigator.sendBeacon && fetch('/api/presence', {
      method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'leave' }),
    }).catch(() => {});
  });
  document.querySelectorAll('[data-emote]').forEach((btn) => {
    btn.addEventListener('click', () => heartbeat({ emote: btn.dataset.emote }));
  });
}

function openChatPanel(channel = 'geral', toId = '') {
  currentPanel = { kind: 'chat', channel, toId };
  state.chatUnread = 0;
  $('#chat-count').hidden = true;
  const people = state.people.filter((p) => p.id !== state.myId);
  const msgs = state.chatMessages.filter((m) => (
    channel === 'privado'
      ? (m.channel === 'privado' && (m.fromId === toId || (m.recipientIds || []).includes(toId)))
      : m.channel === channel
  ));
  openPanel('Chat do escritório', `
    <div class="chat-tabs">
      ${['geral', 'perto', 'privado'].map((c) => `<button class="btn btn-small ${c === channel ? 'btn-primary' : ''}" data-chat-tab="${c}" type="button">${{ geral: 'Geral', perto: 'Quem está perto', privado: 'Privado' }[c]}</button>`).join('')}
    </div>
    ${channel === 'privado' ? `<label for="chat-to">Para quem</label>
      <select id="chat-to">${people.length
        ? people.map((p) => `<option value="${esc(p.id)}" ${p.id === toId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')
        : '<option value="">Ninguém mais está no escritório agora</option>'}</select>` : ''}
    <div class="chat-list">
      ${msgs.length ? msgs.map((m) => `<div class="chat-msg ${m.fromId === state.myId ? 'mine' : ''}">
        <small>${esc(m.fromName)} · ${new Date(m.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</small>
        ${esc(m.text)}</div>`).join('')
        : '<p class="muted">Nenhuma mensagem aqui ainda. Manda a primeira.</p>'}
    </div>
    <form id="chat-form">
      <label for="chat-text">Mensagem</label>
      <input id="chat-text" type="text" maxlength="1000" required placeholder="Escreva para ${channel === 'geral' ? 'todo mundo' : channel === 'perto' ? 'quem está perto de você' : 'a pessoa escolhida'}">
      <button class="btn btn-primary btn-block" type="submit">Enviar</button>
    </form>
    <p class="muted">Chat é entre pessoas presentes. Para delegar trabalho, fale com um agente: a instrução vira tarefa real na fila da Ella.</p>
  `);
  $('#panel-body').querySelectorAll('[data-chat-tab]').forEach((btn) => {
    btn.addEventListener('click', () => openChatPanel(btn.dataset.chatTab, toId));
  });
  const toSelect = $('#chat-to');
  if (toSelect) toSelect.addEventListener('change', () => openChatPanel('privado', toSelect.value));
  $('#chat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = $('#chat-text').value.trim();
    if (!text) return;
    const res = await api('/api/chat', {
      method: 'POST',
      body: JSON.stringify({
        channel, text, x: kaique.x, y: kaique.y,
        toId: channel === 'privado' ? ($('#chat-to') ? $('#chat-to').value : '') : undefined,
      }),
    });
    if (res.ok) { await pollChat(); openChatPanel(channel, toId); }
    else toast(res.data.message || 'Não consegui enviar a mensagem.', 'warn');
  });
}

async function openInvitesPanel() {
  currentPanel = { kind: 'invites' };
  const res = await api('/api/invites');
  const invites = res.ok ? res.data.invites : [];
  openPanel('Convites', `
    <p class="muted">Gere um link temporário para alguém visitar o escritório. O convidado anda pelo mapa, usa o chat e os emotes — sem acesso às suas tarefas nem às configurações.</p>
    <form id="invite-form">
      <label for="invite-label">Para quem é</label>
      <input id="invite-label" type="text" maxlength="60" placeholder="Ex.: Maria da contabilidade">
      <label for="invite-hours">Validade</label>
      <select id="invite-hours">
        <option value="2">2 horas</option>
        <option value="24" selected>1 dia</option>
        <option value="72">3 dias</option>
        <option value="168">7 dias</option>
      </select>
      <button class="btn btn-primary btn-block" type="submit">Gerar link de convite</button>
    </form>
    <div id="invite-result"></div>
    <h3>Convites ativos</h3>
    ${invites.filter((i) => !i.revoked && i.expiresAt > Date.now()).length
      ? invites.filter((i) => !i.revoked && i.expiresAt > Date.now()).map((i) => `
        <div class="chat-msg"><small>${esc(i.label)} · expira ${new Date(i.expiresAt).toLocaleString('pt-BR')}</small>
        <button class="btn btn-small btn-danger" data-revoke="${esc(i.id)}" type="button">Revogar</button></div>`).join('')
      : '<p class="muted">Nenhum convite ativo.</p>'}
  `);
  $('#invite-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const created = await api('/api/invites', {
      method: 'POST',
      body: JSON.stringify({
        action: 'create', label: $('#invite-label').value,
        expiresHours: Number($('#invite-hours').value),
      }),
    });
    if (created.ok) {
      const url = `${window.location.origin}${created.data.path}`;
      $('#invite-result').innerHTML = `<p class="invite-link">${esc(url)}</p>
        <button class="btn btn-block" id="copy-invite" type="button">Copiar link</button>
        ${created.data.configPending ? '<p class="auth-warning">Aviso: sem armazenamento configurado, este convite fica só na memória do servidor e pode cair num redeploy.</p>' : ''}`;
      $('#copy-invite').addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(url); toast('Link copiado.'); } catch { toast(url); }
      });
    } else toast(created.data.message || 'Não consegui gerar o convite.', 'warn');
  });
  $('#panel-body').querySelectorAll('[data-revoke]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api('/api/invites', { method: 'POST', body: JSON.stringify({ action: 'revoke', id: btn.dataset.revoke }) });
      toast('Convite revogado.');
      openInvitesPanel();
    });
  });
}

function openRoomsPanel() {
  currentPanel = { kind: 'rooms' };
  const people = state.people.filter((p) => p.id !== state.myId);
  openPanel('Salas e pessoas', `
    <h3>Teleportar para uma sala</h3>
    ${ROOMS.map((room) => `<button class="participant" type="button" data-teleport="${esc(room.id)}">
      <span class="who"><strong>${esc(room.name)}</strong></span></button>`).join('')}
    <h3>Pessoas no escritório agora (${people.length + 1})</h3>
    ${people.length ? people.map((p) => `<div class="chat-msg">
      <small>${esc(p.name)}${p.role === 'guest' ? ' · convidado' : ''}${p.room ? ` · ${esc(p.room)}` : ''}</small>
      <button class="btn btn-small" data-follow="${esc(p.id)}" type="button">${state.followId === p.id ? 'Parar de seguir' : 'Seguir'}</button>
      <button class="btn btn-small" data-private="${esc(p.id)}" type="button">Chat privado</button>
    </div>`).join('') : '<p class="muted">Só você por aqui agora. Gere um convite para chamar alguém.</p>'}
    <h3>Seguir um agente</h3>
    <p class="muted">Toque num agente na lista de Participantes para andar até ele, ou siga a Ella:</p>
    <button class="btn" data-follow="ella" type="button">${state.followId === 'ella' ? 'Parar de seguir a Ella' : 'Seguir a Ella'}</button>
    <h3>Personalização</h3>
    <label for="my-shirt">Cor da sua roupa</label>
    <input id="my-shirt" type="color" value="${esc(kaique.appearance.shirt)}">
    <label for="room-rug">Cor do tapete da Diretoria</label>
    <input id="room-rug" type="color" value="${esc(readLocal('ella-office:rug', '#b9a7e6'))}">
  `);
  $('#my-shirt').addEventListener('input', (e) => {
    kaique.appearance.shirt = e.target.value;
    writeLocal('ella-office:shirt', e.target.value);
    heartbeat();
  });
  $('#room-rug').addEventListener('input', (e) => {
    writeLocal('ella-office:rug', e.target.value);
    const dir = ROOMS.find((r) => r.id === 'diretoria');
    if (dir) dir.rug = e.target.value;
  });
  $('#panel-body').querySelectorAll('[data-teleport]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const room = ROOMS.find((r) => r.id === btn.dataset.teleport);
      if (!room) return;
      kaique.x = room.id === 'big-boss' ? 23 * TILE : (room.x + Math.floor(room.w / 2)) * TILE;
      kaique.y = room.id === 'big-boss' ? 11 * TILE : (room.y + room.h - 2) * TILE + 14;
      kaique.path = [];
      introFrame = false;
      cameraManual = false;
      camera.x = kaique.x; camera.y = kaique.y;
      closePanel();
      heartbeat();
    });
  });
  $('#panel-body').querySelectorAll('[data-follow]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.followId = state.followId === btn.dataset.follow ? null : btn.dataset.follow;
      toast(state.followId ? 'Seguindo. Ande com as setas para parar.' : 'Parou de seguir.');
      openRoomsPanel();
    });
  });
  $('#panel-body').querySelectorAll('[data-private]').forEach((btn) => {
    btn.addEventListener('click', () => openChatPanel('privado', btn.dataset.private));
  });
}


/* ================= Voz por proximidade (WebRTC) =================
   Áudio direto entre navegadores de pessoas reais presentes.
   Chegar perto conecta e libera o som; afastar silencia e desconecta.
   Sinalização pelo próprio backend (/api/voice). Nada é gravado. */
const voice = {
  on: false, stream: null, peers: new Map(), pollTimer: null,
  proxTimer: null, audioCtx: null, localAnalyser: null,
};
const VOICE_NEAR = 190;
const VOICE_FAR = 270;

async function voiceSignal(to, type, payload) {
  await api('/api/voice', { method: 'POST', body: JSON.stringify({ to, type, payload }) });
}

function voiceButton() { return $('#btn-voice'); }

async function toggleVoice() {
  const btn = voiceButton();
  if (voice.on) { stopVoice(); return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.RTCPeerConnection) {
    toast('Este navegador não suporta voz por proximidade (WebRTC/microfone).', 'warn');
    return;
  }
  try {
    voice.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
  } catch {
    toast('Microfone não liberado. Permita o microfone no navegador para usar a voz.', 'warn');
    return;
  }
  voice.on = true;
  if (btn) { btn.classList.add('voice-on'); btn.setAttribute('aria-pressed', 'true'); btn.textContent = '🎙️ Voz ligada'; }
  toast('Voz ligada. Chegue perto de alguém presente para conversar; afaste para silenciar.');
  setupLocalSpeaking();
  voice.pollTimer = setInterval(pollVoiceSignals, 1500);
  voice.proxTimer = setInterval(voiceProximity, 1000);
  pollVoiceSignals();
  voiceProximity();
}

function stopVoice() {
  for (const [id, peer] of voice.peers) {
    voiceSignal(id, 'bye', null).catch(() => {});
    closeVoicePeer(id, peer);
  }
  voice.peers.clear();
  if (voice.stream) voice.stream.getTracks().forEach((t) => t.stop());
  voice.stream = null;
  voice.on = false;
  clearInterval(voice.pollTimer);
  clearInterval(voice.proxTimer);
  const btn = voiceButton();
  if (btn) { btn.classList.remove('voice-on', 'voice-speaking'); btn.setAttribute('aria-pressed', 'false'); btn.textContent = '🎙️ Voz'; }
  toast('Voz desligada.');
}

function setupLocalSpeaking() {
  try {
    voice.audioCtx = voice.audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const source = voice.audioCtx.createMediaStreamSource(voice.stream);
    voice.localAnalyser = voice.audioCtx.createAnalyser();
    voice.localAnalyser.fftSize = 512;
    source.connect(voice.localAnalyser);
    const data = new Uint8Array(voice.localAnalyser.frequencyBinCount);
    const tick = () => {
      if (!voice.on || !voice.localAnalyser) return;
      voice.localAnalyser.getByteTimeDomainData(data);
      let peak = 0;
      for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
      const btn = voiceButton();
      if (btn) btn.classList.toggle('voice-speaking', peak > 14);
      requestAnimationFrame(tick);
    };
    tick();
  } catch { /* indicador é opcional */ }
}

function closeVoicePeer(id, peer) {
  try { peer.pc.close(); } catch { /* já fechado */ }
  if (peer.audioEl) { peer.audioEl.srcObject = null; peer.audioEl.remove(); }
  voice.peers.delete(id);
}

function createVoicePeer(id) {
  const pc = new RTCPeerConnection({
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  });
  const peer = { pc, audioEl: null, speaking: false, pendingIce: [] };
  for (const track of voice.stream.getTracks()) pc.addTrack(track, voice.stream);
  pc.onicecandidate = (e) => {
    if (e.candidate) voiceSignal(id, 'ice', e.candidate.toJSON()).catch(() => {});
  };
  pc.ontrack = (e) => {
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.srcObject = e.streams[0];
    document.body.appendChild(audioEl);
    peer.audioEl = audioEl;
    try {
      voice.audioCtx = voice.audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const source = voice.audioCtx.createMediaStreamSource(e.streams[0]);
      const analyser = voice.audioCtx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!voice.peers.has(id)) return;
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
        peer.speaking = peak > 14;
        requestAnimationFrame(tick);
      };
      tick();
    } catch { /* indicador é opcional */ }
  };
  pc.onconnectionstatechange = () => {
    if (['failed', 'closed'].includes(pc.connectionState) && voice.peers.has(id)) {
      toast('A voz com uma pessoa caiu (rede/NAT). Chegue perto de novo para tentar outra vez.', 'warn');
      closeVoicePeer(id, peer);
    }
  };
  voice.peers.set(id, peer);
  return peer;
}

async function voiceProximity() {
  if (!voice.on) return;
  const others = state.people.filter((p) => p.id !== state.myId);
  for (const person of others) {
    const dist = Math.hypot(person.x - kaique.x, person.y - kaique.y);
    const peer = voice.peers.get(person.id);
    if (dist <= VOICE_NEAR && !peer) {
      // Um lado só inicia (o de id menor) para não colidir ofertas.
      if (String(state.myId) < String(person.id)) {
        const created = createVoicePeer(person.id);
        try {
          const offer = await created.pc.createOffer();
          await created.pc.setLocalDescription(offer);
          await voiceSignal(person.id, 'offer', created.pc.localDescription.toJSON());
        } catch { closeVoicePeer(person.id, created); }
      }
    } else if (peer) {
      if (dist > VOICE_FAR) {
        voiceSignal(person.id, 'bye', null).catch(() => {});
        closeVoicePeer(person.id, peer);
      } else if (peer.audioEl) {
        peer.audioEl.volume = Math.max(0.08, Math.min(1, 1.25 - dist / VOICE_FAR));
      }
    }
  }
  for (const [id, peer] of [...voice.peers]) {
    if (!others.some((p) => p.id === id)) closeVoicePeer(id, peer);
  }
}

async function pollVoiceSignals() {
  if (!voice.on) return;
  const res = await api('/api/voice');
  if (!res.ok) return;
  for (const signal of res.data.signals || []) {
    const { from, type, payload } = signal;
    if (type === 'bye') {
      const peer = voice.peers.get(from);
      if (peer) closeVoicePeer(from, peer);
      continue;
    }
    let peer = voice.peers.get(from);
    if (type === 'offer') {
      if (!peer) peer = createVoicePeer(from);
      try {
        await peer.pc.setRemoteDescription(payload);
        for (const ice of peer.pendingIce) await peer.pc.addIceCandidate(ice).catch(() => {});
        peer.pendingIce = [];
        const answer = await peer.pc.createAnswer();
        await peer.pc.setLocalDescription(answer);
        await voiceSignal(from, 'answer', peer.pc.localDescription.toJSON());
      } catch { closeVoicePeer(from, peer); }
    } else if (type === 'answer' && peer) {
      try {
        await peer.pc.setRemoteDescription(payload);
        for (const ice of peer.pendingIce) await peer.pc.addIceCandidate(ice).catch(() => {});
        peer.pendingIce = [];
      } catch { /* conexão tenta de novo na proximidade */ }
    } else if (type === 'ice') {
      if (!peer) peer = createVoicePeer(from);
      if (peer.pc.remoteDescription) await peer.pc.addIceCandidate(payload).catch(() => {});
      else peer.pendingIce.push(payload);
    }
  }
}

/* ================= Autenticação e início ================= */

function authError(message) {
  const el = $('#auth-error');
  el.textContent = message || '';
  el.hidden = !message;
}

function showAuth(mode) {
  $('#app').hidden = true;
  $('#auth-screen').hidden = false;
  $('#auth-reload').hidden = true;
  $('#setup-form').hidden = mode !== 'setup';
  $('#login-form').hidden = mode !== 'login';
  $('#guest-form').hidden = mode !== 'guest';
  $('#setup-pending').hidden = true;
  $('#auth-subtitle').textContent = mode === 'setup'
    ? 'Primeiro acesso: defina a senha que vai proteger o seu escritório.'
    : mode === 'guest'
      ? 'Você foi convidado para visitar o escritório da Decode. Escolha seu nome e entre.'
      : 'Olá, Kaique. Entre com a sua senha para abrir o escritório.';
  authError('');
}

async function enterOffice() {
  // Some com o cartão de abertura assim que a autenticação resolve;
  // o aviso de configuração pendente aparece como toast/nota no topo,
  // sem bloquear o mapa.
  $('#auth-screen').hidden = true;
  $('#auth-reload').hidden = true;
  $('#app').hidden = false;
  resizeCanvas();
  const saved = readLocal(LS.pos, null);
  if (isGuest()) {
    if (saved && canStandAt(saved.x, saved.y)) {
      kaique.x = saved.x;
      kaique.y = saved.y;
    }
  } else {
    // O dono sempre nasce na Sala do Big Boss ao entrar/logar.
    // A posição salva antiga (ex.: Diretoria) não vence o spawn;
    // ela é migrada para o spawn sem apagar tarefas/dados.
    kaique.x = 23 * TILE;
    kaique.y = 11 * TILE;
    kaique.path = [];
    kaique.moving = false;
    try { localStorage.setItem(LS.pos, JSON.stringify({ x: kaique.x, y: kaique.y })); } catch { /* sem storage */ }
  }
  camera.x = kaique.x;
  camera.y = kaique.y;
  const savedShirt = readLocal('ella-office:shirt', null);
  if (savedShirt) kaique.appearance.shirt = savedShirt;
  const savedRug = readLocal('ella-office:rug', null);
  const dirRoom = ROOMS.find((r) => r.id === 'diretoria');
  if (savedRug && dirRoom) dirRoom.rug = savedRug;
  // Enquadramento inicial híbrido (computador e celular): dono entra
  // vendo Diretoria/Ella inteira/placa + Sala do Big Boss; convidado
  // entra centrado nele. Primeiro movimento assume a câmera.
  introFrame = !isGuest();
  if (introFrame) frameInitial();
  else camera.zoom = window.innerWidth < 720 ? 0.78 : 1.05;
  if (isGuest()) {
    for (const id of ['btn-tasks', 'btn-approvals', 'btn-meetings', 'btn-new-agent', 'btn-invites']) {
      document.getElementById(id).hidden = true;
    }
    document.querySelector('.kaique-status strong').textContent = state.guestName || 'Convidado';
    const avatarEl = document.querySelector('.kaique-avatar');
    const initial = document.createElement('span');
    initial.className = 'kaique-avatar';
    initial.textContent = (state.guestName || 'C').slice(0, 1).toUpperCase();
    avatarEl.replaceWith(initial);
    if (!saved) { kaique.x = 16 * TILE; kaique.y = 37 * TILE; camera.x = kaique.x; camera.y = kaique.y; }
  }
  const ok = await loadOfficeData();
  if (!ok) return;
  startSocial();
  if (state.configPending) {
    toast('Você entrou. O armazenamento do servidor ainda não está configurado, então tarefas ainda não salvam.', 'warn');
  }
  // Se havia reunião em andamento, recoloca todo mundo na mesa.
  const active = state.meetings.find((m) => m.id === state.activeMeetingId);
  if (active) {
    const seats = meetingSeats();
    const ordered = ['ella', ...(active.participants || []).filter((id) => id !== 'ella')];
    ordered.forEach((agentId, i) => {
      const agent = state.agents.find((a) => a.id === agentId);
      if (agent && seats[i]) {
        agent.x = seats[i].x;
        agent.y = seats[i].y;
        agent.dir = i === 0 ? 'right' : 'down';
      }
    });
  }
  // Atualiza tarefas de tempos em tempos (status real das Issues).
  setInterval(async () => {
    await refreshTasks();
    if (!$('#panel').hidden && currentPanel
      && ['tasks', 'approvals', 'participants'].includes(currentPanel.kind)) {
      reopenCurrentPanel();
    }
  }, 15_000);
}

function bindAuth() {
  $('#auth-reload').addEventListener('click', () => window.location.reload());
  $('#setup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const password = $('#setup-password').value;
    const confirm = $('#setup-confirm').value;
    if (password.length < 8) return authError('A senha precisa ter pelo menos 8 caracteres.');
    if (password !== confirm) return authError('As senhas não conferem. Confira e tente de novo.');
    const submit = e.target.querySelector('button[type="submit"]');
    submit.disabled = true;
    const res = await api('/api/auth', {
      method: 'POST',
      body: JSON.stringify({ action: 'setup', password }),
    });
    submit.disabled = false;
    if (res.ok && res.data.ok) {
      enterOffice();
    } else if (res.ok && res.data.setupPending) {
      $('#setup-form').hidden = true;
      $('#setup-pending').hidden = false;
      $('#setup-pending-message').textContent = res.data.message;
      $('#setup-hash').value = res.data.passwordHash;
      $('#auth-subtitle').textContent = 'Quase lá: falta um passo na Vercel.';
      authError('');
    } else {
      authError(res.data.message || 'Não consegui definir a senha. Tente de novo.');
    }
  });

  $('#copy-hash').addEventListener('click', async () => {
    const field = $('#setup-hash');
    field.select();
    try {
      await navigator.clipboard.writeText(field.value);
      $('#copy-hash').textContent = 'Hash copiado';
    } catch {
      document.execCommand('copy');
      $('#copy-hash').textContent = 'Hash copiado';
    }
  });

  $('#guest-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const token = new URLSearchParams(window.location.search).get('convite') || '';
    const submit = e.target.querySelector('button[type="submit"]');
    submit.disabled = true;
    const res = await api('/api/invites', {
      method: 'POST',
      body: JSON.stringify({
        action: 'join', token,
        name: $('#guest-name').value, shirt: $('#guest-shirt').value,
      }),
    });
    submit.disabled = false;
    if (res.ok) {
      state.role = 'guest';
      state.guestName = res.data.name;
      window.history.replaceState({}, '', window.location.pathname);
      enterOffice();
    } else {
      authError(res.data.message || 'Convite inválido ou expirado.');
    }
  });

  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const submit = e.target.querySelector('button[type="submit"]');
    submit.disabled = true;
    const res = await api('/api/auth', {
      method: 'POST',
      body: JSON.stringify({ action: 'login', password: $('#login-password').value }),
    });
    submit.disabled = false;
    if (res.ok) enterOffice();
    else authError(res.data.message || 'Senha incorreta.');
  });
}

async function init() {
  bindInput();
  bindHud();
  bindAuth();
  resizeCanvas();
  requestAnimationFrame(loop);
  // Se a checagem de sessão demorar demais, o cartão "Carregando…" não
  // pode ficar preso: mostra o erro com botão de recarregar.
  const bootTimeout = setTimeout(() => {
    if (!$('#auth-screen').hidden && $('#auth-subtitle').textContent === 'Carregando…') {
      $('#auth-subtitle').textContent = 'Está demorando para falar com o servidor do escritório. Recarregue a página para tentar de novo.';
      $('#auth-reload').hidden = false;
    }
  }, 12_000);
  try {
    const res = await api('/api/auth');
    clearTimeout(bootTimeout);
    if (!res.ok) throw new Error('auth');
    const inviteToken = new URLSearchParams(window.location.search).get('convite');
    if (res.data.role === 'guest') {
      state.role = 'guest';
      state.guestName = res.data.guestName;
      enterOffice();
    } else if (inviteToken && res.data.passwordConfigured && !res.data.authenticated) {
      showAuth('guest');
    } else if (!res.data.passwordConfigured) showAuth('setup');
    else if (!res.data.authenticated) showAuth('login');
    else enterOffice();
  } catch {
    clearTimeout(bootTimeout);
    $('#app').hidden = true;
    $('#auth-screen').hidden = false;
    $('#auth-subtitle').textContent = 'Não consegui falar com o servidor do escritório. Confira se ele está rodando (npm run dev) ou se o deploy na Vercel terminou, e recarregue a página.';
    $('#auth-reload').hidden = false;
  }
}

init();
