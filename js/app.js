// Ella Office — mapa 2D, agentes, tarefas e reuniões.
// Sem dependências: canvas + fetch para as rotas /api.
import { SEED_AGENTS, DEPARTMENTS } from './agents-seed.js';
import { voiceProfileFor } from './voice-profiles.js?v=20261215e';

/* ================= Constantes e estado ================= */

const TILE = 32;
const WORLD_W = 86;
const WORLD_H = 78;
const LS = {
  pos: 'decode-office:pos-v2',
  status: 'decode-office:kaique-status',
  localAgents: 'decode-office:local-agents',
  localDeleted: 'decode-office:local-deleted',
  meetings: 'decode-office:meetings',
  voicesMuted: 'decode-office:voices-muted',
  directChats: 'decode-office:direct-chats',
  viewMode: 'decode-office:view-mode',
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
  guestAppearance: null,
  inviteNotice: '',
  people: [],
  chatMessages: [],
  chatSince: 0,
  chatUnread: 0,
  followId: null,
  tileworkUrl: null,
  screenAgentId: null,
  cameraFocusAgentId: null,
  speakingAgentId: null,
  tv: { on: false, source: '', url: '', title: '' },
};

const kaique = {
  // Nasce na Sala do Big Boss, ao lado da Diretoria da Ella.
  x: 23 * TILE, y: 11 * TILE, dir: 'down', walkPhase: 0, moving: false, path: [],
  appearance: { shirt: '#0b1e3a', hair: '#1c1c1c', skin: '#c68863', hairStyle: 'curto' },
  pose: null, poseReturn: null,
};
const camera = { x: kaique.x, y: kaique.y, zoom: 1 };
// Enquadramento inicial híbrido: ao entrar, a câmera mostra a faixa
// norte inteira no computador (Diretoria + Atendimento + Marketing, sem
// cortar cabeças/nomes) e a coluna Diretoria + Sala do Big Boss no
// celular. Sai do enquadramento no primeiro movimento/teleporte/zoom.
let introFrame = true;
let cameraManual = false; // pan arrastando o mapa no computador
// Visão 3D leve (isométrica): padrão 2D, desligável, escolha salva.
let viewMode = readLocal(LS.viewMode, '2d') === '3d' ? '3d' : '2d';
const ISO = { zoom: 1, panX: 0, panY: 0, hits: [] };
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
  // Sala da Ella e sala do Miguel SEPARADAS (pedido do Kaique 17/12):
  // cada uma área privada com parede, porta, mesa e telinha próprias.
  { id: 'diretoria', name: 'Sala da Ella', department: 'Diretoria', x: 2, y: 2, w: 7, h: 12, rug: '#b9a7e6', doorSide: 'bottom', private: true },
  { id: 'sala-miguel', name: 'Sala do Miguel', department: null, x: 9, y: 2, w: 7, h: 12, rug: '#f2c99a', doorSide: 'bottom', private: true },
  // Lado a lado com a Diretoria, parede compartilhada e um pouco maior
  // que a sala da Ella (15x12 contra 14x12) — nunca menor.
  { id: 'big-boss', name: 'Sala do Big Boss', department: null, x: 16, y: 2, w: 15, h: 12, rug: '#8ea6d8', doorSide: 'bottom', private: true },
  { id: 'atendimento', name: 'Atendimento e Vendas', department: 'Atendimento e Vendas', x: 31, y: 2, w: 15, h: 12, rug: '#f2c4ce', doorSide: 'bottom' },
  { id: 'marketing', name: 'Marketing e Conteúdo', department: 'Marketing e Conteúdo', x: 46, y: 2, w: 16, h: 12, rug: '#f6d8a8', doorSide: 'bottom' },
  { id: 'producao', name: 'Produção e Personalizados', department: 'Produção e Personalizados', x: 2, y: 27, w: 20, h: 12, rug: '#b5dfc0', doorSide: 'top' },
  { id: 'tecnologia', name: 'Tecnologia e Projetos', department: 'Tecnologia e Projetos', x: 24, y: 27, w: 18, h: 12, rug: '#a9cdf0', doorSide: 'top' },
  { id: 'financeiro', name: 'Financeiro e Organização', department: 'Financeiro e Organização', x: 44, y: 27, w: 18, h: 12, rug: '#d9e6a3', doorSide: 'top' },
  { id: 'recepcao', name: 'Recepção', department: null, x: 2, y: 41, w: 28, h: 7, rug: '#c9d6ea', doorSide: 'top' },
  { id: 'comum', name: 'Área comum · Copa', department: null, x: 32, y: 41, w: 30, h: 7, rug: '#f2ddba', doorSide: 'top' },
  // Estúdio do Podka Podcast: Ella e Miguel Costa gravam os episódios.
  // Ordem pedida pelo Kaique: Estúdio Podka | Sala de Reunião | Lazer.
  { id: 'estudio-podka', name: 'Estúdio Podka', department: null, x: 2, y: 16, w: 20, h: 9, rug: '#3b2a4d', doorSide: 'top', private: true },
  { id: 'ala-reuniao', name: 'Sala de Reunião', department: null, x: 22, y: 16, w: 20, h: 9, rug: '#7c6bb0', doorSide: 'top', private: true },
  { id: 'area-lazer', name: 'Sala de Lazer', department: null, x: 42, y: 16, w: 20, h: 9, rug: '#f6c177', doorSide: 'top' },
  { id: 'sala-descanso', name: 'Sala de Descanso', department: null, x: 2, y: 50, w: 28, h: 10, rug: '#a7c4a0', doorSide: 'top' },
  { id: 'area-verde', name: 'Área Verde', department: null, x: 65, y: 2, w: 19, h: 73, rug: '#4a7c43', doorSide: 'top', outdoor: true },
  // Ala de Reunião separada (experiência estilo Gather, identidade
  // Decode): mesa central com 32 lugares, área privada — quem está
  // dentro só ouve/vê quem está dentro. Reunião geral acontece aqui,
  // não mais apertada na Diretoria (Ella+Miguel ficam na Diretoria).
  { id: 'espaco-livre', name: 'Espaço Livre', department: null, x: 2, y: 62, w: 60, h: 14, rug: '#a7c4a0', doorSide: 'top' },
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
  // Borda externa do prédio (a Área Verde fica fora, a leste).
  blockRect(0, 0, 64, 1);
  blockRect(0, WORLD_H - 1, 64, 1);
  blockRect(0, 0, 1, WORLD_H);
  blockRect(63, 0, 1, WORLD_H);
  // Cerca da área verde com portão para o prédio.
  blockRect(64, 0, 1, WORLD_H);
  blockRect(WORLD_W - 1, 0, 1, WORLD_H);
  blockRect(64, 0, WORLD_W - 64, 1);
  blockRect(64, WORLD_H - 1, WORLD_W - 64, 1);
  blocked[44][63] = false; blocked[45][63] = false;
  blocked[44][64] = false; blocked[45][64] = false;

  for (const room of ROOMS) {
    if (room.outdoor) continue;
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

  const dir = roomByDept.Diretoria; // Sala da Ella
  furniture.push({ type: 'desk', x: dir.x + 2, y: dir.y + 2, w: 2, h: 1 }); // mesa da Ella
  blockRect(dir.x + 2, dir.y + 2, 2, 1);
  furniture.push({ type: 'shelf', x: dir.x + 1, y: dir.y + 9, w: 3, h: 1 });
  blockRect(dir.x + 1, dir.y + 9, 3, 1);
  furniture.push({ type: 'board', x: dir.x + 4, y: dir.y + 1, w: 2, h: 1 }); // fora da frente da porta
  furniture.push({ type: 'plant', x: dir.x + dir.w - 2, y: dir.y + dir.h - 2, w: 1, h: 1 });
  blockRect(dir.x + dir.w - 2, dir.y + dir.h - 2, 1, 1);
  furniture.push({ type: 'armchair', x: dir.x + 3, y: dir.y + 7, w: 2, h: 1 });
  blockRect(dir.x + 3, dir.y + 7, 2, 1);
  // Sala do Miguel Costa, separada da Ella: mesa com telinha, estante,
  // poltrona, planta e quadro próprios.
  const mig = ROOMS.find((r) => r.id === 'sala-miguel');
  furniture.push({ type: 'desk', x: mig.x + 2, y: mig.y + 2, w: 2, h: 1 }); // mesa do Miguel
  blockRect(mig.x + 2, mig.y + 2, 2, 1);
  furniture.push({ type: 'shelf', x: mig.x + 1, y: mig.y + 9, w: 3, h: 1 });
  blockRect(mig.x + 1, mig.y + 9, 3, 1);
  furniture.push({ type: 'art', x: mig.x + 4, y: mig.y + 1, w: 2, h: 1 }); // fora da frente da porta
  furniture.push({ type: 'armchair', x: mig.x + 3, y: mig.y + 7, w: 2, h: 1 });
  blockRect(mig.x + 3, mig.y + 7, 2, 1);
  furniture.push({ type: 'plant', x: mig.x + mig.w - 2, y: mig.y + mig.h - 2, w: 1, h: 1 });
  blockRect(mig.x + mig.w - 2, mig.y + mig.h - 2, 1, 1);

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
  blocked[dir.y + 8][boss.x] = false; // porta Sala do Miguel <-> Big Boss

  // Recepção: balcão e sofá. Área comum: mesa da copa, sofá, geladeira.
  const rec = ROOMS.find((r) => r.id === 'recepcao');
  furniture.push({ type: 'decode-sign', x: rec.x + 3, y: rec.y, w: 8, h: 2 }); // fora da frente da porta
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

  // Estúdio Podka: mesa de podcast com dois microfones e fones,
  // painéis acústicos, placa PODKA e letreiro NO AR.
  const studio = ROOMS.find((r) => r.id === 'estudio-podka');
  furniture.push({ type: 'acoustic', x: studio.x + 2, y: studio.y + 1, w: 6, h: 1 });
  furniture.push({ type: 'acoustic', x: studio.x + 12, y: studio.y + 1, w: 6, h: 1 });
  furniture.push({ type: 'podka-sign', x: studio.x + 12, y: studio.y + 1, w: 6, h: 2 }); // fora da frente da porta
  furniture.push({ type: 'noar-sign', x: studio.x + 8, y: studio.y + 3, w: 5, h: 1 });
  furniture.push({ type: 'podcast-table', x: studio.x + 5, y: studio.y + 4, w: 10, h: 2 });
  blockRect(studio.x + 5, studio.y + 4, 10, 2);
  furniture.push({ type: 'sofa', x: studio.x + 2, y: studio.y + 6, w: 5, h: 1 });
  blockRect(studio.x + 2, studio.y + 6, 5, 1);
  furniture.push({ type: 'shelf', x: studio.x + 15, y: studio.y + 6, w: 4, h: 1 });
  blockRect(studio.x + 15, studio.y + 6, 4, 1);
  furniture.push({ type: 'plant', x: studio.x + 1, y: studio.y + 3, w: 1, h: 1 });
  blockRect(studio.x + 1, studio.y + 3, 1, 1);
  furniture.push({ type: 'plant', x: studio.x + studio.w - 2, y: studio.y + 3, w: 1, h: 1 });
  blockRect(studio.x + studio.w - 2, studio.y + 3, 1, 1);
  // Câmeras em tripé e luz de gravação (ring light) apontadas pra mesa.
  furniture.push({ type: 'camera', x: studio.x + 5, y: studio.y + 7, w: 1, h: 1 });
  blockRect(studio.x + 5, studio.y + 7, 1, 1);
  furniture.push({ type: 'camera', x: studio.x + 17, y: studio.y + 7, w: 1, h: 1 });
  blockRect(studio.x + 17, studio.y + 7, 1, 1);
  furniture.push({ type: 'ringlight', x: studio.x + 10, y: studio.y + 7, w: 1, h: 1 });
  blockRect(studio.x + 10, studio.y + 7, 1, 1);

  // Área de Lazer: sofás, TV, videogame, mesa de jogos e café.
  const lazer = ROOMS.find((r) => r.id === 'area-lazer');
  furniture.push({ type: 'tv', x: lazer.x + 2, y: lazer.y + 1, w: 7, h: 1 }); // fora da frente da porta
  furniture.push({ type: 'sofa', x: lazer.x + 6, y: lazer.y + 5, w: 9, h: 1 });
  blockRect(lazer.x + 6, lazer.y + 5, 9, 1);
  furniture.push({ type: 'game-table', x: lazer.x + 3, y: lazer.y + 4, w: 5, h: 2 });
  blockRect(lazer.x + 3, lazer.y + 4, 5, 2);
  furniture.push({ type: 'coffee', x: lazer.x + 15, y: lazer.y + 2, w: 4, h: 1 });
  blockRect(lazer.x + 15, lazer.y + 2, 4, 1);
  furniture.push({ type: 'plant', x: lazer.x + 1, y: lazer.y + 1, w: 1, h: 1 });
  blockRect(lazer.x + 1, lazer.y + 1, 1, 1);
  furniture.push({ type: 'plant', x: lazer.x + lazer.w - 2, y: lazer.y + 6, w: 1, h: 1 });
  blockRect(lazer.x + lazer.w - 2, lazer.y + 6, 1, 1);
  furniture.push({ type: 'lamp', x: lazer.x + 17, y: lazer.y + 6, w: 1, h: 1 });

  // Sala de Descanso/Descompressão: poltronas, puffs, rede, luz baixa.
  const descanso = ROOMS.find((r) => r.id === 'sala-descanso');
  furniture.push({ type: 'sofa', x: descanso.x + 3, y: descanso.y + 3, w: 7, h: 1 });
  blockRect(descanso.x + 3, descanso.y + 3, 7, 1);
  furniture.push({ type: 'hammock', x: descanso.x + 16, y: descanso.y + 3, w: 7, h: 2 });
  blockRect(descanso.x + 16, descanso.y + 3, 7, 2);
  for (const px of [5, 9, 13, 20]) {
    furniture.push({ type: 'puff', x: descanso.x + px, y: descanso.y + 6, w: 2, h: 1 });
    blockRect(descanso.x + px, descanso.y + 6, 2, 1);
  }
  furniture.push({ type: 'lamp', x: descanso.x + 1, y: descanso.y + 1, w: 1, h: 1 });
  furniture.push({ type: 'lamp', x: descanso.x + descanso.w - 2, y: descanso.y + 1, w: 1, h: 1 });
  furniture.push({ type: 'plant', x: descanso.x + 12, y: descanso.y + 1, w: 1, h: 1 });
  blockRect(descanso.x + 12, descanso.y + 1, 1, 1);
  furniture.push({ type: 'art', x: descanso.x + 18, y: descanso.y + 1, w: 5, h: 1 });

  // Área verde externa: árvores, bancos e caminho de pedra.
  const verde = ROOMS.find((r) => r.id === 'area-verde');
  for (const [tx, ty] of [[3,3],[12,4],[6,10],[14,13],[3,19],[11,22],[15,29],[4,33],[12,38],[6,46],[14,50],[3,54]]) {
    furniture.push({ type: 'tree', x: verde.x + tx, y: verde.y + ty, w: 2, h: 2 });
    blockRect(verde.x + tx, verde.y + ty, 2, 2);
  }
  for (const [tx, ty] of [[5,16],[10,27],[5,42],[11,55]]) {
    furniture.push({ type: 'bench', x: verde.x + tx, y: verde.y + ty, w: 4, h: 1 });
    blockRect(verde.x + tx, verde.y + ty, 4, 1);
  }
  furniture.push({ type: 'lamp', x: verde.x + 2, y: verde.y + 24, w: 1, h: 1 });
  furniture.push({ type: 'lamp', x: verde.x + 16, y: verde.y + 42, w: 1, h: 1 });
  // Área verde de descontração: rede entre árvores (deitável), mesa de
  // piquenique com cadeiras sentáveis, plantas e puff — sem bloquear
  // o caminho de pedra nem a passagem dos agentes.
  furniture.push({ type: 'hammock', x: verde.x + 8, y: verde.y + 6, w: 5, h: 2 });
  blockRect(verde.x + 8, verde.y + 6, 5, 2);
  furniture.push({ type: 'table', x: verde.x + 4, y: verde.y + 34, w: 3, h: 2 });
  blockRect(verde.x + 4, verde.y + 34, 3, 2);
  for (const [tx, ty] of [[3, 34], [7, 34], [4, 37], [6, 37]]) {
    furniture.push({ type: 'chair', x: verde.x + tx, y: verde.y + ty, w: 1, h: 1 });
    blockRect(verde.x + tx, verde.y + ty, 1, 1);
  }
  furniture.push({ type: 'puff', x: verde.x + 13, y: verde.y + 62, w: 2, h: 1 });
  blockRect(verde.x + 13, verde.y + 62, 2, 1);
  for (const [tx, ty] of [[2, 12], [16, 18], [2, 58], [15, 68]]) {
    furniture.push({ type: 'plant', x: verde.x + tx, y: verde.y + ty, w: 1, h: 1 });
    blockRect(verde.x + tx, verde.y + ty, 1, 1);
  }

  // Ambientação: quadros e luminárias nas salas de departamento.
  for (const room of ROOMS) {
    if (!room.department || room.id === 'diretoria') continue;
    furniture.push({ type: 'art', x: room.x + 2, y: room.y + room.h - 2, w: 4, h: 1 }); // parede sul, fora da porta
    furniture.push({ type: 'lamp', x: room.x + room.w - 2, y: room.y + room.h - 2, w: 1, h: 1 });
  }

  // Sala de Reunião (entre Podka e Lazer): mesa central, 32 lugares,
  // área privada, quadro e planta. Espaço Livre ao sul p/ editor.
  const ala = ROOMS.find((r) => r.id === 'ala-reuniao');
  furniture.push({ type: 'meeting-table', x: ala.x + 2, y: ala.y + 3, w: 16, h: 3, chairs: true });
  blockRect(ala.x + 2, ala.y + 3, 16, 3);
  furniture.push({ type: 'board', x: ala.x + 13, y: ala.y + 1, w: 6, h: 1 }); // longe da porta (tiles 31-32)
  furniture.push({ type: 'plant', x: ala.x + ala.w - 2, y: ala.y + ala.h - 2, w: 1, h: 1 });
  blockRect(ala.x + ala.w - 2, ala.y + ala.h - 2, 1, 1);
  const livre = ROOMS.find((r) => r.id === 'espaco-livre');
  furniture.push({ type: 'sofa', x: livre.x + 4, y: livre.y + 4, w: 8, h: 1 });
  blockRect(livre.x + 4, livre.y + 4, 8, 1);
  furniture.push({ type: 'hammock', x: livre.x + 20, y: livre.y + 4, w: 7, h: 2 });
  blockRect(livre.x + 20, livre.y + 4, 7, 2);
  furniture.push({ type: 'plant', x: livre.x + livre.w - 3, y: livre.y + 2, w: 1, h: 1 });
  blockRect(livre.x + livre.w - 3, livre.y + 2, 1, 1);

  // Plantas no corredor.
  for (const px of [33, 58]) {
    furniture.push({ type: 'plant', x: px, y: 15, w: 1, h: 1 });
    blockRect(px, 15, 1, 1);
  }

  // Física de verdade (reclamação do Kaique 17/12): TODO móvel/objeto
  // do mapa bloqueia — parede, mesa, cadeira, quadro branco, TV,
  // planta, luminária, placa de parede. Só tapete/piso e vão de porta
  // (editor) são atravessáveis. Ninguém passa por cima de objeto.
  for (const f of furniture) {
    if (f.type === 'rug' || f.type === 'door') continue;
    blockRect(f.x, f.y, f.w, f.h);
  }
  // Porta é passagem: nenhum objeto pode fechar o vão nem o tile de
  // dentro/fora da porta (quadro branco na frente da porta, nunca mais).
  for (const room of ROOMS) {
    if (room.outdoor) continue;
    for (const d of doorTiles(room)) {
      blocked[d.y][d.x] = false;
      const insideY = room.doorSide === 'bottom' ? d.y - 1 : d.y + 1;
      const outsideY = room.doorSide === 'bottom' ? d.y + 1 : d.y - 1;
      if (insideY >= 0 && insideY < WORLD_H) blocked[insideY][d.x] = false;
      if (outsideY >= 0 && outsideY < WORLD_H) blocked[outsideY][d.x] = false;
    }
  }
}
buildMap();

/* ===== Móveis interativos + editor de ambiente (estilo Gather) =====
   Rede deita, cadeira/sofá/poltrona/puff/banco/mesa de reunião senta:
   pose visível do avatar, dica "E — …", clique anda até lá e senta.
   O Kaique coloca móveis novos (🛋️ Mobiliar): paleta, clicar posiciona,
   arrastar move, girar (R), remover (Delete). Fica salvo no servidor
   (boards.furniture) e aparece para quem entrar, com colisão de verdade.
   Móvel interativo colocado por ele já nasce funcional. */
const FURNITURE_CATALOG = {
  chair: { label: 'Cadeira', icon: '🪑', w: 1, h: 1, solid: true, seat: 'sit', verb: 'sentar na cadeira' },
  armchair: { label: 'Poltrona', icon: '🛋️', w: 2, h: 1, solid: true, seat: 'sit', verb: 'sentar na poltrona' },
  sofa: { label: 'Sofá', icon: '🛋️', w: 3, h: 1, solid: true, seat: 'sit', verb: 'sentar no sofá' },
  hammock: { label: 'Rede', icon: '🏖️', w: 5, h: 2, solid: true, seat: 'lie', verb: 'deitar na rede' },
  puff: { label: 'Puff', icon: '🟣', w: 2, h: 1, solid: true, seat: 'sit', verb: 'sentar no puff' },
  bench: { label: 'Banco', icon: '🪵', w: 4, h: 1, solid: true, seat: 'sit', verb: 'sentar no banco' },
  table: { label: 'Mesa', icon: '🍽️', w: 3, h: 2, solid: true },
  desk: { label: 'Mesa de trabalho', icon: '💻', w: 2, h: 1, solid: true },
  shelf: { label: 'Estante', icon: '📚', w: 3, h: 1, solid: true },
  plant: { label: 'Planta', icon: '🪴', w: 1, h: 1, solid: true },
  tv: { label: 'TV (parede)', icon: '📺', w: 4, h: 1, solid: true, wall: true },
  art: { label: 'Quadro (parede)', icon: '🖼️', w: 3, h: 1, solid: true, wall: true },
  lamp: { label: 'Luminária', icon: '💡', w: 1, h: 1, solid: true },
  wall: { label: 'Parede/divisória', icon: '🧱', w: 3, h: 1, solid: true },
  rug: { label: 'Piso/tapete', icon: '🟪', w: 3, h: 3, solid: false },
  door: { label: 'Porta (passagem)', icon: '🚪', w: 1, h: 1, solid: false },
};
const SEAT_VERB = {
  hammock: 'deitar na rede', sofa: 'sentar no sofá', armchair: 'sentar na poltrona',
  chair: 'sentar na cadeira', puff: 'sentar no puff', bench: 'sentar no banco',
  'meeting-table': 'sentar na mesa de reunião',
};
let customFurniture = [];
const baseFurnitureCount = furniture.length;
const baseBlocked = blocked.map((row) => [...row]);
const editor = { on: false, placing: null, rot: 0, selectedId: null, ghost: null, drag: null, handled: false };
let pendingSeat = null;
const editorHistory = { undo: [], redo: [] };
function editorSnapshot() {
  editorHistory.undo.push(JSON.stringify(customFurniture));
  if (editorHistory.undo.length > 50) editorHistory.undo.shift();
  editorHistory.redo.length = 0;
}
async function editorUndo() {
  const prev = editorHistory.undo.pop();
  if (!prev) { toast('Nada para desfazer.'); return; }
  editorHistory.redo.push(JSON.stringify(customFurniture));
  syncCustomFurniture(JSON.parse(prev));
  editor.selectedId = null;
  await saveCustomFurniture('Desfeito e salvo.');
  openFurnitureEditor();
}
async function editorRedo() {
  const next = editorHistory.redo.pop();
  if (!next) { toast('Nada para refazer.'); return; }
  editorHistory.undo.push(JSON.stringify(customFurniture));
  syncCustomFurniture(JSON.parse(next));
  editor.selectedId = null;
  await saveCustomFurniture('Refeito e salvo.');
  openFurnitureEditor();
}
async function duplicateSelectedFurniture() {
  const item = customFurniture.find((f) => f.id === editor.selectedId);
  if (!item) return;
  for (const [dx, dy] of [[item.w + 1, 0], [0, item.h + 1], [-item.w - 1, 0], [0, -item.h - 1]]) {
    const copy = { ...item, x: item.x + dx, y: item.y + dy,
      id: `movel-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` };
    if (furniturePlacementValid(copy)) {
      editorSnapshot();
      syncCustomFurniture([...customFurniture, copy]);
      editor.selectedId = copy.id;
      await saveCustomFurniture('Objeto duplicado e salvo.');
      openFurnitureEditor();
      return;
    }
  }
  toast('Sem espaço livre ao lado para duplicar.', 'warn');
}

function doorClearanceTiles() {
  const tiles = [];
  for (const room of ROOMS) {
    if (room.outdoor) continue;
    for (const d of doorTiles(room)) {
      tiles.push(d);
      tiles.push({ x: d.x, y: room.doorSide === 'bottom' ? d.y - 1 : d.y + 1 });
      tiles.push({ x: d.x, y: room.doorSide === 'bottom' ? d.y + 1 : d.y - 1 });
    }
  }
  return tiles;
}
function blocksDoorway(item) {
  if (item.type === 'rug' || item.type === 'door') return false;
  return doorClearanceTiles().some((t) => t.x >= item.x && t.x < item.x + item.w
    && t.y >= item.y && t.y < item.y + item.h);
}
function rebuildCollision() {
  for (let y = 0; y < WORLD_H; y++) for (let x = 0; x < WORLD_W; x++) blocked[y][x] = baseBlocked[y][x];
  for (const f of customFurniture) {
    if (FURNITURE_CATALOG[f.type]?.solid) blockRect(f.x, f.y, f.w, f.h);
  }
}
function syncCustomFurniture(list) {
  customFurniture = (Array.isArray(list) ? list : [])
    .filter((f) => f && FURNITURE_CATALOG[f.type] && !blocksDoorway(f))
    .map((f) => ({ ...f, custom: true }));
  furniture.length = baseFurnitureCount;
  furniture.push(...customFurniture);
  rebuildCollision();
}
async function loadCustomFurniture() {
  const boards = await loadBoards();
  if (boards && boards.tv) state.tv = boards.tv;
  if (boards && boards.roomNames) {
    for (const room of ROOMS) if (boards.roomNames[room.id]) room.name = boards.roomNames[room.id];
  }
  if (boards && Array.isArray(boards.furniture)
    && JSON.stringify(boards.furniture) !== JSON.stringify(customFurniture)
    && !editor.drag) {
    syncCustomFurniture(boards.furniture);
  }
}
async function saveCustomFurniture(message) {
  const res = await api('/api/boards', {
    method: 'POST', body: JSON.stringify({ furniture: customFurniture }),
  });
  if (!res.ok) toast('Não consegui salvar o móvel no servidor. Tente de novo.', 'warn');
  else if (res.data.configPending) toast('Móvel salvo só na memória do servidor: pode cair num redeploy.', 'warn');
  else if (message) toast(message);
  return res.ok;
}
function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}
function furniturePlacementValid(item, ignoreId = null) {
  if (item.x < 1 || item.y < 1 || item.x + item.w > WORLD_W - 1 || item.y + item.h > WORLD_H - 1) return false;
  if (blocksDoorway(item)) return false; // nunca fechar porta/passagem
  const spec = FURNITURE_CATALOG[item.type];
  for (const f of furniture) {
    if (ignoreId && f.id === ignoreId) continue;
    if (rectsOverlap(item, f)) return false;
  }
  if (!spec.wall) {
    for (let ty = item.y; ty < item.y + item.h; ty++) {
      for (let tx = item.x; tx < item.x + item.w; tx++) {
        if (baseBlocked[ty][tx]) return false;
      }
    }
  }
  return true;
}

/* Lugares de sentar/deitar derivados dos móveis reais do mapa.
   Mecânica estilo Gather: chegar perto mostra o prompt (X/toque),
   senta na cadeira certa virado pra mesa, levanta com X/toque ou
   andando, cadeira ocupada não aceita outro, sem atravessar mesa. */
function seatOccupied(seat) {
  const taken = (e) => e && Math.hypot(e.x - seat.x, e.y - seat.y) < 27;
  if (kaique.pose && Math.hypot(kaique.pose.x - seat.x, kaique.pose.y - seat.y) < 27) return true;
  if (taken(miguel)) return true;
  if (state.agents.some(taken)) return true;
  if (state.people.some((person) => person.id !== state.myId && taken(person))) return true;
  return false;
}
function seatSpots() {
  const spots = [];
  const add = (spot) => { spot.occupied = seatOccupied(spot); spots.push(spot); };
  for (const f of furniture) {
    if (f.type === 'desk' || f.type === 'boss-desk') {
      // Cadeira da mesa de trabalho: senta em frente, virado pra mesa.
      add({
        x: (f.x + f.w / 2) * TILE, y: (f.y + f.h) * TILE + 18,
        kind: 'sit', verb: 'sentar na cadeira da mesa', furniture: f, dir: 'up',
        approach: { x: (f.x + f.w / 2) * TILE, y: (f.y + f.h + 1) * TILE + 4 },
      });
      continue;
    }
    const verb = SEAT_VERB[f.type];
    if (!verb) continue;
    if (f.type === 'hammock') {
      add({
        x: (f.x + f.w / 2) * TILE, y: (f.y + f.h / 2) * TILE + 6,
        kind: 'lie', verb, furniture: f, dir: 'right',
        approach: { x: (f.x + f.w / 2) * TILE, y: (f.y + f.h) * TILE + 14 },
      });
    } else if (f.type === 'meeting-table' && f.chairs) {
      const ala = ROOMS.find((r) => r.id === 'ala-reuniao');
      meetingSeats().forEach((seat, i) => {
        // Virado pra mesa: lado norte olha pra baixo, sul pra cima,
        // cabeceira oeste pra direita, ponta leste pra esquerda.
        const dir = i === 0 ? 'right' : i === 31 ? 'left' : i <= 15 ? 'down' : 'up';
        const back = { down: [0, -1], up: [0, 1], right: [-1, 0], left: [1, 0] }[dir];
        add({
          x: seat.x, y: seat.y, kind: 'sit', verb, furniture: f, dir,
          approach: { x: seat.x + back[0] * TILE, y: seat.y + back[1] * TILE },
        });
        void ala;
      });
    } else if (f.type === 'meeting-table') {
      for (let i = 0; i < f.w; i += 2) {
        add({ x: (f.x + i) * TILE + 16, y: (f.y - 1) * TILE + 20, kind: 'sit', verb, furniture: f, dir: 'down', approach: { x: (f.x + i) * TILE + 16, y: (f.y - 2) * TILE + 4 } });
        add({ x: (f.x + i) * TILE + 16, y: (f.y + f.h) * TILE + 4, kind: 'sit', verb, furniture: f, dir: 'up', approach: { x: (f.x + i) * TILE + 16, y: (f.y + f.h + 1) * TILE + 4 } });
      }
    } else {
      const alongX = f.w >= f.h;
      const count = alongX ? f.w : f.h;
      for (let i = 0; i < count; i++) {
        const sx = (f.x + (alongX ? i : 0)) * TILE + TILE / 2;
        const sy = (f.y + (alongX ? 0 : i)) * TILE + TILE / 2 + 4;
        add({
          x: sx, y: sy, kind: 'sit', verb, furniture: f, dir: 'down',
          approach: { x: sx, y: (f.y + f.h) * TILE + 14 },
        });
      }
    }
  }
  return spots;
}
function nearestSeat(maxDist = 58) {
  let best = null; let bestDist = maxDist;
  for (const seat of seatSpots()) {
    if (seat.occupied) continue; // cadeira ocupada não aceita outro
    const d = Math.min(
      Math.hypot(seat.x - kaique.x, seat.y - kaique.y),
      Math.hypot(seat.approach.x - kaique.x, seat.approach.y - kaique.y));
    if (d < bestDist) { bestDist = d; best = seat; }
  }
  return best;
}
function takeSeat(seat) {
  if (!seat) return false;
  if (seatOccupied(seat)) { toast('🪑 Essa cadeira já está ocupada. Escolhe outra livre.', 'warn'); return false; }
  kaique.pose = { kind: seat.kind, x: seat.x, y: seat.y, verb: seat.verb, dir: seat.dir || 'down' };
  kaique.poseReturn = { ...seat.approach };
  kaique.x = seat.x; kaique.y = seat.y; kaique.dir = seat.dir || 'down';
  kaique.path = []; kaique.moving = false; pendingSeat = null;
  introFrame = false; cameraManual = false;
  toast(seat.kind === 'lie'
    ? '🏖️ Deitado na rede. X, setas ou toque para levantar.'
    : '🪑 Sentado. X, setas ou toque para levantar.');
  heartbeat();
  return true;
}
function standUp() {
  if (!kaique.pose) return;
  const back = kaique.poseReturn;
  kaique.pose = null; kaique.poseReturn = null; pendingSeat = null;
  // Levanta atrás da cadeira (lado de onde sentou), sem atravessar mesa.
  if (back && canStandAt(back.x, back.y)) { kaique.x = back.x; kaique.y = back.y; }
  else {
    outer: for (let r = 1; r <= 3; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const px = kaique.x + dx * TILE; const py = kaique.y + dy * TILE;
        if (canStandAt(px, py)) { kaique.x = px; kaique.y = py; break outer; }
      }
    }
  }
  heartbeat();
}
function goToSeat(seat) {
  if (!seat) return;
  if (seatOccupied(seat)) { toast('🪑 Essa cadeira já está ocupada. Escolhe outra livre.', 'warn'); return; }
  const nearApproach = Math.hypot(seat.approach.x - kaique.x, seat.approach.y - kaique.y) < 70;
  if (nearApproach) { takeSeat(seat); return; }
  // Anda até atrás da cadeira contornando móveis e senta ao chegar.
  const path = findPath(kaique.x, kaique.y, seat.approach.x, seat.approach.y);
  if (path.length) {
    introFrame = false; cameraManual = false;
    kaique.path = path; pendingSeat = seat;
    state.pendingOpenAgentId = null;
    return;
  }
  toast('Não consegui chegar nessa cadeira sem atravessar móvel. Chega mais perto e aperta X.', 'warn');
}

/* Editor: paleta + colocar/arrastar/girar/remover. */
function openFurnitureEditor() {
  if (isGuest()) { toast('Mobiliar o escritório é só do Kaique.'); return; }
  editor.on = true;
  currentPanel = { kind: 'furniture' };
  const selected = customFurniture.find((f) => f.id === editor.selectedId);
  openPanel('🛋️ Mobiliar o escritório', `
    <p class="muted">Escolha um móvel e <strong>clique no mapa</strong> para colocar (verde = cabe, vermelho = não cabe).
    Clique num móvel seu para selecionar e <strong>arraste</strong> para mover. <strong>R</strong> gira, <strong>Delete</strong> remove.
    Fica salvo no servidor e aparece para quem entrar. Cadeira, rede e sofá colocados já funcionam para sentar/deitar.</p>
    <div class="furniture-palette">
      ${Object.entries(FURNITURE_CATALOG).map(([type, spec]) => `
        <button class="btn btn-small ${editor.placing === type ? 'btn-primary' : ''}" data-place="${type}" type="button">
          ${spec.icon} ${spec.label}</button>`).join('')}
    </div>
    ${editor.placing ? `<p class="notice info">Colocando: <strong>${esc(FURNITURE_CATALOG[editor.placing].label)}</strong> — clique no mapa. R gira, Esc cancela.</p>` : ''}
    ${selected ? `<p class="notice info">Selecionado: <strong>${esc(FURNITURE_CATALOG[selected.type].label)}</strong> (arraste no mapa para mover)</p>
      <div class="row-actions">
        <button class="btn btn-small" id="furn-rotate" type="button">↻ Girar</button>
        <button class="btn btn-small" id="furn-duplicate" type="button">⧉ Duplicar</button>
        <button class="btn btn-small btn-danger" id="furn-remove" type="button">Remover</button>
      </div>` : ''}
    <div class="row-actions">
      <button class="btn btn-small" id="furn-undo" type="button">↩ Desfazer</button>
      <button class="btn btn-small" id="furn-redo" type="button">↪ Refazer</button>
    </div>
    <form id="room-rename-form">
      <label for="room-rename">Renomear a sala onde você está (${esc((currentRoom() || {}).name || 'corredor')})</label>
      <div class="row-actions">
        <input id="room-rename" type="text" maxlength="60" placeholder="Nome novo da sala" style="flex:1;min-width:160px">
        <button class="btn btn-small" type="submit">Renomear</button>
      </div>
    </form>
    <p class="muted">${customFurniture.length} objeto(s) colocado(s) por você. Parede/divisória bloqueia passagem; porta e piso não. Limite honesto: paredes estruturais das salas não se movem — divisórias novas sim, e o mapa editado vale no site para todo mundo que entra.</p>
    <button class="btn btn-block" id="furn-exit" type="button">Sair do modo mobiliar</button>
  `);
  $('#panel-body').querySelectorAll('[data-place]').forEach((btn) => {
    btn.addEventListener('click', () => {
      editor.placing = btn.dataset.place; editor.selectedId = null; editor.rot = 0;
      openFurnitureEditor();
    });
  });
  const rotateBtn = $('#furn-rotate');
  if (rotateBtn) rotateBtn.addEventListener('click', () => rotateSelectedFurniture());
  const dupBtn = $('#furn-duplicate');
  if (dupBtn) dupBtn.addEventListener('click', () => duplicateSelectedFurniture());
  $('#furn-undo').addEventListener('click', () => editorUndo());
  $('#furn-redo').addEventListener('click', () => editorRedo());
  $('#room-rename-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const room = currentRoom();
    const name = $('#room-rename').value.trim();
    if (!room) { toast('Entre numa sala para renomear.', 'warn'); return; }
    if (!name) return;
    room.name = name;
    const boards = await loadBoards();
    const roomNames = { ...((boards && boards.roomNames) || {}), [room.id]: name };
    const res = await api('/api/boards', { method: 'POST', body: JSON.stringify({ roomNames }) });
    toast(res.ok ? `Sala renomeada para “${name}” para todo mundo.` : 'Não consegui salvar o nome.', res.ok ? '' : 'warn');
    openFurnitureEditor();
  });
  const removeBtn = $('#furn-remove');
  if (removeBtn) removeBtn.addEventListener('click', () => removeSelectedFurniture());
  $('#furn-exit').addEventListener('click', () => { exitFurnitureEditor(); closePanel(); });
}
function exitFurnitureEditor() {
  editor.on = false; editor.placing = null; editor.selectedId = null;
  editor.ghost = null; editor.drag = null;
}
async function rotateSelectedFurniture() {
  if (editor.placing) { editor.rot = editor.rot === 90 ? 0 : 90; return; }
  const item = customFurniture.find((f) => f.id === editor.selectedId);
  if (!item) return;
  const rotated = { ...item, w: item.h, h: item.w, rot: item.rot === 90 ? 0 : 90 };
  if (!furniturePlacementValid(rotated, item.id)) { toast('Não cabe girado aí.', 'warn'); return; }
  editorSnapshot();
  Object.assign(item, rotated);
  syncCustomFurniture(customFurniture);
  await saveCustomFurniture('Móvel girado e salvo.');
  openFurnitureEditor();
}
async function removeSelectedFurniture() {
  const item = customFurniture.find((f) => f.id === editor.selectedId);
  if (!item) return;
  if (kaique.pose) standUp();
  editorSnapshot();
  syncCustomFurniture(customFurniture.filter((f) => f.id !== item.id));
  editor.selectedId = null;
  await saveCustomFurniture('Móvel removido.');
  openFurnitureEditor();
}
function editorGhostItem(world) {
  if (!editor.placing) return null;
  const spec = FURNITURE_CATALOG[editor.placing];
  const w = editor.rot === 90 ? spec.h : spec.w;
  const h = editor.rot === 90 ? spec.w : spec.h;
  return {
    type: editor.placing, rot: editor.rot, w, h,
    x: Math.round(world.x / TILE - w / 2), y: Math.round(world.y / TILE - h / 2),
  };
}
function customFurnitureAt(world) {
  return [...customFurniture].reverse().find((f) => world.x >= f.x * TILE
    && world.x <= (f.x + f.w) * TILE && world.y >= f.y * TILE - 10
    && world.y <= (f.y + f.h) * TILE) || null;
}
/* Retorna true quando o editor consumiu o evento do canvas. */
function editorPointer(kind, world) {
  if (!editor.on || viewMode === '3d') return false;
  if (kind === 'move') {
    editor.ghost = editorGhostItem(world);
    if (editor.drag) {
      const item = customFurniture.find((f) => f.id === editor.drag.id);
      if (item) {
        item.x = Math.round(world.x / TILE - editor.drag.dx);
        item.y = Math.round(world.y / TILE - editor.drag.dy);
        syncCustomFurniture(customFurniture);
      }
    }
    return Boolean(editor.placing || editor.drag);
  }
  if (kind === 'down') {
    if (editor.placing) {
      const item = editorGhostItem(world);
      if (!furniturePlacementValid(item)) { toast('Aí não cabe: parede ou outro móvel no caminho.', 'warn'); return true; }
      const placed = {
        ...item, custom: true,
        id: `movel-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      };
      editorSnapshot();
      syncCustomFurniture([...customFurniture, placed]);
      editor.selectedId = placed.id; editor.placing = null;
      saveCustomFurniture(`${FURNITURE_CATALOG[placed.type].label} colocado e salvo para todo mundo.`);
      openFurnitureEditor();
      return true;
    }
    const hit = customFurnitureAt(world);
    if (hit) {
      editor.selectedId = hit.id;
      editor.drag = { id: hit.id, dx: world.x / TILE - hit.x, dy: world.y / TILE - hit.y, fromX: hit.x, fromY: hit.y, snapshot: JSON.stringify(customFurniture) };
      openFurnitureEditor();
      return true;
    }
    return false;
  }
  if (kind === 'up' && editor.drag) {
    const item = customFurniture.find((f) => f.id === editor.drag.id);
    const from = editor.drag;
    editor.drag = null;
    if (item && (item.x !== from.fromX || item.y !== from.fromY)) {
      if (!furniturePlacementValid(item, item.id)) {
        item.x = from.fromX; item.y = from.fromY;
        syncCustomFurniture(customFurniture);
        toast('Aí não cabe: móvel voltou para onde estava.', 'warn');
      } else {
        editorHistory.undo.push(from.snapshot);
        editorHistory.redo.length = 0;
        syncCustomFurniture(customFurniture);
        saveCustomFurniture('Móvel movido e salvo.');
      }
    }
    return true;
  }
  return false;
}
function drawEditorOverlay() {
  if (!editor.on) return;
  const selected = customFurniture.find((f) => f.id === editor.selectedId);
  if (selected) {
    ctx.save();
    ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 2.5; ctx.setLineDash([6, 4]);
    ctx.strokeRect(selected.x * TILE - 3, selected.y * TILE - 3,
      selected.w * TILE + 6, selected.h * TILE + 6);
    ctx.restore();
  }
  if (editor.ghost && editor.placing) {
    const g = editor.ghost;
    const valid = furniturePlacementValid(g);
    ctx.save();
    ctx.globalAlpha = 0.75;
    drawFurnitureItem({ ...g, ghost: true });
    ctx.globalAlpha = 1;
    ctx.strokeStyle = valid ? '#22c55e' : '#ef4444'; ctx.lineWidth = 3;
    ctx.strokeRect(g.x * TILE, g.y * TILE, g.w * TILE, g.h * TILE);
    ctx.restore();
  }
}


function isBlockedTile(tx, ty) {
  if (tx < 0 || ty < 0 || tx >= WORLD_W || ty >= WORLD_H) return true;
  return blocked[ty][tx];
}

function canStandAt(px, py) {
  const r = 11;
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

// 32 lugares ao redor da mesa central da Ala de Reunião separada:
// Ella na cabeceira oeste, 15 de cada lado e 1 na ponta leste.
function meetingSeats() {
  const ala = ROOMS.find((r) => r.id === 'ala-reuniao');
  const tx = ala.x + 2;
  const ty = ala.y + 3;
  const seats = [{ x: (tx - 1) * TILE + 16, y: (ty + 1) * TILE + 12, head: true }];
  for (let i = 0; i < 15; i++) seats.push({ x: (tx + i) * TILE + 16, y: (ty - 1) * TILE + 14 });
  for (let i = 0; i < 15; i++) seats.push({ x: (tx + i) * TILE + 16, y: (ty + 3) * TILE + 4 });
  seats.push({ x: (tx + 16) * TILE + 16, y: (ty + 1) * TILE + 12 });
  return seats;
}

function homePosition(agent, indexInDept) {
  const room = roomByDept[agent.department] || ROOMS.find((r) => r.id === 'comum');
  if (agent.id === 'ella') {
    // Ao lado da mesa dela, corpo inteiro visível (não atrás da mesa).
    const desk = furniture.find((f) => f.type === 'desk'
      && f.x > room.x && f.x < room.x + room.w && f.y > room.y && f.y < room.y + room.h);
    return {
      x: (room.x + 4) * TILE + 16, y: (room.y + 3) * TILE + 26, // centro do tile, longe da parede
      deskX: desk ? (desk.x + desk.w / 2) * TILE : (room.x + 5) * TILE,
      deskY: desk ? desk.y * TILE : (room.y + 2) * TILE,
    };
  }
  const desks = furniture.filter((f) => f.type === 'desk'
    && f.x > room.x && f.x < room.x + room.w && f.y > room.y && f.y < room.y + room.h);
  if (indexInDept < desks.length) {
    const desk = desks[indexInDept];
    // Em frente à mesa: corpo inteiro visível, desenhado depois do móvel.
    return {
      x: desk.x * TILE + 32, y: (desk.y + 1) * TILE + 30,
      deskX: (desk.x + desk.w / 2) * TILE, deskY: desk.y * TILE,
    };
  }
  // Agente extra: lugar livre encostado na parede sul/norte da sala.
  const extra = indexInDept - desks.length;
  const tx = room.x + 2 + (extra % Math.max(1, room.w - 4));
  const ty = room.doorSide === 'bottom' ? room.y + room.h - 2 : room.y + 1;
  return {
    x: tx * TILE + 16, y: ty * TILE + 4,
    deskX: tx * TILE + 16, deskY: (ty - 1) * TILE,
  };
}

/* ================= Status derivado das tarefas reais ================= */

function agentStatusLabel(agent) {
  const task = currentTask(agent.id);
  const base = STATUS_INFO[agentStatus(agent.id)].label;
  return task ? `${base} — ${task.status}: ${task.title}` : `${base} — sem tarefa aberta`;
}
const liveBalloons = new Map(); // agentId -> {text, until}
function setLiveBalloon(agentId, text, ms = 9000) {
  liveBalloons.set(agentId, { text, until: Date.now() + ms });
}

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


/* ===== Transparência ao vivo: só passos reais registrados =====
   A fila grava history/currentStep na tarefa ao começar, avançar e
   concluir. Sem registro, a interface diz isso — nunca inventa etapa. */
function taskHistory(task) {
  return Array.isArray(task && task.history) ? task.history.filter((h) => h && (h.note || h.url)) : [];
}
function taskCurrentStep(task) {
  if (!task) return '';
  if (task.currentStep) return task.currentStep;
  const last = [...taskHistory(task)].reverse()
    .find((h) => ['inicio', 'etapa', 'bloqueio', 'aprovacao', 'concluida'].includes(h.kind) && h.note);
  return last ? last.note : '';
}
function formatLiveTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  });
}
function liveStepLabel(kind) {
  return {
    criada: 'Criada', inicio: 'Começou', etapa: 'Etapa', status: 'Status',
    resultado: 'Resultado', passada: 'Passagem', bloqueio: 'Bloqueio',
    aprovacao: 'Aprovação', concluida: 'Concluída', arquivada: 'Arquivada',
    desarquivada: 'Desarquivada',
  }[kind] || 'Registro';
}
function taskTimelineHtml(task, limit = 8) {
  const entries = [...taskHistory(task)].reverse().slice(0, limit);
  if (!entries.length) return '<p class="muted">Sem atividade registrada agora nesta tarefa.</p>';
  return `<ol class="live-timeline">${entries.map((entry) => `
    <li>
      <span class="live-time">${esc(formatLiveTime(entry.at))}</span>
      <span><strong>${esc(liveStepLabel(entry.kind))}:</strong> ${esc(entry.note || 'Registro atualizado.')}
      ${entry.url ? ` <a href="${esc(entry.url)}" target="_blank" rel="noopener">ver prova</a>` : ''}</span>
    </li>`).join('')}</ol>`;
}
function taskLiveHtml(task, { timelineLimit = 6 } = {}) {
  if (!task) return '<p class="muted">Sem atividade registrada agora.</p>';
  const step = taskCurrentStep(task);
  return `
    <div class="live-now">
      <p><strong>Tarefa atual:</strong> ${esc(task.title)}</p>
      <p><strong>Etapa atual:</strong> ${step ? esc(step) : 'sem etapa registrada ainda — a fila ainda não gravou o passo atual.'}</p>
      ${task.stepUpdatedAt ? `<p class="muted">Último registro: ${esc(formatLiveTime(task.stepUpdatedAt))}</p>` : ''}
      ${task.result ? `<p><strong>Resultado:</strong> ${esc(task.result)}</p>` : ''}
      ${task.resultUrl ? `<p><a href="${esc(task.resultUrl)}" target="_blank" rel="noopener">Abrir resultado/prova</a></p>` : ''}
      ${task.audioUrl ? `<audio class="live-audio" controls preload="metadata" src="${esc(task.audioUrl)}"></audio>` : ''}
      <h4>Últimas ações reais</h4>
      ${taskTimelineHtml(task, timelineLimit)}
    </div>`;
}
function agentLiveSpeech(agent) {
  const task = currentTask(agent.id);
  const first = agent.name.split(' ')[0];
  if (!task) {
    const last = agentTasks(agent.id)
      .flatMap((t) => taskHistory(t).map((h) => ({ ...h, taskTitle: t.title })))
      .sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
    return last
      ? `Oi, Kaique. Aqui é ${first}. Agora estou sem tarefa aberta. Meu último registro real foi: ${last.note}`
      : `Oi, Kaique. Aqui é ${first}. Estou sem atividade registrada agora. Pode me delegar uma tarefa.`;
  }
  const step = taskCurrentStep(task);
  const status = TASK_STATUS[task.status] || task.status;
  return step
    ? `Oi, Kaique. Aqui é ${first}. Minha tarefa atual é ${task.title}. Status: ${status}. Etapa registrada agora: ${step}`
    : `Oi, Kaique. Aqui é ${first}. Minha tarefa atual é ${task.title}. Status: ${status}. Ainda não há etapa registrada pela fila, então não vou inventar o passo atual.`;
}
async function hearAgentLive(agentId) {
  const agent = state.agents.find((a) => a.id === agentId)
    || (agentId === 'miguel' ? miguel : null);
  if (!agent) return;
  const line = agentId === 'miguel'
    ? `Oi, Kaique. Aqui é Miguel Costa. ${miguelBalloonText()}`
    : agentLiveSpeech(agent);
  const voice = await speakAs(agentId, line, { force: true });
  toast(voice.spoke
    ? `${agent.name.split(' ')[0]} falou o status real (${voiceSourceLabel(voice.source, voice.profile)}).`
    : 'Sem síntese de voz neste navegador.', voice.spoke ? '' : 'warn');
}
function openLivePanel(agentId = '') {
  currentPanel = { kind: 'live', agentId };
  if (isGuest()) {
    openPanel('🔴 Ao vivo', '<p class="muted">Você está visitando o escritório. O painel ao vivo das tarefas é só do Kaique.</p>');
    return;
  }
  const working = state.agents
    .map((agent) => ({ agent, task: currentTask(agent.id) }))
    .filter((item) => item.task)
    .sort((a, b) => String(b.task.stepUpdatedAt || b.task.updatedAt)
      .localeCompare(String(a.task.stepUpdatedAt || a.task.updatedAt)));
  const recent = state.tasks.flatMap((task) => taskHistory(task).map((entry) => ({ ...entry, task })))
    .sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 40);
  const focused = agentId ? working.filter((item) => item.agent.id === agentId) : working;
  openPanel(agentId ? `🔴 Ao vivo · ${esc((state.agents.find((a) => a.id === agentId) || {}).name || '')}` : '🔴 Ao vivo — o que a equipe está fazendo', `
    <p class="muted">Aqui aparece só o que a fila registrou de verdade: tarefa, etapa atual, horário e prova. Sem registro, aparece “sem atividade registrada agora”.</p>
    <h3>Quem está com tarefa agora (${focused.length})</h3>
    ${focused.length ? focused.map(({ agent, task }) => `
      <article class="task-card live-card">
        <strong>${esc(agent.name)} · ${esc(agent.department)}</strong>
        ${taskLiveHtml(task, { timelineLimit: 5 })}
        <div class="actions">
          <button class="btn btn-primary btn-small" data-live-hear="${esc(agent.id)}" type="button">🔊 Ouvir ${esc(agent.name.split(' ')[0])} falando agora</button>
          <button class="btn btn-small" data-live-agent="${esc(agent.id)}" type="button">Abrir agente</button>
        </div>
      </article>`).join('')
      : (agentId && state.agents.find((a) => a.id === agentId)
        ? agentScreenHtml(state.agents.find((a) => a.id === agentId))
        : '<p class="muted">Sem atividade registrada agora.</p>')}
    <h3>Últimas ações reais da equipe</h3>
    ${recent.length ? `<ol class="live-timeline">${recent.map((entry) => `
      <li>
        <span class="live-time">${esc(formatLiveTime(entry.at))}</span>
        <span><strong>${esc(entry.task.agentName || entry.task.agentId)}:</strong> ${esc(entry.note || liveStepLabel(entry.kind))}
        <span class="muted">(${esc(entry.task.title)})</span>
        ${entry.url ? ` <a href="${esc(entry.url)}" target="_blank" rel="noopener">ver prova</a>` : ''}</span>
      </li>`).join('')}</ol>`
      : '<p class="muted">Sem atividade registrada agora.</p>'}
  `);
  $('#panel-body').querySelectorAll('[data-live-hear]').forEach((btn) => {
    btn.addEventListener('click', () => hearAgentLive(btn.dataset.liveHear));
  });
  $('#panel-body').querySelectorAll('[data-live-agent]').forEach((btn) => {
    btn.addEventListener('click', () => openAgentPanel(btn.dataset.liveAgent));
  });
}

/* ===== Estúdio Podka: episódios são tarefas reais da Ella =====
   Status do episódio deriva da tarefa: a_fazer = a gravar,
   em_andamento = gravando (NO AR aceso, Ella no estúdio com o Miguel),
   aguardando_aprovacao = gravado aguardando publicação,
   concluida = gravado/publicado (resultado/link na tarefa). */
const PODKA_MARKER = '[podka-episode]';
const PODKA_STATUS = {
  a_fazer: 'A gravar', em_andamento: 'Gravando',
  aguardando_aprovacao: 'Gravado · aguardando publicação', concluida: 'Gravado/publicado',
};
function studioRoom() { return ROOMS.find((r) => r.id === 'estudio-podka'); }
function podkaSeats() {
  const st = studioRoom();
  return {
    ella: { x: (st.x + 4) * TILE + 10, y: (st.y + 5) * TILE + 16 },
    miguel: { x: (st.x + 16) * TILE - 10, y: (st.y + 5) * TILE + 16 },
  };
}
const miguel = {
  id: 'miguel', name: 'Miguel Costa',
  x: 0, y: 0, dir: 'left', walkPhase: 0, moving: false, path: [],
  appearance: { shirt: '#111111', hair: '#2a1a12', skin: '#c68863', hairStyle: 'cacheado' },
};
function miguelHome() {
  const mig = ROOMS.find((r) => r.id === 'sala-miguel');
  return { x: (mig.x + 3) * TILE + 16, y: (mig.y + 4) * TILE + 10 };
}
miguel.x = miguelHome().x;
miguel.y = miguelHome().y;
function isPodkaTask(task) {
  return Boolean(task) && (String(task.description || '').includes(PODKA_MARKER)
    || /^podka[:\s]/i.test(task.title || ''));
}
function podkaTasks() {
  return state.tasks.filter(isPodkaTask)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}
function recordingTask() {
  return podkaTasks().find((t) => t.status === 'em_andamento') || null;
}
function syncPodkaVisuals() {
  const ella = state.agents.find((a) => a.id === 'ella');
  if (!ella || state.activeMeetingId) return;
  const seat = podkaSeats().ella;
  const miguelSeat = podkaSeats().miguel;
  if (recordingTask()) {
    // Ella pega o Miguel (que trabalha junto dela na Diretoria) e os
    // dois andam juntos até o estúdio, onde ficam gravando.
    ellaRound.queue.length = 0;
    if (Math.hypot(ella.x - seat.x, ella.y - seat.y) > 26 && !ella.path.length) {
      ella.path = findPath(ella.x, ella.y, seat.x, seat.y);
    }
    if (Math.hypot(miguel.x - miguelSeat.x, miguel.y - miguelSeat.y) > 26 && !miguel.path.length) {
      miguel.path = findPath(miguel.x, miguel.y, miguelSeat.x, miguelSeat.y);
    }
    if (!ella.path.length) ella.dir = 'right';
    if (!miguel.path.length) miguel.dir = 'left';
  } else {
    if (Math.hypot(ella.x - seat.x, ella.y - seat.y) < 110
      && ellaRound.phase === 'idle' && !ella.path.length) {
      ella.path = findPath(ella.x, ella.y, ella.homeX, ella.homeY);
    }
    const home = miguelHome();
    if (Math.hypot(miguel.x - miguelSeat.x, miguel.y - miguelSeat.y) < 110
      && !miguel.path.length) {
      miguel.path = findPath(miguel.x, miguel.y, home.x, home.y);
    }
    if (!miguel.path.length && Math.hypot(miguel.x - home.x, miguel.y - home.y) < 30) miguel.dir = 'down';
  }
}
function miguelBalloonText() {
  const rec = recordingTask();
  if (rec) return taskCurrentStep(rec) ? `🎙️ ${taskCurrentStep(rec)}` : `🎙️ Gravando com a Ella: ${rec.title.replace(/^Podka:\s*/i, '')}`;
  const next = podkaTasks().find((t) => t.status === 'a_fazer');
  if (next) return `Pronto pra gravar: ${next.title.replace(/^Podka:\s*/i, '')}`;
  return 'Bora gravar o próximo Podka?';
}

function workStation(agent, task) {
  if (isPodkaTask(task)) return podkaSeats().ella;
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
  if (!agent) return;
  summonedUntil.delete(agent.id);
  // Ella em reunião/gravação fica onde está; fora disso, tarefa dela
  // também a leva pra mesa dela, igual aos demais agentes.
  if (agent.id === 'ella' && (state.activeMeetingId || recordingTask())) return;
  if (state.activeMeetingId) return; // em reunião, todos ficam na sala
  resting.delete(agent.id);
  const spot = workStation(agent, task);
  if (Math.hypot(agent.x - spot.x, agent.y - spot.y) > 24) {
    agent.path = findPath(agent.x, agent.y, spot.x, spot.y);
  }
}

function queueEllaRound(agentId, title) {
  if (agentId === 'ella' || state.activeMeetingId || recordingTask()) return;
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
        if (agent && !(agent.id === 'ella' && recordingTask())) {
          // Nada de teleporte: o bonequinho anda até a mesa dele.
          sendAgentToWork(agent, task);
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
      if (!agent || (summonedUntil.get(agent.id)||0) < Date.now()) sendAgentToWork(agent, task);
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
  syncPodkaVisuals();
}

function updateEllaRound(dt) {
  const ella = state.agents.find((a) => a.id === 'ella');
  if (!ella || state.activeMeetingId || recordingTask()) return;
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

/* ===== Descanso da equipe: agente livre pode ir descansar =====
   Status real: só quem está livre (sem tarefa aberta) descansa, com
   balão de descanso; recebeu tarefa, volta correndo para a mesa. */
const restSpots = () => {
  const lazer = ROOMS.find((r) => r.id === 'area-lazer');
  const descanso = ROOMS.find((r) => r.id === 'sala-descanso');
  const verde = ROOMS.find((r) => r.id === 'area-verde');
  return [
    { x: (lazer.x + 14) * TILE, y: (lazer.y + 7) * TILE, label: 'Descansando no lazer 🎮' },
    { x: (lazer.x + 6) * TILE, y: (lazer.y + 7) * TILE, label: 'Jogando um pouquinho 🃏' },
    { x: (descanso.x + 7) * TILE, y: (descanso.y + 5) * TILE, label: 'Descomprimindo 🌿' },
    { x: (descanso.x + 14) * TILE, y: (descanso.y + 8) * TILE, label: 'Recarregando no puff ☕' },
    { x: (verde.x + 10) * TILE + 16, y: (verde.y + 7) * TILE + 6, label: 'Deitado na rede da área verde 🏖️', pose: 'lie' },
    { x: (verde.x + 12) * TILE, y: (verde.y + 29) * TILE, label: 'Descansando no banco 🌳', pose: 'sit' },
    { x: (verde.x + 5) * TILE + 16, y: (verde.y + 35) * TILE, label: 'Piquenique na área verde 🧺', pose: 'sit' },
  ];
};
const resting = new Map(); // agentId -> {spot, until}
let restTimer = 0;
function syncRestVisuals(dt) {
  if (state.activeMeetingId) return; // ninguém sai pra descansar na reunião
  restTimer -= dt;
  const spots = restSpots();
  for (const agent of state.agents) {
    if (agent.id === 'ella') continue;
    const busy = currentTask(agent.id);
    if (busy && resting.has(agent.id)) {
      resting.delete(agent.id);
      agent.restPose = null;
      sendAgentToWork(agent, busy); // volta correndo pra mesa
    }
  }
  if (restTimer > 0) return;
  restTimer = 20;
  const free = state.agents.filter((a) => a.id !== 'ella' && !currentTask(a.id)
    && !resting.has(a.id) && !a.path.length && (summonedUntil.get(a.id)||0) < Date.now());
  const now = Date.now();
  for (const [id, rest] of resting) {
    if (now > rest.until) {
      resting.delete(id);
      const rested = state.agents.find((a) => a.id === id);
      if (rested) rested.restPose = null;
      const agent = state.agents.find((a) => a.id === id);
      if (agent && !currentTask(id)) agent.path = findPath(agent.x, agent.y, agent.homeX, agent.homeY);
    }
  }
  // Até 4 descansando por vez, rodízio entre os livres.
  if (resting.size < 4 && free.length) {
    const agent = free[Math.floor(Math.random() * free.length)];
    const spot = spots[Math.floor(Math.random() * spots.length)];
    resting.set(agent.id, { spot, until: now + 90_000 });
    agent.restPose = spot.pose || null;
    agent.path = findPath(agent.x, agent.y, spot.x, spot.y);
  }
}

/* ===== Ella sempre achável (bug 17/12: presa na Sala de Reunião) =====
   Onde ela está e o que faz vai pro HUD/balão; posição inválida volta
   pra sala dela; sem reunião ativa ninguém fica preso na Ala; reunião
   ativa = Ella na cabeceira presidindo; encerrou = volta andando. */
let ellaReturningHome = false;
let positionWatchTimer = 0;
function roomNameAt(px, py) {
  const room = roomAtTile(Math.floor(px / TILE), Math.floor(py / TILE));
  return room ? room.name : 'corredor';
}
function ellaWhereabouts() {
  const ella = state.agents.find((a) => a.id === 'ella');
  if (!ella) return 'carregando…';
  const room = roomNameAt(ella.x, ella.y);
  if (state.activeMeetingId) return ella.moving ? `${room} · indo presidir a reunião 🚶` : `${room} · presidindo a reunião 🔴`;
  if (recordingTask()) return `${room} · gravando o Podka 🎙️`;
  if (ellaRound.current) return `${room} · delegando pra ${ellaRound.current.agentName}`;
  if ((summonedUntil.get('ella') || 0) > Date.now()) {
    return ella.moving ? `${room} · vindo até você 🚶` : `${room} · com você 👋`;
  }
  if (ellaReturningHome && ella.moving) return `${room} · voltando pra sala dela 🚶`;
  const task = currentTask('ella');
  if (task) return `${room} · ${STATUS_INFO[agentStatus('ella')].label.toLowerCase()}: ${task.title}`;
  return `${room} · livre`;
}
function agentHomeSpot(agent) {
  return agent.id === 'miguel' ? miguelHome() : { x: agent.homeX, y: agent.homeY };
}
function sendAgentHome(agent, { balloon = false } = {}) {
  const home = agentHomeSpot(agent);
  resting.delete(agent.id);
  agent.restPose = null;
  if (Math.hypot(agent.x - home.x, agent.y - home.y) < 26) {
    agent.path = []; agent.moving = false;
    if (agent.id === 'ella') ellaReturningHome = false;
    return;
  }
  const path = findPath(agent.x, agent.y, home.x, home.y);
  if (path.length) {
    agent.path = path;
    agent.seatDir = 'down';
    if (agent.id === 'ella') {
      ellaReturningHome = true;
      if (balloon) setLiveBalloon('ella', 'Voltando pra minha sala, Kaique 🚶', 9000);
    }
  } else {
    // Sem rota (posição inválida/presa): recoloca na sala dela pra
    // nunca sumir de novo. Último recurso, só quando andar é impossível.
    agent.x = home.x; agent.y = home.y; agent.path = []; agent.moving = false;
    agent.dir = 'down';
    if (agent.id === 'ella') ellaReturningHome = false;
  }
}
function returnEveryoneHome() {
  for (const agent of state.agents) {
    if (!currentTask(agent.id)) sendAgentHome(agent, { balloon: agent.id === 'ella' });
  }
  sendAgentHome(miguel);
}
function syncAgentPositions(dt) {
  positionWatchTimer -= dt;
  if (positionWatchTimer > 0) return;
  positionWatchTimer = 1.6;
  const ella = state.agents.find((a) => a.id === 'ella');
  // 1) Posição inválida (fora do mapa, dentro de parede/móvel, NaN)
  //    volta pra sala — ninguém some dentro da parede.
  for (const agent of [...state.agents, miguel]) {
    if (resting.has(agent.id)) continue;
    const invalid = !Number.isFinite(agent.x) || !Number.isFinite(agent.y)
      || agent.x < TILE || agent.y < TILE
      || agent.x > (WORLD_W - 1) * TILE || agent.y > (WORLD_H - 1) * TILE
      || !canStandAt(agent.x, agent.y);
    if (invalid && !(agent.path && agent.path.length)) sendAgentHome(agent);
    else if (invalid && agent.id === 'ella') sendAgentHome(agent);
  }
  if (!ella) return;
  if (ellaReturningHome && !ella.moving && !(ella.path && ella.path.length)) {
    ellaReturningHome = false;
  }
  const summoned = (summonedUntil.get('ella') || 0) > Date.now();
  if (state.activeMeetingId) {
    // Reunião ativa: Ella preside na cabeceira da Sala de Reunião.
    const head = meetingSeats()[0];
    if (!ella.moving && !(ella.path && ella.path.length)
      && Math.hypot(ella.x - head.x, ella.y - head.y) > 30 && !summoned) {
      ella.path = findPath(ella.x, ella.y, head.x, head.y);
      ella.seatDir = 'right';
    }
  } else {
    // Sem reunião: ninguém fica preso na Ala de Reunião.
    const ala = ROOMS.find((r) => r.id === 'ala-reuniao');
    for (const agent of [...state.agents, miguel]) {
      const inAla = roomAtTile(Math.floor(agent.x / TILE), Math.floor(agent.y / TILE))?.id === ala.id;
      const task = agent.id === 'miguel' ? null : currentTask(agent.id);
      const meetingTask = task && /reuni[aã]o|meeting/i.test(`${task.title} ${task.description || ''}`);
      if (inAla && !agent.moving && !(agent.path && agent.path.length)
        && (summonedUntil.get(agent.id) || 0) < Date.now() && !meetingTask) {
        sendAgentHome(agent, { balloon: agent.id === 'ella' });
      }
    }
    // Ella livre, sem ronda/gravação/chamado/tarefa: fica na sala dela.
    const ellaBusy = recordingTask() || ellaRound.current || currentTask('ella') || summoned
      || ella.moving || (ella.path && ella.path.length)
      || (currentPanel && currentPanel.kind === 'direct-chat' && currentPanel.agentId === 'ella');
    if (!ellaBusy && roomNameAt(ella.x, ella.y) !== 'Sala da Ella') {
      sendAgentHome(ella, { balloon: true });
    }
  }
  updateEllaHud();
  updateSoundBar();
}

function agentBalloonText(agent) {
  const inAla = roomAtTile(Math.floor(agent.x / TILE), Math.floor(agent.y / TILE))?.id === 'ala-reuniao';
  if (inAla && state.speakingAgentId !== agent.id && agent.id !== 'ella') return null;
  // Um balão por vez: quem fala aparece, os outros não empilham texto.
  if (state.speakingAgentId && state.speakingAgentId !== agent.id) return null;
  const live = liveBalloons.get(agent.id);
  if (live && live.until > Date.now()) return live.text;
  if (agent.id === 'ella' && state.activeMeetingId && !agent.moving) {
    return 'Presidindo a reunião aqui, Kaique 📋';
  }
  if (agent.id === 'ella' && ellaReturningHome && agent.moving) {
    return 'Voltando pra minha sala 🚶';
  }
  if (agent.id === 'ella' && recordingTask()) {
    const step = taskCurrentStep(recordingTask());
    return step ? `🎙️ ${step}` : '🎙️ Gravando o Podka com o Miguel';
  }
  if (agent.id === 'ella' && ellaRound.current && ellaRound.phase !== 'return') {
    return `Delegando para ${ellaRound.current.agentName}: ${ellaRound.current.title}`;
  }
  if ((celebrateUntil.get(agent.id) || 0) > Date.now()) return '🎉 Tarefa concluída!';
  if ((summonedUntil.get(agent.id) || 0) > Date.now() && !agent.path.length) return 'Cheguei, Kaique! 👋';
  if (resting.has(agent.id) && !currentTask(agent.id)) return resting.get(agent.id).spot.label;
  const task = currentTask(agent.id);
  if (agent.moving && (summonedUntil.get(agent.id) || 0) > Date.now()) return 'Tô indo até você, Kaique! 🚶';
  if (!task) return null;
  if (agent.moving) return `Indo pra mesa: ${task.title} 🚶`;
  const step = taskCurrentStep(task);
  const lastEntry = [...taskHistory(task)].reverse()[0];
  if (lastEntry && lastEntry.kind === 'bloqueio') return `⛔ Bloqueado: ${lastEntry.note || task.title}`;
  if (task.status === 'em_andamento') return step ? `▶ ${step}` : `Fazendo: ${task.title} (sem etapa registrada)`;
  if (task.status === 'aguardando_aprovacao') return step ? `⏳ ${step}` : `Aguardando aprovação: ${task.title}`;
  if (task.status === 'a_fazer') return step ? `▶ ${step}` : `Na fila: ${task.title}`;
  return null;
}

/* ===== Telinha do computador na mesa do agente =====
   Ao delegar, o agente caminha até a mesa, senta e a tela acende
   mostrando SÓ o que a fila registrou de verdade: tarefa, etapa
   atual, últimas ações e resultado/link. Sem etapa registrada, a
   tela diz "aguardando registro" — nada simulado. Clique na tela
   abre o painel Ao vivo daquele agente. Convidado não vê conteúdo. */
function deskDisplayTask(agentId) {
  const open = currentTask(agentId);
  if (open) return open;
  // Recém-concluída: a tela mostra o resultado por 1 minuto.
  const done = state.tasks
    .filter((t) => t.agentId === agentId && t.status === 'concluida')
    .sort((a, b) => String(b.stepUpdatedAt || b.updatedAt)
      .localeCompare(String(a.stepUpdatedAt || a.updatedAt)))[0];
  if (!done) return null;
  const at = new Date(done.stepUpdatedAt || done.updatedAt).getTime();
  return Number.isFinite(at) && Date.now() - at < 60_000 ? done : null;
}
function agentAtDesk(agent, task) {
  if (!agent || agent.moving || (agent.path && agent.path.length)) return false;
  const spot = workStation(agent, task);
  return Math.hypot(agent.x - spot.x, agent.y - spot.y) < 42;
}
function deskScreenRect(agent) {
  if (isGuest()) return null;
  const task = deskDisplayTask(agent.id);
  const selected = state.screenAgentId === agent.id || state.panelAgentId === agent.id;
  if (!task && !selected) return null;
  if (task && !selected && !agentAtDesk(agent, task)) return null;
  const w = 116; const h = 78;
  const cx = agent.deskX ?? agent.homeX;
  // Ao lado e acima da mesa: não cobre a cabeça nem o nome do agente.
  const top = (agent.deskY ?? agent.homeY - TILE) - h - 18;
  return { x: cx + 10, y: top, w, h, task };
}
function wrapCanvasText(text, maxWidth, maxLines) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth || !line) line = next;
    else { lines.push(line); line = word; if (lines.length >= maxLines) break; }
  }
  if (lines.length < maxLines && line) lines.push(line);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    lines[maxLines - 1] = `${lines[maxLines - 1].replace(/…$/, '')}…`;
  }
  return lines;
}
function drawDeskScreens() {
  for (const agent of state.agents) {
    const rect = deskScreenRect(agent);
    if (!rect) continue;
    const { task } = rect;
    const step = task ? taskCurrentStep(task) : '';
    const statusInfo = !task ? ['🟢 LIVRE', '#22c55e'] : {
      a_fazer: ['NA FILA', '#f59e0b'],
      em_andamento: ['● TRABALHANDO', '#22c55e'],
      aguardando_aprovacao: ['⏳ AGUARDANDO APROVAÇÃO', '#f59e0b'],
      concluida: ['✓ CONCLUÍDA', '#22d3ee'],
    }[task.status] || [String(task.status || '').toUpperCase(), '#94a3b8'];
    ctx.save();
    // Monitor aceso sobre a mesa.
    ctx.fillStyle = 'rgba(2,6,23,.35)';
    ctx.beginPath(); ctx.roundRect(rect.x + 3, rect.y + 4, rect.w, rect.h, 7); ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath(); ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 7); ctx.fill();
    ctx.strokeStyle = statusInfo[1]; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 7); ctx.stroke();
    ctx.fillStyle = '#0b1e3a';
    ctx.beginPath(); ctx.roundRect(rect.x + 4, rect.y + 4, rect.w - 8, rect.h - 8, 5); ctx.fill();
    // Suporte do monitor ligando a tela à mesa do agente.
    ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(rect.x + 18, rect.y + rect.h);
    ctx.lineTo((agent.deskX ?? agent.homeX), (agent.deskY ?? agent.homeY - TILE) + 8);
    ctx.stroke();
    const tx = rect.x + 8;
    const maxW = rect.w - 16;
    ctx.textAlign = 'left';
    ctx.fillStyle = statusInfo[1];
    ctx.font = '800 7.5px Arial, sans-serif';
    ctx.fillText(`${statusInfo[0]} · ${agent.name.split(' ')[0]}`, tx, rect.y + 13);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 8.5px Arial, sans-serif';
    let ly = rect.y + 24;
    for (const line of wrapCanvasText(task ? task.title : 'Sem tarefa agora', maxW, 2)) {
      ctx.fillText(line, tx, ly); ly += 10;
    }
    ctx.font = '400 8px Arial, sans-serif';
    ctx.fillStyle = step ? '#7dd7f0' : '#fbbf24';
    const lastDone = !task ? state.tasks
      .filter((t) => t.agentId === agent.id && t.status === 'concluida')
      .sort((a, b) => String(b.stepUpdatedAt || b.updatedAt)
        .localeCompare(String(a.stepUpdatedAt || a.updatedAt)))[0] : null;
    const stepText = !task
      ? (lastDone ? `Última entrega: ${lastDone.title}` : 'Livre — nenhuma atividade registrada')
      : (task.status === 'concluida' && task.result
        ? task.result
        : (step || 'aguardando registro…'));
    for (const line of wrapCanvasText(stepText, maxW, 2)) {
      if (ly > rect.y + rect.h - 16) break;
      ctx.fillText(line, tx, ly); ly += 9.5;
    }
    // Última ação real registrada (histórico), quando houver.
    const last = task ? [...taskHistory(task)].reverse()
      .find((entry) => entry.note && entry.note !== step) : null;
    ctx.font = '400 7px Arial, sans-serif';
    ctx.fillStyle = '#94a3b8';
    if (last && ly <= rect.y + rect.h - 8) {
      const when = formatLiveTime(last.at);
      const line = wrapCanvasText(`${when ? `${when} · ` : ''}${last.note}`, maxW, 1)[0] || '';
      ctx.fillText(line, tx, rect.y + rect.h - 7);
    } else if (task && (task.resultUrl || task.audioUrl)) {
      ctx.fillStyle = '#22d3ee';
      ctx.fillText('🔗 resultado/prova no Ao vivo', tx, rect.y + rect.h - 7);
    }
    ctx.restore();
  }
}
function deskScreenHit(world) {
  for (const agent of state.agents) {
    const rect = deskScreenRect(agent);
    if (rect && world.x >= rect.x && world.x <= rect.x + rect.w
      && world.y >= rect.y && world.y <= rect.y + rect.h + 9) return agent;
  }
  return null;
}

function agentTasks(agentId) {
  return state.tasks.filter((t) => t.agentId === agentId);
}

/* ================= Desenho do mapa ================= */

const canvas = $('#map');
const ctx = canvas.getContext('2d');
const decodeLogoImg = new Image(); decodeLogoImg.src = '/assets/decode-logo.svg';
const decodeSymbolImg = new Image(); decodeSymbolImg.src = '/assets/decode-symbol.svg';
const podkaLogoImg = new Image(); podkaLogoImg.src = '/assets/podka-logo.svg';
const minimap = $('#minimap');
const mmCtx = minimap.getContext('2d');

function resizeCanvas() {
  const rect = canvas.parentElement.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(rect.width * dpr));
  canvas.height = Math.max(1, Math.round(rect.height * dpr));
  canvas.dataset.dpr = dpr;
}
function onViewportChange() {
  resizeCanvas();
  // Painel arrastado/redimensionado no computador guarda posição inline;
  // ao virar celular ele volta a ser bottom-sheet do CSS.
  if (document.documentElement.classList.contains('is-phone')) {
    const panel = $('#panel');
    if (panel) panel.removeAttribute('style');
  }
  // Redimensionar/rotacionar antes de andar mantém o enquadramento
  // inicial cabendo no novo tamanho; depois de andar, a câmera segue
  // o Kaique normalmente e a posição não é tocada.
  if (introFrame && !$('#app').hidden) frameInitial();
}
window.addEventListener('resize', onViewportChange);
window.addEventListener('orientationchange', () => {
  setTimeout(onViewportChange, 80);
  setTimeout(onViewportChange, 350);
});
// Safari iOS: barra de endereço e teclado mudam a altura visível sem
// sempre disparar resize da janela — visualViewport avisa.
if (window.visualViewport) window.visualViewport.addEventListener('resize', onViewportChange);

function currentRoom() {
  return roomAtTile(Math.floor(kaique.x / TILE), Math.floor(kaique.y / TILE)) || null;
}

function roomAtTile(tx, ty) {
  return ROOMS.find((r) => tx > r.x && tx < r.x + r.w - 1 && ty > r.y && ty < r.y + r.h - 1);
}

// Área privada (estilo Gather): Diretoria, Sala do Big Boss, Estúdio
// Podka e Ala de Reunião. Dentro de uma, áudio/vídeo/tela só com quem
// está na MESMA área — parede separa de verdade, não só distância.
function privateRoomAt(px, py) {
  const room = roomAtTile(Math.floor(px / TILE), Math.floor(py / TILE));
  return room && room.private ? room : null;
}
function canHearPerson(person) {
  const mine = privateRoomAt(kaique.x, kaique.y);
  const theirs = privateRoomAt(person.x, person.y);
  if (mine || theirs) return Boolean(mine && theirs && mine.id === theirs.id);
  return true;
}
let lastPrivateRoomId = null;
function updatePrivateBanner() {
  const banner = $('#private-banner');
  if (!banner) return;
  const room = privateRoomAt(kaique.x, kaique.y);
  const id = room ? room.id : null;
  if (id === lastPrivateRoomId) return;
  lastPrivateRoomId = id;
  banner.hidden = !room;
  if (room) {
    banner.innerHTML = `🔒 Área privada · <strong>${esc(room.name)}</strong> — só quem está aqui ouve e vê você`;
  }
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
      if (room && room.outdoor) {
        // Grama com caminho de pedra ligando o portão aos bancos.
        const onPath = tx === room.x + 8 || tx === room.x + 9 || (ty >= 43 && ty <= 46 && tx < room.x + 10);
        ctx.fillStyle = onPath ? '#cbb98f' : ((tx + ty) % 2 === 0 ? '#4a7c43' : '#426f3b');
        ctx.fillRect(tx * TILE, ty * TILE, TILE, TILE);
        if (!onPath && (tx * 7 + ty * 13) % 11 === 0) {
          ctx.fillStyle = '#f6c177';
          ctx.beginPath(); ctx.arc(tx * TILE + 10, ty * TILE + 12, 2.4, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(tx * TILE + 22, ty * TILE + 22, 2, 0, Math.PI * 2); ctx.fill();
        }
      } else if (room) {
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
    if (room.outdoor) continue;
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
    const signOffset = 10;
    const cx = room.x * TILE + signOffset + w / 2;
    ctx.fillStyle = room.id === 'estudio-podka' ? '#7c2d12' : '#0b1e3a';
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, cy - 12 * signScale, w, 23 * signScale, 7 * signScale);
    ctx.fill();
    ctx.fillStyle = room.id === 'estudio-podka' ? '#f97316' : '#22d3ee';
    ctx.fillRect(cx - w / 2, cy + 8 * signScale, w, 3 * signScale);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(room.id === 'estudio-podka' ? '🎙 Estúdio Podka' : room.name, cx, cy + 3 * signScale);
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
      if (decodeSymbolImg.complete && decodeSymbolImg.naturalWidth) {
        ctx.save();
        ctx.beginPath(); ctx.roundRect(x + w / 2 - 52, y + 7, 20, 20, 5); ctx.clip();
        ctx.drawImage(decodeSymbolImg, x + w / 2 - 52, y + 7, 20, 20);
        ctx.restore();
      }
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 11px Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('DECODE', x + w / 2 - 27, y + 21);
      ctx.textAlign = 'center';
    }
  } else if (f.type === 'decode-sign') {
    // Placa preta arredondada na parede da recepção com o logo real da Decode.
    ctx.fillStyle = '#000000';
    ctx.beginPath(); ctx.roundRect(x + 6, y + 3, w - 12, h - 6, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(34,211,238,.55)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(x + 6, y + 3, w - 12, h - 6, 10); ctx.stroke();
    if (decodeLogoImg.complete && decodeLogoImg.naturalWidth) {
      const lh = h - 10; const lw = lh * (decodeLogoImg.naturalWidth / decodeLogoImg.naturalHeight);
      ctx.drawImage(decodeLogoImg, x + (w - lw) / 2, y + 5, lw, lh);
    }
  } else if (f.type === 'meeting-table') {
    ctx.fillStyle = '#6e4525';
    ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 12); ctx.fill();
    ctx.fillStyle = '#8a5a33';
    ctx.beginPath(); ctx.roundRect(x + 10, y + 10, w - 20, h - 20, 9); ctx.fill();
    ctx.fillStyle = '#0b1e3a';
    ctx.beginPath(); ctx.roundRect(x + w / 2 - 30, y + h / 2 - 13, 60, 26, 6); ctx.fill();
    if (decodeSymbolImg.complete && decodeSymbolImg.naturalWidth) {
      ctx.save();
      ctx.beginPath(); ctx.roundRect(x + w / 2 - 12, y + h / 2 - 12, 24, 24, 6); ctx.clip();
      ctx.drawImage(decodeSymbolImg, x + w / 2 - 12, y + h / 2 - 12, 24, 24);
      ctx.restore();
    } else {
      ctx.fillStyle = '#22d3ee';
      ctx.font = '800 13px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('DECODE', x + w / 2, y + h / 2 + 5);
    }
    // Cadeiras ao redor.
    ctx.fillStyle = '#24365c';
    for (const seat of (f.chairs ? meetingSeats() : [])) {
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
  } else if (f.type === 'podcast-table') {
    // Mesa do Podka: tampo escuro, dois microfones em braço articulado,
    // fones sobre a mesa e cadeiras dos dois lados (Ella e Miguel).
    ctx.fillStyle = '#24365c';
    for (const cx of [x - 26, x + w + 4]) {
      ctx.beginPath(); ctx.roundRect(cx, y + 14, 22, 30, 6); ctx.fill();
      ctx.fillStyle = '#31497a';
      ctx.beginPath(); ctx.roundRect(cx + 3, y + 17, 16, 14, 4); ctx.fill();
      ctx.fillStyle = '#24365c';
    }
    ctx.fillStyle = '#2b1d3d';
    ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 12); ctx.fill();
    ctx.fillStyle = '#3b2a4d';
    ctx.beginPath(); ctx.roundRect(x + 12, y + 10, w - 24, h - 20, 9); ctx.fill();
    if (podkaLogoImg.complete && podkaLogoImg.naturalWidth) {
      ctx.save();
      ctx.beginPath(); ctx.roundRect(x + w / 2 - 17, y + h / 2 - 17, 34, 34, 8); ctx.clip();
      ctx.drawImage(podkaLogoImg, x + w / 2 - 17, y + h / 2 - 17, 34, 34);
      ctx.restore();
    } else {
      ctx.fillStyle = '#f97316';
      ctx.font = '800 14px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PODKA', x + w / 2, y + h / 2 + 5);
    }
    for (const side of [-1, 1]) {
      const mx = x + w / 2 + side * (w / 2 - 34);
      const my = y + h / 2;
      // Braço articulado + microfone com espuma.
      ctx.strokeStyle = '#17233b'; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(mx + side * 26, my + 16);
      ctx.lineTo(mx + side * 12, my - 8);
      ctx.lineTo(mx, my - 2);
      ctx.stroke();
      ctx.save();
      ctx.translate(mx, my - 4); ctx.rotate(side * 0.5);
      ctx.fillStyle = '#111827';
      ctx.beginPath(); ctx.roundRect(-6, -16, 12, 24, 6); ctx.fill();
      ctx.fillStyle = '#f97316';
      ctx.fillRect(-6, 2, 12, 4);
      ctx.restore();
      // Fones sobre a mesa.
      ctx.strokeStyle = '#111827'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(mx + side * 30, my + 14, 9, Math.PI, 0); ctx.stroke();
      ctx.fillStyle = '#111827';
      ctx.fillRect(mx + side * 30 - 12, my + 12, 6, 10);
      ctx.fillRect(mx + side * 30 + 6, my + 12, 6, 10);
    }
  } else if (f.type === 'acoustic') {
    // Painéis acústicos em xadrez roxo/preto na parede do estúdio.
    for (let i = 0; i < f.w; i++) {
      for (let j = 0; j < 2; j++) {
        ctx.fillStyle = (i + j) % 2 === 0 ? '#4c1d95' : '#1f2937';
        ctx.fillRect(x + i * TILE + 2, y + j * 14 + 2, TILE - 4, 12);
      }
    }
  } else if (f.type === 'podka-sign') {
    // Placa da parede com o logo real do Podka Podcast (sem caixa branca).
    ctx.fillStyle = '#2b2b2b';
    ctx.beginPath(); ctx.roundRect(x + 4, y + 1, w - 8, h - 4, 10); ctx.fill();
    ctx.strokeStyle = '#f97316'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(x + 4, y + 1, w - 8, h - 4, 10); ctx.stroke();
    if (podkaLogoImg.complete && podkaLogoImg.naturalWidth) {
      const lh = h - 8; const lw = lh * (podkaLogoImg.naturalWidth / podkaLogoImg.naturalHeight);
      ctx.save();
      ctx.beginPath(); ctx.roundRect(x + 4, y + 1, w - 8, h - 4, 10); ctx.clip();
      ctx.drawImage(podkaLogoImg, x + (w - lw) / 2, y + 3, lw, lh);
      ctx.restore();
    } else {
      ctx.fillStyle = '#f97316';
      ctx.font = '900 19px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🎙 PODKA', x + w / 2, y + h / 2 + 7);
    }
  } else if (f.type === 'noar-sign') {
    const on = Boolean(recordingTask());
    const blink = on && Math.floor(performance.now() / 600) % 2 === 0;
    ctx.fillStyle = on ? (blink ? '#dc2626' : '#991b1b') : '#374151';
    ctx.beginPath(); ctx.roundRect(x + 8, y + 2, w - 16, 24, 7); ctx.fill();
    if (on) {
      ctx.save();
      ctx.shadowColor = '#ef4444'; ctx.shadowBlur = 16;
      ctx.beginPath(); ctx.roundRect(x + 8, y + 2, w - 16, 24, 7); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = on ? '#ffffff' : '#9ca3af';
    ctx.font = '900 15px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('● NO AR', x + w / 2, y + 19);
  } else if (f.type === 'camera') {
    const on = Boolean(recordingTask());
    ctx.strokeStyle = '#17233b'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + 16, y + 14); ctx.lineTo(x + 7, y + 30);
    ctx.moveTo(x + 16, y + 14); ctx.lineTo(x + 25, y + 30);
    ctx.moveTo(x + 16, y + 14); ctx.lineTo(x + 16, y + 30);
    ctx.stroke();
    ctx.fillStyle = '#111827';
    ctx.beginPath(); ctx.roundRect(x + 4, y + 2, 24, 14, 3); ctx.fill();
    ctx.fillStyle = '#1f2937';
    ctx.beginPath(); ctx.arc(x + 16, y + 9, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7dd7f0';
    ctx.beginPath(); ctx.arc(x + 16, y + 9, 3, 0, Math.PI * 2); ctx.fill();
    if (on) {
      ctx.fillStyle = Math.floor(performance.now() / 600) % 2 === 0 ? '#ef4444' : '#991b1b';
      ctx.beginPath(); ctx.arc(x + 25, y + 5, 3, 0, Math.PI * 2); ctx.fill();
    }
  } else if (f.type === 'ringlight') {
    const on = Boolean(recordingTask());
    ctx.strokeStyle = '#17233b'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + 16, y + 18); ctx.lineTo(x + 8, y + 31);
    ctx.moveTo(x + 16, y + 18); ctx.lineTo(x + 24, y + 31);
    ctx.stroke();
    ctx.save();
    if (on) { ctx.shadowColor = '#fde68a'; ctx.shadowBlur = 18; }
    ctx.strokeStyle = on ? '#fef3c7' : '#9ca3af'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(x + 16, y + 11, 9, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  } else if (f.type === 'tv') {
    ctx.fillStyle = '#111827';
    ctx.beginPath(); ctx.roundRect(x + 2, y + 1, w - 4, 27, 4); ctx.fill();
    const grad = ctx.createLinearGradient(x, y, x + w, y + 28);
    grad.addColorStop(0, '#22d3ee'); grad.addColorStop(0.55, '#7c3aed'); grad.addColorStop(1, '#f97316');
    ctx.fillStyle = grad;
    ctx.fillRect(x + 6, y + 5, w - 12, 19);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 12px Arial, sans-serif'; ctx.textAlign = 'center';
    const tvOn = state.tv && state.tv.on;
    ctx.fillText(tvOn ? `▶ ${(state.tv.title || 'DECODE TV').slice(0, 22)}` : '🎮 DECODE TV', x + w / 2, y + 19);
  } else if (f.type === 'game-table') {
    ctx.fillStyle = '#166534';
    ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 10); ctx.fill();
    ctx.strokeStyle = '#f6c177'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(x + 9, y + 9, w - 18, h - 18, 8); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    for (const [dx, dy] of [[34, 24], [78, 36], [118, 22]]) {
      ctx.beginPath(); ctx.roundRect(x + dx, y + dy, 16, 22, 3); ctx.fill();
    }
    ctx.fillStyle = '#dc2626';
    ctx.font = '900 13px Arial, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('♥', x + 42, y + 39); ctx.fillText('♠', x + 126, y + 37);
  } else if (f.type === 'coffee') {
    ctx.fillStyle = '#6e4525';
    ctx.beginPath(); ctx.roundRect(x + 2, y + 6, w - 4, h - 8, 5); ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.fillRect(x + 14, y - 6, 34, 24);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(x + 20, y - 2, 22, 5);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x + w - 28, y + 15, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6e4525';
    ctx.beginPath(); ctx.arc(x + w - 28, y + 15, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 10px Arial, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('CAFÉ', x + w / 2, y + 29);
  } else if (f.type === 'puff') {
    ctx.fillStyle = '#7c9a82';
    ctx.beginPath(); ctx.ellipse(x + w / 2, y + 19, w / 2 - 4, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#93b59b';
    ctx.beginPath(); ctx.ellipse(x + w / 2, y + 14, w / 2 - 10, 9, 0, 0, Math.PI * 2); ctx.fill();
  } else if (f.type === 'hammock') {
    ctx.strokeStyle = '#6e4525'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(x + 8, y + 4); ctx.lineTo(x + 8, y + h - 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + w - 8, y + 4); ctx.lineTo(x + w - 8, y + h - 4); ctx.stroke();
    ctx.fillStyle = '#e9c46a';
    ctx.beginPath();
    ctx.moveTo(x + 8, y + 14);
    ctx.quadraticCurveTo(x + w / 2, y + h + 6, x + w - 8, y + 14);
    ctx.quadraticCurveTo(x + w / 2, y + h - 16, x + 8, y + 14);
    ctx.fill();
    ctx.strokeStyle = '#d97706'; ctx.lineWidth = 3;
    for (let i = 1; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(x + 8 + i * (w - 16) / 5, y + 16 + Math.sin(i) * 4);
      ctx.lineTo(x + 8 + i * (w - 16) / 5, y + h - 12);
      ctx.stroke();
    }
  } else if (f.type === 'tree') {
    ctx.fillStyle = '#6e4525';
    ctx.fillRect(x + w / 2 - 5, y + h - 24, 10, 24);
    ctx.fillStyle = 'rgba(0,0,0,.18)';
    ctx.beginPath(); ctx.ellipse(x + w / 2, y + h - 3, 24, 6, 0, 0, Math.PI * 2); ctx.fill();
    for (const [dx, dy, r, c] of [[32, 26, 27, '#2e7d46'], [16, 38, 19, '#359754'], [48, 38, 19, '#2e7d46'], [32, 14, 19, '#3da35d']]) {
      ctx.fillStyle = c;
      ctx.beginPath(); ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#f6c177';
    for (const [dx, dy] of [[22, 24], [42, 18], [34, 38]]) {
      ctx.beginPath(); ctx.arc(x + dx, y + dy, 3, 0, Math.PI * 2); ctx.fill();
    }
  } else if (f.type === 'bench') {
    ctx.fillStyle = '#8a5a33';
    for (let i = 0; i < 3; i++) ctx.fillRect(x + 4, y + 4 + i * 8, w - 8, 5);
    ctx.fillStyle = '#24365c';
    ctx.fillRect(x + 10, y + 24, 6, 8);
    ctx.fillRect(x + w - 16, y + 24, 6, 8);
  } else if (f.type === 'lamp') {
    const on = true;
    ctx.save();
    ctx.shadowColor = '#fde68a'; ctx.shadowBlur = 22;
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath(); ctx.arc(x + 16, y + 13, 9, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#24365c'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x + 16, y + 20); ctx.lineTo(x + 16, y + 31); ctx.stroke();
  } else if (f.type === 'art') {
    ctx.fillStyle = '#0b1e3a';
    ctx.fillRect(x + 3, y + 1, w - 6, 27);
    const grad = ctx.createLinearGradient(x, y, x + w, y + 28);
    grad.addColorStop(0, '#f6c177'); grad.addColorStop(0.5, '#e05a8a'); grad.addColorStop(1, '#22d3ee');
    ctx.fillStyle = grad;
    ctx.fillRect(x + 7, y + 5, w - 14, 19);
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.beginPath(); ctx.arc(x + w - 28, y + 12, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#24365c';
    ctx.beginPath();
    ctx.moveTo(x + 8, y + 24); ctx.lineTo(x + 34, y + 11); ctx.lineTo(x + 56, y + 24);
    ctx.closePath(); ctx.fill();
  } else if (f.type === 'wall') {
    ctx.fillStyle = '#334155';
    ctx.beginPath(); ctx.roundRect(x + 1, y + 4, w - 2, h - 6, 4); ctx.fill();
    ctx.fillStyle = '#475569';
    ctx.fillRect(x + 1, y + 4, w - 2, 6);
    ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 1;
    for (let i = 1; i < f.w; i++) {
      ctx.beginPath(); ctx.moveTo(x + i * TILE, y + 5); ctx.lineTo(x + i * TILE, y + h - 3); ctx.stroke();
    }
  } else if (f.type === 'rug') {
    ctx.fillStyle = 'rgba(124,58,237,.45)';
    ctx.beginPath(); ctx.roundRect(x + 2, y + 2, w - 4, h - 4, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(167,139,250,.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(x + 7, y + 7, w - 14, h - 14, 6); ctx.stroke();
  } else if (f.type === 'door') {
    ctx.fillStyle = '#8a5a33';
    ctx.fillRect(x + 4, y + 2, w - 8, h - 4);
    ctx.fillStyle = '#f6c177';
    ctx.beginPath(); ctx.arc(x + w - 10, y + h / 2, 3, 0, Math.PI * 2); ctx.fill();
  } else if (f.type === 'chair') {
    ctx.fillStyle = '#24365c';
    ctx.beginPath(); ctx.roundRect(x + 5, y + 2, w - 10, 12, 5); ctx.fill();
    ctx.fillStyle = '#31497a';
    ctx.beginPath(); ctx.roundRect(x + 4, y + 13, w - 8, 13, 5); ctx.fill();
    ctx.fillStyle = '#17233b';
    ctx.fillRect(x + 7, y + 26, 4, 6); ctx.fillRect(x + w - 11, y + 26, 4, 6);
  } else if (f.type === 'armchair') {
    ctx.fillStyle = '#5b4370';
    ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, h - 5, 9); ctx.fill();
    ctx.fillStyle = '#7c5c96';
    ctx.beginPath(); ctx.roundRect(x + 12, y + 8, w - 24, h - 15, 7); ctx.fill();
    ctx.fillStyle = '#4c3560';
    ctx.beginPath(); ctx.roundRect(x + 2, y + 9, 11, h - 13, 5); ctx.fill();
    ctx.beginPath(); ctx.roundRect(x + w - 13, y + 9, 11, h - 13, 5); ctx.fill();
  } else if (f.type === 'table') {
    ctx.fillStyle = '#8a5a33';
    ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 9); ctx.fill();
    ctx.fillStyle = '#a06a3c';
    ctx.beginPath(); ctx.roundRect(x + 10, y + 10, w - 20, h - 20, 7); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, 8, 0, Math.PI * 2); ctx.fill();
  } else if (f.type === 'fridge') {
    ctx.fillStyle = '#dfe6f0';
    ctx.beginPath(); ctx.roundRect(x + 4, y + 1, w - 8, h - 2, 5); ctx.fill();
    ctx.fillStyle = '#94a7c4';
    ctx.fillRect(x + 4, y + 11, w - 8, 2);
    ctx.fillRect(x + w - 14, y + 14, 3, 10);
  }
}

// Sprite pixel de uma pessoa. (x, y) é o centro do corpo.
function drawPerson(c, x, y, rawAppearance, options = {}) {
  const appearance = {
    shirt: '#2e8b6e', hair: '#2b1a12', skin: '#c98a5e', hairStyle: 'curto',
    ...(rawAppearance && typeof rawAppearance === 'object' ? rawAppearance : {}),
  };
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
  const s = Math.min(1.25, Math.max(1, 0.92 / camera.zoom));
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

/* ================= Visão 3D leve (isométrica, própria) =================
   Camada de visualização sobre o MESMO estado real do mapa 2D:
   agentes nas posições/mesas reais, status e etapa vindos das tarefas
   registradas. Implementação própria em canvas 2D com projeção
   isométrica — sem biblioteca, sem código de terceiros, sem simulação.
   Desligável (botão Visão 3D / teclas 2 e 3); padrão continua 2D e a
   escolha fica salva neste aparelho. No celular é o modo leve: mesmos
   sprites já carregados, sem textura nova e com descarte fora da tela. */

function shadeColor(hex, factor) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return hex || '#cccccc';
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
    .map((v) => Math.min(255, Math.max(0, Math.round(v * factor))));
  return `rgb(${ch[0]},${ch[1]},${ch[2]})`;
}

function updateViewButton() {
  const btn = $('#btn-view3d');
  const on = viewMode === '3d';
  document.documentElement.classList.toggle('view-3d', on);
  if (!btn) return;
  btn.setAttribute('aria-pressed', String(on));
  btn.textContent = on ? '🧊 3D ligado — voltar ao 2D' : '🧊 Visão 3D';
  btn.title = on
    ? 'Voltar para o mapa 2D (tecla 2)'
    : 'Ver o escritório em 3D isométrico leve, com status e etapa reais (tecla 3)';
  canvas.setAttribute('aria-label', on
    ? 'Escritório em 3D isométrico. Arraste para mover, pinça ou rodinha para zoom, clique num agente para abrir o painel e o chat dele.'
    : 'Mapa do escritório. Use WASD ou as setas para andar, E para falar com quem estiver perto.');
}

function setViewMode(mode, announce = true) {
  viewMode = mode === '3d' ? '3d' : '2d';
  writeLocal(LS.viewMode, viewMode);
  updateViewButton();
  if (announce) {
    toast(viewMode === '3d'
      ? '🧊 Visão 3D leve ligada: agentes, mesas, status e etapa reais. Clique num agente para falar com ele; arraste/pinça para navegar.'
      : 'Mapa 2D de volta.');
  }
}

function toggleViewMode() {
  setViewMode(viewMode === '3d' ? '2d' : '3d');
}

function isoQuad(points, fill) {
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

// Caixa isométrica a partir de um retângulo do mundo (px) e altura z.
function isoBox(proj, x, y, w, h, z, colors) {
  const a = proj(x, y, 0); const b = proj(x + w, y, 0);
  const c = proj(x + w, y + h, 0); const d = proj(x, y + h, 0);
  const aT = proj(x, y, z); const bT = proj(x + w, y, z);
  const cT = proj(x + w, y + h, z); const dT = proj(x, y + h, z);
  isoQuad([d, c, cT, dT], colors.left);   // face sul
  isoQuad([b, c, cT, bT], colors.right);  // face leste
  isoQuad([aT, bT, cT, dT], colors.top);  // tampo
  return { aT, bT, cT, dT };
}

const ISO_FURNITURE = {
  desk: { z: 26, top: '#a06a3c', left: '#7c4f27', right: '#8a5a33' },
  'boss-desk': { z: 28, top: '#8a5a33', left: '#5f3c1e', right: '#6e4525' },
  'meeting-table': { z: 24, top: '#8a5a33', left: '#5f3c1e', right: '#6e4525' },
  'podcast-table': { z: 24, top: '#4b3566', left: '#2e1f42', right: '#3b2a4d' },
  'copa-table': { z: 24, top: '#c9a06c', left: '#9a7648', right: '#b08954' },
  'game-table': { z: 24, top: '#2e7d5b', left: '#1d5440', right: '#256b4d' },
  counter: { z: 34, top: '#16345f', left: '#0b1e3a', right: '#12294d' },
  sofa: { z: 20, top: '#7d8fb3', left: '#55688c', right: '#677ba3' },
  puff: { z: 16, top: '#b388c7', left: '#8a639e', right: '#9d76b3' },
  bench: { z: 16, top: '#a98a68', left: '#7d6547', right: '#937856' },
  hammock: { z: 14, top: '#e8b4b8', left: '#c48a90', right: '#d69ea3' },
  shelf: { z: 56, top: '#9a7648', left: '#6e5230', right: '#7d5f3a' },
  fridge: { z: 58, top: '#e8edf5', left: '#b9c4d6', right: '#cfd9e8' },
  board: { z: 48, top: '#ffffff', left: '#c9d4e8', right: '#dde6f2' },
  tv: { z: 46, top: '#17233b', left: '#0b1e3a', right: '#12294d' },
  acoustic: { z: 44, top: '#5b4370', left: '#3b2a4d', right: '#4b3566' },
  coffee: { z: 32, top: '#6e4525', left: '#4a2d16', right: '#5c3a1f' },
  chair: { z: 22, top: '#31497a', left: '#24365c', right: '#2b4066' },
  armchair: { z: 24, top: '#7c5c96', left: '#5b4370', right: '#6a4f82' },
  table: { z: 24, top: '#a06a3c', left: '#7c4f27', right: '#8a5a33' },
};

function isoPlate(x, y, name, status) {
  ctx.font = '700 11px "Segoe UI", Arial, sans-serif';
  const w = ctx.measureText(name).width + (status ? 28 : 18);
  ctx.fillStyle = 'rgba(11,30,58,.88)';
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - 18, w, 18, 9); ctx.fill();
  if (status && STATUS_INFO[status]) {
    ctx.fillStyle = STATUS_INFO[status].color;
    ctx.beginPath(); ctx.arc(x - w / 2 + 10, y - 9, 4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.fillText(name, x - w / 2 + (status ? 18 : 9), y - 5.5);
}

// Plaquinha da tarefa real: status + título + etapa registrada.
// Sem tarefa ou sem etapa gravada, diz isso — nunca inventa passo.
function isoTaskPill(x, y, task) {
  if (!task) return;
  const step = taskCurrentStep(task);
  const line1 = `${TASK_STATUS[task.status] || task.status} · ${task.title}`;
  const line2 = step ? `Etapa: ${step}` : 'Sem etapa registrada ainda';
  ctx.font = '600 10px "Segoe UI", Arial, sans-serif';
  const maxW = Math.min(230, canvas.width / Number(canvas.dataset.dpr || 1) - 24);
  const w = Math.min(maxW, Math.max(ctx.measureText(line1).width, ctx.measureText(line2).width) + 18);
  const clip = (text) => {
    let t = text;
    while (t.length > 4 && ctx.measureText(t).width > w - 16) t = t.slice(0, -2);
    return t === text ? t : `${t.trimEnd()}…`;
  };
  ctx.fillStyle = 'rgba(255,255,255,.95)';
  ctx.strokeStyle = 'rgba(11,30,58,.25)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - 34, w, 32, 8); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#17233b';
  ctx.textAlign = 'center';
  ctx.fillText(clip(line1), x, y - 21);
  ctx.fillStyle = '#5b6b87';
  ctx.fillText(clip(line2), x, y - 8);
}

function render3D() {
  const dpr = Number(canvas.dataset.dpr || 1);
  const stageW = canvas.width / dpr;
  const stageH = canvas.height / dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = true;

  // Fundo e chão do prédio.
  const bg = ctx.createLinearGradient(0, 0, 0, stageH);
  bg.addColorStop(0, '#1b3357');
  bg.addColorStop(1, '#101f38');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, stageW, stageH);

  const worldW = WORLD_W * TILE;
  const worldH = WORLD_H * TILE;
  const isoW = (worldW + worldH) * 0.866;
  const isoH = (worldW + worldH) * 0.5;
  // Celular: abre já aproximado nas salas do norte (visão geral
  // ficaria pequena demais); arrastar/pinça continuam livres.
  if (document.documentElement.classList.contains('is-phone') && !ISO.framed) {
    ISO.framed = true;
    if (ISO.zoom === 1) { ISO.zoom = 2.05; ISO.panY = stageH * 0.06; }
  }
  const fit = Math.min(stageW / isoW, (stageH - 56) / isoH) * 0.99;
  const s = fit * ISO.zoom;
  const ox = stageW / 2 - ((worldW - worldH) / 2) * 0.866 * s + ISO.panX;
  const oy = Math.max(30, (stageH - isoH * s) / 2) + ISO.panY;
  const proj = (x, y, z = 0) => ({
    x: ox + (x - y) * 0.866 * s,
    y: oy + (x + y) * 0.5 * s - z * s,
  });
  const onScreen = (p, margin = 90) => p.x > -margin && p.x < stageW + margin
    && p.y > -margin && p.y < stageH + margin;
  const phone = document.documentElement.classList.contains('is-phone');
  const wallZ = phone ? 44 : 58;

  // Laje do escritório inteiro (corredores).
  isoBox(proj, 0, 0, worldW, worldH, 10,
    { top: '#dfe6f2', left: '#aebdd4', right: '#c3d0e4' });

  // Salas: piso na cor do tapete real + paredes de fundo (norte/oeste)
  // e mureta baixa na frente, para enxergar quem está dentro.
  const roomsByDepth = [...ROOMS].sort((a, b) => (a.x + a.y) - (b.x + b.y));
  for (const room of roomsByDepth) {
    const x = room.x * TILE; const y = room.y * TILE;
    const w = room.w * TILE; const h = room.h * TILE;
    const center = proj(x + w / 2, y + h / 2, 0);
    if (!onScreen(center, Math.max(w, h) * s)) continue;
    isoQuad([proj(x, y, 10), proj(x + w, y, 10), proj(x + w, y + h, 10), proj(x, y + h, 10)],
      room.outdoor ? '#5d9455' : shadeColor(room.rug, 1.12));
    if (!room.outdoor) {
      // Parede norte e parede oeste (fundo da sala).
      isoQuad([proj(x, y, 10), proj(x + w, y, 10), proj(x + w, y, wallZ), proj(x, y, wallZ)],
        shadeColor(room.rug, 0.72));
      isoQuad([proj(x, y, 10), proj(x, y + h, 10), proj(x, y + h, wallZ), proj(x, y, wallZ)],
        shadeColor(room.rug, 0.58));
      // Muretas sul/leste baixas: delimitam sem esconder os agentes.
      isoQuad([proj(x, y + h, 10), proj(x + w, y + h, 10), proj(x + w, y + h, 22), proj(x, y + h, 22)],
        shadeColor(room.rug, 0.85));
      isoQuad([proj(x + w, y, 10), proj(x + w, y + h, 10), proj(x + w, y + h, 22), proj(x + w, y, 22)],
        shadeColor(room.rug, 0.78));
    }
    // Placa da sala no canto de fundo.
    const label = proj(x + TILE * 0.6, y + TILE * 0.6, wallZ);
    ctx.font = '800 10px "Segoe UI", Arial, sans-serif';
    const labelW = ctx.measureText(room.name.toUpperCase()).width + 14;
    ctx.fillStyle = 'rgba(11,30,58,.9)';
    ctx.beginPath(); ctx.roundRect(label.x - 4, label.y - 20, labelW, 16, 5); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.fillText(room.name.toUpperCase(), label.x + 3, label.y - 8.5);
  }

  // Móveis e pessoas ordenados por profundidade (x + y).
  const spriteH = Math.min(150, Math.max(26, 250 * s));
  const drawables = [];
  for (const f of furniture) {
    const cx = (f.x + f.w / 2) * TILE;
    const cy = (f.y + f.h / 2) * TILE;
    drawables.push({
      depth: cx + cy,
      draw: () => {
        const p = proj(cx, cy, 0);
        if (!onScreen(p)) return;
        if (f.type === 'plant' || f.type === 'tree') {
          const base = proj(cx, cy, 10);
          ctx.strokeStyle = '#5c3a1f';
          ctx.lineWidth = Math.max(2, 5 * s);
          ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(base.x, base.y - 34 * s - 8); ctx.stroke();
          ctx.fillStyle = f.type === 'tree' ? '#2e7d46' : '#3f9e5f';
          ctx.beginPath();
          ctx.arc(base.x, base.y - 44 * s - 12, Math.max(7, 30 * s), 0, Math.PI * 2);
          ctx.fill();
          return;
        }
        if (f.type === 'lamp' || f.type === 'ringlight' || f.type === 'camera') {
          const base = proj(cx, cy, 10);
          ctx.strokeStyle = '#24365c';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(base.x, base.y - 30 * s - 6); ctx.stroke();
          ctx.fillStyle = f.type === 'lamp' ? '#ffd98a' : '#17233b';
          ctx.beginPath(); ctx.arc(base.x, base.y - 34 * s - 8, Math.max(3, 9 * s), 0, Math.PI * 2); ctx.fill();
          return;
        }
        const style = ISO_FURNITURE[f.type]
          || { z: 20, top: '#c9d4e8', left: '#93a5c2', right: '#aebdd4' };
        const top = isoBox(proj, f.x * TILE + 3, f.y * TILE + 3,
          f.w * TILE - 6, f.h * TILE - 6, style.z, style);
        // Monitor aceso nas mesas de trabalho, como no 2D.
        if (f.type === 'desk' || f.type === 'boss-desk') {
          const mx = (top.aT.x + top.bT.x) / 2;
          const my = (top.aT.y + top.bT.y) / 2;
          const mw = Math.max(10, 34 * s);
          ctx.fillStyle = '#17233b';
          ctx.beginPath(); ctx.roundRect(mx - mw / 2, my - mw * 0.72, mw, mw * 0.62, 2); ctx.fill();
          ctx.fillStyle = '#7dd7f0';
          ctx.fillRect(mx - mw / 2 + 2, my - mw * 0.72 + 2, mw - 4, mw * 0.62 - 4);
        }
      },
    });
  }

  ISO.hits = [];
  const addPerson = (entity, id, name, status, task, appearance) => {
    drawables.push({
      depth: entity.x + entity.y + 1,
      draw: () => {
        const feet = proj(entity.x, entity.y + 18, 10);
        if (!onScreen(feet, 140)) return;
        const h = id === 'ella' ? spriteH * 1.1 : spriteH;
        const drew = drawCharacter(ctx, feet.x, feet.y - 20, id, {
          dir: entity.dir, walkPhase: entity.walkPhase, moving: entity.moving, height: h,
        });
        if (!drew) {
          drawPerson(ctx, feet.x, feet.y - 18, appearance || entity.appearance, {
            dir: entity.dir, walkPhase: entity.walkPhase, moving: entity.moving,
            isElla: id === 'ella', scale: h / 64,
          });
        }
        const headY = feet.y - h - 6;
        if (!isGuest() && task) isoTaskPill(feet.x, headY - 20, task);
        isoPlate(feet.x, headY, name, status);
        if (id) {
          ISO.hits.push({
            id, x: feet.x, y: feet.y - h / 2,
            r: Math.max(28, h * 0.58),
          });
        }
      },
    });
  };

  for (const agent of state.agents) {
    addPerson(agent, agent.id, agent.name.split(' ')[0],
      agentStatus(agent.id), currentTask(agent.id));
  }
  addPerson(miguel, 'miguel', 'Miguel',
    recordingTask() ? 'trabalhando' : 'livre', recordingTask());
  for (const person of state.people) {
    if (person.id === state.myId) continue;
    addPerson(person, null, person.name || 'Visitante', null, null, person.appearance || {});
  }
  addPerson(kaique, null, isGuest() ? (state.guestName || 'Convidado') : 'Kaique',
    null, null, kaique.appearance);

  drawables.sort((a, b) => a.depth - b.depth);
  for (const d of drawables) d.draw();

  // Legenda com contagem real da equipe agora.
  const counts = { livre: 0, trabalhando: 0, aguardando: 0 };
  for (const agent of state.agents) counts[agentStatus(agent.id)] += 1;
  const legend = phone
    ? `🧊 3D · 🟢 ${counts.livre} · 🔵 ${counts.trabalhando} · 🟠 ${counts.aguardando} · toque num agente`
    : `🧊 3D leve · 🟢 ${counts.livre} livres · 🔵 ${counts.trabalhando} trabalhando`
      + ` · 🟠 ${counts.aguardando} aguardando você · clique num agente`;
  ctx.font = '700 12px "Segoe UI", Arial, sans-serif';
  const legendW = Math.min(stageW - 24, ctx.measureText(legend).width + 24);
  ctx.fillStyle = 'rgba(11,30,58,.92)';
  const legendY = phone ? stageH - 96 : stageH - 42;
  ctx.beginPath();
  ctx.roundRect((stageW - legendW) / 2, legendY, legendW, 30, 15);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(legend, stageW / 2, legendY + 19.5, legendW - 16);

  // Minimapa continua valendo como referência de onde o Kaique está.
  drawMinimap({ x: kaique.x - 400, y: kaique.y - 300, w: 800, h: 600 });
}

function render() {
  if (viewMode === '3d') { render3D(); return; }
  const dpr = Number(canvas.dataset.dpr || 1);
  const viewW = canvas.width / dpr / camera.zoom;
  const viewH = canvas.height / dpr / camera.zoom;
  const view = { x: camera.x - viewW / 2, y: camera.y - viewH / 2, w: viewW, h: viewH };

  ctx.setTransform(dpr * camera.zoom, 0, 0, dpr * camera.zoom,
    -view.x * dpr * camera.zoom, -view.y * dpr * camera.zoom);
  ctx.imageSmoothingEnabled = false;

  drawFloor(view);
  // Ambientação: luz baixa acolhedora no descanso, céu claro na área verde.
  const descansoRoom = ROOMS.find((r) => r.id === 'sala-descanso');
  ctx.fillStyle = 'rgba(30,27,75,.20)';
  ctx.fillRect(descansoRoom.x * TILE, descansoRoom.y * TILE, descansoRoom.w * TILE, descansoRoom.h * TILE);
  const verdeRoom = ROOMS.find((r) => r.id === 'area-verde');
  const sky = ctx.createLinearGradient(0, verdeRoom.y * TILE, 0, (verdeRoom.y + 10) * TILE);
  sky.addColorStop(0, 'rgba(125,211,252,.38)');
  sky.addColorStop(1, 'rgba(125,211,252,0)');
  ctx.fillStyle = sky;
  ctx.fillRect(verdeRoom.x * TILE, verdeRoom.y * TILE, verdeRoom.w * TILE, 10 * TILE);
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
        const restPose = !agent.moving && resting.has(agent.id) ? agent.restPose : null;
        if (restPose === 'lie') {
          ctx.save();
          ctx.translate(agent.x + 30, agent.y - 2);
          ctx.rotate(-Math.PI / 2 + 0.1);
          const drewLie = drawCharacter(ctx, 0, -20, agent.id, {
            dir: 'right', walkPhase: 0, moving: false, height: CHAR_HEIGHT * 0.9,
          });
          if (!drewLie) drawPerson(ctx, 0, -20, agent.appearance, { dir: 'right' });
          ctx.restore();
          const restBalloon = agentBalloonText(agent);
          if (restBalloon) drawBalloon(agent.x, agent.y - 58, restBalloon);
          return;
        }
        const inMeetingSeat = !agent.moving && state.activeMeetingId
          && roomAtTile(Math.floor(agent.x / TILE), Math.floor(agent.y / TILE))?.id === 'ala-reuniao';
        const seatedWorking = !agent.moving && (deskScreenRect(agent) || restPose === 'sit' || inMeetingSeat);
        const drew = drawCharacter(ctx, agent.x, seatedWorking ? agent.y + 14 : agent.y, agent.id, {
          dir: agent.dir, walkPhase: agent.walkPhase, moving: agent.moving,
          height: (isElla ? ELLA_HEIGHT : CHAR_HEIGHT) * (seatedWorking ? 0.78 : 1),
        });
        if (!drew) {
          drawPerson(ctx, agent.x, agent.y, agent.appearance, {
            dir: agent.dir, walkPhase: agent.walkPhase, moving: agent.moving,
            isElla,
          });
        }
        if (state.speakingAgentId === agent.id) {
          ctx.save();
          ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.ellipse(agent.x, agent.y + 21, 27, 9, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.font = '800 13px Arial, sans-serif'; ctx.textAlign = 'center';
          ctx.fillText('🔊', agent.x + 30, agent.y - (isElla ? ELLA_HEIGHT : CHAR_HEIGHT) + 6);
          ctx.restore();
        }
        const near = state.nearAgent && state.nearAgent.id === agent.id;
        const workBalloon = deskScreenRect(agent) ? null : agentBalloonText(agent);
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
  drawables.push({
    y: miguel.y + 18,
    draw: () => {
      const drew = drawCharacter(ctx, miguel.x, miguel.y, 'miguel', {
        dir: miguel.dir, walkPhase: miguel.walkPhase, moving: miguel.moving, height: CHAR_HEIGHT,
      });
      if (!drew) drawPerson(ctx, miguel.x, miguel.y, miguel.appearance, { dir: miguel.dir });
      // Fones na cabeça do Miguel, sentado à mesa do estúdio.
      const bob = charBob(miguel, miguel.x);
      const hy = miguel.y + 20 - bob - CHAR_HEIGHT + 16;
      ctx.save();
      ctx.strokeStyle = '#111827'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(miguel.x, hy, 15, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      ctx.fillStyle = '#111827';
      ctx.beginPath(); ctx.roundRect(miguel.x - 19, hy - 3, 7, 14, 3); ctx.fill();
      ctx.beginPath(); ctx.roundRect(miguel.x + 12, hy - 3, 7, 14, 3); ctx.fill();
      ctx.fillStyle = '#f97316';
      ctx.fillRect(miguel.x - 19, hy + 3, 7, 3);
      ctx.fillRect(miguel.x + 12, hy + 3, 7, 3);
      ctx.restore();
      const balloon = miguelBalloonText();
      if (balloon) {
        drawBalloon(miguel.x, miguel.y - CHAR_HEIGHT - 18,
          balloon.length > 46 ? `${balloon.slice(0, 45)}…` : balloon);
      }
    },
  });
  for (const person of state.people) {
    if (person.id === state.myId) continue;
    drawables.push({
      y: person.y + 18,
      draw: () => {
        if (person.pose === 'lie') {
          ctx.save();
          ctx.translate(person.x + 30, person.y - 2);
          ctx.rotate(-Math.PI / 2 + 0.1);
          drawPerson(ctx, 0, -20, person.appearance || {}, { dir: 'right' });
          ctx.restore();
        } else {
          drawPerson(ctx, person.x, person.pose === 'sit' ? person.y + 14 : person.y,
            person.appearance || {}, {
              dir: person.dir, moving: person.moving, walkPhase: performance.now() / 90,
            });
        }
        if (isPersonSpeaking(person.id)) {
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
      if (kaique.pose && kaique.pose.kind === 'lie') {
        // Deitado na rede: personagem girado, corpo ao longo da rede.
        ctx.save();
        ctx.translate(kaique.pose.x + 34, kaique.pose.y - 2);
        ctx.rotate(-Math.PI / 2 + 0.1);
        const drewLie = !isGuest() && drawCharacter(ctx, 0, -20, 'kaique', {
          dir: 'right', walkPhase: 0, moving: false, height: KAIQUE_HEIGHT * 0.92,
        });
        if (!drewLie) drawPerson(ctx, 0, -20, kaique.appearance, { dir: 'right' });
        ctx.restore();
        drawBalloon(kaique.pose.x, kaique.pose.y - 58, '🏖️ Descansando na rede');
        return;
      }
      if (kaique.pose && kaique.pose.kind === 'sit') {
        // Sentado: corpo mais baixo sobre o assento, pernas pra frente.
        const drewSit = !isGuest() && drawCharacter(ctx, kaique.x, kaique.y + 16, 'kaique', {
          dir: kaique.pose.dir || 'down', walkPhase: 0, moving: false, height: KAIQUE_HEIGHT * 0.68,
        });
        if (!drewSit) drawPerson(ctx, kaique.x, kaique.y + 16, kaique.appearance, { dir: kaique.pose.dir || 'down' });
        ctx.save();
        ctx.strokeStyle = '#24365c'; ctx.lineWidth = 7; ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(kaique.x - 8, kaique.y + 30); ctx.lineTo(kaique.x - 9, kaique.y + 46);
        ctx.moveTo(kaique.x + 8, kaique.y + 30); ctx.lineTo(kaique.x + 9, kaique.y + 46);
        ctx.stroke();
        ctx.restore();
        return;
      }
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
  if (state.nearSeat && !kaique.pose && !editor.on) {
    // Destaque da cadeira livre perto (estilo Gather): anel pulsante.
    const pulse = 1 + Math.sin(performance.now() / 220) * 0.12;
    ctx.save();
    ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(state.nearSeat.x, state.nearSeat.y + 16, 24 * pulse, 10 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(34,197,94,.18)';
    ctx.fill();
    ctx.restore();
  }
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.draw();
  drawWalls(view, true);
  // Telinhas dos computadores acesas nas mesas de quem está trabalhando.
  drawDeskScreens();
  // Nomes por último, alinhados acima da cabeça de cada personagem.
  for (const agent of state.agents) {
    if (deskScreenRect(agent) && agent.id !== 'ella') continue; // nome da Ella sempre visível
    const h = agent.id === 'ella' ? ELLA_HEIGHT : CHAR_HEIGHT;
    const near = state.nearAgent && state.nearAgent.id === agent.id;
    drawNamePlate(agent.x, agent.y + 20 - charBob(agent, agent.x) - h - 24, agent.name.split(' ')[0], agentStatus(agent.id), near);
  }
  drawNamePlate(miguel.x, miguel.y + 20 - charBob(miguel, miguel.x) - CHAR_HEIGHT - 24,
    'Miguel', recordingTask() ? 'trabalhando' : 'livre', false);
  for (const person of state.people) {
    if (person.id === state.myId) continue;
    drawNamePlate(person.x, person.y - 52, person.name, null, false);
  }
  drawNamePlate(kaique.x, kaique.pose
    ? kaique.y - (kaique.pose.kind === 'lie' ? 92 : KAIQUE_HEIGHT * 0.74 + 6)
    : kaique.y + 20 - charBob(kaique, kaique.x) - KAIQUE_HEIGHT - 24,
    isGuest() ? (state.guestName || 'Convidado') : 'Kaique', null, true);
  drawEditorOverlay();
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
  const podkaRoom = ROOMS.find((r) => r.id === 'estudio-podka');
  if (podkaRoom) {
    mmCtx.strokeStyle = '#f97316'; mmCtx.lineWidth = 2;
    mmCtx.strokeRect(podkaRoom.x * TILE * sx, podkaRoom.y * TILE * sy, podkaRoom.w * TILE * sx, podkaRoom.h * TILE * sy);
    mmCtx.fillStyle = '#f97316';
    mmCtx.font = '800 7px Arial, sans-serif'; mmCtx.textAlign = 'center';
    mmCtx.fillText('🎙 PODKA', (podkaRoom.x + podkaRoom.w / 2) * TILE * sx, (podkaRoom.y + podkaRoom.h / 2) * TILE * sy + 2);
  }
  for (const agent of state.agents) {
    if (agent.id === 'ella') continue;
    mmCtx.fillStyle = STATUS_INFO[agentStatus(agent.id)].color;
    mmCtx.beginPath();
    mmCtx.arc(agent.x * sx, agent.y * sy, 2, 0, Math.PI * 2);
    mmCtx.fill();
  }
  const ellaMm = state.agents.find((a) => a.id === 'ella');
  if (ellaMm) {
    mmCtx.fillStyle = '#e11d63';
    mmCtx.beginPath();
    mmCtx.arc(ellaMm.x * sx, ellaMm.y * sy, 4.5, 0, Math.PI * 2);
    mmCtx.fill();
    mmCtx.strokeStyle = '#ffffff'; mmCtx.lineWidth = 1.6; mmCtx.stroke();
    mmCtx.fillStyle = '#ffffff';
    mmCtx.font = '800 6.5px Arial, sans-serif'; mmCtx.textAlign = 'center';
    mmCtx.fillText('E', ellaMm.x * sx, ellaMm.y * sy + 2.2);
  }
  mmCtx.fillStyle = '#f97316';
  mmCtx.beginPath();
  mmCtx.arc(miguel.x * sx, miguel.y * sy, 2.6, 0, Math.PI * 2);
  mmCtx.fill();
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
  const nx = entity.x + (dx / dist) * step;
  const ny = entity.y + (dy / dist) * step;
  if (!canStandAt(nx, ny)) {
    // Física: não corta quina de parede/móvel. Tenta deslizar por um
    // eixo; se não der, recalcula a rota contornando; sem rota, para.
    if (canStandAt(nx, entity.y)) entity.x = nx;
    else if (canStandAt(entity.x, ny)) entity.y = ny;
    else {
      const goal = entity.path[entity.path.length - 1];
      const reroute = goal ? findPath(entity.x, entity.y, goal.x, goal.y) : [];
      entity.path = reroute;
      if (!reroute.length) { entity.moving = false; return true; }
      return false;
    }
  } else {
    entity.x = nx;
    entity.y = ny;
  }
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
  if (isGuest() && (vx || vy)) {
    const st = studioRoom();
    const nx = kaique.x + vx * 14; const ny = kaique.y + vy * 14;
    if (privateRoomAt(nx, ny)?.id === 'estudio-podka'
      && privateRoomAt(kaique.x, kaique.y)?.id !== 'estudio-podka') {
      if (!kaique.podkaWarned || Date.now() - kaique.podkaWarned > 6000) {
        kaique.podkaWarned = Date.now();
        toast('🎙️ Estúdio Podka: só Ella, Miguel e o Kaique entram.');
      }
      vx = 0; vy = 0;
    }
    void st;
  }
  if (((vx || vy) || kaique.path.length) && kaique.pose) standUp();
  if (vx || vy) {
    introFrame = false;
    cameraManual = false;
    state.cameraFocusAgentId = null;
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
    if (arrived && pendingSeat) takeSeat(pendingSeat);
    if (arrived && state.pendingOpenAgentId) {
      const agent = state.agents.find((a) => a.id === state.pendingOpenAgentId);
      state.pendingOpenAgentId = null;
      if (agent) openAgentPanel(agent.id);
    }
  } else {
    kaique.moving = false;
  }

  updateEllaRound(dt);
  syncRestVisuals(dt);
  syncAgentPositions(dt);
  syncRoomConversation(dt);
  if (miguel.path.length) {
    const arrivedMiguel = followPath(miguel, dt, 150);
    if (arrivedMiguel) miguel.moving = false;
  } else miguel.moving = false;
  for (const agent of state.agents) {
    if (podkaAccessDenied(agent.id)
      && privateRoomAt(agent.x, agent.y)?.id === 'estudio-podka'
      && !agent.podkaEjected) {
      agent.podkaEjected = true;
      const st = studioRoom();
      const door = doorTiles(st)[0];
      agent.path = findPath(agent.x, agent.y, door.x * TILE + 16, (door.y - 2) * TILE);
      setLiveBalloon(agent.id, '🎙️ Ops, aqui é só Ella e Miguel!', 7000);
    }
    if (privateRoomAt(agent.x, agent.y)?.id !== 'estudio-podka') agent.podkaEjected = false;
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
  const focusAgent = state.cameraFocusAgentId
    ? state.agents.find((a) => a.id === state.cameraFocusAgentId) : null;
  const targetX = focusAgent ? clampCam(focusAgent.x, viewW, WORLD_W * TILE)
    : (introFrame || cameraManual) ? camera.x : clampCam(kaique.x, viewW, WORLD_W * TILE);
  const targetY = focusAgent ? clampCam(focusAgent.y, viewH, WORLD_H * TILE)
    : (introFrame || cameraManual) ? camera.y : clampCam(kaique.y, viewH, WORLD_H * TILE);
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
  state.nearMiguel = !nearest && Math.hypot(miguel.x - kaique.x, miguel.y - kaique.y) < 72;
  state.nearSeat = kaique.pose ? null : nearestSeat();
  updatePrivateBanner();
  $('#prompt').hidden = viewMode === '3d' || editor.on
    || (!nearest && !state.nearMiguel && !state.nearSeat && !kaique.pose)
    || (!$('#panel').hidden && !kaique.pose && !state.nearSeat);
  if (kaique.pose) {
    $('#prompt').innerHTML = kaique.pose.kind === 'lie'
      ? '🏖️ Deitado na rede — <strong>X</strong>, setas ou toque para levantar'
      : '🪑 Sentado — <strong>X</strong>, setas ou toque para levantar';
  } else if (state.nearSeat) {
    $('#prompt').innerHTML = `Pressione <strong>X</strong> ou toque para <strong>${esc(state.nearSeat.verb)}</strong>`;
  } else if (nearest) {
    $('#prompt').innerHTML = `Pressione <strong>E</strong> ou toque para falar com <strong>${esc(nearest.name.split(' ')[0])}</strong>`;
  } else if (state.nearMiguel) {
    $('#prompt').innerHTML = 'Pressione <strong>E</strong> ou toque para abrir o <strong>Estúdio Podka</strong> com o Miguel';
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

function goToElla() {
  const ella = state.agents.find((a) => a.id === 'ella');
  if (!ella) return;
  introFrame = false; cameraManual = false;
  state.cameraFocusAgentId = 'ella';
  if (camera.zoom < 0.85) setZoom(0.95);
  camera.x = ella.x; camera.y = ella.y;
  goToAgent('ella', false);
  toast(`📍 A Ella está em: ${ellaWhereabouts()}. Câmera nela; ande para a câmera voltar pra você.`);
}
function callElla() {
  const ella = state.agents.find((a) => a.id === 'ella');
  if (!ella) return;
  ellaReturningHome = false;
  summonAgent(ella);
  setLiveBalloon('ella', 'Tô indo até você, Kaique! 🚶', 9000);
  toast('📣 Chamei a Ella — ela vem andando até você.');
  watchAgentArrival('ella');
}
function bindInput() {
  window.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    const key = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
    keys.add(key);
    if ((key === 'x' || key === 'e') && kaique.pose) standUp();
    else if ((key === 'x' || key === 'e') && state.nearSeat && !editor.on) takeSeat(state.nearSeat);
    else if (key === 'e' && state.nearAgent) { state.screenAgentId = state.nearAgent.id; openAgentPanel(state.nearAgent.id); }
    else if (key === 'e' && state.nearMiguel) openPodkaPanel();
    if (editor.on && key === 'r') rotateSelectedFurniture();
    if (editor.on && (e.ctrlKey || e.metaKey) && key === 'z') { e.preventDefault(); editorUndo(); }
    if (editor.on && (e.ctrlKey || e.metaKey) && key === 'y') { e.preventDefault(); editorRedo(); }
    if (editor.on && (key === 'delete' || key === 'backspace')) removeSelectedFurniture();
    if (key === 'escape') {
      if (editor.placing) { editor.placing = null; openFurnitureEditor(); }
      else if (editor.on) { exitFurnitureEditor(); closePanel(); }
      else closePanel();
    }
    if (key === '3') setViewMode('3d');
    if (key === '2') setViewMode('2d');
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  let downAt = null;
  let panDrag = null;
  const activePointers = new Set();
  let pinching = false;
  canvas.addEventListener('pointerdown', (e) => {
    if (editor.on && viewMode === '2d' && editorPointer('down', screenToWorld(e.clientX, e.clientY))) {
      editor.handled = true;
      return;
    }
    activePointers.add(e.pointerId);
    if (activePointers.size >= 2) {
      // Segundo dedo = pinça: cancela arrasto e clique em andamento.
      pinching = true;
      downAt = null; panDrag = null;
      canvas.classList.remove('panning');
      return;
    }
    downAt = { x: e.clientX, y: e.clientY, time: Date.now() };
    panDrag = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (editor.on && viewMode === '2d') editorPointer('move', screenToWorld(e.clientX, e.clientY));
    // Arrastar o mapa com o mouse (computador): pressionou e moveu,
    // a câmera acompanha; clique curto continua sendo andar/falar.
    if (!panDrag || e.pointerId !== panDrag.id) return;
    const dx = e.clientX - panDrag.x;
    const dy = e.clientY - panDrag.y;
    if (!panDrag.moved && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < (e.pointerType === 'touch' ? 14 : 7)) return;
    panDrag.moved = true;
    panDrag.x = e.clientX; panDrag.y = e.clientY;
    if (viewMode === '3d') {
      ISO.panX += dx; ISO.panY += dy;
      canvas.classList.add('panning');
      return;
    }
    introFrame = false;
    cameraManual = true;
    camera.x -= dx / camera.zoom;
    camera.y -= dy / camera.zoom;
    clampCameraToWorld();
    canvas.classList.add('panning');
  });
  canvas.addEventListener('pointerup', (e) => {
    if (editor.handled) {
      editor.handled = false;
      editorPointer('up', screenToWorld(e.clientX, e.clientY));
      return;
    }
    if (editor.on && editor.drag) { editorPointer('up', screenToWorld(e.clientX, e.clientY)); return; }
    activePointers.delete(e.pointerId);
    if (pinching) {
      if (activePointers.size === 0) pinching = false;
      downAt = null; panDrag = null;
      return; // fim de pinça nunca vira clique para andar
    }
    if (!downAt) return;
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
    const wasPan = panDrag && panDrag.moved;
    downAt = null; panDrag = null;
    canvas.classList.remove('panning');
    if (wasPan || moved > 14) return; // foi arrasto/pinça, não clique
    if (viewMode === '3d') {
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const hit = ISO.hits
        .map((h) => ({ h, d: Math.hypot(h.x - px, h.y - py) }))
        .filter(({ h, d }) => d <= h.r)
        .sort((a, b) => a.d - b.d)[0];
      if (hit) {
        if (hit.h.id === 'miguel') openPodkaPanel();
        else openAgentPanel(hit.h.id);
      }
      return;
    }
    const world = screenToWorld(e.clientX, e.clientY);
    const screenAgent = deskScreenHit(world);
    if (screenAgent) {
      state.screenAgentId = screenAgent.id;
      openLivePanel(screenAgent.id);
      return;
    }
    const clicked = state.agents
      .map((a) => ({ a, d: Math.hypot(a.x - world.x, a.y - 6 - world.y) }))
      .filter(({ d }) => d < 30)
      .sort((p, q) => p.d - q.d)[0];
    if (Math.hypot(miguel.x - world.x, miguel.y - 6 - world.y) < 34) {
      openPodkaPanel();
      return;
    }
    if (clicked) {
      state.screenAgentId = clicked.a.id;
      openAgentPanel(clicked.a.id);
      return;
    }
    const seatHit = seatSpots()
      .filter((seat) => {
        const f = seat.furniture;
        return world.x >= f.x * TILE && world.x <= (f.x + f.w) * TILE
          && world.y >= f.y * TILE - 14 && world.y <= (f.y + f.h) * TILE;
      })
      .sort((a, b) => Math.hypot(a.x - world.x, a.y - world.y)
        - Math.hypot(b.x - world.x, b.y - world.y))[0];
    if (seatHit && !editor.on) {
      if (kaique.pose) standUp();
      goToSeat(seatHit);
      return;
    }
    const furnitureHit = furniture.find((f) => ['board', 'meeting-table', 'sofa', 'counter', 'podcast-table', 'podka-sign', 'noar-sign', 'tv'].includes(f.type)
      && world.x >= f.x * TILE && world.x <= (f.x + f.w) * TILE
      && world.y >= f.y * TILE - 14 && world.y <= (f.y + f.h) * TILE);
    if (furnitureHit) {
      if (furnitureHit.type === 'tv') openTvPanel();
      else if (['podcast-table', 'podka-sign', 'noar-sign'].includes(furnitureHit.type)) openPodkaPanel();
      else if (furnitureHit.type === 'board') openObjectsPanel('quadro');
      else if (furnitureHit.type === 'meeting-table') {
        if (isGuest()) toast('A mesa de reunião é privada durante a reunião. Use o Chat para falar com quem está presente.');
        else openMeetingsPanel();
      } else if (furnitureHit.type === 'counter') openObjectsPanel('atalhos');
      else openObjectsPanel('mural');
      return;
    }
    if (kaique.pose) standUp();
    introFrame = false;
    cameraManual = false;
    kaique.path = findPath(kaique.x, kaique.y, world.x, world.y);
    pendingSeat = null;
    state.pendingOpenAgentId = null;
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (viewMode === '3d') {
      setZoom(ISO.zoom * (e.deltaY < 0 ? 1.12 : 0.89));
      return;
    }
    // Zoom centrado no cursor: o ponto do mapa sob o mouse fica parado.
    const before = screenToWorld(e.clientX, e.clientY);
    setZoom(camera.zoom * (e.deltaY < 0 ? 1.12 : 0.89));
    const after = screenToWorld(e.clientX, e.clientY);
    camera.x += before.x - after.x;
    camera.y += before.y - after.y;
    clampCameraToWorld();
    cameraManual = true;
  }, { passive: false });

  canvas.addEventListener('pointercancel', (e) => {
    activePointers.delete(e.pointerId);
    if (activePointers.size === 0) pinching = false;
    downAt = null; panDrag = null;
    canvas.classList.remove('panning');
  });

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
      if (pinchDist) setZoom((viewMode === '3d' ? ISO.zoom : camera.zoom) * (dist / pinchDist));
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
  joy.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    joyId = e.pointerId;
    try { joy.setPointerCapture(joyId); } catch { /* Safari antigo */ }
    joyMove(e);
  });
  joy.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) joyMove(e); });
  const joyEnd = () => {
    joyId = null;
    joystickVec.x = 0; joystickVec.y = 0;
    knob.style.transform = 'translate(-50%, -50%)';
  };
  joy.addEventListener('pointerup', joyEnd);
  joy.addEventListener('pointercancel', joyEnd);
  joy.addEventListener('lostpointercapture', joyEnd);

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

  document.addEventListener('focusin', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (!['input', 'textarea', 'select'].includes(tag)) return;
    if (!document.documentElement.classList.contains('is-phone')) return;
    setTimeout(() => {
      try { e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch { /* ok */ }
    }, 320);
  });

  $('#zoom-in').addEventListener('click', () => setZoom((viewMode === '3d' ? ISO.zoom : camera.zoom) * 1.2));
  $('#zoom-out').addEventListener('click', () => setZoom((viewMode === '3d' ? ISO.zoom : camera.zoom) / 1.2));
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
  if (viewMode === '3d') {
    ISO.zoom = Math.min(3.6, Math.max(0.55, z));
    return;
  }
  introFrame = false;
  camera.zoom = Math.min(2.4, Math.max(0.42, z));
}

/* ================= API ================= */

async function api(path, options = {}) {
  try {
    const res = await fetch(path, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
    let data = {};
    try { data = await res.json(); } catch { /* resposta sem JSON */ }
    return { status: res.status, ok: res.ok, data };
  } catch {
    return { status: 0, ok: false, data: { message: 'Falha de rede ao falar com o escritório.' } };
  }
}

async function apiRetry(path, options = {}, attempts = 3) {
  let res = await api(path, options);
  for (let i = 1; i < attempts && !res.ok && (res.status === 0 || res.status >= 500); i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 350 * i));
    res = await api(path, options);
  }
  return res;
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
      deskX: home.deskX ?? home.x, deskY: home.deskY ?? home.y - TILE,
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
  $('#ella-status').textContent = ellaWhereabouts();
  $('#ella-dot').className = `status-dot ${status}`;
  const approvals = isGuest() ? 0 : state.tasks.filter((t) => t.status === 'aguardando_aprovacao').length;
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
  state.tileworkUrl = configRes.ok && typeof configRes.data.tileworkUrl === 'string'
    ? configRes.data.tileworkUrl : null;
  const tileworkBtn = $('#btn-tilework');
  if (tileworkBtn) tileworkBtn.hidden = !state.tileworkUrl;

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

async function refreshMeetings() {
  const res = await api('/api/meetings');
  if (!res.ok || !Array.isArray(res.data.meetings)) return;
  const wasActive = state.activeMeetingId;
  const byId = new Map(state.meetings.map((m) => [m.id, m]));
  for (const m of res.data.meetings) byId.set(m.id, m);
  state.meetings = [...byId.values()]
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const active = state.meetings.find((m) => m.status === 'em_andamento');
  state.activeMeetingId = active ? active.id : null;
  if (wasActive && !state.activeMeetingId) returnEveryoneHome();
  updateSoundBar();
  updateEllaHud();
}
async function refreshTasks() {
  const prevTasks = state.tasks;
  const res = await api('/api/tasks');
  if (res.ok) {
    state.tasks = res.data.tasks || [];
    notifyTaskChanges(prevTasks, state.tasks);
    syncWorkVisuals(prevTasks);
    state.configPending = Boolean(res.data.configPending);
    updateEllaHud();
  }
  return res;
}

/* ================= Avisos no aparelho =================
   Notificação do navegador (grátis, sem servidor de push) quando uma
   tarefa conclui ou passa a esperar aprovação do Kaique. Só com
   permissão explícita dele e só quando a aba não está na frente. */
function updateNotifyButton() {
  const btn = $('#btn-notify');
  if (!btn) return;
  const on = 'Notification' in window && Notification.permission === 'granted'
    && readLocal('ella-office:notify', true) !== false;
  btn.classList.toggle('media-on', on);
  btn.setAttribute('aria-pressed', String(on));
  btn.textContent = on ? '🔔 Avisos ligados' : '🔔 Avisos';
}

async function toggleNotifications() {
  if (!('Notification' in window)) {
    toast('Este navegador não suporta avisos. No iPhone, instale o Ella Office na tela inicial primeiro.', 'warn');
    return;
  }
  if (Notification.permission === 'granted'
    && readLocal('ella-office:notify', true) !== false) {
    writeLocal('ella-office:notify', false);
    updateNotifyButton();
    toast('Avisos desligados neste aparelho.');
    return;
  }
  const permission = Notification.permission === 'granted'
    ? 'granted' : await Notification.requestPermission().catch(() => 'denied');
  if (permission !== 'granted') {
    toast('Avisos não liberados. Permita notificações do Ella Office no navegador para ser avisado.', 'warn');
    updateNotifyButton();
    return;
  }
  writeLocal('ella-office:notify', true);
  updateNotifyButton();
  toast('Avisos ligados: tarefa concluída ou esperando sua aprovação avisa neste aparelho.');
}

function notifyTaskChanges(prevTasks, nextTasks) {
  if (isGuest() || !prevTasks.length) return;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (readLocal('ella-office:notify', true) === false) return;
  const prevById = new Map(prevTasks.map((t) => [String(t.id), t]));
  for (const task of nextTasks) {
    const prev = prevById.get(String(task.id));
    if (!prev || prev.status === task.status) continue;
    let title = null;
    if (task.status === 'aguardando_aprovacao') title = '⏳ Esperando sua aprovação';
    else if (task.status === 'concluida') title = '✅ Tarefa concluída';
    if (!title) continue;
    if (!document.hidden) {
      toast(`${title}: ${task.title}`);
      continue;
    }
    try {
      const notification = new Notification(`${title} — Ella Office`, {
        body: task.title, icon: '/icon.svg', tag: `ella-task-${task.id}`,
      });
      notification.addEventListener('click', () => { window.focus(); notification.close(); });
    } catch { /* aviso é opcional */ }
  }
}

/* ================= Painéis ================= */

function openPanel(title, html) {
  $('#panel-title').textContent = title;
  $('#panel-body').innerHTML = html;
  $('#panel').hidden = false;
  $('#panel-body').scrollTop = 0;
}
function closePanel() {
  if (editor.on && currentPanel && currentPanel.kind === 'furniture') exitFurnitureEditor();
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
        ${taskFrontLabel(task) ? `<span class="tag blue">Frente: ${esc(taskFrontLabel(task))}</span>` : ''}
        ${task.url ? `<a href="${esc(task.url)}" target="_blank" rel="noopener">Issue #${task.id}</a>` : ''}
      </div>
      ${task.description ? `<p class="muted">${esc(task.description)}</p>` : ''}
      ${task.result ? `<p><strong>Resultado:</strong> ${esc(task.result)}</p>` : ''}
      ${task.resultUrl ? `<p><a href="${esc(task.resultUrl)}" target="_blank" rel="noopener">Abrir resultado/prova</a></p>` : ''}
      <details class="live-details">
        <summary>🔴 Ver ao vivo: etapa e últimas ações reais</summary>
        ${taskLiveHtml(task, { timelineLimit: 8 })}
      </details>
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
  else if (currentPanel.kind === 'podka') openPodkaPanel();
  else if (currentPanel.kind === 'live') openLivePanel(currentPanel.agentId || '');
  else if (currentPanel.kind === 'gallery') openGalleryPanel();
  else if (currentPanel.kind === 'order-status') openOrderStatusPanel(currentPanel.taskId);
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

function agentScreenHtml(agent) {
  const task = currentTask(agent.id);
  const first = esc(agent.name.split(' ')[0]);
  if (!task) {
    const done = state.tasks
      .filter((t) => t.agentId === agent.id && t.status === 'concluida')
      .sort((a, b) => String(b.stepUpdatedAt || b.updatedAt)
        .localeCompare(String(a.stepUpdatedAt || a.updatedAt)))[0];
    return `<div class="agent-monitor">
      <div class="agent-monitor-head">🖥️ Tela do computador de ${first} · <span class="monitor-free">🟢 LIVRE</span></div>
      <p><strong>Sem tarefa agora.</strong> Nenhuma atividade registrada na fila para ${first} neste momento.</p>
      ${done ? `<p class="muted">Última entrega registrada: ${esc(done.title)}${done.result ? ` — ${esc(done.result)}` : ''}</p>
      ${done.resultUrl ? `<p><a href="${esc(done.resultUrl)}" target="_blank" rel="noopener">Abrir resultado/prova</a></p>` : ''}` : ''}
    </div>`;
  }
  const step = taskCurrentStep(task);
  return `<div class="agent-monitor">
    <div class="agent-monitor-head">🖥️ Tela do computador de ${first} · ${esc(TASK_STATUS[task.status] || task.status)}</div>
    <p><strong>Fazendo agora:</strong> ${esc(task.title)}</p>
    <p><strong>Etapa atual:</strong> ${step ? esc(step) : 'sem etapa registrada ainda — a fila ainda não gravou o passo atual.'}</p>
    ${task.stepUpdatedAt ? `<p class="muted">Último registro: ${esc(formatLiveTime(task.stepUpdatedAt))} · atualiza sozinho a cada 15s</p>` : ''}
    ${task.result ? `<p><strong>Resultado:</strong> ${esc(task.result)}</p>` : ''}
    ${task.resultUrl ? `<p><a href="${esc(task.resultUrl)}" target="_blank" rel="noopener">Abrir resultado/prova</a></p>` : ''}
    ${task.audioUrl ? `<audio class="live-audio" controls preload="metadata" src="${esc(task.audioUrl)}"></audio>` : ''}
  </div>`;
}
/* ===== Painel de Conectores =====
   GPT, Muse, Canva, WhatsApp e outras contas para os agentes usarem.
   Segurança: a chave colada aqui vai uma única vez ao servidor, é
   criptografada lá (AES-256-GCM, segredo de ambiente da Vercel) e
   nunca volta para a tela, nunca fica no navegador nem no repo público.
   WhatsApp reutiliza a sessão já autorizada (uma janela só). Agente só
   usa conector dentro das autorizações nomeadas do Kaique. */
async function openConnectorsPanel() {
  if (isGuest()) { toast('Conectores são só do Kaique.'); return; }
  currentPanel = { kind: 'connectors' };
  openPanel('🔌 Conectores', '<p class="muted">Carregando status real das conexões…</p>');
  const res = await api('/api/config?connectors=1');
  if (!res.ok) {
    openPanel('🔌 Conectores', '<p class="muted">Não consegui carregar os conectores agora.</p>');
    return;
  }
  const { connectors, vaultConfigured, configPending } = res.data;
  openPanel('🔌 Conectores', `
    <p class="muted">Contas que os agentes podem usar ao executar tarefas. Chave colada aqui é
    <strong>criptografada no servidor</strong> e nunca aparece de novo na tela.
    Uso externo continua dentro das suas autorizações nomeadas.</p>
    ${vaultConfigured ? '' : `<div class="notice warn"><strong>Passo seu na Vercel (uma vez):</strong>
      crie a variável <code>ELLA_CONNECTOR_SECRET</code> (texto longo e aleatório, só seu) em Production
      e faça um novo deploy. Sem ela, nenhuma chave é guardada — nada em texto puro.</div>`}
    ${configPending ? '<div class="notice warn">Armazenamento do servidor pendente: conexão pode cair num redeploy.</div>' : ''}
    ${connectors.map((c) => `
    <article class="task-card connector-card">
      <strong>${c.icon} ${esc(c.name)}</strong>
      <span class="tag ${c.connected ? 'ok' : 'warn'}">${c.connected ? `🟢 conectado (${esc(c.source || '')})` : '⚪ desconectado'}</span>
      <p class="muted">${esc(c.use)}</p>
      <p class="muted">${esc(c.step)}</p>
      <label>Quem pode usar
        <select data-conn-agents="${esc(c.id)}">
          <option value="todos" ${c.agents.includes('todos') ? 'selected' : ''}>Todos os agentes</option>
          <option value="ella" ${c.agents.length === 1 && c.agents[0] === 'ella' ? 'selected' : ''}>Só a Ella</option>
          <option value="departamentos" ${c.agents.includes('departamentos') ? 'selected' : ''}>Agentes do departamento da tarefa</option>
        </select>
      </label>
      ${c.kind === 'session'
        ? `<div class="row-actions">
            ${c.connected
              ? `<button class="btn btn-small btn-danger" data-conn-disconnect="${esc(c.id)}" type="button">Revogar uso pelos agentes</button>`
              : `<button class="btn btn-primary btn-small" data-conn-connect="${esc(c.id)}" type="button">Autorizar agentes (sessão já conectada)</button>`}
          </div>`
        : `<div class="row-actions">
            <input type="password" autocomplete="off" placeholder="${c.connected ? 'Colar nova chave para trocar' : 'Colar chave/token do provedor'}" data-conn-secret="${esc(c.id)}" style="flex:1;min-width:180px">
            <button class="btn btn-primary btn-small" data-conn-connect="${esc(c.id)}" type="button">${c.connected ? 'Trocar chave' : 'Conectar'}</button>
            ${c.connected ? `<button class="btn btn-small btn-danger" data-conn-disconnect="${esc(c.id)}" type="button">Desconectar</button>` : ''}
          </div>`}
    </article>`).join('')}
  `);
  const post = async (body) => {
    const r = await api('/api/config?connectors=1', { method: 'POST', body: JSON.stringify(body) });
    if (!r.ok) toast(r.data.message || 'Não consegui salvar a conexão.', 'warn');
    else toast('Conector atualizado.');
    openConnectorsPanel();
  };
  $('#panel-body').querySelectorAll('[data-conn-connect]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.connConnect;
      const input = $(`[data-conn-secret="${id}"]`);
      const secret = input ? input.value.trim() : '';
      if (input) input.value = '';
      post({ action: 'connect', id, secret });
    });
  });
  $('#panel-body').querySelectorAll('[data-conn-disconnect]').forEach((btn) => {
    btn.addEventListener('click', () => post({ action: 'disconnect', id: btn.dataset.connDisconnect }));
  });
  $('#panel-body').querySelectorAll('[data-conn-agents]').forEach((sel) => {
    sel.addEventListener('change', () => post({
      action: 'permissions', id: sel.dataset.connAgents, agents: [sel.value],
    }));
  });
}
/* ===== TV da sala de lazer: conteúdo real, sincronizado =====
   YouTube embutido, link de vídeo/imagem ou projetar a tela (LiveKit/
   WebRTC já existente). A fonte fica salva no servidor: quem está na
   sala abre a TV e vê o mesmo conteúdo. Volume nos controles do player. */
function youtubeId(url) {
  const m = String(url || '').match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
  return m ? m[1] : null;
}
async function saveTv(tv) {
  state.tv = tv;
  const res = await api('/api/boards', { method: 'POST', body: JSON.stringify({ tv }) });
  if (!res.ok) toast('Não consegui salvar a TV no servidor.', 'warn');
  openTvPanel();
}
function openTvPanel() {
  currentPanel = { kind: 'tv' };
  const tv = state.tv || { on: false };
  const yt = tv.source === 'youtube' ? youtubeId(tv.url) : null;
  const player = !tv.on
    ? '<div class="tv-off">📺 TV desligada — escolha uma fonte abaixo para ligar.</div>'
    : yt
      ? `<div class="tv-player"><iframe src="https://www.youtube-nocookie.com/embed/${esc(yt)}?autoplay=1&mute=1" title="TV do Ella Office" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></div>`
      : tv.source === 'video'
        ? `<div class="tv-player"><video controls autoplay muted src="${esc(tv.url)}"></video></div>`
        : tv.source === 'image'
          ? `<div class="tv-player"><img src="${esc(tv.url)}" alt="${esc(tv.title || 'Imagem projetada na TV')}"></div>`
          : '<div class="tv-off">🖥️ Tela projetada ao vivo: quem está perto vê no dock de vídeo da sala (LiveKit/WebRTC). Se ainda não ligou, aperte “Projetar minha tela”.</div>';
  openPanel('📺 TV da sala de lazer', `
    ${player}
    <p class="muted">${tv.on
      ? `Passando agora: <strong>${esc(tv.title || tv.source)}</strong>${tv.by ? ` · colocado por ${esc(tv.by)}` : ''}. Quem abrir a TV na sala vê o mesmo. Volume e pausa nos controles do player.`
      : 'Ligue com YouTube, link de vídeo/imagem ou projete sua tela/apresentação para a sala.'}</p>
    ${isGuest() ? '<p class="muted">Você pode assistir junto. Trocar o canal é só do Kaique.</p>' : `
    <form id="tv-form">
      <label for="tv-url">Link do YouTube, vídeo (.mp4) ou imagem</label>
      <input id="tv-url" type="url" placeholder="https://www.youtube.com/watch?v=…" value="${esc(tv.url || '')}">
      <label for="tv-title">Nome do que vai passar</label>
      <input id="tv-title" type="text" maxlength="160" placeholder="Ex.: Show ao vivo, apresentação da Decode…" value="${esc(tv.title || '')}">
      <div class="row-actions">
        <button class="btn btn-primary btn-small" type="submit">▶ Ligar / trocar canal</button>
        <button class="btn btn-small" id="tv-screen" type="button">🖥️ Projetar minha tela</button>
        ${tv.on ? '<button class="btn btn-small btn-danger" id="tv-off" type="button">Desligar TV</button>' : ''}
      </div>
    </form>`}
  `);
  if (isGuest()) return;
  $('#tv-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const url = $('#tv-url').value.trim();
    const title = $('#tv-title').value.trim();
    if (!/^https:\/\//.test(url)) { toast('Cole um link https válido do YouTube, vídeo ou imagem.', 'warn'); return; }
    const source = youtubeId(url) ? 'youtube'
      : /\.(mp4|webm|mov)(\?|$)/i.test(url) ? 'video' : 'image';
    saveTv({ on: true, source, url, title: title || 'DECODE TV', by: 'Kaique' });
  });
  $('#tv-screen').addEventListener('click', async () => {
    await saveTv({ on: true, source: 'screen', url: '', title: 'Tela do Kaique ao vivo', by: 'Kaique' });
    if (typeof toggleMedia === 'function' && !voice.screenStream) toggleMedia('screen');
    toast('Projetando sua tela: quem está na sala vê no dock de vídeo.');
  });
  const off = $('#tv-off');
  if (off) off.addEventListener('click', () => saveTv({ on: false, source: '', url: '', title: '', by: 'Kaique' }));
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
    ${agentScreenHtml(agent)}
    <h3>🔴 Ao vivo agora</h3>
    ${taskLiveHtml(currentTask(agentId), { timelineLimit: 8 })}
    <div class="row-actions">
      <button class="btn btn-primary btn-small" id="direct-chat-open" type="button">💬 Conversar 1:1 com ${esc(agent.name.split(' ')[0])}</button>
      <button class="btn btn-small" id="call-agent-to-me" type="button">📣 Chamar até mim</button>
      <button class="btn btn-small" id="hear-live-status" type="button">🔊 Ouvir ${esc(agent.name.split(' ')[0])} falando o que está fazendo</button>
      <button class="btn btn-small" id="open-live-all" type="button">Ver equipe ao vivo</button>
    </div>
    <form id="talk-agent-form">
      <label for="talk-agent-text">Falar com ${esc(agent.name.split(' ')[0])} (responde em áudio com a voz ${agentVoiceProfile(agentId).gender})</label>
      <input id="talk-agent-text" type="text" maxlength="300" placeholder="Ex.: vem até minha sala / prepara tal coisa">
      <div class="row-actions">
        <button class="btn btn-small" type="submit">Enviar e ouvir resposta</button>
        <button class="btn btn-small" id="hear-agent-voice" type="button">🔊 Ouvir a voz</button>
      </div>
      <div id="talk-agent-reply"></div>
    </form>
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

  $('#hear-agent-voice').addEventListener('click', () => hearAgentLive(agentId));
  const hearLive = $('#hear-live-status');
  if (hearLive) hearLive.addEventListener('click', () => hearAgentLive(agentId));
  const openLiveAll = $('#open-live-all');
  if (openLiveAll) openLiveAll.addEventListener('click', () => openLivePanel());
  const directOpen = $('#direct-chat-open');
  if (directOpen) directOpen.addEventListener('click', () => openDirectChatPanel(agentId));
  const callToMe = $('#call-agent-to-me');
  if (callToMe) callToMe.addEventListener('click', () => callAgentToMe(agentId));
  $('#talk-agent-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = $('#talk-agent-text').value.trim();
    if (!text) return;
    const box = $('#talk-agent-reply');
    box.innerHTML = '<p class="muted">Falando…</p>';
    const { agentId: replyAgentId, reply } = await runVoiceCommand(`${agent.name.split(' ')[0]}, ${text}`);
    const voice = await speakAs(replyAgentId, reply);
    box.innerHTML = `<div class="notice info"><strong>${esc(agent.name.split(' ')[0])}:</strong> ${esc(reply)}
      <div class="row-actions" style="margin-top:8px">
        <button class="btn btn-small" id="talk-replay" type="button">🔁 Ouvir de novo</button>
        <span class="muted">${esc(voiceSourceLabel(voice.source, voice.profile))}</span>
      </div></div>`;
    $('#talk-replay').addEventListener('click', () => speakAs(replyAgentId, reply, { force: true }));
  });

  $('#new-task-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const feedback = $('#task-form-feedback');
    const submit = e.target.querySelector('button[type="submit"]');
    submit.disabled = true;
    const res = await api('/api/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: $('#task-title').value.trim(),
        description: `${$('#task-desc').value.trim()}\n${frontContext(detectFront(`${$('#task-title').value} ${$('#task-desc').value}`, agent), $('#task-title').value.trim())}`.trim(),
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

/* ===== Frentes de origem: contexto e treinamento da delegação ===== */
const FRONTS = [
  { id: 'podcast', label: 'Podcast Podka', keys: /podka|podcast|epis[oó]dio|gravar|miguel/,
    rules: 'Ella e Miguel Costa gravam juntos; Ella abre como anfitriã digital, debate leve e amigável com o Miguel questionando/provocando, opiniões e sugestões práticas dos dois, Ella fecha nomeando os dois. Vozes e tom sempre os mesmos; aparência do Miguel idêntica (óculos, barba aparada, polo preta). Autonomia criativa total da Ella no tema. Nunca inventar episódio publicado: registrar resultado e link reais.' },
  { id: 'instagram', label: 'Instagram', keys: /instagram|post|reel|carrossel|seguidor|katec|legenda|stories?/,
    rules: 'Grade @kaiqueaurelio.ai e @decode.analytics; conteúdo só programa/publica após o “liberado” do Kaique, carrossel slide a slide; boas-vindas a novos seguidores com texto aprovado, sem repetir; Katec Dicas diário às 11:20 com fechamento da Academy; nada simulado, métrica real.' },
  { id: 'vagas', label: 'Currículo e vagas', keys: /curr[ií]culo|vaga|candidatura|gupy|est[aá]gio|emprego|entrevista/,
    rules: 'Curadoria qualidade acima de quantidade; candidaturas só pela Gupy por padrão, portal fora só com liberação nomeada; empresa final direta com salário/turno/local/contrato claros; documentos só com aprovação e próximo passo com data, hora e local; declarar respostas padrão usadas.' },
  { id: 'whatsapp', label: 'WhatsApp de vendas', keys: /whatsapp|cliente|venda|pix|cat[aá]logo|caneca|camiseta|personalizado/,
    rules: 'Só clientes de venda com produto/preço confirmados; fechar com Pix e avisar o Kaique; pessoal, grupos e fora de venda sem resposta automática; IA do WhatsApp Business nunca desativar; produção só após Pix confirmado por extrato/print.' },
  { id: 'propostas', label: 'Clientes e propostas', keys: /proposta|or[cç]amento|follow-?up|comercial/,
    rules: 'Mensagem externa nova só com aprovação do Kaique, destinatário e texto completo mostrados antes; enviar exatamente a versão aprovada; valores só os combinados, sem inventar preço/prazo.' },
  { id: 'apps', label: 'Apps e repositórios', keys: /app|site|github|reposit[oó]rio|academy|pineapple|nutrax|desabafo|deploy|bug|c[oó]digo/,
    rules: 'Auditar, corrigir preservando identidade e dados; o que está quebrado se faz funcionar; conferir como visitante e logado antes de dizer que está no ar; declarar o que é novo, o que já existia e o que depende de propagação.' },
  { id: 'financeiro', label: 'Financeiro e organização', keys: /financeiro|cobran[cç]a|fluxo de caixa|agenda|relat[oó]rio|precifica/,
    rules: 'Gasto e compromisso precisam do ok do Kaique; valores só de fonte real, sem inventar; Pix direto pode não aparecer na SumUp — confirmar por extrato/print.' },
  { id: 'linkedin', label: 'LinkedIn', keys: /linkedin/,
    rules: 'Post diário “Construindo em público” baseado em projeto real do GitHub, publicação direta autorizada, reportar o link depois; nunca mencionar a Academy fora de post sobre ela; sem inventar commit ou resultado.' },
];
function detectFront(text, agent) {
  const hay = `${text || ''}`.toLowerCase();
  const byKey = FRONTS.find((f) => f.keys.test(hay));
  if (byKey) return byKey;
  const dept = agent && agent.department;
  if (dept === 'Marketing e Conteúdo') return FRONTS[1];
  if (dept === 'Atendimento e Vendas') return FRONTS[3];
  if (dept === 'Tecnologia e Projetos') return FRONTS[5];
  if (dept === 'Financeiro e Organização') return FRONTS[6];
  return { id: 'geral', label: 'Geral do escritório', rules: 'Autorização geral: qualquer agente pode fazer qualquer tarefa, Ella coordena e executa. Senha/código, gasto, publicação ou mensagem externa fora das autorizações nomeadas e compromissos precisam do ok do Kaique. Nada simulado.' };
}
function frontContext(front, original) {
  return `Frente de origem: ${front.label}.\nRegras/treinamento da frente: ${front.rules}${original ? `\nPedido original do Kaique: “${original}”` : ''}`;
}
function taskFrontLabel(task) {
  const m = String(task.description || '').match(/Frente de origem:\s*([^.\n]+)/);
  return m ? m[1].trim() : null;
}

function teleportToRoom(roomId) {
  const room = ROOMS.find((r) => r.id === roomId);
  if (!room) return false;
  kaique.x = room.id === 'big-boss' ? 23 * TILE : room.id === 'area-verde' ? (room.x + 8) * TILE : (room.x + Math.floor(room.w / 2)) * TILE;
  kaique.y = room.id === 'big-boss' ? 11 * TILE : room.id === 'area-verde' ? 45 * TILE : (room.y + room.h - 2) * TILE + 14;
  kaique.path = [];
  introFrame = false;
  cameraManual = false;
  camera.x = kaique.x; camera.y = kaique.y;
  heartbeat();
  return true;
}
function testPodkaStudio() {
  teleportToRoom('estudio-podka');
  openPodkaPanel();
  toast(isGuest()
    ? '🎙 Você está no Estúdio Podka. Veja os episódios e acompanhe a Ella e o Miguel por aqui.'
    : '🎙 Você está no Estúdio Podka. Aperta “Gravar episódio” que a Ella vem com o Miguel e o NO AR acende.');
}

function openPodkaPanel() {
  currentPanel = { kind: 'podka' };
  const episodes = podkaTasks();
  const rec = recordingTask();
  const heroMiguel = (window.CHAR_AVATARS || {}).miguel;
  const heroElla = (window.CHAR_AVATARS || {}).ella;
  openPanel('🎙 Estúdio Podka', `
    <img class="podka-logo" src="/assets/podka-logo.svg" alt="Podka Podcast">
    <div class="agent-hero">
      ${heroElla ? `<img src="${heroElla}" alt="Ella Ribeiro">` : ''}
      ${heroMiguel ? `<img src="${heroMiguel}" alt="Miguel Costa">` : ''}
      <div>
        <span class="tag ${rec ? 'warn' : 'ok'}">${rec ? '● NO AR — gravando agora' : 'Estúdio livre'}</span>
        <p style="margin:8px 0 0">Ella Ribeiro e Miguel Costa gravam aqui os episódios do <strong>Podka Podcast</strong>. A Ella tem autonomia criativa total no tema (“o podcast é teu”); cada episódio é uma tarefa real na fila dela.</p>
      </div>
    </div>
    <div class="row-actions" style="margin-top:0">
      <button class="btn btn-small" id="podka-goto" type="button">📍 Ir até o Estúdio Podka</button>
      <button class="btn btn-small" id="podka-hear-ella" type="button">🔊 Ouvir a Ella agora</button>
      <button class="btn btn-small" id="podka-hear-miguel" type="button">🔊 Ouvir o Miguel agora</button>
    </div>
    ${configPendingNotice()}
    ${isGuest() ? '<p class="muted">Você está visitando o escritório. Gravar episódio é só do Kaique; acompanhe pelo Chat.</p>' : `
    <h3>Gravar episódio</h3>
    <form id="podka-form">
      <label for="podka-theme">Tema (opcional — vazio, a Ella escolhe)</label>
      <input id="podka-theme" type="text" maxlength="140" placeholder="Ex.: IA no dia a dia, nostalgia, games…">
      <div id="podka-feedback"></div>
      <button type="submit" class="btn btn-primary btn-block">🎙️ Gravar episódio</button>
    </form>`}
    <h3>Episódios (${episodes.length})</h3>
    ${episodes.length ? episodes.map((t) => `
      <article class="task-card">
        <strong>${esc(t.title.replace(/^Podka:\s*/i, ''))}</strong>
        <div class="meta">
          <span class="tag ${t.status === 'em_andamento' ? 'warn' : t.status === 'concluida' ? 'ok' : t.status === 'aguardando_aprovacao' ? 'blue' : ''}">${PODKA_STATUS[t.status] || esc(t.status)}</span>
          <span>com Ella e Miguel</span>
          <span>${new Date(t.createdAt).toLocaleDateString('pt-BR')}</span>
        </div>
        ${t.result ? `<p><strong>Resultado:</strong> ${esc(t.result)}</p>` : ''}
        ${(t.audioUrl || /\.(mp3|m4a|wav|ogg)(\?|$)/i.test(t.resultUrl || ''))
          ? `<audio class="live-audio" controls preload="metadata" src="${esc(t.audioUrl || t.resultUrl)}"></audio>`
          : ''}
        ${t.resultUrl ? `<p><a href="${esc(t.resultUrl)}" target="_blank" rel="noopener">Abrir episódio/prova</a></p>` : ''}
        <details class="live-details">
          <summary>🔴 Ver gravação ao vivo: etapa e últimas ações reais</summary>
          ${taskLiveHtml(t, { timelineLimit: 8 })}
        </details>
        ${!isGuest() && t.status === 'a_fazer' ? `<div class="actions"><button class="btn btn-primary btn-small" data-podka-start="${t.id}" type="button">Começar gravação agora</button></div>` : ''}
        ${!isGuest() && t.status === 'em_andamento' ? `<div class="actions"><button class="btn btn-small" data-podka-end="${t.id}" type="button">Encerrar gravação</button></div>` : ''}
      </article>`).join('')
      : `<p class="muted">${isGuest() ? 'Nenhum episódio registrado ainda. Quando a Ella gravar com o Miguel, ele aparece aqui igual ao painel do Kaique.' : 'Nenhum episódio registrado ainda. Aperte “Gravar episódio” e a Ella vem pro estúdio com o Miguel.'}</p>`}
  `);
  const gotoStudio = $('#podka-goto');
  if (gotoStudio) gotoStudio.addEventListener('click', () => {
    teleportToRoom('estudio-podka');
    toast('🎙 Você chegou ao Estúdio Podka, com Ella e Miguel.');
  });
  const hearElla = $('#podka-hear-ella');
  if (hearElla) hearElla.addEventListener('click', () => hearAgentLive('ella'));
  const hearMiguel = $('#podka-hear-miguel');
  if (hearMiguel) hearMiguel.addEventListener('click', () => hearAgentLive('miguel'));
  const form = $('#podka-form');
  if (form) form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const theme = $('#podka-theme').value.trim();
    const submit = e.target.querySelector('button[type="submit"]');
    submit.disabled = true;
    const res = await api('/api/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: `Podka: ${theme || 'episódio novo — tema livre da Ella'}`,
        description: `${PODKA_MARKER} Gravar episódio do Podka Podcast no Estúdio Podka, com Ella Ribeiro e Miguel Costa. Tema: ${theme || 'livre — autonomia criativa total da Ella (o podcast é dela)'}.\n${frontContext(FRONTS[0], theme ? `Gravar episódio sobre ${theme}` : 'Gravar podcast')}`,
        priority: 'media',
        agentId: 'ella',
        agentName: 'Ella Ribeiro',
        department: 'Marketing e Conteúdo',
      }),
    });
    if (res.status === 201) {
      toast('Episódio criado na fila da Ella. Ela pega, vem pro estúdio e o NO AR acende.');
      await refreshTasks();
      openPodkaPanel();
    } else {
      $('#podka-feedback').innerHTML = `<div class="notice error">${esc(res.data.message || 'Não consegui criar o episódio. Tente de novo.')}</div>`;
      submit.disabled = false;
    }
  });
  $('#panel-body').querySelectorAll('[data-podka-start]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      const res = await api('/api/tasks', {
        method: 'PATCH',
        body: JSON.stringify({ id: Number(btn.dataset.podkaStart), status: 'em_andamento' }),
      });
      if (res.ok) { toast('● NO AR! A Ella está vindo pro estúdio gravar com o Miguel.'); await refreshTasks(); openPodkaPanel(); }
      else { toast(res.data.message || 'Não consegui começar a gravação.', 'warn'); btn.disabled = false; }
    });
  });
  $('#panel-body').querySelectorAll('[data-podka-end]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      const res = await api('/api/tasks', {
        method: 'PATCH',
        body: JSON.stringify({ id: Number(btn.dataset.podkaEnd), status: 'aguardando_aprovacao' }),
      });
      if (res.ok) { toast('Gravação encerrada. Episódio aguardando publicação; a Ella volta pra Diretoria.'); await refreshTasks(); openPodkaPanel(); }
      else { toast(res.data.message || 'Não consegui encerrar a gravação.', 'warn'); btn.disabled = false; }
    });
  });
}

/* ===== Comando por voz: Kaique fala, agente responde por voz =====
   Reconhecimento de fala do navegador (permissão explícita ao clicar)
   e resposta sintetizada com voz própria por agente. Sem suporte,
   aviso honesto e o mesmo comando por texto — nenhum botão morto.
   Comando vira tarefa REAL delegada, com contexto da frente. */
/* Voz de cada agente: perfil fixo (gênero, voz-base, tom e ritmo em
   js/voice-profiles.js). Primeiro tenta a API de áudio NVIDIA Magpie
   no servidor (/api/agent-brain mode=voice, chave só no servidor); sem chave ou
   sem resposta de áudio, cai para a voz pt-BR do navegador mantendo
   o perfil — e diz a fonte, sem fingir que veio da NVIDIA. */
let voicesMuted = false;
let lastSpoken = null; // { agentId, text, source }
let voiceAudioCtx = null;
let voiceAudioSource = null;
/* Som de verdade (bug 17/12: reunião/departamentos sem som): o
   navegador (Safari/iPhone principalmente) só libera áudio depois de
   um toque/clique. Sem gesto, AudioContext nasce suspenso e a fala
   "tocava" no vazio sem cair pro fallback. Agora: destrava no
   primeiro gesto, confere se realmente saiu som e, se não saiu,
   mostra botão grande "Ativar som" em vez de fingir que falou. */
let webAudioUnlocked = false;
let speechUnlocked = false;
let audioUnlockTried = false;
const audioUnlocked = () => webAudioUnlocked || speechUnlocked;
function primeAudio() {
  audioUnlockTried = true;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) {
      if (!voiceAudioCtx) voiceAudioCtx = new Ctx();
      if (voiceAudioCtx.state === 'suspended') voiceAudioCtx.resume();
      const osc = voiceAudioCtx.createOscillator();
      const gain = voiceAudioCtx.createGain();
      gain.gain.value = 0;
      osc.connect(gain); gain.connect(voiceAudioCtx.destination);
      osc.start(); osc.stop(voiceAudioCtx.currentTime + 0.03);
      if (voiceAudioCtx.state === 'running') webAudioUnlocked = true;
      voiceAudioCtx.onstatechange = () => {
        webAudioUnlocked = voiceAudioCtx.state === 'running';
        updateSoundBar();
      };
    }
  } catch { /* sem WebAudio: fallback é a voz do navegador */ }
  try {
    if (window.speechSynthesis) {
      const utter = new SpeechSynthesisUtterance('.');
      utter.volume = 0; utter.rate = 4;
      window.speechSynthesis.speak(utter);
      speechUnlocked = true;
    }
  } catch { /* idem */ }
  updateSoundBar();
  return audioUnlocked();
}
function updateSoundBar() {
  const bar = document.getElementById('sound-bar');
  if (!bar) return;
  const meeting = state.meetings.find((m) => m.id === state.activeMeetingId);
  const room = currentRoom();
  const roomAgents = room ? state.agents.filter((a) =>
    roomAtTile(Math.floor(a.x / TILE), Math.floor(a.y / TILE))?.id === room.id) : [];
  const speaking = state.speakingAgentId
    ? (state.agents.find((a) => a.id === state.speakingAgentId)?.name.split(' ')[0] || 'Miguel')
    : null;
  const show = Boolean(meeting) || speaking || voicesMuted
    || (!audioUnlocked() && roomAgents.length > 0);
  bar.hidden = !show;
  if (!show) return;
  const label = document.getElementById('sound-bar-label');
  const btn = document.getElementById('sound-bar-btn');
  if (speaking) label.textContent = `🔊 ${speaking} falando…`;
  else if (voicesMuted) label.textContent = '🔇 Vozes silenciadas';
  else if (meeting) label.textContent = `🔴 Reunião ao vivo · Ella presidindo na Sala de Reunião`;
  else label.textContent = `🔊 ${room.name}: a equipe conversa por voz aqui`;
  btn.textContent = voicesMuted ? '🔊 Ligar vozes e ouvir'
    : !audioUnlocked() ? '🔊 Ativar som e ouvir'
    : meeting ? '🔊 Ouvir reunião' : '🔊 Ouvir a equipe';
}

function agentVoiceProfile(agentId) {
  return voiceProfileFor(agentId, state.agents.find((a) => a.id === agentId));
}
function stopAgentVoice() {
  if (window.speechSynthesis) window.speechSynthesis.cancel();
  if (voiceAudioSource) { try { voiceAudioSource.stop(); } catch { /* já parou */ } voiceAudioSource = null; }
}
/* Fallback do navegador mantendo a identidade do agente: espera a
   lista de vozes carregar (antes a primeira fala podia sair na voz
   padrão do sistema para todo mundo), prefere pt-BR, escolhe voz do
   gênero certo quando o aparelho oferece e faz rodízio estável pelo
   voiceSlot do perfil — nunca voices[0] para todos. Sem voz do gênero
   no aparelho, o pitch bem espaçado do perfil segura a diferença. */
async function browserPtVoices() {
  const synth = window.speechSynthesis;
  let voices = synth.getVoices().filter((v) => /^pt/i.test(v.lang));
  if (!voices.length && typeof synth.addEventListener === 'function') {
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 800);
      synth.addEventListener('voiceschanged', () => { clearTimeout(timer); resolve(); }, { once: true });
    });
    voices = synth.getVoices().filter((v) => /^pt/i.test(v.lang));
  }
  // pt-BR antes de pt-PT e ordem alfabética: mesma escolha a cada sessão.
  return voices.sort((a, b) => {
    const rank = (v) => (/^pt[-_]BR/i.test(v.lang) ? 0 : 1);
    return rank(a) - rank(b) || a.name.localeCompare(b.name);
  });
}
async function speakWithBrowserVoice(agentId, text, profile) {
  if (!window.speechSynthesis) return false;
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = 'pt-BR';
  const voices = await browserPtVoices();
  const femaleNames = /maria|francisca|luciana|camila|vitoria|vitória|fernanda|joana|raquel|ines|inês|leila|female|feminina|woman/i;
  const maleNames = /daniel|ricardo|felipe|antonio|antônio|joao|joão|joaquim|duarte|male|masculina|man/i;
  const genderPool = voices.filter((v) => (profile.gender === 'feminina' ? femaleNames : maleNames).test(v.name));
  const pool = genderPool.length ? genderPool : voices;
  utter.voice = (pool.length ? pool[profile.voiceSlot % pool.length] : null) || null;
  utter.pitch = profile.pitch;
  utter.rate = profile.rate;
  // Só diz que falou se a fala REALMENTE começou (Safari bloqueia
  // síntese sem gesto e antes isso passava como "falou" em silêncio).
  return new Promise((resolve) => {
    let started = false;
    const startTimer = setTimeout(() => { if (!started) resolve(false); }, 1600);
    utter.onstart = () => { started = true; clearTimeout(startTimer); speechUnlocked = true; };
    utter.onend = () => { clearTimeout(startTimer); resolve(started); };
    utter.onerror = () => { clearTimeout(startTimer); resolve(false); };
    window.speechSynthesis.speak(utter);
    // Alguns navegadores não disparam onstart: se está falando, vale.
    setTimeout(() => {
      if (!started && window.speechSynthesis.speaking) {
        started = true; clearTimeout(startTimer); speechUnlocked = true;
      }
    }, 500);
    setTimeout(() => resolve(started), Math.min(30000, 4000 + text.length * 110));
  });
}
async function playNvidiaVoice(agentId, text, profile) {
  if (isGuest()) return false; // convidado não usa a chave do dono
  const res = await fetch('/api/agent-brain', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'voice', agentId, text }),
  });
  const type = res.headers.get('content-type') || '';
  if (!res.ok || !type.includes('audio')) return false;
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength < 100) return false;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return false;
  if (!voiceAudioCtx) voiceAudioCtx = new Ctx();
  if (voiceAudioCtx.state === 'suspended') {
    try { await voiceAudioCtx.resume(); } catch { /* segue suspenso */ }
  }
  if (voiceAudioCtx.state !== 'running') return false; // sem gesto: fallback honesto
  const buffer = await voiceAudioCtx.decodeAudioData(bytes.slice(0));
  const source = voiceAudioCtx.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = profile.rate;
  // playbackRate também muda o tom: compensa para o tom líquido ser
  // exatamente o detune do perfil (antes rate e detune se cancelavam
  // e vizinhos ficavam a poucos cents um do outro — voz igual).
  if (source.detune) source.detune.value = profile.detune - 1200 * Math.log2(profile.rate);
  // Timbre próprio do agente: EQ de 3 bandas (graves/presença/agudos)
  // sobre a mesma voz-base Magpie, sem caricatura.
  let node = source;
  if (typeof voiceAudioCtx.createBiquadFilter === 'function' && Array.isArray(profile.eq)) {
    const bands = [
      ['lowshelf', 220, profile.eq[0]],
      ['peaking', 2800, profile.eq[1]],
      ['highshelf', 6500, profile.eq[2]],
    ];
    for (const [type, frequency, gain] of bands) {
      const filter = voiceAudioCtx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      if (type === 'peaking') filter.Q.value = 0.9;
      filter.gain.value = gain;
      node.connect(filter);
      node = filter;
    }
  }
  node.connect(voiceAudioCtx.destination);
  voiceAudioSource = source;
  webAudioUnlocked = true;
  // Espera a fala terminar de verdade: reunião fala um por vez,
  // balão sincronizado com o áudio, ninguém por cima do outro.
  return new Promise((resolve) => {
    source.onended = () => resolve(true);
    try { source.start(); } catch { resolve(false); }
    setTimeout(() => resolve(true), Math.min(45000, 6000 + text.length * 130));
  });
}
let speakToken = 0;
async function speakAs(agentId, text, { force = false } = {}) {
  const clean = String(text || '').trim();
  if (!clean) return { spoke: false, source: 'none', muted: voicesMuted };
  const token = ++speakToken;
  const profile = agentVoiceProfile(agentId);
  lastSpoken = { agentId, text: clean, source: 'pending', profile };
  if (voicesMuted && !force) {
    lastSpoken.source = 'muted';
    return { spoke: false, source: 'muted', muted: true, profile };
  }
  stopAgentVoice();
  state.speakingAgentId = agentId;
  setLiveBalloon(agentId, clean, Math.min(30000, 3500 + clean.length * 95));
  updateSoundBar();
  try {
    if (await playNvidiaVoice(agentId, clean, profile)) {
      if (token === speakToken) { state.speakingAgentId = null; updateSoundBar(); }
      if (token !== speakToken) return { spoke: false, source: 'superseded', profile };
      lastSpoken.source = 'nvidia';
      return { spoke: true, source: 'nvidia', profile };
    }
  } catch { /* fallback do navegador abaixo */ }
  if (token !== speakToken) return { spoke: false, source: 'superseded', profile };
  const spoke = await speakWithBrowserVoice(agentId, clean, profile);
  if (token === speakToken) { state.speakingAgentId = null; updateSoundBar(); }
  if (!spoke) { webAudioUnlocked = false; speechUnlocked = false; }
  lastSpoken.source = spoke ? 'browser' : 'none';
  updateSoundBar();
  return { spoke, source: lastSpoken.source, profile };
}
function voiceSourceLabel(source, profile = null) {
  const who = profile ? ` ${profile.speaker} ${profile.detune > 0 ? '+' : ''}${profile.detune} cents, ritmo ${profile.rate}` : '';
  return {
    nvidia: `voz NVIDIA Magpie (${who.trim()})`,
    browser: `voz do navegador (perfil do agente,${who})`,
    muted: 'vozes silenciadas',
    none: 'sem síntese de voz neste navegador',
  }[source] || '';
}
function updateVoicesButton() {
  const btn = $('#btn-voices');
  if (!btn) return;
  btn.textContent = voicesMuted ? '🔇 Vozes' : '🔊 Vozes';
  btn.setAttribute('aria-pressed', String(!voicesMuted));
  btn.title = voicesMuted
    ? 'Vozes dos agentes silenciadas — toque para voltar a ouvir'
    : 'Vozes dos agentes ligadas — toque para silenciar';
}
function toggleVoicesMuted() {
  voicesMuted = !voicesMuted;
  writeLocal(LS.voicesMuted, voicesMuted);
  if (voicesMuted) stopAgentVoice();
  if (!voicesMuted) primeAudio();
  updateVoicesButton();
  updateSoundBar();
  toast(voicesMuted ? 'Vozes dos agentes silenciadas.' : 'Vozes dos agentes ligadas.');
}

/* Conversa da sala: entrar num departamento (Financeiro incluso) =
   agentes presentes conversam com voz própria, um por vez, ligado ao
   trabalho real/status — sem inventar cliente, valor ou resultado.
   Cooldown por sala pra não virar ruído; sem som liberado, a barra
   de som oferece o toque que o navegador exige. */
const roomTalkCooldown = new Map();
let lastRoomId = null;
let roomTalkBusy = false;
async function speakRoomConversation(room, { force = false } = {}) {
  if (!room || roomTalkBusy || state.speakingAgentId || meetingBusy) return false;
  if (isGuest()) return false;
  const present = state.agents.filter((a) =>
    roomAtTile(Math.floor(a.x / TILE), Math.floor(a.y / TILE))?.id === room.id);
  if (!present.length) return false;
  if (!force && Date.now() < (roomTalkCooldown.get(room.id) || 0)) return false;
  roomTalkCooldown.set(room.id, Date.now() + 180_000);
  roomTalkBusy = true;
  try {
    // Ella primeiro se estiver na sala; depois quem tem tarefa, até 3 vozes.
    const ordered = [...present].sort((a, b) =>
      (a.id === 'ella' ? -1 : b.id === 'ella' ? 1 : 0)
      || ((currentTask(b.id) ? 1 : 0) - (currentTask(a.id) ? 1 : 0)));
    for (const agent of ordered.slice(0, 3)) {
      if (currentRoom()?.id !== room.id && !force) break;
      const first = agent.name.split(' ')[0];
      const line = agent.id === 'ella'
        ? `Oi, Kaique. Estou aqui na ${room.name}. ${directAgentStatusLine(agent)}`
        : `Oi, Kaique, aqui é ${first}, do ${room.name}. ${directAgentStatusLine(agent)}`;
      const voice = await speakAs(agent.id, line);
      if (!voice.spoke) updateSoundBar(); // segue a rodada; barra oferece ativar som
    }
    return true;
  } finally {
    roomTalkBusy = false;
    updateSoundBar();
  }
}
function syncRoomConversation(dt) {
  void dt;
  const room = currentRoom();
  const id = room ? room.id : null;
  if (id === lastRoomId) return;
  lastRoomId = id;
  updateSoundBar();
  if (!room || state.activeMeetingId || isGuest()) return;
  if (!voicesMuted) {
    // Pequena espera pra ele entrar de verdade na sala.
    setTimeout(() => {
      if (currentRoom()?.id === room.id && !state.activeMeetingId) {
        speakRoomConversation(room);
      }
    }, 900);
  }
}
/* Rodada de abertura da reunião: Ella, Léo, Bia, Sara e Otto (frente
   geral) falam um por vez com voz própria e status real — a reunião
   não fica muda esperando o Kaique adivinhar que precisa escrever. */
let meetingOpeningBusy = false;
async function speakMeetingOpening(meeting) {
  if (!meeting || meetingOpeningBusy || roomTalkBusy) return false;
  meetingOpeningBusy = true;
  try {
    const front = meetingFront(meeting);
    const ids = ['ella', ...(FRONT_AGENTS[front.id] || FRONT_AGENTS.geral)];
    for (const id of [...new Set(ids)]) {
      if (state.activeMeetingId !== meeting.id) break;
      const agent = state.agents.find((a) => a.id === id);
      if (!agent) continue;
      const first = agent.name.split(' ')[0];
      const line = id === 'ella'
        ? `Reunião aberta, Kaique. Estou presidindo aqui na Sala de Reunião${meeting.agenda ? `. Pauta: ${meeting.agenda}` : ''}. Mesa, cada um fala sua parte.`
        : `Aqui é ${first}. ${directAgentStatusLine(agent)}`;
      appendMeetingMessage(meeting, agent.id, agent.name, line, 'abertura');
      saveMeetingsLocal();
      if (currentPanel && currentPanel.kind === 'meetings') openMeetingsPanel();
      const voice = await speakAs(agent.id, line);
      if (!voice.spoke) updateSoundBar(); // segue a rodada; barra oferece ativar som
    }
    saveMeetingsLocal();
    syncMeeting(meeting, { quiet: true });
    return true;
  } finally {
    meetingOpeningBusy = false;
    updateSoundBar();
  }
}
async function hearCurrentRoomOrMeeting() {
  primeAudio();
  if (voicesMuted) {
    voicesMuted = false;
    writeLocal(LS.voicesMuted, false);
    updateVoicesButton();
  }
  const meeting = state.meetings.find((m) => m.id === state.activeMeetingId);
  if (meeting) {
    const ok = await speakMeetingOpening(meeting);
    if (!ok) toast('Toque de novo em “Ouvir reunião” — o Safari libera o som no toque.', 'warn');
    return;
  }
  const room = currentRoom();
  if (room) {
    roomTalkCooldown.delete(room.id);
    const ok = await speakRoomConversation(room, { force: true });
    if (!ok) toast('Entre numa sala com a equipe e toque em “Ouvir a equipe”.', 'warn');
  } else {
    toast('Som ativado. Entre numa sala ou comece a reunião que a equipe fala.', 'warn');
  }
  updateSoundBar();
}

async function createDelegatedTask({ title, description, agent, front, original, priority = 'media', startNow = false }) {
  const res = await api('/api/tasks', {
    method: 'POST',
    body: JSON.stringify({
      title,
      description: `${description}\n${frontContext(front, original)}`,
      priority,
      agentId: agent.id,
      agentName: agent.name,
      department: agent.department,
    }),
  });
  if (res.status !== 201) return res;
  if (startNow) {
    await api('/api/tasks', {
      method: 'PATCH',
      body: JSON.stringify({ id: res.data.task.id, status: 'em_andamento' }),
    });
  }
  await refreshTasks();
  return res;
}

/* Chamar agente: "Diego, vem até minha sala" — ele anda até perto do
   Kaique (na Sala do Big Boss ou onde o Kaique estiver), fica lá e
   responde por áudio com a voz própria. Sem tarefa inventada. */
const summonedUntil = new Map();
function summonSpot(agent) {
  const spots = [[2.2,0.4],[-2.2,0.4],[0,2.2],[2.2,2.2],[-2.2,2.2],[0,-1.6],[3.4,0.4],[-3.4,0.4]];
  for (const [dx,dy] of spots) {
    const x = kaique.x + dx*TILE, y = kaique.y + dy*TILE;
    if (!canStandAt(x,y)) continue;
    const path = findPath(agent.x, agent.y, x, y);
    if (path.length || Math.hypot(agent.x-x,agent.y-y) < TILE) return path;
  }
  return findPath(agent.x, agent.y, kaique.x, kaique.y);
}
function podkaAccessDenied(agentId) {
  return agentId !== 'ella' && agentId !== 'miguel';
}
function summonAgent(agent, replyOverride) {
  resting.delete(agent.id);
  agent.restPose = null;
  if (podkaAccessDenied(agent.id) && privateRoomAt(kaique.x, kaique.y)?.id === 'estudio-podka') {
    // Kaique está no estúdio: o agente espera na porta, não entra.
    const st = studioRoom();
    const door = doorTiles(st)[0];
    agent.path = findPath(agent.x, agent.y, door.x * TILE + 16, (door.y - 2) * TILE);
    setLiveBalloon(agent.id, '🎙️ Estúdio Podka é só Ella e Miguel — espero aqui na porta', 9000);
    toast(`${agent.name.split(' ')[0]} ficou na porta: no Estúdio Podka só Ella e Miguel (e você).`);
    return { agentId: agent.id, reply: 'Estou na porta do estúdio, Kaique — aí dentro é só você, Ella e Miguel.' };
  }
  agent.path = summonSpot(agent);
  agent.seatDir = 'left';
  summonedUntil.set(agent.id, Date.now() + 120_000);
  introFrame = false; cameraManual = false;
  return { agentId: agent.id, reply: replyOverride || 'Já tô indo até você, Kaique!' };
}
function freeAgent() {
  const free = state.agents.filter((a) => !currentTask(a.id));
  const pool = free.length ? free : state.agents;
  return pool.slice().sort((a,b)=>Math.hypot(a.x-kaique.x,a.y-kaique.y)-Math.hypot(b.x-kaique.x,b.y-kaique.y))[0];
}
function callFreeAgent() {
  if (isGuest()) return null;
  const agent = freeAgent();
  if (!agent) return null;
  summonAgent(agent);
  openDirectChatPanel(agent.id);
  watchAgentArrival(agent.id);
  toast(`${agent.name.split(' ')[0]} está livre e vem até você.`);
  return agent;
}
function summonMiguel(replyOverride) {
  const spotX = kaique.x + 2.2 * TILE;
  const spotY = kaique.y + 0.4 * TILE;
  miguel.path = findPath(miguel.x, miguel.y, spotX, spotY);
  miguel.balloon = 'Tô indo, Kaique!';
  miguel.balloonUntil = Date.now() + 6000;
  return { agentId: 'miguel', reply: replyOverride || 'Tô indo pra sua sala, Kaique!' };
}
const SUMMON_RE = /\b(vem|venha|chega|aparece|anda)\b[^.]*\b(ate|pra|para|aqui|ca|minha sala|mim)\b|vem aqui|chega aqui/;
const FREE_SUMMON_RE = /(quem|alguem|algum agente|agente livre|quem estiver|quem ta|quem esta)[^.]*\b(disponivel|livre|vem|venha)\b|chama(r)? (um )?agente livre|vem alguem|venha alguem/;

/* ===== Chat direto 1:1 com um único agente =====
   Kaique chama pelo nome ou pelo botão "Chamar até mim": o agente
   caminha até perto do avatar do Kaique e a conversa 1:1 abre.
   Texto e voz própria; resposta no papel do agente, com status e
   tarefas reais; delegação na conversa vira tarefa real na fila.
   Sem inventar resultado: sem cérebro NVIDIA, fallback local honesto. */
function directChatHistory(agentId) {
  const all = readLocal(LS.directChats, {});
  return Array.isArray(all[agentId]) ? all[agentId] : [];
}
function appendDirectChat(agentId, from, text) {
  const all = readLocal(LS.directChats, {});
  const list = Array.isArray(all[agentId]) ? all[agentId] : [];
  list.push({ from, text: String(text || '').slice(0, 1000), at: new Date().toISOString() });
  all[agentId] = list.slice(-80);
  writeLocal(LS.directChats, all);
  return all[agentId];
}
function directAgentStatusLine(agent) {
  const task = currentTask(agent.id);
  if (!task) return `Agora estou sem tarefa aberta. Sou de ${agent.department}: ${agent.role}`;
  const step = taskCurrentStep(task);
  return `Minha tarefa atual é “${task.title}” (${TASK_STATUS[task.status] || task.status}).`
    + (step ? ` Etapa registrada: ${step}` : ' Ainda sem etapa registrada pela fila.');
}
const arrivalWatchers = new Map();
function watchAgentArrival(agentId) {
  if (arrivalWatchers.has(agentId)) return;
  const started = Date.now();
  const timer = setInterval(async () => {
    const agent = state.agents.find((a) => a.id === agentId);
    const arrived = agent && !agent.path.length
      && Math.hypot(agent.x - kaique.x, agent.y - kaique.y) < 3.2 * TILE;
    if (!arrived && agent && !agent.path.length) agent.path = summonSpot(agent);
    if (!arrived && Date.now() - started < 120_000) return;
    clearInterval(timer);
    arrivalWatchers.delete(agentId);
    if (!agent || !arrived) return;
    agent.dir = 'left';
    const greeting = `Cheguei, Kaique! Aqui é ${agent.name.split(' ')[0]}. ${directAgentStatusLine(agent)} O que você precisa?`;
    appendDirectChat(agentId, 'agent', greeting);
    if (currentPanel && currentPanel.kind === 'direct-chat' && currentPanel.agentId === agentId) {
      openDirectChatPanel(agentId);
    }
    await speakAs(agentId, greeting);
  }, 700);
  arrivalWatchers.set(agentId, timer);
}
function callAgentToMe(agentId) {
  const agent = state.agents.find((a) => a.id === agentId);
  if (!agent || isGuest()) return;
  summonAgent(agent);
  openDirectChatPanel(agentId);
  watchAgentArrival(agentId);
  toast(`${agent.name.split(' ')[0]} está vindo até você.`);
}
const DIRECT_DELEGATION_RE = /^(por favor[, ]*)?(faz|faça|prepara|prepare|confere|confira|cria|crie|manda|mande|deleg|preciso que|pode (fazer|preparar|conferir|criar|mandar)|quero que|resolve|resolva|organiza|organize|verifica|verifique|atualiza|atualize|escreve|escreva|monta|monte|agenda|agende|lembra|lembre)\b/i;
async function sendDirectMessage(agent, text, { forceTask = false } = {}) {
  const clean = String(text || '').trim();
  if (!clean) return '';
  appendDirectChat(agent.id, 'kaique', clean);
  openDirectChatPanel(agent.id, { thinking: true });
  const history = directChatHistory(agent.id).slice(-8)
    .map((m) => `${m.from === 'kaique' ? 'Kaique' : agent.name}: ${m.text}`).join('\n');
  const tasks = agentTasks(agent.id).filter((t) => t.status !== 'concluida')
    .map((t) => `- ${t.title} (${TASK_STATUS[t.status] || t.status})${taskCurrentStep(t) ? `; etapa: ${taskCurrentStep(t)}` : ''}`)
    .join('\n') || '- nenhuma tarefa aberta';
  const brain = await askAgentBrain(
    `Conversa direta 1:1 com ${agent.name}. Kaique disse: ${clean}`,
    `Conversa 1:1 em andamento com ${agent.name} (${agent.department}; ${agent.role}). `
    + `Responda como ${agent.name.split(' ')[0]}, só com o status real abaixo, sem inventar resultado. `
    + `Se Kaique delegar algo, intent=task e agentId=${agent.id}.\nTarefas reais abertas:\n${tasks}\nHistórico recente:\n${history}`,
  );
  let reply = '';
  const wantsTask = forceTask || (brain && !brain.fallback && brain.intent === 'task')
    || (!brain || brain.fallback) && DIRECT_DELEGATION_RE.test(clean);
  if (wantsTask) {
    const front = detectFront(clean, agent);
    const title = ((brain && brain.taskTitle) || clean)
      .replace(/^(por favor|pfv)[,\s]+/i, '').slice(0, 180);
    const res = await createDelegatedTask({
      title: title.charAt(0).toUpperCase() + title.slice(1),
      description: `Tarefa delegada na conversa direta 1:1 com ${agent.name} no Ella Office, frente ${front.label}.`,
      agent, front, original: clean,
    });
    reply = res.status === 201
      ? `Pode deixar, Kaique. Registrei como tarefa real pra mim: “${title}”. Já vou pra minha mesa fazer e registro cada etapa no Ao vivo.`
      : `Não consegui registrar a tarefa agora: ${res.data.message || 'o armazenamento não respondeu.'} Não vou fingir que foi feita.`;
    if (res.status === 201) sendAgentToWork(agent, currentTask(agent.id));
  } else if (brain && !brain.fallback && brain.reply) {
    reply = brain.reply;
    if (brain.intent === 'summon') { summonAgent(agent); watchAgentArrival(agent.id); }
  } else if (/status|fazendo|tarefa|andamento|como (tá|ta|está)/i.test(clean)) {
    reply = `Aqui é ${agent.name.split(' ')[0]}. ${directAgentStatusLine(agent)}`;
  } else if (/^(oi|olá|ola|bom dia|boa tarde|boa noite)\b/i.test(clean)) {
    reply = `Oi, Kaique! Aqui é ${agent.name.split(' ')[0]}. ${directAgentStatusLine(agent)} Pode me delegar algo por aqui que vira tarefa de verdade.`;
  } else {
    reply = `Entendi, Kaique. Aqui é ${agent.name.split(' ')[0]}. ${directAgentStatusLine(agent)} Se quiser que eu faça isso, me pede direto (ex.: “prepara…”) ou aperta “Delegar como tarefa” que eu registro na fila e faço de verdade.`;
  }
  appendDirectChat(agent.id, 'agent', reply);
  openDirectChatPanel(agent.id);
  await speakAs(agent.id, reply);
  return reply;
}
function openDirectChatPanel(agentId, { thinking = false } = {}) {
  const agent = state.agents.find((a) => a.id === agentId);
  if (!agent) return;
  if (isGuest()) {
    openPanel('Conversa direta', '<p class="muted">A conversa direta com os agentes é só do Kaique. Use o Chat para falar com as pessoas presentes.</p>');
    return;
  }
  currentPanel = { kind: 'direct-chat', agentId };
  const messages = directChatHistory(agentId);
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  openPanel(`💬 ${agent.name}`, `
    <p class="muted">${esc(agent.department)} · ${esc(agent.role)}</p>
    <p><strong>Status real:</strong> ${esc(directAgentStatusLine(agent))}</p>
    <div class="row-actions" style="margin-top:0">
      <button class="btn btn-small" id="direct-call" type="button">📣 Chamar até mim</button>
      <button class="btn btn-small" id="direct-live" type="button">🔴 Ver Ao vivo</button>
      <button class="btn btn-small" id="direct-agent" type="button">Abrir painel do agente</button>
    </div>
    <div class="chat-list" id="direct-chat-list">
      ${messages.length ? messages.map((m) => `
        <div class="chat-msg ${m.from === 'kaique' ? 'mine' : ''}">
          <small>${m.from === 'kaique' ? 'Kaique' : esc(agent.name)} · ${esc(formatLiveTime(m.at))}</small>
          ${esc(m.text)}
        </div>`).join('')
        : `<div class="chat-msg"><small>${esc(agent.name)}</small>Oi, Kaique! Pode falar comigo por aqui, por texto ou voz. Se delegar algo, vira tarefa real na minha fila.</div>`}
      ${thinking ? `<div class="chat-msg"><small>${esc(agent.name)}</small>💬 Pensando…</div>` : ''}
    </div>
    <form id="direct-chat-form">
      <label for="direct-chat-text">Mensagem para ${esc(agent.name.split(' ')[0])}</label>
      <input id="direct-chat-text" type="text" maxlength="500" placeholder="Ex.: como está sua tarefa? / prepara o relatório de hoje">
      <div class="row-actions">
        <button class="btn btn-primary btn-small" type="submit">Enviar</button>
        ${Recognition ? '<button class="btn btn-small" id="direct-mic" type="button">🎤 Falar</button>' : ''}
        <button class="btn btn-small" id="direct-delegate" type="button">Delegar como tarefa</button>
        <button class="btn btn-small" id="direct-hear" type="button">🔊 Ouvir última resposta</button>
      </div>
      <p class="muted">Responde com a voz própria ${agentVoiceProfile(agentId).gender}. Delegação aqui vira tarefa real; resultado só aparece quando a fila registrar.</p>
    </form>
  `);
  const list = $('#direct-chat-list');
  if (list) list.scrollTop = list.scrollHeight;
  $('#direct-call').addEventListener('click', () => callAgentToMe(agentId));
  $('#direct-live').addEventListener('click', () => openLivePanel(agentId));
  $('#direct-agent').addEventListener('click', () => openAgentPanel(agentId));
  $('#direct-chat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = $('#direct-chat-text').value.trim();
    if (text) await sendDirectMessage(agent, text);
  });
  $('#direct-delegate').addEventListener('click', async () => {
    const text = $('#direct-chat-text').value.trim();
    if (!text) { toast('Escreve o que quer delegar primeiro.', 'warn'); return; }
    await sendDirectMessage(agent, text, { forceTask: true });
  });
  $('#direct-hear').addEventListener('click', () => {
    const last = [...directChatHistory(agentId)].reverse().find((m) => m.from === 'agent');
    if (last) speakAs(agentId, last.text, { force: true });
    else hearAgentLive(agentId);
  });
  const mic = $('#direct-mic');
  if (mic) mic.addEventListener('click', () => {
    const recognition = new Recognition();
    recognition.lang = 'pt-BR';
    recognition.interimResults = false;
    mic.disabled = true;
    mic.textContent = '🎤 Ouvindo…';
    recognition.onresult = async (event) => {
      const text = event.results[0][0].transcript.trim();
      if (text) await sendDirectMessage(agent, text);
    };
    recognition.onerror = () => {
      mic.disabled = false;
      mic.textContent = '🎤 Falar';
      toast('Não consegui ouvir agora. Escreve aqui que funciona do mesmo jeito.', 'warn');
    };
    recognition.onend = () => { mic.disabled = false; mic.textContent = '🎤 Falar'; };
    recognition.start();
  });
  const input = $('#direct-chat-text');
  if (input && !thinking) input.focus();
}

/* Cérebro NVIDIA (servidor): interpreta o comando e responde como o
   agente. Sem chave configurada ou com falha, retorna fallback e o
   parser local honesto assume. */
async function askAgentBrain(text, extraContext = '') {
  try {
    const agents = state.agents.map((a) => ({
      id: a.id, name: a.name, role: a.role || a.specialty || '',
      status: agentStatusLabel(a),
    }));
    const recording = podkaRecordingTask();
    const context = [
      recording
        ? `Ella e Miguel estão gravando o Podka agora: ${recording.title}`
        : 'Nenhuma gravação do Podka em andamento.',
      extraContext,
    ].filter(Boolean).join('\n');
    const res = await fetch('/api/agent-brain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: text, agents, context }),
    });
    if (!res.ok) return { fallback: true };
    const data = await res.json();
    if (!data.configured || data.source !== 'nvidia') return { fallback: true };
    return data;
  } catch {
    return { fallback: true };
  }
}

async function runVoiceCommand(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return 'Não ouvi o comando. Tenta de novo ou escreve aqui.';
  const lower = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  // Comandos de chamar são determinísticos e vêm antes do cérebro:
  // "quem está disponível, venha até mim" e "<Nome>, venha até mim".
  if (FREE_SUMMON_RE.test(lower) && SUMMON_RE.test(lower) || /agente livre/.test(lower)) {
    const agent = callFreeAgent();
    if (agent) return { agentId: agent.id, reply: `Aqui é ${agent.name.split(' ')[0]}, estou livre e já vou até você, Kaique.` };
  }
  if (SUMMON_RE.test(lower)) {
    const normName = (v) => v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const named = state.agents.find((a) => new RegExp(`\\b${normName(a.name.split(' ')[0])}\\b`).test(lower));
    if (/\bmiguel\b/.test(lower)) return summonMiguel();
    if (named) {
      const summoned = summonAgent(named);
      openDirectChatPanel(named.id);
      watchAgentArrival(named.id);
      return summoned;
    }
    if (/\b(ate mim|aqui|ca|minha sala)\b/.test(lower)) {
      const agent = callFreeAgent();
      if (agent) return { agentId: agent.id, reply: `Aqui é ${agent.name.split(' ')[0]}, já vou até você, Kaique.` };
    }
  }
  const brain = await askAgentBrain(text);
  if (brain && !brain.fallback) {
    const brainAgent = state.agents.find((a) => a.id === brain.agentId);
    if (brain.intent === 'summon') {
      if (brain.agentId === 'miguel') return summonMiguel(brain.reply);
      if (brainAgent) {
        const summoned = summonAgent(brainAgent, brain.reply);
        openDirectChatPanel(brainAgent.id);
        watchAgentArrival(brainAgent.id);
        return summoned;
      }
    }
    if (brain.intent === 'task' && brainAgent && brain.taskTitle) {
      const front = detectFront(brain.taskTitle, brainAgent);
      const res = await createDelegatedTask({
        title: brain.taskTitle,
        description: `Tarefa delegada por comando de voz no escritório, frente ${front.label}.`,
        agent: brainAgent, front, original: text,
      });
      return { agentId: brainAgent.id, reply: res.status === 201
        ? (brain.reply || `Pode deixar, Kaique! Já vou fazer: ${brain.taskTitle}.`)
        : (res.data.message || 'Não consegui registrar a tarefa agora.') };
    }
    if (brain.intent === 'chat' && brain.reply) {
      return { agentId: brain.agentId === 'miguel' ? 'miguel' : (brainAgent?.id || 'ella'), reply: brain.reply };
    }
    // intent podcast cai no fluxo local abaixo (cria episódio e grava).
  }

  // "Diego, vem até minha sala" — chama o agente sem criar tarefa.
  if (SUMMON_RE.test(lower)) {
    if (/^miguel\b/.test(lower)) return summonMiguel();
    const normName = (v) => v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const target = state.agents.find((a) => new RegExp(`^${normName(a.name.split(' ')[0])}\\b`).test(lower))
      || state.agents.find((a) => a.id === 'ella');
    if (target) {
      const summoned = summonAgent(target);
      openDirectChatPanel(target.id);
      watchAgentArrival(target.id);
      return summoned;
    }
  }
  // “Ella, gravar podcast [sobre X]” — cria episódio e já entra gravando.
  if (/gravar|grava/.test(lower) && /podka|podcast/.test(lower)) {
    const themeMatch = text.match(/sobre\s+(.+)$/i);
    const theme = themeMatch ? themeMatch[1].trim() : '';
    const ella = state.agents.find((a) => a.id === 'ella');
    const res = await createDelegatedTask({
      title: `Podka: ${theme || 'episódio novo — tema livre da Ella'}`,
      description: `${PODKA_MARKER} Gravar episódio do Podka Podcast no Estúdio Podka, com Ella Ribeiro e Miguel Costa. Tema: ${theme || 'livre — autonomia criativa total da Ella (o podcast é dela)'}.`,
      agent: ella, front: FRONTS[0], original: text, startNow: true,
    });
    if (res.status === 201) {
      return { agentId: 'ella', reply: `Pode deixar, Kaique. Pegando o Miguel e indo pro Estúdio Podka${theme ? ` gravar sobre ${theme}` : ''}. NO AR aceso.` };
    }
    return { agentId: 'ella', reply: res.data.message || 'Não consegui criar o episódio agora.' };
  }
  // “<Nome>, <tarefa>” ou “delegar para <Nome>: <tarefa>”.
  const norm = (v) => v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  let agent = null;
  let taskText = text;
  const miguelNamed = /^miguel\b/.test(lower);
  if (miguelNamed) {
    taskText = text.replace(/^miguel(\s+costa)?[,\s:]+/i, '');
    const ella = state.agents.find((a) => a.id === 'ella');
    const res = await createDelegatedTask({
      title: taskText.slice(0, 180) || 'Tarefa do Miguel no Podka',
      description: 'Pedido direto ao Miguel Costa no Estúdio Podka, executado com a Ella.',
      agent: ella, front: FRONTS[0], original: text,
    });
    return { agentId: 'miguel', reply: res.status === 201
      ? `Fechado, Kaique. Eu e a Ella já estamos nisso aqui no estúdio.`
      : (res.data.message || 'Não consegui registrar agora.') };
  }
  for (const candidate of state.agents) {
    const first = norm(candidate.name.split(' ')[0]);
    const patterns = [
      new RegExp(`^${first}(\\s+${norm(candidate.name.split(' ')[1] || '')})?[,\\s:]+`, 'i'),
      new RegExp(`delegar? (para|pra) ${first}[,\\s:]+`, 'i'),
    ];
    for (const re of patterns) {
      if (re.test(lower)) {
        agent = candidate;
        taskText = text.replace(new RegExp(`^[^,\\n:]{0,40}[,\\n:]\\s*`), '').trim() || text;
        break;
      }
    }
    if (agent) break;
  }
  if (!agent) agent = state.agents.find((a) => a.id === 'ella');
  const front = detectFront(text, agent);
  const title = taskText.replace(/^(por favor|pfv)[,\s]+/i, '').slice(0, 180);
  const res = await createDelegatedTask({
    title: title.charAt(0).toUpperCase() + title.slice(1),
    description: `Tarefa delegada por comando de voz no escritório, frente ${front.label}.`,
    agent, front, original: text,
  });
  const firstName = agent.name.split(' ')[0];
  return {
    agentId: agent.id,
    reply: res.status === 201
      ? (agent.id === 'ella'
        ? `Pode deixar comigo, Kaique. Já registrei na frente ${front.label} e vou fazer.`
        : `Aqui é ${firstName}. Recebi, já vou fazer na minha mesa. Frente ${front.label} registrada.`)
      : (res.data.message || 'Não consegui registrar a tarefa agora.'),
  };
}

function openVoiceCommandPanel(autoListen = false) {
  currentPanel = { kind: 'voice-command' };
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  openPanel('Falar com o escritório', `
    <p class="muted">Fale um comando e o agente certo responde por voz e já vai fazer. Exemplos: <strong>“Diego, vem até minha sala”</strong>, <strong>“Ella, gravar podcast”</strong>, <strong>“Léo, preparar o post de amanhã”</strong>, <strong>“Bia, conferir as mensagens de venda”</strong>.</p>
    ${Recognition
      ? '<button class="btn btn-primary btn-block" id="voice-listen" type="button">🎤 Falar agora</button><p class="muted" id="voice-status">O microfone só liga quando você apertar, com a permissão do navegador.</p>'
      : '<div class="notice warn"><strong>Este navegador não suporta reconhecimento de fala.</strong> Sem problema: escreva o comando aqui embaixo que funciona do mesmo jeito, e a resposta continua por voz se o navegador tiver síntese.</div>'}
    <button class="btn btn-block" id="voice-call-free" type="button">🙋 Chamar agente livre</button>
    <form id="voice-command-form">
      <label for="voice-command-text">Comando</label>
      <input id="voice-command-text" type="text" maxlength="300" placeholder="Ella, gravar podcast">
      <button type="submit" class="btn btn-block">Enviar comando</button>
    </form>
    <div id="voice-reply"></div>
  `);
  const run = async (text) => {
    const box = $('#voice-reply');
    box.innerHTML = '<p class="muted">Delegando…</p>';
    const { agentId, reply } = await runVoiceCommand(text);
    const voice = await speakAs(agentId, reply);
    box.innerHTML = `<div class="notice info"><strong>Resposta:</strong> ${esc(reply)}
      <div class="row-actions" style="margin-top:8px">
        <button class="btn btn-small" id="voice-replay" type="button">🔁 Ouvir de novo</button>
        <button class="btn btn-small" id="voice-mute-toggle" type="button">${voicesMuted ? '🔊 Ligar vozes' : '🔇 Silenciar vozes'}</button>
        <span class="muted">${esc(voiceSourceLabel(voice.source, voice.profile))}</span>
      </div></div>`;
    $('#voice-replay').addEventListener('click', () => speakAs(agentId, reply, { force: true }));
    $('#voice-mute-toggle').addEventListener('click', (e) => {
      toggleVoicesMuted();
      e.target.textContent = voicesMuted ? '🔊 Ligar vozes' : '🔇 Silenciar vozes';
    });
  };
  $('#voice-call-free').addEventListener('click', () => { const a = callFreeAgent(); if (a) speakAs(a.id, `Aqui é ${a.name.split(' ')[0]}, estou livre e já vou até você, Kaique.`); });
  $('#voice-command-form').addEventListener('submit', (e) => {
    e.preventDefault();
    run($('#voice-command-text').value);
  });
  const listenBtn = $('#voice-listen');
  const startListening = () => {
    const recognition = new Recognition();
    recognition.lang = 'pt-BR';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    $('#voice-status').textContent = 'Ouvindo… pode falar.';
    listenBtn.disabled = true;
    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      $('#voice-command-text').value = transcript;
      $('#voice-status').textContent = `Ouvi: “${transcript}”`;
      run(transcript);
    };
    recognition.onerror = (event) => {
      $('#voice-status').textContent = event.error === 'not-allowed'
        ? 'Microfone não autorizado. Libere a permissão no navegador ou escreva o comando.'
        : 'Não consegui ouvir. Tenta de novo ou escreve o comando.';
    };
    recognition.onend = () => { listenBtn.disabled = false; };
    recognition.start();
  };
  if (listenBtn) listenBtn.addEventListener('click', startListening);
  // Microfone grande: um toque abre e já começa a ouvir (a permissão
  // continua sendo do navegador; nada grava sem o toque do Kaique).
  if (autoListen && Recognition) startListening();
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


/* ===== Reunião ao vivo: Kaique fala, mesa responde com ideias =====
   Ella preside, agentes relevantes da frente andam até a mesa e
   respondem um por vez no chat da reunião e por voz própria, via
   cérebro NVIDIA do servidor. Sem NVIDIA, fallback local honesto com
   ideias da função/frente e status real — sem inventar resultado.
   Decisão combinada vira tarefa REAL delegada na hora. */
const FRONT_AGENTS = {
  podcast: ['ella', 'gabi', 'nina', 'enzo'],
  instagram: ['leo', 'gabi', 'enzo', 'caio'],
  vagas: ['rafa', 'lina', 'camila'],
  whatsapp: ['bia', 'rafa', 'camila', 'paula'],
  propostas: ['rafa', 'enzo', 'bia'],
  apps: ['sara', 'ivo', 'pedro', 'larissa'],
  financeiro: ['otto', 'lina', 'andre', 'renata'],
  linkedin: ['nina', 'gabi', 'caio'],
  geral: ['leo', 'bia', 'sara', 'otto'],
};
let meetingBusy = false;
const meetingQueue = []; // Kaique pode falar no meio da rodada; entra na próxima

function allAgentIds() {
  // Convocação geral: TODOS os agentes na mesma sala de reunião,
  // Ella presidindo na cabeceira.
  const ids = state.agents.map((a) => a.id);
  if (!ids.includes('miguel')) ids.push('miguel'); // Miguel Costa também é convocado
  return ['ella', ...ids.filter((id) => id !== 'ella')];
}
function relevantMeetingParticipants(text) {
  return allAgentIds();
}
function meetingFront(meeting) {
  return detectFront(`${meeting.title} ${meeting.agenda || ''}`, null);
}
function appendMeetingMessage(meeting, agentId, name, text, source = '') {
  meeting.messages = [...(meeting.messages || []), {
    agentId, name, text, at: new Date().toISOString(), source,
  }].slice(-200);
}
function seatMeetingParticipants(meeting) {
  const seats = meetingSeats();
  const ordered = ['ella', ...(meeting.participants || []).filter((id) => id !== 'ella')];
  ordered.forEach((agentId, i) => {
    const agent = agentId === 'miguel' ? miguel : state.agents.find((a) => a.id === agentId);
    const seat = seats[i];
    if (!agent || !seat) return;
    resting.delete(agentId);
    if (Math.hypot(agent.x - seat.x, agent.y - seat.y) > 24) {
      agent.path = findPath(agent.x, agent.y, seat.x, seat.y);
    }
    agent.seatDir = i === 0 ? 'right' : 'down';
  });
}
function localMeetingRound(meeting, text) {
  const front = meetingFront(meeting);
  const participants = (meeting.participants || [])
    .map((id) => state.agents.find((a) => a.id === id)).filter(Boolean);
  const frontIds = FRONT_AGENTS[front.id] || FRONT_AGENTS.geral;
  const others = frontIds.map((id) => participants.find((a) => a.id === id)).filter(Boolean).slice(0, 3);
  const norm = (v) => v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const lower = norm(text);
  const named = others.find((a) => lower.includes(norm(a.name.split(' ')[0])));
  const speakers = named ? [named, ...others.filter((a) => a.id !== named.id).slice(0, 2)] : others;
  const ideas = {
    instagram: 'Eu começaria pelo gancho dos primeiros 2 segundos e deixaria o conteúdo pronto pra você só dizer “liberado” antes de programar.',
    vagas: 'Eu filtraria só vaga de empresa direta com salário, turno e local claros, e te mostraria as respostas padrão antes de enviar.',
    whatsapp: 'Eu deixaria a resposta pronta só para cliente de venda com preço confirmado, e produção só depois do Pix confirmado.',
    propostas: 'Eu montaria a proposta com valor já combinado e te mostraria destinatário e texto completo antes de qualquer envio.',
    apps: 'Eu auditaria primeiro, corrigiria sem quebrar o que funciona e conferiria como visitante e logado antes de dizer que está no ar.',
    financeiro: 'Eu organizaria os números só de fonte real e separaria o que precisa do seu ok antes de qualquer gasto ou compromisso.',
    linkedin: 'Eu transformaria um projeto real do GitHub em post, sem inventar resultado, e te mandaria o link depois de publicar.',
    podcast: 'Eu abriria o episódio com uma pergunta que provoca o Miguel e fecharia com uma sugestão prática pra quem ouve.',
    geral: 'Eu quebraria isso em passos pequenos, faria o primeiro agora e registraria o resultado na tarefa.',
  };
  const replies = [{
    agentId: 'ella',
    text: `Entendi, Kaique. Frente ${front.label}. Vou ouvir a mesa e já deixo o que ficar combinado como tarefa de verdade.`,
  }];
  for (const agent of speakers) {
    const task = currentTask(agent.id);
    replies.push({
      agentId: agent.id,
      text: `${ideas[front.id] || ideas.geral} Na minha função (${agent.role}) ${task ? `estou com “${task.title}” agora, então encaixo sem atropelar.` : 'estou livre pra pegar isso.'}`,
    });
  }
  const wantsExecution = /vai fazer|fazer|faz|cria|criar|prepara|preparar|resolve|resolver|cuida|cuidar|monta|montar|delega|precisa|quero que/.test(lower)
    && !/ideia|opiniao|o que acham|o que voces acham|sugest/.test(lower);
  const owner = named || speakers[0] || participants[0];
  const decisions = wantsExecution && owner ? [{
    text: `Executar o pedido do Kaique na reunião: ${text}`,
    agentId: owner.id,
    taskTitle: text.replace(/^(ella|kaique)[,\s:]+/i, '').slice(0, 140),
  }] : [];
  return { replies, decisions, source: 'local-fallback' };
}
async function askMeetingBrain(meeting, text) {
  const front = meetingFront(meeting);
  const speakerIds = ['ella', ...(FRONT_AGENTS[front.id] || FRONT_AGENTS.geral)];
  const agents = speakerIds
    .map((id) => state.agents.find((a) => a.id === id)).filter(Boolean)
    .map((a) => ({
      id: a.id, name: a.name, department: a.department,
      role: a.role || '', status: agentStatusLabel(a),
    }));
  try {
    const res = await fetch('/api/agent-brain', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'meeting', message: text, title: meeting.title, agenda: meeting.agenda || '',
        frontLabel: front.label, frontRules: front.rules, agents,
        history: (meeting.messages || []).slice(-16),
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.source !== 'nvidia' || !Array.isArray(data.replies) || !data.replies.length) return null;
    return data;
  } catch { return null; }
}
async function createMeetingDecisionTasks(meeting, decisions) {
  const front = meetingFront(meeting);
  const created = [];
  for (const decision of decisions || []) {
    const agent = state.agents.find((a) => a.id === decision.agentId)
      || state.agents.find((a) => a.id === 'ella');
    if (!agent || !decision.taskTitle) continue;
    const res = await createDelegatedTask({
      title: decision.taskTitle,
      description: `Decisão combinada na reunião ao vivo "${meeting.title}"${meeting.agenda ? ` — pauta: ${meeting.agenda}` : ''}. Decisão: ${decision.text}`,
      agent, front, original: decision.text, priority: 'alta',
    });
    const record = {
      text: decision.text, agentId: agent.id, taskTitle: decision.taskTitle,
      taskId: res.status === 201 ? res.data.task.id : null,
    };
    meeting.decisions = [...(meeting.decisions || []), record];
    if (res.status === 201) created.push({ agent, task: res.data.task });
  }
  return created;
}
async function sendMeetingMessage(meeting, rawText) {
  const text = String(rawText || '').trim();
  if (!text) return;
  if (meetingBusy) {
    // Responder no meio: a fala entra no histórico já e a mesa
    // responde em seguida, sem perder o que o Kaique disse.
    appendMeetingMessage(meeting, 'kaique', 'Kaique', text);
    meetingQueue.push(text);
    saveMeetingsLocal();
    if (currentPanel.kind === 'meetings') openMeetingsPanel();
    return;
  }
  meetingBusy = true;
  // Pediu opinião de alguém fora da mesa pelo nome? Chama pra mesa.
  const normName = (v) => v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const lowerText = normName(text);
  for (const agent of state.agents) {
    if (agent.id === 'ella' || (meeting.participants || []).includes(agent.id)) continue;
    if (new RegExp(`\\b${normName(agent.name.split(' ')[0])}\\b`).test(lowerText)) {
      meeting.participants = [...(meeting.participants || []), agent.id];
      seatMeetingParticipants(meeting);
      toast(`${agent.name.split(' ')[0]} chamado pra mesa da reunião.`);
    }
  }
  if (!meetingQueue.includes(text) || meeting.messages[meeting.messages.length - 1]?.text !== text) {
    appendMeetingMessage(meeting, 'kaique', 'Kaique', text);
  }
  saveMeetingsLocal();
  openMeetingsPanel();
  try {
    const brain = await askMeetingBrain(meeting, text);
    const round = brain || localMeetingRound(meeting, text);
    const created = await createMeetingDecisionTasks(meeting, round.decisions);
    for (const reply of round.replies) {
      const agent = state.agents.find((a) => a.id === reply.agentId);
      if (!agent) continue;
      appendMeetingMessage(meeting, agent.id, agent.name, reply.text,
        brain ? 'nvidia' : 'local-fallback');
      setLiveBalloon(agent.id, reply.text);
      saveMeetingsLocal();
      if (currentPanel.kind === 'meetings') openMeetingsPanel();
      const voice = await speakAs(agent.id, reply.text);
      if (voice.spoke) {
        await new Promise((r) => setTimeout(r, Math.min(9000, 900 + reply.text.length * 55)));
      }
    }
    if (created.length) {
      const summary = created.map(({ agent, task }) =>
        `tarefa #${task.id} para ${agent.name.split(' ')[0]}: ${task.title}`).join('; ');
      appendMeetingMessage(meeting, 'ella', 'Ella Ribeiro',
        `Combinado e já delegado de verdade: ${summary}. Quem recebeu já vai fazer.`, 'sistema');
      setLiveBalloon('ella', 'Já deleguei. Vão fazer de verdade.');
      toast(`Decisão virou tarefa real: ${summary}`);
    }
    saveMeetingsLocal();
    await syncMeeting(meeting, { quiet: true });
  } finally {
    meetingBusy = false;
    if (currentPanel.kind === 'meetings') openMeetingsPanel();
    const next = meetingQueue.shift();
    if (next && state.activeMeetingId === meeting.id) sendMeetingMessage(meeting, next);
  }
}
function startLiveMeeting(text) {
  const pedido = String(text || '').trim();
  const front = detectFront(pedido, null);
  const meeting = {
    id: `reuniao-${Date.now()}`,
    title: pedido ? `Reunião ao vivo — ${front.label}` : 'Reunião ao vivo com a Ella',
    agenda: pedido,
    participants: relevantMeetingParticipants(pedido),
    decisions: [], messages: [],
    status: 'agendada', createdAt: new Date().toISOString(),
    startedAt: null, endedAt: null,
  };
  state.meetings.unshift(meeting);
  saveMeetingsLocal();
  syncMeeting(meeting, { quiet: true });
  startMeeting(meeting.id);
  const names = meeting.participants
    .map((id) => state.agents.find((a) => a.id === id)?.name.split(' ')[0])
    .filter(Boolean).join(', ');
  appendMeetingMessage(meeting, 'ella', 'Ella Ribeiro',
    `Reunião aberta, Kaique. Convoquei todos os ${meeting.participants.length} agentes pra mesma sala. ${pedido ? 'Já vou passar seu pedido pra todo mundo opinar.' : 'Me fala o pedido que a mesa dá ideias em tempo real.'}`,
    'sistema');
  saveMeetingsLocal();
  syncMeeting(meeting, { quiet: true });
  openMeetingsPanel();
  updateSoundBar();
  // Rodada de abertura com som (Ella + frente falam um por vez);
  // com pedido, a mesa responde ao pedido em seguida.
  (async () => {
    await speakMeetingOpening(meeting);
    if (pedido && state.activeMeetingId === meeting.id) sendMeetingMessage(meeting, pedido);
  })();
  return meeting;
}


/* ===== Gravação e transcrição de reunião com pessoas reais =====
   Grátis e no aparelho: MediaRecorder grava seu microfone + o áudio de
   quem está perto por proximidade (e a tela/câmera se estiverem ligadas);
   o arquivo baixa no seu aparelho, sem consumir cota de armazenamento.
   Transcrição pelo reconhecimento de fala do navegador (pt-BR) quando
   ele suporta — Chrome costuma suportar, outros podem não suportar, e a
   qualidade varia. Nada é gravado sem você apertar o botão. */
const meetingRecorder = {
  rec: null, chunks: [], meetingId: null, startedAt: 0, recognition: null,
  ownMic: null, audioCtx: null, downloadUrl: null, fileName: '', interim: '',
};

function recorderSupported() {
  return Boolean(window.MediaRecorder && navigator.mediaDevices
    && navigator.mediaDevices.getUserMedia);
}
function transcriptionSupported() {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

async function startMeetingRecording(meeting) {
  if (meetingRecorder.rec) return;
  if (!recorderSupported()) {
    toast('Este navegador não suporta gravação (MediaRecorder/microfone). Tente no Chrome do computador ou celular.', 'warn');
    return;
  }
  let localStream = voice.micOn ? voice.stream : null;
  try {
    if (!localStream) {
      localStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      meetingRecorder.ownMic = localStream;
    }
  } catch {
    toast('Microfone não liberado. Permita o microfone no navegador para gravar.', 'warn');
    return;
  }
  const tracks = [];
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    meetingRecorder.audioCtx = ctx;
    const dest = ctx.createMediaStreamDestination();
    ctx.createMediaStreamSource(localStream).connect(dest);
    for (const peer of [...voice.peers.values(), ...voice.livekitRemote.values()]) {
      const remote = peer.remoteStream || (peer.audioEl && peer.audioEl.srcObject);
      if (remote && remote.getAudioTracks().length) {
        try { ctx.createMediaStreamSource(remote).connect(dest); } catch { /* segue sem esse áudio */ }
      }
    }
    tracks.push(...dest.stream.getAudioTracks());
  } catch {
    tracks.push(...localStream.getAudioTracks());
  }
  const videoStream = voice.screenStream || voice.cameraStream;
  if (videoStream) tracks.push(...videoStream.getVideoTracks());
  const mime = ['video/webm;codecs=vp9,opus', 'video/webm', 'audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
    .find((m) => { try { return MediaRecorder.isTypeSupported(m); } catch { return false; } });
  let rec;
  try {
    rec = new MediaRecorder(new MediaStream(tracks), mime ? { mimeType: mime } : undefined);
  } catch {
    toast('Não consegui iniciar a gravação neste navegador.', 'warn');
    return;
  }
  meetingRecorder.rec = rec;
  meetingRecorder.chunks = [];
  meetingRecorder.meetingId = meeting.id;
  meetingRecorder.startedAt = Date.now();
  meetingRecorder.interim = '';
  rec.ondataavailable = (e) => { if (e.data && e.data.size) meetingRecorder.chunks.push(e.data); };
  rec.onstop = () => finishMeetingRecording(meeting);
  rec.start(1000);
  startMeetingTranscription(meeting);
  toast(transcriptionSupported()
    ? '🔴 Gravando e transcrevendo. Aperte parar para baixar o arquivo.'
    : '🔴 Gravando. Este navegador não transcreve fala — a transcrição fica indisponível aqui.');
  if (currentPanel && currentPanel.kind === 'meetings') openMeetingsPanel();
}

function startMeetingTranscription(meeting) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) return;
  const recognition = new Recognition();
  recognition.lang = 'pt-BR';
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      const text = result[0].transcript.trim();
      if (!text) continue;
      if (result.isFinal) {
        meeting.transcript = [...(meeting.transcript || []), {
          name: 'Kaique (transcrição)', text, at: new Date().toISOString(),
        }].slice(-300);
        saveMeetingsLocal();
        syncMeeting(meeting, { quiet: true });
      } else interim += text;
    }
    meetingRecorder.interim = interim;
    const el = $('#meeting-transcript-live');
    if (el) {
      el.innerHTML = `${(meeting.transcript || []).map((t) => `<div class="chat-msg"><small>${esc(t.name)}</small>${esc(t.text)}</div>`).join('')}
        ${interim ? `<div class="chat-msg"><small>ouvindo…</small>${esc(interim)}</div>` : ''}`;
      el.scrollTop = el.scrollHeight;
    }
  };
  recognition.onerror = () => { /* gravação continua; transcrição tenta religar no onend */ };
  recognition.onend = () => {
    if (meetingRecorder.rec && meetingRecorder.recognition === recognition) {
      try { recognition.start(); } catch { /* navegador encerrou de vez */ }
    }
  };
  meetingRecorder.recognition = recognition;
  try { recognition.start(); } catch { meetingRecorder.recognition = null; }
}

function stopMeetingRecording() {
  if (meetingRecorder.recognition) {
    const recognition = meetingRecorder.recognition;
    meetingRecorder.recognition = null;
    try { recognition.stop(); } catch { /* já parado */ }
  }
  if (meetingRecorder.rec && meetingRecorder.rec.state !== 'inactive') {
    meetingRecorder.rec.stop();
  }
}

function finishMeetingRecording(meeting) {
  const mimeType = (meetingRecorder.rec && meetingRecorder.rec.mimeType) || 'audio/webm';
  const blob = new Blob(meetingRecorder.chunks, { type: mimeType });
  const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  meetingRecorder.fileName = `reuniao-ella-office-${stamp}.${ext}`;
  if (meetingRecorder.downloadUrl) URL.revokeObjectURL(meetingRecorder.downloadUrl);
  meetingRecorder.downloadUrl = URL.createObjectURL(blob);
  meeting.recording = {
    fileName: meetingRecorder.fileName,
    mimeType,
    durationSec: Math.round((Date.now() - meetingRecorder.startedAt) / 1000),
    sizeBytes: blob.size,
    recordedAt: new Date().toISOString(),
    note: 'Arquivo baixado no aparelho de quem gravou; transcrição salva nesta reunião.',
  };
  meetingRecorder.rec = null;
  meetingRecorder.chunks = [];
  if (meetingRecorder.ownMic) {
    meetingRecorder.ownMic.getTracks().forEach((t) => t.stop());
    meetingRecorder.ownMic = null;
  }
  if (meetingRecorder.audioCtx) {
    meetingRecorder.audioCtx.close().catch(() => {});
    meetingRecorder.audioCtx = null;
  }
  saveMeetingsLocal();
  syncMeeting(meeting, { quiet: true });
  toast('Gravação pronta para baixar no painel da reunião.');
  if (currentPanel && currentPanel.kind === 'meetings') openMeetingsPanel();
}

function recorderHtml(meeting) {
  const recording = meetingRecorder.rec && meetingRecorder.meetingId === meeting.id;
  const transcript = meeting.transcript || [];
  return `
    <h3>Gravação e transcrição (pessoas reais)</h3>
    <p class="muted">Grava seu microfone e o áudio de quem estiver perto por proximidade${voice.screenStream || voice.cameraStream ? ', com a tela/câmera ligada' : ''}. O arquivo baixa no seu aparelho, sem custo. ${transcriptionSupported()
      ? 'A transcrição usa o reconhecimento de fala deste navegador (pt-BR); a qualidade varia e ela ouve principalmente a sua voz.'
      : 'Este navegador não suporta transcrição de fala — a gravação funciona, a transcrição não. No Chrome ela costuma funcionar.'}</p>
    <div class="row-actions" style="margin-top:0">
      ${recording
        ? '<button id="meeting-record-stop" class="btn btn-primary" type="button">⏹ Parar gravação</button>'
        : '<button id="meeting-record-start" class="btn" type="button">⏺ Gravar reunião</button>'}
      ${meetingRecorder.downloadUrl && meeting.recording
        ? `<a class="btn" href="${meetingRecorder.downloadUrl}" download="${esc(meetingRecorder.fileName)}">⬇ Baixar gravação (${esc(meeting.recording.fileName)})</a>` : ''}
    </div>
    ${meeting.recording ? `<p class="muted">Última gravação: ${esc(meeting.recording.fileName)} · ${Math.round(Number(meeting.recording.durationSec) || 0)}s · ${Math.round((Number(meeting.recording.sizeBytes) || 0) / 1024)} KB. O arquivo fica no aparelho de quem gravou.</p>` : ''}
    <div class="chat-list meeting-chat" id="meeting-transcript-live">
      ${transcript.length ? transcript.map((t, i) => `<div class="chat-msg"><small>${esc(t.name)}</small>${esc(t.text)}
        <div class="actions"><button class="btn btn-small" type="button" data-transcript-decision="${i}">Virar decisão</button></div></div>`).join('')
        : '<p class="muted">Sem transcrição ainda. Aperte Gravar reunião e fale.</p>'}
    </div>`;
}

function openMeetingsPanel() {
  currentPanel = { kind: 'meetings' };
  const active = state.meetings.find((m) => m.id === state.activeMeetingId);
  const history = state.meetings.filter((m) => m.id !== state.activeMeetingId);
  openPanel('Reuniões', `
    ${configPendingNotice()}
    ${active ? activeMeetingHtml(active) : `
      <h3>Reunião ao vivo com a Ella</h3>
      <p class="muted">Escreve ou fala o pedido. A Ella preside e convoca TODOS os agentes pra mesma sala de reunião; a mesa dá ideia em tempo real, por voz, cada um com a sua voz. O que ficar combinado vira tarefa de verdade.</p>
      <form id="live-meeting-form">
        <label for="live-meeting-text">Seu pedido</label>
        <textarea id="live-meeting-text" rows="3" maxlength="1200" placeholder="Ex.: vai fazer um post novo do Instagram e preparar as legendas da semana"></textarea>
        <div class="row-actions">
          <button type="submit" class="btn btn-primary">▶ Começar reunião ao vivo</button>
          <button type="button" class="btn" id="live-meeting-mic">🎤 Falar o pedido</button>
        </div>
        <p class="muted" id="live-meeting-status"></p>
      </form>
      <h3>Nova reunião na Diretoria</h3>
      <p class="muted">A Ella preside, na cabeceira da mesa, e TODOS os agentes são convocados pra mesma sala de reunião, sentados ao redor da mesa.</p>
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
        ${(m.messages || []).length ? `<p><strong>Conversa (${m.messages.length} falas):</strong></p><div class="chat-list meeting-chat">${m.messages.map((msg) => `<div class="chat-msg ${msg.agentId === 'kaique' ? 'mine' : ''}"><small>${esc(msg.name || msg.agentId)}</small>${esc(msg.text)}</div>`).join('')}</div>` : ''}
        ${(m.transcript || []).length ? `<p><strong>Transcrição (${m.transcript.length} falas):</strong></p><div class="chat-list meeting-chat">${m.transcript.map((t) => `<div class="chat-msg"><small>${esc(t.name)}</small>${esc(t.text)}</div>`).join('')}</div>` : ''}
        ${m.recording ? `<p class="muted">Gravação: ${esc(m.recording.fileName)} · ${Math.round(Number(m.recording.durationSec) || 0)}s (arquivo no aparelho de quem gravou).</p>` : ''}
        ${(m.decisions || []).length ? `<p><strong>Decisões e tarefas:</strong></p><ul>${m.decisions.map((d) => `<li>${esc(typeof d === 'string' ? d : d.text)}${d && d.taskId ? ` — <strong>tarefa #${esc(d.taskId)}</strong>` : ''}</li>`).join('')}</ul>` : ''}
        ${m.status === 'agendada' ? `<div class="actions"><button class="btn btn-primary btn-small" data-start-meeting="${esc(m.id)}">Iniciar agora</button></div>` : ''}
      </article>`).join('')
      : '<p class="muted">Nenhuma reunião registrada ainda. Crie a primeira acima — nada aqui é inventado.</p>'}
  `);

  const liveForm = $('#live-meeting-form');
  if (liveForm) {
    liveForm.addEventListener('submit', (e) => {
      e.preventDefault();
      startLiveMeeting($('#live-meeting-text').value);
    });
    const micBtn = $('#live-meeting-mic');
    if (micBtn) micBtn.addEventListener('click', () => {
      const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      const status = $('#live-meeting-status');
      if (!Recognition) {
        status.textContent = 'Este navegador não suporta reconhecimento de fala. Escreve o pedido aqui que a mesa responde por voz do mesmo jeito.';
        return;
      }
      const recognition = new Recognition();
      recognition.lang = 'pt-BR';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      status.textContent = 'Ouvindo… pode falar o pedido.';
      micBtn.disabled = true;
      recognition.onresult = (event) => {
        const transcript = event.results[0][0].transcript;
        $('#live-meeting-text').value = transcript;
        startLiveMeeting(transcript);
      };
      recognition.onerror = (event) => {
        status.textContent = event.error === 'not-allowed'
          ? 'Microfone não autorizado. Libere a permissão no navegador ou escreve o pedido.'
          : 'Não consegui ouvir. Tenta de novo ou escreve o pedido.';
      };
      recognition.onend = () => { micBtn.disabled = false; };
      recognition.start();
    });
  }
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
        decisions: [], messages: [],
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
    .map((id) => (id === 'miguel' ? miguel : state.agents.find((a) => a.id === id)))
    .filter(Boolean);
  const messages = meeting.messages || [];
  return `
    <h3>🔴 Reunião ao vivo: ${esc(meeting.title)}</h3>
    ${meeting.agenda ? `<p><strong>Pedido/pauta:</strong> ${esc(meeting.agenda)}</p>` : ''}
    <p class="muted">Todos na sala, Ella presidindo: ${names.map((a) => esc(a.name)).join(', ')}. Fala ou escreve, pede opinião de alguém pelo nome (“Léo, o que você acha?”) e a mesa responde em tempo real, por voz.</p>
    <div class="row-actions" style="margin-top:0">
      <button id="goto-meeting" class="btn btn-small" type="button">Ir até a Diretoria</button>
      <button id="meeting-voices" class="btn btn-small" type="button">${voicesMuted ? '🔊 Ligar vozes' : '🔇 Silenciar vozes'}</button>
    </div>
    <div class="chat-list meeting-chat" id="meeting-chat">
      ${messages.length ? messages.map((msg) => `
        <div class="chat-msg ${msg.agentId === 'kaique' ? 'mine' : ''}">
          <small>${esc(msg.name || msg.agentId)}${msg.source === 'nvidia' ? ' · cérebro NVIDIA' : msg.source === 'local-fallback' ? ' · ideia local (sem NVIDIA agora)' : ''}</small>
          ${esc(msg.text)}
        </div>`).join('')
        : '<p class="muted">A mesa está chegando. Manda o primeiro pedido aqui embaixo.</p>'}
      ${meetingBusy ? '<div class="chat-msg"><small>Mesa</small>💬 Pensando e respondendo um por vez…</div>' : ''}
    </div>
    <form id="meeting-live-form">
      <label for="meeting-live-text">Falar com a mesa</label>
      <textarea id="meeting-live-text" rows="2" maxlength="1200" placeholder="Ex.: vai fazer isso e aquilo — o que vocês acham? Léo, sua opinião?"></textarea>
      <div class="row-actions">
        <button type="submit" class="btn btn-primary">Enviar pra mesa</button>
        <button type="button" class="btn" id="meeting-live-mic">🎤 Falar</button>
      </div>
      <p class="muted" id="meeting-live-status"></p>
    </form>
    ${recorderHtml(meeting)}
    <h3>Decisões e tarefas criadas</h3>
    ${(meeting.decisions || []).length ? meeting.decisions.map((d, i) => {
      const decision = typeof d === 'string' ? { text: d } : d;
      const owner = state.agents.find((a) => a.id === decision.agentId);
      return `
      <article class="task-card">
        <strong>${esc(decision.text)}</strong>
        <div class="meta">
          ${owner ? `<span>Responsável: ${esc(owner.name)}</span>` : ''}
          ${decision.taskId ? `<span class="tag ok">Tarefa #${esc(decision.taskId)} delegada</span>` : '<span class="tag warn">Ainda não virou tarefa</span>'}
        </div>
        ${decision.taskId ? '' : `<div class="actions">
          <select data-decision-agent="${i}" aria-label="Responsável pela tarefa">
            ${names.map((a) => `<option value="${esc(a.id)}" ${decision.agentId === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}
          </select>
          <button class="btn btn-small" type="button" data-decision-task="${i}">Virar tarefa agora</button>
        </div>`}
      </article>`;
    }).join('')
      : '<p class="muted">Nenhuma decisão ainda. Quando você mandar fazer, a decisão vira tarefa real delegada na hora.</p>'}
    <form id="decision-form">
      <label for="decision-text">Registrar decisão manual</label>
      <input id="decision-text" type="text" required maxlength="500" placeholder="O que ficou decidido?">
      <button type="submit" class="btn btn-block">Registrar decisão</button>
    </form>
    <button id="end-meeting" class="btn btn-primary btn-block" type="button">Encerrar reunião (todos voltam às mesas)</button>
  `;
}

function bindActiveMeeting(meeting) {
  if (!meeting) return;
  const chat = $('#meeting-chat');
  if (chat) chat.scrollTop = chat.scrollHeight;
  const gotoBtn = $('#goto-meeting');
  if (gotoBtn) gotoBtn.addEventListener('click', () => { closePanel(); goToAgent('ella', false); });
  const voicesBtn = $('#meeting-voices');
  if (voicesBtn) voicesBtn.addEventListener('click', () => { toggleVoicesMuted(); openMeetingsPanel(); });
  const liveForm = $('#meeting-live-form');
  if (liveForm) {
    liveForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = $('#meeting-live-text').value.trim();
      if (text) sendMeetingMessage(meeting, text);
    });
    const micBtn = $('#meeting-live-mic');
    if (micBtn) micBtn.addEventListener('click', () => {
      const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      const status = $('#meeting-live-status');
      if (!Recognition) {
        status.textContent = 'Este navegador não suporta reconhecimento de fala. Escreve aqui que a mesa responde por voz do mesmo jeito.';
        return;
      }
      const recognition = new Recognition();
      recognition.lang = 'pt-BR';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      status.textContent = 'Ouvindo… pode falar com a mesa.';
      micBtn.disabled = true;
      recognition.onresult = (event) => {
        const transcript = event.results[0][0].transcript;
        $('#meeting-live-text').value = transcript;
        sendMeetingMessage(meeting, transcript);
      };
      recognition.onerror = (event) => {
        status.textContent = event.error === 'not-allowed'
          ? 'Microfone não autorizado. Libere a permissão no navegador ou escreve aqui.'
          : 'Não consegui ouvir. Tenta de novo ou escreve aqui.';
      };
      recognition.onend = () => { micBtn.disabled = false; };
      recognition.start();
    });
  }
  const form = $('#decision-form');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = $('#decision-text').value.trim();
      if (!text) return;
      meeting.decisions = [...(meeting.decisions || []), { text, agentId: 'ella', taskId: null, taskTitle: text }];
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
      const decision = typeof meeting.decisions[i] === 'string'
        ? { text: meeting.decisions[i], taskTitle: meeting.decisions[i] }
        : meeting.decisions[i];
      btn.disabled = true;
      const created = await createMeetingDecisionTasks(meeting, [{
        text: decision.text, agentId: agent.id, taskTitle: decision.taskTitle || decision.text,
      }]);
      // A conversão manual substitui o registro pendente pelo registro com tarefa.
      meeting.decisions.splice(i, 1);
      saveMeetingsLocal();
      await syncMeeting(meeting, { quiet: true });
      if (created.length) toast(`Decisão virou tarefa para ${agent.name.split(' ')[0]} (tarefa #${created[0].task.id}). Já vai fazer.`);
      else toast('Não consegui criar a tarefa agora.', 'error');
      openMeetingsPanel();
    });
  });
  const recStart = $('#meeting-record-start');
  if (recStart) recStart.addEventListener('click', () => startMeetingRecording(meeting));
  const recStop = $('#meeting-record-stop');
  if (recStop) recStop.addEventListener('click', () => stopMeetingRecording());
  $('#panel-body').querySelectorAll('[data-transcript-decision]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const line = (meeting.transcript || [])[Number(btn.dataset.transcriptDecision)];
      if (!line) return;
      meeting.decisions = [...(meeting.decisions || []), {
        text: line.text, agentId: 'ella', taskId: null, taskTitle: line.text,
      }];
      saveMeetingsLocal();
      await syncMeeting(meeting, { quiet: true });
      toast('Fala virou decisão. Agora é só apertar “Virar tarefa agora” nela.');
      openMeetingsPanel();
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
  meeting.participants = allAgentIds(); // todos na mesma sala
  state.activeMeetingId = meeting.id;
  saveMeetingsLocal();
  syncMeeting(meeting, { quiet: true });

  for (const id of meeting.participants) summonedUntil.delete(id);
  ellaReturningHome = false;
  seatMeetingParticipants(meeting);
  updateSoundBar();
  updateEllaHud();
  $('#kaique-status').value = 'em_reuniao';
  writeLocal(LS.status, 'em_reuniao');
  toast(`Reunião "${meeting.title}" começou: os ${meeting.participants.length} agentes a caminho da sala de reunião.`);
  openMeetingsPanel();
}

function endMeeting(meetingId) {
  const meeting = state.meetings.find((m) => m.id === meetingId);
  if (!meeting) return;
  if (meetingRecorder.rec && meetingRecorder.meetingId === meeting.id) stopMeetingRecording();
  meeting.status = 'concluida';
  meeting.endedAt = new Date().toISOString();
  state.activeMeetingId = null;
  saveMeetingsLocal();
  syncMeeting(meeting);
  // Encerrou: todo mundo volta ANDANDO pra sua mesa/sala, Ella
  // incluída mesmo se a lista antiga de participantes não a tinha.
  const returning = new Set([...(meeting.participants || []), 'ella', 'miguel',
    ...state.agents.filter((a) =>
      roomAtTile(Math.floor(a.x / TILE), Math.floor(a.y / TILE))?.id === 'ala-reuniao')
      .map((a) => a.id)]);
  for (const agentId of returning) {
    const agent = agentId === 'miguel' ? miguel : state.agents.find((a) => a.id === agentId);
    if (agent) sendAgentHome(agent, { balloon: agentId === 'ella' });
  }
  updateSoundBar();
  updateEllaHud();
  $('#kaique-status').value = 'disponivel';
  writeLocal(LS.status, 'disponivel');
  const taskCount = (meeting.decisions || []).filter((d) => d && d.taskId).length;
  appendMeetingMessage(meeting, 'ella', 'Ella Ribeiro',
    `Reunião encerrada, Kaique. ${taskCount ? `${taskCount} decisão(ões) viraram tarefa real e já estão com os responsáveis.` : 'Nenhuma tarefa foi criada nesta reunião.'} Histórico salvo aqui no painel.`,
    'sistema');
  saveMeetingsLocal();
  syncMeeting(meeting, { quiet: true });
  speakAs('ella', `Reunião encerrada, Kaique. ${taskCount ? `${taskCount} tarefas já delegadas e andando.` : 'Histórico salvo.'}`);
  toast('Reunião concluída. Todo mundo voltando às mesas.');
  openMeetingsPanel();
}

/* ================= Busca e HUD ================= */

function bindHud() {
  $('#panel-close').addEventListener('click', closePanel);
  const liveBtn = $('#btn-live'); if (liveBtn) liveBtn.addEventListener('click', () => openLivePanel());
  const orderBtn = $('#btn-order'); if (orderBtn) orderBtn.addEventListener('click', () => openTeamOrderPanel());
  const view3dBtn = $('#btn-view3d'); if (view3dBtn) view3dBtn.addEventListener('click', () => toggleViewMode());
  const ideasBtn = $('#btn-ideas'); if (ideasBtn) ideasBtn.addEventListener('click', () => openIdeasPanel());
  const galleryBtn = $('#btn-gallery'); if (galleryBtn) galleryBtn.addEventListener('click', () => openGalleryPanel());
  updateViewButton();
  $('#btn-tasks').addEventListener('click', openTasksPanel);
  $('#btn-approvals').addEventListener('click', openApprovalsPanel);
  $('#btn-meetings').addEventListener('click', openMeetingsPanel);
  const podkaTestBtn = $('#btn-podka-test');
  if (podkaTestBtn) podkaTestBtn.addEventListener('click', testPodkaStudio);
  $('#btn-new-agent').addEventListener('click', () => openAgentForm());
  $('#btn-participants').addEventListener('click', openParticipantsPanel);
  $('#btn-chat').addEventListener('click', () => openChatPanel());
  $('#btn-rooms').addEventListener('click', openRoomsPanel);
  $('#btn-invites').addEventListener('click', openInvitesPanel);
  $('#btn-objects').addEventListener('click', () => openObjectsPanel());
  const furnBtn = $('#btn-furniture');
  if (furnBtn) furnBtn.addEventListener('click', () => openFurnitureEditor());
  const connBtn = $('#btn-connectors');
  if (connBtn) connBtn.addEventListener('click', () => openConnectorsPanel());
  const tileworkBtn = $('#btn-tilework');
  if (tileworkBtn) tileworkBtn.addEventListener('click', () => {
    if (state.tileworkUrl) window.open(state.tileworkUrl, '_blank', 'noopener,noreferrer');
  });
  const cmdBtn = $('#btn-command');
  if (cmdBtn) cmdBtn.addEventListener('click', () => openVoiceCommandPanel());
  const bigMic = $('#btn-mic-big');
  if (bigMic) bigMic.addEventListener('click', () => openVoiceCommandPanel(true));
  const voiceBtn = $('#btn-voice');
  if (voiceBtn) voiceBtn.addEventListener('click', toggleVoice);
  const cameraBtn = $('#btn-camera');
  if (cameraBtn) cameraBtn.addEventListener('click', () => toggleMedia('camera'));
  const screenBtn = $('#btn-screen');
  if (screenBtn) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) screenBtn.hidden = true;
    else screenBtn.addEventListener('click', () => toggleMedia('screen'));
  }
  const notifyBtn = $('#btn-notify');
  if (notifyBtn && !('Notification' in window)) notifyBtn.hidden = true;
  if (notifyBtn) {
    updateNotifyButton();
    notifyBtn.addEventListener('click', toggleNotifications);
  }
  voicesMuted = readLocal(LS.voicesMuted, false) === true;
  updateVoicesButton();
  const voicesBtn = $('#btn-voices');
  if (voicesBtn) voicesBtn.addEventListener('click', toggleVoicesMuted);
  if (window.speechSynthesis) window.speechSynthesis.getVoices(); // aquece a lista de vozes pt-BR
  $('#ella-hud').addEventListener('click', () => openAgentPanel('ella'));
  $('#btn-goto-ella').addEventListener('click', (e) => { e.stopPropagation(); primeAudio(); goToElla(); });
  $('#btn-call-ella').addEventListener('click', (e) => { e.stopPropagation(); primeAudio(); callElla(); });
  $('#sound-bar-btn').addEventListener('click', () => hearCurrentRoomOrMeeting());
  // Primeiro gesto destrava o som (exigência do Safari/iPhone).
  window.addEventListener('pointerdown', () => { if (!audioUnlocked()) primeAudio(); }, { passive: true });
  window.addEventListener('keydown', () => { if (!audioUnlocked()) primeAudio(); });
  updateSoundBar();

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
    const miguelMatch = 'miguel costa podka podcast estudio'.includes(q) || q.length >= 3 && 'miguel'.startsWith(q);
    const matches = state.agents.filter((a) => {
      const hay = `${a.name} ${a.department} ${a.role}`.toLowerCase()
        .normalize('NFD').replace(/[̀-ͯ]/g, '');
      return hay.includes(q);
    }).slice(0, 8);
    results.innerHTML = (matches.length || roomMatches.length)
      ? (miguelMatch ? `<button type="button" data-search-miguel="1">
          <span>Miguel Costa</span><small>Estúdio Podka · co-host</small></button>` : '')
        + roomMatches.map((r) => `<button type="button" data-search-room="${esc(r.id)}">
          <span>${esc(r.name)}</span><small>Sala · teleportar</small></button>`).join('')
        + matches.map((a) => `<button type="button" data-search-agent="${esc(a.id)}">
          <span>${esc(a.name)}</span><small>${esc(a.department)}</small></button>`).join('')
      : '<button type="button" disabled><span>Nada encontrado</span></button>';
    results.hidden = false;
    results.querySelectorAll('[data-search-miguel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        results.hidden = true;
        search.value = '';
        search.blur();
        const st = studioRoom();
        kaique.x = (st.x + 14) * TILE;
        kaique.y = (st.y + 7) * TILE;
        kaique.path = [];
        introFrame = false;
        cameraManual = false;
        camera.x = kaique.x; camera.y = kaique.y;
        openPodkaPanel();
        heartbeat();
      });
    });
    results.querySelectorAll('[data-search-room]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const room = ROOMS.find((r) => r.id === btn.dataset.searchRoom);
        if (!room) return;
        kaique.x = room.id === 'big-boss' ? 23 * TILE : room.id === 'area-verde' ? (room.x + 8) * TILE : (room.x + Math.floor(room.w / 2)) * TILE;
        kaique.y = room.id === 'big-boss' ? 11 * TILE : room.id === 'area-verde' ? 45 * TILE : (room.y + room.h - 2) * TILE + 14;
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
    await leavePresence();
    await api('/api/auth', { method: 'POST', body: JSON.stringify({ action: 'logout' }) });
    window.location.reload();
  });
}



/* ================= Objetos interativos ================= */

async function loadBoards() {
  const res = await apiRetry('/api/boards', {}, 3);
  return res.ok ? res.data.boards : null;
}

async function saveBoards(patch) {
  const res = await apiRetry('/api/boards', { method: 'POST', body: JSON.stringify(patch) }, 2);
  if (!res.ok) toast(res.data.message || 'Não consegui salvar.', 'warn');
  else if (res.data.configPending) toast('Salvo só na memória do servidor: pode cair num redeploy.', 'warn');
  else toast('Salvo.');
  return res;
}

/* ================= Pedido para a equipe, Ideias e Entregas =================
   Pedido = tarefa real na mesma fila (nada de pedido simulado).
   Quadro de Ideias = persistente no armazenamento de quadros.
   Galeria = só entregas registradas nas tarefas (resultado/link/áudio
   gravados pela fila); sem registro, a galeria diz que está vazia. */

const ORDER_TYPES = [
  { id: 'arte', label: 'Arte / post / conteúdo', department: 'Marketing e Conteúdo' },
  { id: 'cliente', label: 'Cliente / venda / proposta', department: 'Atendimento e Vendas' },
  { id: 'producao', label: 'Personalizado / produção', department: 'Produção e Personalizados' },
  { id: 'tecnologia', label: 'Site / app / tecnologia', department: 'Tecnologia e Projetos' },
  { id: 'organizacao', label: 'Financeiro / organização', department: 'Financeiro e Organização' },
  { id: 'outro', label: 'Outro — a Ella distribui', department: 'Diretoria' },
];

function pickOrderAgent(department) {
  const inDept = state.agents.filter((a) => a.department === department && a.id !== 'ella');
  const pool = inDept.length ? inDept : state.agents.filter((a) => a.id !== 'ella');
  if (!pool.length) return state.agents.find((a) => a.id === 'ella') || null;
  const openCount = (agent) => state.tasks
    .filter((t) => t.agentId === agent.id && t.status !== 'concluida').length;
  // Quem está livre de verdade primeiro; depois, quem tem menos fila.
  return [...pool].sort((a, b) => {
    const freeA = agentStatus(a.id) === 'livre' ? 0 : 1;
    const freeB = agentStatus(b.id) === 'livre' ? 0 : 1;
    return freeA - freeB || openCount(a) - openCount(b);
  })[0];
}

async function submitTeamOrder({ title, detail, typeId, assignee, priority, deadline }) {
  const type = ORDER_TYPES.find((t) => t.id === typeId) || ORDER_TYPES[ORDER_TYPES.length - 1];
  let agent = null;
  if (assignee && assignee !== 'ella-decide' && assignee !== 'departamento') {
    agent = state.agents.find((a) => a.id === assignee) || null;
  }
  if (!agent && assignee === 'departamento') agent = pickOrderAgent(type.department);
  if (!agent) agent = state.agents.find((a) => a.id === 'ella') || pickOrderAgent(type.department);
  if (!agent) throw new Error('Nenhum agente carregado ainda. Aguarde o escritório carregar e tente de novo.');
  const description = [
    detail || '',
    deadline ? `Prazo pedido pelo Kaique: ${deadline}` : '',
    'Pedido feito pelo botão “Fazer um pedido para a equipe” do Ella Office.',
    frontContext(detectFront(`${title} ${detail || ''}`, agent), title),
  ].filter(Boolean).join('\n');
  const res = await api('/api/tasks', {
    method: 'POST',
    body: JSON.stringify({
      title,
      description,
      priority: priority || 'media',
      agentId: agent.id,
      agentName: agent.name,
      department: type.department,
      origin: 'site-pedido-equipe',
    }),
  });
  if (res.status !== 201) {
    throw new Error((res.data && res.data.message)
      || 'Não consegui registrar o pedido na fila. Nada foi fingido: tente de novo.');
  }
  await refreshTasks();
  return { task: res.data.task, agent };
}

function openTeamOrderPanel() {
  if (isGuest()) {
    currentPanel = { kind: 'order' };
    openPanel('Fazer um pedido para a equipe', `
      <p class="muted">Você está visitando o escritório. Pedidos e tarefas são só do Kaique — fale com quem estiver presente pelo Chat.</p>
      <button class="btn btn-primary btn-block" id="order-guest-chat" type="button">Abrir o chat</button>`);
    $('#order-guest-chat').addEventListener('click', () => openChatPanel());
    return;
  }
  currentPanel = { kind: 'order' };
  const agentOptions = DEPARTMENTS.map((dept) => `
    <optgroup label="${esc(dept)}">
      ${state.agents.filter((a) => a.department === dept)
        .map((a) => `<option value="${esc(a.id)}">${esc(a.name)} — ${esc(STATUS_INFO[agentStatus(a.id)].label.toLowerCase())}</option>`).join('')}
    </optgroup>`).join('');
  openPanel('Fazer um pedido para a equipe', `
    ${configPendingNotice()}
    <p class="muted">O pedido vira <strong>tarefa real na fila</strong> do escritório, delegada na hora.
    O responsável vai para a mesa dele e o status/etapa aparecem no mapa 2D, na visão 3D e no chat com ele.</p>
    <form id="team-order-form">
      <label for="order-title">O que você precisa?</label>
      <input id="order-title" type="text" required maxlength="200"
        placeholder="Ex.: arte de Natal para a Decode / revisar o site / orçamento da caneca">
      <label for="order-detail">Detalhes para a equipe</label>
      <textarea id="order-detail" rows="4" maxlength="3000"
        placeholder="Contexto, referências, o que não pode faltar…"></textarea>
      <label for="order-type">Tipo de pedido</label>
      <select id="order-type">
        ${ORDER_TYPES.map((t) => `<option value="${t.id}">${esc(t.label)}</option>`).join('')}
      </select>
      <label for="order-assignee">Para quem?</label>
      <select id="order-assignee">
        <option value="ella-decide">Ella decide e distribui (recomendado)</option>
        <option value="departamento">Quem estiver livre no departamento do pedido</option>
        ${agentOptions}
      </select>
      <label for="order-priority">Prioridade</label>
      <select id="order-priority">
        <option value="baixa">Baixa</option>
        <option value="media" selected>Média</option>
        <option value="alta">Alta</option>
        <option value="urgente">Urgente</option>
      </select>
      <label for="order-deadline">Prazo (opcional)</label>
      <input id="order-deadline" type="text" maxlength="80" placeholder="Ex.: hoje até 18h / sexta de manhã">
      <button class="btn btn-primary btn-block" type="submit">Enviar pedido para a equipe</button>
      <div id="order-feedback"></div>
    </form>
    <div class="row-actions">
      <button class="btn btn-small" id="order-open-ideas" type="button">💡 Quadro de Ideias</button>
      <button class="btn btn-small" id="order-open-gallery" type="button">🖼 Entregas da equipe</button>
    </div>`);
  $('#order-open-ideas').addEventListener('click', () => openIdeasPanel());
  $('#order-open-gallery').addEventListener('click', () => openGalleryPanel());
  $('#team-order-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const submit = e.target.querySelector('button[type="submit"]');
    const feedback = $('#order-feedback');
    submit.disabled = true;
    feedback.innerHTML = '<p class="muted">Registrando o pedido na fila real…</p>';
    try {
      const { task, agent } = await submitTeamOrder({
        title: $('#order-title').value.trim(),
        detail: $('#order-detail').value.trim(),
        typeId: $('#order-type').value,
        assignee: $('#order-assignee').value,
        priority: $('#order-priority').value,
        deadline: $('#order-deadline').value.trim(),
      });
      toast(`📋 Pedido registrado e delegado para ${agent.name.split(' ')[0]}.`);
      openOrderStatusPanel(task.id);
    } catch (err) {
      feedback.innerHTML = `<div class="notice error"><strong>Pedido NÃO registrado.</strong> ${esc(err.message)}</div>`;
      submit.disabled = false;
    }
  });
}

// Status do pedido respondido com o registro real da tarefa.
function openOrderStatusPanel(taskId) {
  currentPanel = { kind: 'order-status', taskId };
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) {
    openPanel('Status do pedido', `
      <p class="muted">Pedido registrado, mas ele ainda não apareceu na lista carregada. Atualize para conferir o status real.</p>
      <button class="btn btn-primary btn-block" id="order-status-refresh" type="button">Atualizar status</button>`);
    $('#order-status-refresh').addEventListener('click', async () => {
      await refreshTasks();
      openOrderStatusPanel(taskId);
    });
    return;
  }
  const agent = state.agents.find((a) => a.id === task.agentId);
  const step = taskCurrentStep(task);
  openPanel('Status do pedido', `
    <div class="notice ok"><strong>Pedido na fila real</strong> — tarefa #${task.id} com ${esc(task.agentName || task.agentId)}.</div>
    <h3>${esc(task.title)}</h3>
    <p><strong>Status:</strong> ${esc(TASK_STATUS[task.status] || task.status)}<br>
    <strong>Etapa registrada:</strong> ${step ? esc(step) : 'a fila ainda não gravou a etapa — sem inventar passo.'}
    ${task.stepUpdatedAt ? `<br><span class="muted">Último registro: ${esc(formatLiveTime(task.stepUpdatedAt))}</span>` : ''}</p>
    ${task.result ? `<p><strong>Resultado:</strong> ${esc(task.result)}</p>` : ''}
    ${task.resultUrl ? `<p><a href="${esc(task.resultUrl)}" target="_blank" rel="noopener">Abrir entrega/prova</a></p>` : ''}
    <div class="row-actions">
      ${agent ? `<button class="btn btn-primary btn-small" id="order-chat-agent" type="button">💬 Perguntar o status no chat com ${esc(agent.name.split(' ')[0])}</button>` : ''}
      ${agent ? `<button class="btn btn-small" id="order-live-agent" type="button">🔴 Ver ao vivo</button>` : ''}
      <button class="btn btn-small" id="order-status-refresh" type="button">Atualizar status</button>
      <button class="btn btn-small" id="order-new" type="button">Fazer outro pedido</button>
    </div>
    <h3>Últimas ações reais</h3>
    ${taskTimelineHtml(task, 8)}`);
  const chatBtn = $('#order-chat-agent');
  if (chatBtn) chatBtn.addEventListener('click', () => openDirectChatPanel(task.agentId));
  const liveBtn = $('#order-live-agent');
  if (liveBtn) liveBtn.addEventListener('click', () => openLivePanel(task.agentId));
  $('#order-status-refresh').addEventListener('click', async (e) => {
    e.target.disabled = true;
    await refreshTasks();
    openOrderStatusPanel(taskId);
  });
  $('#order-new').addEventListener('click', () => openTeamOrderPanel());
}

/* ----- Quadro de Ideias persistente ----- */

const IDEA_STATUS = {
  nova: 'Nova',
  em_analise: 'Em análise',
  virando_tarefa: 'Virando tarefa',
  arquivada: 'Arquivada',
};

async function mutateIdeas(mutator) {
  const boards = await loadBoards();
  if (!boards) throw new Error('Não consegui carregar o Quadro de Ideias agora.');
  const ideas = Array.isArray(boards.ideas) ? structuredClone(boards.ideas) : [];
  const next = mutator(ideas);
  const res = await saveBoards({ ideas: next });
  if (!res.ok) throw new Error((res.data && res.data.message) || 'Não consegui salvar a ideia.');
  return next;
}

async function openIdeasPanel() {
  currentPanel = { kind: 'ideas' };
  if (isGuest()) {
    openPanel('Quadro de Ideias', '<p class="muted">O Quadro de Ideias é interno da Decode e fica só para o Kaique.</p>');
    return;
  }
  openPanel('💡 Quadro de Ideias', '<p class="muted">Carregando ideias salvas…</p>');
  const boards = await loadBoards();
  if (!currentPanel || currentPanel.kind !== 'ideas') return;
  if (!boards) {
    openPanel('💡 Quadro de Ideias', `
      <p class="muted">Não consegui carregar o quadro agora. Pode ser uma falha passageira de rede.</p>
      <button class="btn btn-primary btn-block" id="ideas-retry" type="button">Tentar de novo</button>`);
    $('#ideas-retry').addEventListener('click', () => openIdeasPanel());
    return;
  }
  const ideas = (Array.isArray(boards.ideas) ? boards.ideas : [])
    .slice()
    .sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  const active = ideas.filter((idea) => idea.status !== 'arquivada');
  const archived = ideas.filter((idea) => idea.status === 'arquivada');
  const ideaCard = (idea) => `
    <article class="idea-card">
      <strong>${esc(idea.title)}</strong>
      <div class="meta">
        <span class="tag ${idea.status === 'virando_tarefa' ? 'blue' : idea.status === 'arquivada' ? '' : 'ok'}">${esc(IDEA_STATUS[idea.status] || idea.status)}</span>
        <span>${esc(idea.author || 'Kaique')}${idea.at ? ` · ${esc(formatLiveTime(idea.at))}` : ''}</span>
        ${idea.taskId ? `<span>tarefa #${esc(idea.taskId)}</span>` : ''}
      </div>
      ${idea.detail ? `<p class="muted">${esc(idea.detail)}</p>` : ''}
      <div class="actions">
        ${idea.status !== 'virando_tarefa' && idea.status !== 'arquivada'
          ? `<button class="btn btn-primary btn-small" data-idea-task="${esc(idea.id)}" type="button">Virar pedido para a equipe</button>` : ''}
        ${idea.status === 'nova' ? `<button class="btn btn-small" data-idea-status="${esc(idea.id)}" data-next="em_analise" type="button">Marcar em análise</button>` : ''}
        ${idea.status !== 'arquivada'
          ? `<button class="btn btn-small" data-idea-status="${esc(idea.id)}" data-next="arquivada" type="button">Arquivar</button>`
          : `<button class="btn btn-small" data-idea-status="${esc(idea.id)}" data-next="nova" type="button">Desarquivar</button>`}
        <button class="btn btn-small btn-danger" data-idea-del="${esc(idea.id)}" type="button">Excluir</button>
      </div>
    </article>`;
  openPanel('💡 Quadro de Ideias', `
    <p class="muted">Ideias salvas de verdade no escritório — ficam aqui entre visitas.
    Quando uma ideia amadurecer, ela vira pedido/tarefa real para a equipe com um clique.</p>
    <form id="idea-form">
      <label for="idea-title">Nova ideia</label>
      <input id="idea-title" type="text" required maxlength="160" placeholder="Ex.: série de posts sobre personalizados de Natal">
      <label for="idea-detail">Detalhe (opcional)</label>
      <textarea id="idea-detail" rows="3" maxlength="2000" placeholder="Por que vale, referência, primeiro passo…"></textarea>
      <button class="btn btn-primary btn-block" type="submit">Salvar no Quadro de Ideias</button>
      <div id="idea-feedback"></div>
    </form>
    <h3>Ideias (${active.length})</h3>
    ${active.length ? active.map(ideaCard).join('') : '<p class="muted">Nenhuma ideia salva ainda. A primeira entra pelo formulário acima.</p>'}
    ${archived.length ? `<h3>Arquivadas (${archived.length})</h3>${archived.map(ideaCard).join('')}` : ''}`);
  $('#idea-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const submit = e.target.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      await mutateIdeas((list) => [...list, {
        id: `idea-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        title: $('#idea-title').value.trim(),
        detail: $('#idea-detail').value.trim(),
        author: 'Kaique',
        at: new Date().toISOString(),
        status: 'nova',
        taskId: null,
      }]);
      toast('💡 Ideia salva no Quadro de Ideias.');
      openIdeasPanel();
    } catch (err) {
      $('#idea-feedback').innerHTML = `<div class="notice error">${esc(err.message)}</div>`;
      submit.disabled = false;
    }
  });
  $('#panel-body').querySelectorAll('[data-idea-status]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await mutateIdeas((list) => list.map((idea) => (idea.id === btn.dataset.ideaStatus
          ? { ...idea, status: btn.dataset.next } : idea)));
        openIdeasPanel();
      } catch (err) { toast(err.message, 'warn'); btn.disabled = false; }
    });
  });
  $('#panel-body').querySelectorAll('[data-idea-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await mutateIdeas((list) => list.filter((idea) => idea.id !== btn.dataset.ideaDel));
        toast('Ideia excluída do quadro.');
        openIdeasPanel();
      } catch (err) { toast(err.message, 'warn'); btn.disabled = false; }
    });
  });
  $('#panel-body').querySelectorAll('[data-idea-task]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idea = ideas.find((item) => item.id === btn.dataset.ideaTask);
      if (!idea) return;
      btn.disabled = true;
      btn.textContent = 'Criando tarefa real…';
      try {
        const { task, agent } = await submitTeamOrder({
          title: idea.title,
          detail: `${idea.detail || ''}\nNasceu no Quadro de Ideias do Ella Office.`.trim(),
          typeId: 'outro',
          assignee: 'ella-decide',
          priority: 'media',
          deadline: '',
        });
        await mutateIdeas((list) => list.map((item) => (item.id === idea.id
          ? { ...item, status: 'virando_tarefa', taskId: task.id } : item)));
        toast(`💡 Ideia virou tarefa #${task.id} com ${agent.name.split(' ')[0]}.`);
        openOrderStatusPanel(task.id);
      } catch (err) {
        toast(err.message, 'warn');
        btn.disabled = false;
        btn.textContent = 'Virar pedido para a equipe';
      }
    });
  });
}

/* ----- Galeria de entregas/artes reais das tarefas ----- */

let galleryFilter = 'todas';

function deliveryKind(url) {
  const clean = String(url || '').split(/[?#]/)[0].toLowerCase();
  if (/\.(png|jpe?g|webp|gif|svg|avif)$/.test(clean)) return 'arte';
  if (/\.(mp4|webm|mov)$/.test(clean)) return 'video';
  if (/\.(mp3|m4a|wav|ogg)$/.test(clean)) return 'audio';
  return 'link';
}

function collectDeliveries() {
  const seen = new Set();
  const deliveries = [];
  const push = (task, url, note, at) => {
    const cleanUrl = String(url || '').trim();
    const key = `${task.id}|${cleanUrl}|${note || ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    deliveries.push({
      taskId: task.id,
      title: task.title,
      agentId: task.agentId,
      agentName: task.agentName || task.agentId,
      status: task.status,
      url: cleanUrl,
      kind: cleanUrl ? deliveryKind(cleanUrl) : 'texto',
      note: note || task.result || '',
      at: at || task.stepUpdatedAt || task.updatedAt || task.createdAt,
    });
  };
  for (const task of state.tasks) {
    if (task.resultUrl) push(task, task.resultUrl, task.result);
    if (task.audioUrl && task.audioUrl !== task.resultUrl) push(task, task.audioUrl, task.result);
    for (const entry of taskHistory(task)) {
      if (entry.url && ['resultado', 'concluida', 'aprovacao'].includes(entry.kind)) {
        push(task, entry.url, entry.note, entry.at);
      }
    }
    if (!task.resultUrl && !task.audioUrl && task.result
      && ['concluida', 'aguardando_aprovacao'].includes(task.status)) {
      push(task, '', task.result);
    }
  }
  return deliveries.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
}

function deliveryMediaHtml(item) {
  if (item.kind === 'arte') {
    return `<a href="${esc(item.url)}" target="_blank" rel="noopener">
      <img class="delivery-media" src="${esc(item.url)}" alt="Arte entregue: ${esc(item.title)}" loading="lazy"></a>`;
  }
  if (item.kind === 'video') {
    return `<video class="delivery-media" controls preload="metadata" src="${esc(item.url)}"></video>`;
  }
  if (item.kind === 'audio') {
    return `<audio class="live-audio" controls preload="metadata" src="${esc(item.url)}"></audio>`;
  }
  if (item.kind === 'link') {
    return `<a class="btn btn-small" href="${esc(item.url)}" target="_blank" rel="noopener">Abrir entrega/prova</a>`;
  }
  return '';
}

async function openGalleryPanel(filter = galleryFilter) {
  galleryFilter = filter;
  currentPanel = { kind: 'gallery' };
  if (isGuest()) {
    openPanel('Entregas da equipe', '<p class="muted">As entregas das tarefas são internas e ficam só para o Kaique.</p>');
    return;
  }
  openPanel('🖼 Entregas da equipe', '<p class="muted">Buscando entregas registradas nas tarefas…</p>');
  await refreshTasks();
  if (!currentPanel || currentPanel.kind !== 'gallery') return;
  const all = collectDeliveries();
  const filters = [
    ['todas', 'Todas'], ['arte', 'Artes'], ['video', 'Vídeos'],
    ['audio', 'Áudios'], ['link', 'Links'], ['texto', 'Textos'],
  ];
  const visible = galleryFilter === 'todas' ? all : all.filter((item) => item.kind === galleryFilter);
  const today = new Date().toDateString();
  const isToday = (item) => item.at && new Date(item.at).toDateString() === today;
  const card = (item) => `
    <article class="delivery-card">
      ${deliveryMediaHtml(item)}
      <strong>${esc(item.title)}</strong>
      <div class="meta">
        <span class="tag ${item.status === 'concluida' ? 'ok' : item.status === 'aguardando_aprovacao' ? 'warn' : 'blue'}">${esc(TASK_STATUS[item.status] || item.status)}</span>
        <span>${esc(item.agentName)}</span>
        ${item.at ? `<span>${esc(formatLiveTime(item.at))}</span>` : ''}
      </div>
      ${item.note ? `<p class="muted">${esc(String(item.note).slice(0, 400))}</p>` : ''}
      <div class="actions">
        ${item.url && item.kind !== 'link' ? `<a class="btn btn-small" href="${esc(item.url)}" target="_blank" rel="noopener">Abrir original</a>` : ''}
        <button class="btn btn-small" data-delivery-agent="${esc(item.agentId)}" type="button">Ver responsável</button>
      </div>
    </article>`;
  const todayItems = visible.filter(isToday);
  const olderItems = visible.filter((item) => !isToday(item));
  openPanel('🖼 Entregas da equipe', `
    <p class="muted">Galeria só com o que a fila <strong>registrou de verdade</strong> nas tarefas
    (resultado, link de arte/vídeo/áudio ou prova). Arte sem registro não entra — nada inventado.</p>
    <div class="chat-tabs">${filters.map(([id, label]) => `
      <button class="btn btn-small ${id === galleryFilter ? 'btn-primary' : ''}" data-gallery-filter="${id}" type="button">${label}</button>`).join('')}
      <button class="btn btn-small" id="gallery-refresh" type="button">Atualizar</button>
    </div>
    ${visible.length ? `
      ${todayItems.length ? `<h3>Entregas de hoje (${todayItems.length})</h3><div class="delivery-grid">${todayItems.map(card).join('')}</div>` : ''}
      ${olderItems.length ? `<h3>Entregas anteriores (${olderItems.length})</h3><div class="delivery-grid">${olderItems.map(card).join('')}</div>` : ''}`
      : `<p class="muted">${all.length
        ? 'Nenhuma entrega registrada neste filtro ainda.'
        : 'Nenhuma entrega registrada nas tarefas ainda. Quando um agente concluir algo e a fila gravar o resultado/link, a arte aparece aqui automaticamente.'}</p>
        <button class="btn btn-primary btn-block" id="gallery-order" type="button">📋 Fazer um pedido para a equipe</button>`}`);
  $('#panel-body').querySelectorAll('[data-gallery-filter]').forEach((btn) => {
    btn.addEventListener('click', () => openGalleryPanel(btn.dataset.galleryFilter));
  });
  $('#gallery-refresh').addEventListener('click', () => openGalleryPanel());
  const orderBtn = $('#gallery-order');
  if (orderBtn) orderBtn.addEventListener('click', () => openTeamOrderPanel());
  $('#panel-body').querySelectorAll('[data-delivery-agent]').forEach((btn) => {
    btn.addEventListener('click', () => openAgentPanel(btn.dataset.deliveryAgent));
  });
}

async function openObjectsPanel(section = 'quadro') {
  if (section === 'ideias') return openIdeasPanel();
  if (section === 'entregas') return openGalleryPanel();
  currentPanel = { kind: 'objects', section };
  openPanel('Objetos do escritório', '<p class="muted">Carregando objetos…</p>');
  const boards = await loadBoards();
  if (!boards) {
    openPanel('Objetos do escritório', `
      <p class="muted">Não consegui carregar os objetos agora. Pode ser uma falha passageira de rede.</p>
      <button class="btn btn-primary btn-block" id="objects-retry" type="button">Tentar de novo</button>`);
    $('#objects-retry').addEventListener('click', () => openObjectsPanel(section));
    return;
  }
  const owner = !isGuest();
  const tabs = [['quadro', 'Quadro branco'], ['ideias', '💡 Ideias'], ['entregas', '🖼 Entregas'], ['mural', 'Mural'], ['agenda', 'Agenda do dia'], ['posts', 'TV de posts'], ['atalhos', 'Atalhos']];
  let body = `<div class="chat-tabs">${tabs.map(([id, label]) =>
    `<button class="btn btn-small ${id === section ? 'btn-primary' : ''}" data-object-tab="${id}" type="button">${label}</button>`).join('')}</div>`;

  if (section === 'quadro') {
    body += boards.whiteboard.private
      ? '<p class="muted">O quadro está ligado a uma reunião em andamento e é privado para os participantes.</p>'
      : `<p class="muted">Quadro colaborativo da sala de reunião${boards.whiteboard.meetingId ? ' (ligado à reunião ativa)' : ''}. Todo mundo presente desenha junto, em tempo real — cada traço entra com o nome de quem desenhou.</p>
        <canvas id="whiteboard" class="whiteboard" width="520" height="300"></canvas>
        <div class="row-actions wb-tools">
          <label>Cor <input id="wb-color" type="color" value="${owner ? '#16233c' : '#2e8b6e'}"></label>
          <label>Traço <input id="wb-width" type="range" min="1" max="10" value="3"></label>
          <span class="muted" id="wb-live">● ao vivo</span>
        </div>
        <p class="muted" id="wb-authors"></p>
        ${owner ? `<label for="wb-text">Anotação do quadro</label>
          <textarea id="wb-text" rows="3" maxlength="4000">${esc(boards.whiteboard.text)}</textarea>
          <div class="actions">
            <button class="btn" id="wb-clear" type="button">Apagar desenho de todo mundo</button>
            <button class="btn btn-primary" id="wb-save" type="button">Salvar anotação</button>
          </div>` : `<p>${esc(boards.whiteboard.text) || '<span class="muted">Sem anotação do Kaique.</span>'}</p>
          <p class="muted">Você desenha junto; anotação e apagar o quadro são do Kaique.</p>`}`;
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
    let rev = Number(boards.whiteboard.rev) || 0;
    const redraw = () => {
      wctx.fillStyle = '#fff'; wctx.fillRect(0, 0, wb.width, wb.height);
      wctx.lineCap = 'round'; wctx.lineJoin = 'round';
      for (const stroke of strokes) {
        wctx.strokeStyle = stroke.color || '#16233c';
        wctx.lineWidth = Number(stroke.width) || 3;
        wctx.beginPath();
        (stroke.points || []).forEach(([x, y], i) => {
          const px = x * wb.width; const py = y * wb.height;
          if (i === 0) wctx.moveTo(px, py); else wctx.lineTo(px, py);
        });
        wctx.stroke();
      }
      const authorsEl = $('#wb-authors');
      if (authorsEl) {
        const authors = [...new Set(strokes.map((st) => st.author).filter(Boolean))];
        authorsEl.textContent = authors.length
          ? `Desenharam aqui: ${authors.join(', ')} · ${strokes.length} traço(s)`
          : 'Ninguém desenhou ainda. Comece você.';
      }
    };
    redraw();
    let drawing = null;
    const point = (e) => {
      const rect = wb.getBoundingClientRect();
      return [
        Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
        Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
      ];
    };
    wb.addEventListener('pointerdown', (e) => {
      drawing = {
        id: `stroke-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        color: ($('#wb-color') && $('#wb-color').value) || '#16233c',
        width: Number(($('#wb-width') && $('#wb-width').value) || 3),
        author: owner ? 'Kaique' : (state.guestName || 'Convidado'),
        points: [point(e)],
      };
      strokes.push(drawing);
      try { wb.setPointerCapture(e.pointerId); } catch { /* toque simples */ }
    });
    wb.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      drawing.points.push(point(e));
      redraw();
    });
    const finishStroke = async () => {
      if (!drawing) return;
      const stroke = drawing;
      drawing = null;
      if (stroke.points.length < 2) { strokes = strokes.filter((st) => st !== stroke); redraw(); return; }
      const res = await apiRetry('/api/boards', {
        method: 'POST', body: JSON.stringify({ whiteboardStroke: stroke }),
      }, 3);
      const liveEl = $('#wb-live');
      if (res.ok) {
        rev = Number(res.data.rev) || rev;
        if (liveEl) liveEl.textContent = '● ao vivo — traço salvo';
      } else if (liveEl) {
        liveEl.textContent = '● sem salvar agora — tente de novo';
        toast((res.data && res.data.message) || 'Não consegui salvar o traço.', 'warn');
      }
    };
    wb.addEventListener('pointerup', finishStroke);
    wb.addEventListener('pointercancel', finishStroke);
    // Sincronização ao vivo: busca traços novos a cada 1,5s enquanto o
    // quadro estiver aberto e junta sem apagar o que está desenhando.
    const poll = setInterval(async () => {
      if (!document.body.contains(wb) || !currentPanel
        || currentPanel.kind !== 'objects' || currentPanel.section !== 'quadro') {
        clearInterval(poll);
        return;
      }
      const fresh = await loadBoards();
      if (!fresh || !fresh.whiteboard) {
        const liveEl = $('#wb-live');
        if (liveEl) liveEl.textContent = '● reconectando…';
        return;
      }
      if (fresh.whiteboard.private) return;
      const freshRev = Number(fresh.whiteboard.rev) || 0;
      if (freshRev === rev && !drawing) return;
      const mine = drawing;
      const byId = new Map((fresh.whiteboard.strokes || []).map((st) => [st.id, st]));
      if (mine && !byId.has(mine.id)) byId.set(mine.id, mine);
      strokes = [...byId.values()];
      rev = freshRev;
      redraw();
      const liveEl = $('#wb-live');
      if (liveEl) liveEl.textContent = '● ao vivo';
    }, 1500);
    if (owner) {
      const clearBtn = $('#wb-clear');
      if (clearBtn) clearBtn.addEventListener('click', async () => {
        strokes = []; redraw();
        await saveBoards({ whiteboard: {
          text: $('#wb-text').value, strokes: [], clearStrokes: true,
          meetingId: state.activeMeetingId || null,
        } });
      });
      const saveBtn = $('#wb-save');
      if (saveBtn) saveBtn.addEventListener('click', async () => {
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

const presenceClientId = (window.crypto?.randomUUID
  ? window.crypto.randomUUID()
  : `aba-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
let socialStarted = false;
let presenceLeft = false;

async function heartbeat(extra = {}) {
  if (presenceLeft) return { ok: false, status: 0, data: {} };
  const res = await api('/api/presence', {
    method: 'POST',
    body: JSON.stringify({
      clientId: presenceClientId,
      x: kaique.x, y: kaique.y, dir: kaique.dir, moving: kaique.moving,
      pose: kaique.pose ? kaique.pose.kind : null,
      status: $('#kaique-status').value, appearance: kaique.appearance,
      media: {
        mic: voice.micOn, camera: Boolean(voice.cameraStream),
        screen: Boolean(voice.screenStream),
      },
      room: currentRoom() ? currentRoom().name : 'Corredor', ...extra,
    }),
  });
  if (res.ok) {
    const cutoff = Date.now() - 20_000;
    state.people = (res.data.people || []).filter((person) => Number(person.at || 0) >= cutoff);
    state.myId = res.data.me || state.myId;
  }
  return res;
}

async function leavePresence() {
  if (presenceLeft) return;
  presenceLeft = true;
  disconnectLiveKit();
  const body = JSON.stringify({ action: 'leave', clientId: presenceClientId });
  try {
    if (navigator.sendBeacon) {
      const sent = navigator.sendBeacon('/api/presence',
        new Blob([body], { type: 'application/json' }));
      if (sent) return;
    }
  } catch { /* tenta fetch abaixo */ }
  await fetch('/api/presence', {
    method: 'POST', keepalive: true,
    headers: { 'Content-Type': 'application/json' }, body,
  }).catch(() => {});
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
  if (socialStarted) { heartbeat(); return; }
  socialStarted = true;
  heartbeat();
  pollChat();
  setInterval(() => heartbeat(), 8000);
  setInterval(pollChat, 8000);
  window.addEventListener('pagehide', () => { leavePresence(); });
  window.addEventListener('beforeunload', () => { leavePresence(); });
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

async function openInvitesPanel(resultHtml = '') {
  currentPanel = { kind: 'invites' };
  openPanel('Convites', '<p class="muted">Carregando convites…</p>');
  const res = await apiRetry('/api/invites', {}, 3);
  if (!res.ok) {
    openPanel('Convites', `
      <p class="muted">Não consegui carregar os convites agora.</p>
      <button class="btn btn-primary btn-block" id="invites-retry" type="button">Tentar de novo</button>`);
    $('#invites-retry').addEventListener('click', () => openInvitesPanel(resultHtml));
    return;
  }
  renderInvitesPanel(res.data.invites || [], resultHtml);
}

function renderInvitesPanel(invites, resultHtml = '') {
  currentPanel = { kind: 'invites' };
  const active = invites.filter((i) => !i.revoked && i.expiresAt > Date.now());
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
    <div id="invite-result">${resultHtml}</div>
    <h3>Convites ativos (${active.length})</h3>
    ${active.length
      ? active.map((i) => `
        <div class="chat-msg"><small>${esc(i.label)} · expira ${new Date(i.expiresAt).toLocaleString('pt-BR')}</small>
        <button class="btn btn-small btn-danger" data-revoke="${esc(i.id)}" type="button">Revogar</button></div>`).join('')
      : '<p class="muted">Nenhum convite ativo.</p>'}
  `);
  const copyBtn = $('#copy-invite');
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      const url = copyBtn.dataset.url || '';
      try { await navigator.clipboard.writeText(url); toast('Link copiado.'); } catch { toast(url); }
    });
  }
  $('#invite-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const submit = e.target.querySelector('button[type="submit"]');
    submit.disabled = true;
    const created = await api('/api/invites', {
      method: 'POST',
      body: JSON.stringify({
        action: 'create', label: $('#invite-label').value,
        expiresHours: Number($('#invite-hours').value),
      }),
    });
    submit.disabled = false;
    if (!created.ok) {
      toast(created.data.message || 'Não consegui gerar o convite.', 'warn');
      return;
    }
    const url = `${window.location.origin}${created.data.path}`;
    const html = `<p class="invite-link">${esc(url)}</p>
      <button class="btn btn-block" id="copy-invite" data-url="${esc(url)}" type="button">Copiar link</button>
      ${created.data.configPending ? '<p class="auth-warning">Aviso: sem armazenamento configurado, este convite fica só na memória do servidor e pode cair num redeploy.</p>' : ''}`;
    // Atualiza a lista na hora, mantendo o link recém-gerado visível.
    if (Array.isArray(created.data.invites)) renderInvitesPanel(created.data.invites, html);
    else await openInvitesPanel(html);
    toast('Convite gerado e já aparece na lista.');
  });
  $('#panel-body').querySelectorAll('[data-revoke]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      const revoked = await api('/api/invites', {
        method: 'POST', body: JSON.stringify({ action: 'revoke', id: btn.dataset.revoke }),
      });
      if (!revoked.ok) {
        btn.disabled = false;
        toast(revoked.data.message || 'Não consegui revogar o convite.', 'warn');
        return;
      }
      toast('Convite revogado.');
      if (Array.isArray(revoked.data.invites)) renderInvitesPanel(revoked.data.invites);
      else await openInvitesPanel();
    });
  });
}

function openRoomsPanel() {
  currentPanel = { kind: 'rooms' };
  const people = state.people.filter((p) => p.id !== state.myId);
  openPanel('Salas e pessoas', `
    <h3>Teleportar para uma sala</h3>
    ${[...ROOMS].sort((a, b) => (a.id === 'estudio-podka' ? -1 : b.id === 'estudio-podka' ? 1 : 0)).map((room) => `<button class="participant" type="button" data-teleport="${esc(room.id)}">
      <span class="who"><strong>${room.id === 'estudio-podka' ? '🎙 Estúdio Podka — Ella e Miguel gravam aqui' : esc(room.name)}</strong></span></button>`).join('')}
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
    if (!isGuest()) writeLocal('ella-office:shirt', e.target.value);
    heartbeat();
  });
  $('#room-rug').addEventListener('input', (e) => {
    writeLocal('ella-office:rug', e.target.value);
    const dir = ROOMS.find((r) => r.id === 'diretoria');
    if (dir) dir.rug = e.target.value;
  });
  $('#panel-body').querySelectorAll('[data-teleport]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!teleportToRoom(btn.dataset.teleport)) return;
      closePanel();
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


/* ================= Proximidade (LiveKit ou WebRTC) =================
   Sessão de proximidade separada das mídias: ela só conecta quem está
   perto. Microfone, câmera e tela ligam/desligam de forma independente,
   cada um com sua permissão. Nada é gravado.

   Transporte: se o servidor tiver LiveKit configurado
   (LIVEKIT_URL/API_KEY/API_SECRET, ver /api/livekit), voz/câmera/tela
   passam pelo servidor de mídia do LiveKit Cloud — atravessa rede
   fechada/NAT onde a conexão direta falha. Sem LiveKit (ou se ele
   falhar), cai para o WebRTC direto atual, com sinalização em
   /api/voice. A decisão é tomada uma vez por sessão.

   No LiveKit todo mundo entra na mesma sala, mas o cliente só assina
   (ouve/vê) as trilhas de quem está perto no mapa, com volume por
   distância; afastou, desassina. E só conecta na sala quando há mídia
   ligada de um dos lados e alguém perto — assim não consome os
   minutos do plano gratuito à toa. */
const voice = {
  on: false, micOn: false, stream: null, peers: new Map(), pollTimer: null,
  proxTimer: null, audioCtx: null, localAnalyser: null,
  cameraStream: null, screenStream: null,
  transport: 'unknown', // 'livekit' | 'webrtc' depois da sondagem
  transportPromise: null,
  livekit: null, // { url, token, expiresAt } vindos de /api/livekit
  livekitSdk: null, livekitRoom: null, livekitConnecting: null,
  livekitRemote: new Map(), // identity -> { personId, audioEl, remoteStream, tiles }
  livekitSpeaking: new Set(), // personIds falando agora (LiveKit)
  livekitIdleSince: 0, livekitFailures: [], livekitIntentionalLeave: false,
  livekitFallbackWarned: false,
};
const VOICE_NEAR = 190;
const VOICE_FAR = 270;
// SDK oficial do LiveKit, versão fixa, carregado só quando o servidor
// confirma que há LiveKit configurado (sem ele, nada muda no cliente).
const LIVEKIT_SDK_URL = 'https://cdn.jsdelivr.net/npm/livekit-client@2.26.3/+esm';

async function voiceSignal(to, type, payload) {
  await api('/api/voice', { method: 'POST', body: JSON.stringify({ to, type, payload }) });
}

function voiceButton() { return $('#btn-voice'); }

function proximitySupported() {
  return Boolean(window.RTCPeerConnection && navigator.mediaDevices);
}

function isPersonSpeaking(personId) {
  const peer = voice.peers.get(personId);
  return Boolean((peer && peer.speaking) || voice.livekitSpeaking.has(personId));
}

function localMediaOn() {
  return Boolean(voice.micOn || voice.cameraStream || voice.screenStream);
}

function personMediaOn(person) {
  return Boolean(person && person.media
    && (person.media.mic || person.media.camera || person.media.screen));
}

function personDistance(person) {
  return Math.hypot(person.x - kaique.x, person.y - kaique.y);
}

/* Sonda o servidor uma vez: LiveKit configurado ou WebRTC direto. */
async function probeTransport() {
  if (voice.transport !== 'unknown') return voice.transport;
  if (!voice.transportPromise) {
    voice.transportPromise = (async () => {
      try {
        const res = await api('/api/livekit', {
          method: 'POST',
          body: JSON.stringify({ clientId: presenceClientId }),
        });
        if (res.ok && res.data.configured && res.data.url && res.data.token) {
          voice.livekit = {
            url: res.data.url, token: res.data.token,
            expiresAt: Number(res.data.expiresAt || 0),
          };
          voice.transport = 'livekit';
        } else {
          voice.transport = 'webrtc';
        }
      } catch {
        voice.transport = 'webrtc';
      }
      if (voice.transport === 'webrtc' && voice.on && !voice.pollTimer) {
        voice.pollTimer = setInterval(pollVoiceSignals, 2500);
        pollVoiceSignals();
      }
      voiceProximity();
      return voice.transport;
    })();
  }
  return voice.transportPromise;
}

async function startProximitySession() {
  if (!proximitySupported()) return false;
  if (!voice.on) {
    voice.on = true;
    voice.proxTimer = setInterval(voiceProximity, 1000);
  }
  await probeTransport();
  voiceProximity();
  return true;
}

/* LiveKit falhou de vez nesta sessão: volta pro WebRTC direto sem
   derrubar as mídias locais já ligadas. */
function fallbackToWebRTC() {
  if (voice.transport === 'webrtc') return;
  voice.transport = 'webrtc';
  disconnectLiveKit();
  if (!voice.pollTimer) {
    voice.pollTimer = setInterval(pollVoiceSignals, 2500);
    pollVoiceSignals();
  }
  if (!voice.livekitFallbackWarned) {
    voice.livekitFallbackWarned = true;
    toast('LiveKit não conectou; voz/câmera/tela seguem pela conexão direta.', 'warn');
  }
  voiceProximity();
}

async function freshLiveKitToken() {
  if (voice.livekit && voice.livekit.expiresAt > Date.now() + 60_000) {
    return voice.livekit;
  }
  const res = await api('/api/livekit', {
    method: 'POST',
    body: JSON.stringify({ clientId: presenceClientId }),
  });
  if (!res.ok || !res.data.configured || !res.data.token) {
    throw new Error('livekit_not_configured');
  }
  voice.livekit = {
    url: res.data.url, token: res.data.token,
    expiresAt: Number(res.data.expiresAt || 0),
  };
  return voice.livekit;
}

function livekitPersonId(participant) {
  try {
    const metadata = JSON.parse(participant.metadata || '{}');
    if (metadata.personId) return String(metadata.personId);
  } catch { /* metadata é opcional */ }
  return String(participant.identity || '').split(':')[0];
}

function cleanupLiveKitRemote(identity) {
  const remote = voice.livekitRemote.get(identity);
  if (!remote) return;
  if (remote.audioEl) { remote.audioEl.srcObject = null; remote.audioEl.remove(); }
  for (const tile of remote.tiles.values()) tile.remove();
  voice.livekitRemote.delete(identity);
  refreshVideoDock();
}

function cleanupLiveKitRoom() {
  for (const identity of [...voice.livekitRemote.keys()]) cleanupLiveKitRemote(identity);
  voice.livekitSpeaking.clear();
  voice.livekitRoom = null;
  voice.livekitIdleSince = 0;
}

function noteLiveKitFailure() {
  const now = Date.now();
  voice.livekitFailures = voice.livekitFailures.filter((at) => now - at < 60_000);
  voice.livekitFailures.push(now);
  if (voice.livekitFailures.length >= 2) fallbackToWebRTC();
}

async function connectLiveKit() {
  if (voice.livekitRoom || voice.livekitConnecting) return voice.livekitConnecting;
  voice.livekitConnecting = (async () => {
    let room = null;
    try {
      if (!voice.livekitSdk) {
        voice.livekitSdk = await import(LIVEKIT_SDK_URL);
      }
      const { Room, RoomEvent } = voice.livekitSdk;
      const { url, token } = await freshLiveKitToken();
      room = new Room({ adaptiveStream: true, dynacast: true });
      room
        .on(RoomEvent.TrackSubscribed, handleLiveKitTrackSubscribed)
        .on(RoomEvent.TrackUnsubscribed, handleLiveKitTrackUnsubscribed)
        .on(RoomEvent.TrackPublished, (publication, participant) => {
          publication.setSubscribed(livekitShouldSubscribe(participant));
        })
        .on(RoomEvent.ParticipantDisconnected, (participant) => {
          cleanupLiveKitRemote(participant.identity);
        })
        .on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
          voice.livekitSpeaking = new Set(
            speakers.filter((speaker) => livekitShouldSubscribe(speaker))
              .map((speaker) => livekitPersonId(speaker)),
          );
        })
        .on(RoomEvent.Disconnected, () => {
          const intentional = voice.livekitIntentionalLeave;
          voice.livekitIntentionalLeave = false;
          cleanupLiveKitRoom();
          if (!intentional && voice.transport === 'livekit') {
            // Token vencido ou queda de rede: a proximidade tenta
            // reconectar com token novo; falhando de novo, WebRTC.
            noteLiveKitFailure();
            voiceProximity();
          }
        });
      // autoSubscribe desligado: quem manda é a proximidade no mapa.
      await room.connect(url, token, { autoSubscribe: false });
      voice.livekitRoom = room;
      voice.livekitFailures = [];
      await publishLocalTracksToLiveKit();
      updateLiveKitSubscriptions();
      room.startAudio().catch(() => { /* autoplay depende do aparelho */ });
      return true;
    } catch {
      if (room) room.disconnect().catch(() => {});
      cleanupLiveKitRoom();
      noteLiveKitFailure();
      return false;
    } finally {
      voice.livekitConnecting = null;
    }
  })();
  return voice.livekitConnecting;
}

function disconnectLiveKit() {
  const room = voice.livekitRoom;
  if (!room) return;
  voice.livekitIntentionalLeave = true;
  cleanupLiveKitRoom();
  room.disconnect().catch(() => {});
}

function livekitShouldSubscribe(participant) {
  const personId = livekitPersonId(participant);
  if (!personId || personId === state.myId) return false;
  const person = state.people.find((p) => p.id === personId);
  return Boolean(person && canHearPerson(person) && personDistance(person) <= VOICE_NEAR);
}

function updateLiveKitSubscriptions() {
  const room = voice.livekitRoom;
  if (!room) return;
  for (const participant of room.remoteParticipants.values()) {
    const personId = livekitPersonId(participant);
    const person = state.people.find((p) => p.id === personId);
    const dist = person ? personDistance(person) : Infinity;
    const audible = person ? canHearPerson(person) : false;
    const near = personId !== state.myId && audible && dist <= VOICE_NEAR;
    const far = personId === state.myId || !audible || dist > VOICE_FAR;
    for (const publication of participant.trackPublications.values()) {
      if (near && !publication.isSubscribed) publication.setSubscribed(true);
      else if (far && publication.isSubscribed) publication.setSubscribed(false);
    }
    const remote = voice.livekitRemote.get(participant.identity);
    if (remote && remote.audioEl && Number.isFinite(dist)) {
      remote.audioEl.volume = Math.max(0.08, Math.min(1, 1.25 - dist / VOICE_FAR));
    }
    if (far) cleanupLiveKitRemote(participant.identity);
  }
}

function handleLiveKitTrackSubscribed(track, publication, participant) {
  if (!livekitShouldSubscribe(participant)) {
    publication.setSubscribed(false);
    return;
  }
  const personId = livekitPersonId(participant);
  const person = state.people.find((p) => p.id === personId);
  const label = person ? person.name : (participant.name || 'Perto de você');
  let remote = voice.livekitRemote.get(participant.identity);
  if (!remote) {
    remote = { personId, audioEl: null, remoteStream: null, tiles: new Map() };
    voice.livekitRemote.set(participant.identity, remote);
  }
  if (track.kind === 'audio') {
    const element = track.attach();
    element.autoplay = true;
    const dist = person ? personDistance(person) : VOICE_NEAR;
    element.volume = Math.max(0.08, Math.min(1, 1.25 - dist / VOICE_FAR));
    document.body.appendChild(element);
    remote.audioEl = element;
    remote.remoteStream = element.srcObject
      || new MediaStream([track.mediaStreamTrack]);
    return;
  }
  if (track.kind === 'video') {
    const { Track } = voice.livekitSdk;
    const isScreen = publication.source === Track.Source.ScreenShare;
    const tileId = `livekit-${participant.identity}-${publication.source || track.sid}`;
    const tile = videoTile(tileId, isScreen ? `${label} · tela` : label,
      new MediaStream([track.mediaStreamTrack]), { screen: isScreen });
    if (tile) remote.tiles.set(tileId, tile);
  }
}

function handleLiveKitTrackUnsubscribed(track, publication, participant) {
  track.detach().forEach((element) => element.remove());
  const remote = voice.livekitRemote.get(participant.identity);
  if (!remote) return;
  if (track.kind === 'audio') {
    remote.audioEl = null;
    remote.remoteStream = null;
  }
  const tileId = `livekit-${participant.identity}-${publication.source || track.sid}`;
  const tile = remote.tiles.get(tileId);
  if (tile) { tile.remove(); remote.tiles.delete(tileId); }
  if (!remote.audioEl && !remote.tiles.size) {
    voice.livekitRemote.delete(participant.identity);
  }
  refreshVideoDock();
}

function localTrackSources() {
  const sources = [];
  if (voice.stream) sources.push(['microphone', voice.stream]);
  if (voice.cameraStream) sources.push(['camera', voice.cameraStream]);
  if (voice.screenStream) sources.push(['screen', voice.screenStream]);
  return sources;
}

async function publishLiveKitTrack(track, kind) {
  const room = voice.livekitRoom;
  if (!room || !voice.livekitSdk) return;
  const { Track } = voice.livekitSdk;
  const source = {
    microphone: Track.Source.Microphone,
    camera: Track.Source.Camera,
    screen: Track.Source.ScreenShare,
  }[kind];
  await room.localParticipant.publishTrack(track, {
    name: kind, source, simulcast: kind !== 'microphone',
  });
}

async function publishLocalTracksToLiveKit() {
  for (const [kind, stream] of localTrackSources()) {
    for (const track of stream.getTracks()) {
      await publishLiveKitTrack(track, kind).catch(() => {});
    }
  }
}

/* Liga uma trilha local no transporte atual (LiveKit ou peers WebRTC).
   No LiveKit, se a sala ainda não conectou (ninguém perto), a trilha
   é publicada quando a proximidade conectar. */
async function attachLocalTrack(track, stream, kind) {
  if (voice.transport === 'livekit') {
    if (voice.livekitRoom) await publishLiveKitTrack(track, kind).catch(() => {});
    return;
  }
  for (const [id, peer] of voice.peers) {
    peer.pc.addTrack(track, stream);
    renegotiatePeer(id, peer);
  }
}

function detachLocalTrack(track) {
  if (voice.transport === 'livekit') {
    if (voice.livekitRoom) {
      voice.livekitRoom.localParticipant.unpublishTrack(track, false).catch(() => {});
    }
    return;
  }
  for (const [id, peer] of voice.peers) {
    const sender = peer.pc.getSenders().find((item) => item.track === track);
    if (sender) {
      try { peer.pc.removeTrack(sender); } catch { /* já removida */ }
      renegotiatePeer(id, peer);
    }
  }
}

function updateVoiceButton() {
  const btn = voiceButton();
  if (!btn) return;
  btn.classList.toggle('voice-on', voice.micOn);
  if (!voice.micOn) btn.classList.remove('voice-speaking');
  btn.setAttribute('aria-pressed', String(voice.micOn));
  btn.textContent = voice.micOn ? '🎙️ Voz ligada' : '🎙️ Voz';
}

async function toggleVoice() {
  if (voice.micOn) { stopMicrophone(); return; }
  if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
    toast('Este navegador não suporta voz por proximidade (WebRTC/microfone).', 'warn');
    return;
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
  } catch {
    toast('Microfone não liberado. Permita o microfone no navegador para usar a voz.', 'warn');
    return;
  }
  if (!(await startProximitySession())) {
    stream.getTracks().forEach((track) => track.stop());
    toast('Este navegador não suporta conexão por proximidade (WebRTC).', 'warn');
    return;
  }
  voice.stream = stream;
  voice.micOn = true;
  for (const track of stream.getTracks()) {
    track.addEventListener('ended', () => stopMicrophone(false));
    await attachLocalTrack(track, stream, 'microphone');
  }
  updateVoiceButton();
  setupLocalSpeaking();
  heartbeat();
  voiceProximity();
  toast('Voz ligada. Chegue perto de alguém presente para conversar; afaste para silenciar.');
}

function stopMicrophone(announce = true) {
  const stream = voice.stream;
  voice.stream = null;
  voice.micOn = false;
  voice.localAnalyser = null;
  if (stream) {
    for (const track of stream.getTracks()) {
      detachLocalTrack(track);
      track.stop();
    }
  }
  updateVoiceButton();
  heartbeat();
  voiceProximity();
  if (announce) {
    toast(voice.cameraStream || voice.screenStream
      ? 'Voz desligada. Câmera/tela continuam ligadas.'
      : 'Voz desligada.');
  }
}

function setupLocalSpeaking() {
  if (!voice.stream) return;
  try {
    voice.audioCtx = voice.audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const source = voice.audioCtx.createMediaStreamSource(voice.stream);
    voice.localAnalyser = voice.audioCtx.createAnalyser();
    voice.localAnalyser.fftSize = 512;
    source.connect(voice.localAnalyser);
    const data = new Uint8Array(voice.localAnalyser.frequencyBinCount);
    const tick = () => {
      if (!voice.micOn || !voice.localAnalyser) return;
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
  if (peer.videoTile) peer.videoTile.remove();
  voice.peers.delete(id);
  refreshVideoDock();
}

/* Janelinha de vídeo (local ou de quem está perto) no canto do mapa. */
function videoTile(id, label, stream, { local = false, screen = false } = {}) {
  const dock = $('#video-dock');
  if (!dock) return null;
  let tile = dock.querySelector(`[data-video-tile="${CSS.escape(id)}"]`);
  if (!tile) {
    tile = document.createElement('div');
    tile.className = 'video-tile';
    tile.dataset.videoTile = id;
    tile.innerHTML = '<video autoplay playsinline></video><span></span>';
    dock.appendChild(tile);
  }
  tile.classList.toggle('local', local);
  tile.classList.toggle('screen', screen);
  const video = tile.querySelector('video');
  video.muted = local;
  if (video.srcObject !== stream) video.srcObject = stream;
  video.play().catch(() => {});
  tile.querySelector('span').textContent = label;
  refreshVideoDock();
  return tile;
}

function removeVideoTile(id) {
  const tile = document.querySelector(`[data-video-tile="${CSS.escape(id)}"]`);
  if (tile) tile.remove();
  refreshVideoDock();
}

function refreshVideoDock() {
  const dock = $('#video-dock');
  if (dock) dock.hidden = !dock.children.length;
}

async function renegotiatePeer(id, peer) {
  if (peer.pc.signalingState !== 'stable') return;
  try {
    const offer = await peer.pc.createOffer();
    await peer.pc.setLocalDescription(offer);
    await voiceSignal(id, 'offer', peer.pc.localDescription.toJSON());
  } catch { /* proximidade tenta de novo */ }
}

/* Câmera e tela por proximidade, independentes do microfone.
   Só ligam com permissão explícita; nada é gravado. Com LiveKit
   configurado passam pelo servidor de mídia; sem ele, WebRTC direto
   (em rede muito fechada pode não conectar). */
async function toggleMedia(kind) {
  const key = kind === 'camera' ? 'cameraStream' : 'screenStream';
  if (voice[key]) { stopMedia(kind, true); return; }
  if (!proximitySupported()
    || (kind === 'camera' && !navigator.mediaDevices.getUserMedia)
    || (kind === 'screen' && !navigator.mediaDevices.getDisplayMedia)) {
    toast(kind === 'camera'
      ? 'Este navegador não suporta câmera por proximidade.'
      : 'Este navegador não suporta compartilhar tela.', 'warn');
    return;
  }
  let stream;
  try {
    stream = kind === 'camera'
      ? await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 400 } } })
      : await navigator.mediaDevices.getDisplayMedia({ video: true });
  } catch {
    toast(kind === 'camera'
      ? 'Câmera não liberada. Permita a câmera no navegador para aparecer no vídeo.'
      : 'Compartilhamento de tela cancelado ou não suportado neste aparelho.', 'warn');
    return;
  }
  // Só a sessão de proximidade é necessária — microfone não é pedido.
  if (!(await startProximitySession())) {
    stream.getTracks().forEach((track) => track.stop());
    toast('Este navegador não suporta conexão por proximidade (WebRTC).', 'warn');
    return;
  }
  voice[key] = stream;
  for (const track of stream.getTracks()) {
    track.addEventListener('ended', () => stopMedia(kind, true));
    await attachLocalTrack(track, stream, kind);
  }
  videoTile(`local-${kind}`, kind === 'camera' ? 'Você' : 'Sua tela', stream,
    { local: kind === 'camera', screen: kind === 'screen' });
  updateMediaButton(kind);
  heartbeat();
  voiceProximity();
  toast(kind === 'camera'
    ? 'Câmera ligada. Quem estiver perto vê você; afaste para sair do vídeo.'
    : 'Tela compartilhada com quem estiver perto. Toque em Tela de novo para parar.');
}

function stopMedia(kind) {
  const key = kind === 'camera' ? 'cameraStream' : 'screenStream';
  const stream = voice[key];
  if (!stream) return;
  voice[key] = null;
  for (const track of stream.getTracks()) {
    detachLocalTrack(track);
    track.stop();
  }
  removeVideoTile(`local-${kind}`);
  updateMediaButton(kind);
  heartbeat();
  voiceProximity();
}

function updateMediaButton(kind) {
  const btn = $(kind === 'camera' ? '#btn-camera' : '#btn-screen');
  if (!btn) return;
  const on = Boolean(voice[kind === 'camera' ? 'cameraStream' : 'screenStream']);
  btn.classList.toggle('media-on', on);
  btn.setAttribute('aria-pressed', String(on));
  btn.textContent = kind === 'camera'
    ? (on ? '📷 Câmera ligada' : '📷 Câmera')
    : (on ? '🖥️ Tela ligada' : '🖥️ Tela');
}

function createVoicePeer(id) {
  const pc = new RTCPeerConnection({
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  });
  const peer = { pc, audioEl: null, videoTile: null, speaking: false, pendingIce: [], remoteStream: null };
  // Recebe áudio/vídeo mesmo sem ligar microfone/câmera deste lado.
  try {
    pc.addTransceiver('audio', { direction: 'recvonly' });
    pc.addTransceiver('video', { direction: 'recvonly' });
  } catch { /* navegadores antigos negociam pelas trilhas */ }
  if (voice.stream) {
    for (const track of voice.stream.getTracks()) pc.addTrack(track, voice.stream);
  }
  for (const stream of [voice.cameraStream, voice.screenStream]) {
    if (stream) for (const track of stream.getTracks()) pc.addTrack(track, stream);
  }
  pc.onicecandidate = (e) => {
    if (e.candidate) voiceSignal(id, 'ice', e.candidate.toJSON()).catch(() => {});
  };
  pc.ontrack = (e) => {
    if (e.track.kind === 'video') {
      const person = state.people.find((p) => p.id === id);
      peer.videoTile = videoTile(`peer-${id}`, person ? person.name : 'Perto de você', e.streams[0]);
      e.track.addEventListener('ended', () => {
        if (peer.videoTile) peer.videoTile.remove();
        peer.videoTile = null;
        refreshVideoDock();
      });
      return;
    }
    peer.remoteStream = e.streams[0];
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
      toast('A conexão de proximidade com uma pessoa caiu (rede/NAT). Chegue perto de novo para tentar outra vez.', 'warn');
      closeVoicePeer(id, peer);
    }
  };
  voice.peers.set(id, peer);
  return peer;
}

/* Proximidade no LiveKit: conecta na sala só quando alguém perto tem
   mídia ligada (ou eu tenho e há alguém perto para ouvir/ver), assina
   só quem está perto e desconecta depois de 10s sem ninguém por perto
   com mídia — economiza os minutos do plano gratuito. */
function livekitProximity() {
  const others = state.people.filter((p) => p.id !== state.myId);
  const near = others.filter((person) => canHearPerson(person) && personDistance(person) <= VOICE_NEAR);
  const withinFar = others.filter((person) => canHearPerson(person) && personDistance(person) <= VOICE_FAR);
  const wanted = near.length > 0
    && (localMediaOn() || near.some((person) => personMediaOn(person)));
  const stillWanted = withinFar.length > 0
    && (localMediaOn() || withinFar.some((person) => personMediaOn(person)));

  if (wanted && !voice.livekitRoom && !voice.livekitConnecting) {
    connectLiveKit();
  }
  if (voice.livekitRoom) {
    updateLiveKitSubscriptions();
    if (stillWanted) {
      voice.livekitIdleSince = 0;
    } else if (!voice.livekitIdleSince) {
      voice.livekitIdleSince = Date.now();
    } else if (Date.now() - voice.livekitIdleSince > 10_000) {
      disconnectLiveKit();
    }
  }
}

async function voiceProximity() {
  if (!voice.on || voice.transport === 'unknown') return;
  if (voice.transport === 'livekit') {
    livekitProximity();
    return;
  }
  const others = state.people.filter((p) => p.id !== state.myId);
  for (const person of others) {
    const dist = Math.hypot(person.x - kaique.x, person.y - kaique.y);
    const peer = voice.peers.get(person.id);
    if (canHearPerson(person) && dist <= VOICE_NEAR && !peer) {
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
      if (!canHearPerson(person) || dist > VOICE_FAR) {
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
  if (!voice.on || voice.transport !== 'webrtc') return;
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
  if (isGuest() && state.guestAppearance) {
    kaique.appearance = { ...kaique.appearance, ...state.guestAppearance };
  } else if (!isGuest()) {
    const savedShirt = readLocal('ella-office:shirt', null);
    if (savedShirt) kaique.appearance.shirt = savedShirt;
  }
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
    for (const id of ['btn-live', 'btn-tasks', 'btn-approvals', 'btn-meetings', 'btn-new-agent', 'btn-invites', 'btn-podka-test', 'btn-notify', 'btn-order', 'btn-ideas', 'btn-gallery', 'btn-furniture', 'btn-connectors']) {
      document.getElementById(id).hidden = true;
    }
    document.querySelector('.kaique-status strong').textContent = state.guestName || 'Convidado';
    const avatarEl = document.querySelector('.kaique-avatar');
    const initial = document.createElement('span');
    initial.className = 'kaique-avatar';
    initial.textContent = (state.guestName || 'C').slice(0, 1).toUpperCase();
    avatarEl.replaceWith(initial);
    if (!saved) { kaique.x = 16 * TILE; kaique.y = 44 * TILE; camera.x = kaique.x; camera.y = kaique.y; }
  }
  const ok = await loadOfficeData();
  if (!ok) return;
  await loadCustomFurniture();
  startSocial();
  // Proximidade sem pedir microfone/câmera: sonda LiveKit x WebRTC e
  // conecta quando alguém perto ligar mídia (ou eu ligar a minha).
  startProximitySession();
  if (state.inviteNotice) {
    toast(state.inviteNotice, 'warn');
    state.inviteNotice = '';
  }
  if (state.configPending) {
    toast('Você entrou. O armazenamento do servidor ainda não está configurado, então tarefas ainda não salvam.', 'warn');
  }
  // Se havia reunião em andamento, recoloca todo mundo na mesa.
  const active = state.meetings.find((m) => m.id === state.activeMeetingId);
  if (active) {
    const seats = meetingSeats();
    const ordered = ['ella', ...(active.participants || []).filter((id) => id !== 'ella')];
    ordered.forEach((agentId, i) => {
      const agent = agentId === 'miguel' ? miguel : state.agents.find((a) => a.id === agentId);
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
    await refreshMeetings();
    loadCustomFurniture();
    const playingAudio = [...document.querySelectorAll('#panel-body audio')]
      .some((audio) => !audio.paused && !audio.ended);
    const editingPanel = document.activeElement
      && $('#panel-body').contains(document.activeElement)
      && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName);
    if (!$('#panel').hidden && currentPanel && !playingAudio && !editingPanel
      && ['tasks', 'approvals', 'participants', 'podka', 'live', 'agent', 'gallery', 'order-status'].includes(currentPanel.kind)) {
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
      state.guestAppearance = res.data.appearance || null;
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
      state.guestAppearance = res.data.guestAppearance || null;
      if (inviteToken) {
        state.inviteNotice = 'Você já está como convidado neste navegador. Este link de convite não foi usado de novo; para entrar com outro nome, saia primeiro ou abra numa janela anônima.';
        window.history.replaceState({}, '', window.location.pathname);
      }
      enterOffice();
    } else if (inviteToken && res.data.passwordConfigured && res.data.authenticated) {
      state.inviteNotice = 'Você abriu um link de convite já logado como Admin (Kaique), então entrou como dono e o convite não foi consumido. Para testar como convidado, abra o link numa janela anônima ou em outro aparelho.';
      window.history.replaceState({}, '', window.location.pathname);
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
