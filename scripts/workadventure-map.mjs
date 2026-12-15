// Mapa do Ella Office no WorkAdventure, gerado por código para o visual
// ser reproduzível no build: salas organizadas e legíveis, móveis
// completos, placas, logos Decode/Podka, plantas e luz acolhedora.
// Os 32 agentes mantêm personagem próprio, área de status e delegação
// pela ponte sanitizada (script.js). Sem custo e sem asset de terceiro.
import { CHARACTERS } from './workadventure-characters.mjs';
import { TILE, TILE_COUNT, TILE_COLUMNS, COLLIDING_TILES } from './workadventure-tiles.mjs';

export const MAP_W = 64;
export const MAP_H = 44;

const NAMES = {
  ella: ['Ella Ribeiro', 'Diretoria'], bia: ['Bia', 'Atendimento e Vendas'],
  rafa: ['Rafa', 'Atendimento e Vendas'], camila: ['Camila', 'Atendimento e Vendas'],
  diego: ['Diego', 'Atendimento e Vendas'], paula: ['Paula', 'Atendimento e Vendas'],
  igor: ['Igor', 'Atendimento e Vendas'], leo: ['Léo', 'Marketing e Conteúdo'],
  nina: ['Nina', 'Marketing e Conteúdo'], gabi: ['Gabi', 'Marketing e Conteúdo'],
  enzo: ['Enzo', 'Marketing e Conteúdo'], julia: ['Júlia', 'Marketing e Conteúdo'],
  caio: ['Caio', 'Marketing e Conteúdo'], teo: ['Téo', 'Produção e Personalizados'],
  maya: ['Maya', 'Produção e Personalizados'], ruan: ['Ruan', 'Produção e Personalizados'],
  alice: ['Alice', 'Produção e Personalizados'], bruno: ['Bruno', 'Produção e Personalizados'],
  sofia: ['Sofia', 'Produção e Personalizados'], ivo: ['Ivo', 'Tecnologia e Projetos'],
  sara: ['Sara', 'Tecnologia e Projetos'], pedro: ['Pedro', 'Tecnologia e Projetos'],
  larissa: ['Larissa', 'Tecnologia e Projetos'], felipe: ['Felipe', 'Tecnologia e Projetos'],
  marina: ['Marina', 'Tecnologia e Projetos'], otto: ['Otto', 'Financeiro e Organização'],
  lina: ['Lina', 'Financeiro e Organização'], andre: ['André', 'Financeiro e Organização'],
  beatriz: ['Beatriz', 'Financeiro e Organização'], thiago: ['Thiago', 'Financeiro e Organização'],
  renata: ['Renata', 'Financeiro e Organização'], miguel: ['Miguel Costa', 'Estúdio Podka'],
};

// Pods por departamento: 6 agentes em duas fileiras de 3, mesa com
// monitor na frente de cada um, tapete e placa do departamento.
const PODS = [
  { dept: 'Atendimento e Vendas', x: 2, y: 15, rug: 'rugPink', divider: 'dividerPink', sign: 'signAtendimento', monitor: 'deskMonitor', ids: ['bia', 'rafa', 'camila', 'diego', 'paula', 'igor'] },
  { dept: 'Marketing e Conteúdo', x: 17, y: 15, rug: 'rugPurple', divider: 'dividerPurple', sign: 'signMarketing', monitor: 'deskMonitorDesign', ids: ['leo', 'nina', 'gabi', 'enzo', 'julia', 'caio'] },
  { dept: 'Produção e Personalizados', x: 32, y: 15, rug: 'rugOrange', divider: 'dividerOrange', sign: 'signProducao', monitor: 'deskMonitor', ids: ['teo', 'maya', 'ruan', 'alice', 'bruno', 'sofia'] },
  { dept: 'Tecnologia e Projetos', x: 47, y: 15, rug: 'rugNavy', divider: 'dividerCyan', sign: 'signTecnologia', monitor: 'deskMonitorChart', ids: ['ivo', 'sara', 'pedro', 'larissa', 'felipe', 'marina'] },
  { dept: 'Financeiro e Organização', x: 2, y: 23, rug: 'rugTeal', divider: 'dividerTeal', sign: 'signFinanceiro', monitor: 'deskMonitorChart', ids: ['otto', 'lina', 'andre', 'beatriz', 'thiago', 'renata'] },
];

export const AGENT_POSITIONS = { ella: [20, 6], miguel: [34, 7] };
for (const pod of PODS) {
  pod.ids.forEach((id, i) => {
    const col = [2, 6, 10][i % 3];
    const row = i < 3 ? 2 : 4;
    AGENT_POSITIONS[id] = [pod.x + col, pod.y + row];
  });
}

export function agentsJson() {
  return CHARACTERS.map((c) => ({
    id: c.id,
    name: NAMES[c.id][0],
    department: NAMES[c.id][1],
    x: AGENT_POSITIONS[c.id][0],
    y: AGENT_POSITIONS[c.id][1],
    appearance: {
      skin: c.skin, hair: c.hair, shirt: c.shirt, pants: c.pants,
      shoes: c.shoes, hairStyle: c.hairStyle, accessory: c.accessory,
    },
    look: c.look,
  }));
}

export function buildMap() {
  const W = MAP_W, H = MAP_H;
  const layers = {
    floor: new Array(W * H).fill(0),
    decor: new Array(W * H).fill(0),
    furniture: new Array(W * H).fill(0),
    characters: new Array(W * H).fill(0),
    start: new Array(W * H).fill(0),
    overhead: new Array(W * H).fill(0),
  };
  const set = (layer, x, y, tile) => {
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    layers[layer][y * W + x] = typeof tile === 'string' ? TILE[tile] : tile;
  };
  const fill = (layer, x, y, w, h, tile) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) set(layer, i, j, tile);
  };
  const put = (x, y, tile) => set('furniture', x, y, tile);
  const row = (x, y, tiles) => tiles.forEach((t, i) => { if (t) put(x + i, y, t); });

  // ----- base: jardim fora, madeira dentro -----
  fill('floor', 0, 0, W, H, 'grass');
  fill('floor', 1, 1, 62, 41, 'corridorWood');
  for (let x = 0; x < W; x += 3) { set('floor', x, 0, 'flowers'); set('floor', x + 1, H - 1, 'flowers'); }
  fill('floor', 0, 0, 1, H, 'grassDark'); fill('floor', W - 1, 0, 1, H, 'grassDark');

  // ----- pisos por ambiente (leitura fácil do mapa) -----
  fill('floor', 2, 2, 12, 9, 'woodWarm');            // Big Boss
  fill('floor', 15, 2, 12, 9, 'carpetPurple');       // Diretoria
  fill('floor', 28, 2, 14, 9, 'woodDarkFloor');      // Podka
  fill('floor', 43, 2, 19, 9, 'carpetTeal');         // Reunião
  fill('floor', 2, 14, 60, 16, 'woodPale');          // open plan
  fill('floor', 2, 32, 18, 9, 'carpetGreen');        // Descanso
  fill('floor', 21, 32, 20, 9, 'kitchenTile');       // Refeitório
  fill('floor', 42, 32, 20, 9, 'grass');             // Área verde
  fill('floor', 44, 34, 16, 5, 'deck');
  for (let x = 42; x < 62; x += 2) set('floor', x, 32, 'flowers');
  set('floor', 51, 40, 'stonePath'); set('floor', 51, 39, 'stonePath'); set('floor', 51, 38, 'stonePath');

  // tapetes e luz acolhedora (camada decor, sem colisão)
  fill('decor', 4, 4, 8, 5, 'rugNavy');
  fill('decor', 17, 4, 8, 5, 'rugPurple');
  fill('decor', 30, 5, 10, 4, 'rugOrange');
  fill('decor', 46, 4, 13, 6, 'rugTeal');
  fill('decor', 4, 12, 56, 1, 'carpetRunner');
  fill('decor', 4, 30, 56, 1, 'carpetRunner');
  set('decor', 7, 10, 'welcomeMat'); set('decor', 20, 10, 'welcomeMat');
  set('decor', 34, 10, 'welcomeMat'); set('decor', 52, 10, 'welcomeMat');
  for (const [x, y] of [[7, 6], [20, 6], [34, 6], [52, 6], [23, 26], [38, 26], [10, 36], [31, 36], [52, 36]]) {
    set('decor', x, y, 'glow');
  }

  // ----- paredes -----
  const wallH = (x, y, w, tile = 'wallCream') => fill('furniture', x, y, w, 1, tile);
  const wallV = (x, y, h, tile = 'wallSide') => fill('furniture', x, y, 1, h, tile);
  wallH(1, 1, 62); wallH(1, 41, 62);
  wallV(1, 1, 41); wallV(62, 1, 41);
  wallH(1, 11, 62);                       // parede das salas de cima
  wallV(14, 1, 11); wallV(27, 1, 11); wallV(42, 1, 11);
  wallH(1, 31, 62);                       // parede das salas de baixo
  wallV(20, 31, 11); wallV(41, 31, 11);
  // vidro no corredor: dá para ver as salas sem entrar
  for (const x of [3, 4, 10, 11, 16, 17, 23, 24, 29, 30, 38, 39, 45, 46, 58, 59]) put(x, 11, 'glassWall');
  for (const x of [4, 5, 15, 16, 24, 25, 36, 37, 45, 46, 57, 58]) put(x, 31, 'glassWall');
  // portas (sem colisão)
  for (const x of [7, 20, 34, 52]) put(x, 11, 'door');
  for (const x of [10, 31, 51]) put(x, 31, 'door');
  // placas ao lado das portas
  put(6, 11, 'signBigBoss'); put(19, 11, 'signDiretoria');
  put(33, 11, 'signPodka'); put(51, 11, 'signReuniao');
  put(9, 31, 'signDescanso'); put(30, 31, 'signRefeitorio');

  // ----- Sala do Big Boss (Kaique nasce aqui: 7,8) -----
  row(2, 2, ['bookshelf', 'window', 'window', 'signBigBoss', 'decodeLogo', 'neonStrip', 'window', 'window', 'trophy', 'plantWall', 'bookshelf', 'cabinet']);
  row(5, 4, ['deskMonitor', 'desk', 'deskLaptop']);
  put(7, 5, 'chairNavy');
  row(3, 9, ['sofaLeft', 'sofaMid', 'sofaRight']); put(7, 9, 'sideTable');
  put(11, 9, 'lampFloor'); put(12, 9, 'plantBig'); put(2, 6, 'plantSmall'); put(12, 5, 'plantSmall');
  put(10, 7, 'armchair'); put(3, 7, 'booksStack');
  put(11, 6, 'tableRound'); put(3, 4, 'plantBig'); put(12, 7, 'bookshelf');
  put(2, 5, 'bookshelf'); put(2, 8, 'cabinet'); put(12, 4, 'cabinet');
  put(10, 8, 'chairNavy'); put(4, 8, 'armchair'); put(9, 9, 'booksStack');

  // ----- Diretoria (Ella) -----
  row(15, 2, ['decodeLogo', 'window', 'posterSunset', 'signDiretoria', 'tvDecode', 'window', 'kanban', 'plantWall', 'bookshelf', 'cabinet', 'window', 'posterTeal']);
  row(18, 5, ['deskMonitorDesign', 'desk', 'deskMonitor']);
  // Ella em (20,6), atrás da mesa
  row(16, 9, ['sofaLeft', 'sofaMid', 'sofaRight']); put(20, 9, 'sideTable');
  put(24, 9, 'lampFloor'); put(25, 9, 'plantBig'); put(15, 6, 'plantSmall'); put(25, 5, 'plantSmall');
  put(23, 7, 'armchair'); put(16, 7, 'trophy');
  put(18, 7, 'chairPurple'); put(22, 7, 'chairPurple'); put(25, 7, 'tableRound');
  put(15, 4, 'bookshelf'); put(15, 8, 'cabinet'); put(26, 4, 'bookshelf'); put(26, 8, 'plantBig');
  put(17, 5, 'plantBig'); put(24, 5, 'lampFloor');

  // ----- Estúdio Podka (Miguel em 34,7) -----
  row(28, 2, ['acousticDark', 'acousticOrange', 'podkaLogo', 'acousticBlue', 'onAir', 'acousticOrange', 'acousticDark', 'acousticBlue', 'posterSunset', 'acousticDark', 'acousticOrange', 'acousticBlue', 'acousticDark', 'acousticOrange']);
  wallV(28, 3, 7, 'acousticDark'); wallV(41, 3, 7, 'acousticDark');
  row(32, 6, ['podcastTable', 'podcastTable', 'podcastTable', 'podcastTable', 'podcastTable']);
  put(31, 6, 'micLeft'); put(37, 6, 'micRight');
  put(32, 7, 'chairOrange'); // lugar da Ella ao lado do Miguel
  put(30, 9, 'camera'); put(38, 9, 'ringLight');
  row(29, 9, ['sofaGreenLeft', 'sofaGreenMid']); put(39, 5, 'plantSmall'); put(29, 5, 'guitar');
  put(40, 9, 'lampFloor'); put(35, 9, 'sideTable'); put(37, 9, 'beanbagGold');
  put(29, 4, 'bookshelf'); put(40, 4, 'cabinet'); put(30, 7, 'armchair'); put(39, 7, 'armchair');

  // ----- Sala de Reunião (mesa para a equipe toda) -----
  row(43, 2, ['window', 'window', 'whiteboard', 'signReuniao', 'tvChart', 'tvDecode', 'clock', 'window', 'window', 'kanban', 'posterTeal', 'window', 'window', 'plantWall', 'bookshelf', 'cabinet', 'window', 'window', 'window']);
  row(47, 6, ['meetingLeft', 'meetingMid', 'meetingMid', 'meetingMid', 'meetingMid', 'meetingMid', 'meetingMid', 'meetingMid', 'meetingRight']);
  for (let x = 47; x <= 55; x += 2) { put(x, 5, 'chairTeal'); put(x, 7, 'chairTeal'); }
  put(45, 6, 'chairTeal'); put(57, 6, 'chairTeal');
  put(44, 9, 'plantBig'); put(60, 9, 'plantBig'); put(44, 4, 'lampFloor'); put(60, 4, 'lampFloor');
  row(49, 9, ['sofaLeft', 'sofaMid', 'sofaRight']); put(53, 9, 'sideTable');
  put(45, 8, 'cabinet'); put(59, 8, 'bookshelf'); put(45, 4, 'plantBig');
  put(43, 5, 'whiteboard'); put(61, 5, 'kanban'); put(43, 8, 'plantBig'); put(61, 8, 'plantBig');

  // ----- corredor de cima: plantas, luz e recepção visual -----
  for (const x of [2, 13, 15, 26, 28, 40, 43, 61]) put(x, 12, 'plantSmall');
  for (const x of [10, 24, 38, 58]) set('overhead', x, 12, 'hangingLamp');

  // ----- pods dos departamentos -----
  for (const pod of PODS) {
    fill('decor', pod.x, pod.y + 1, 13, 6, pod.rug);
    for (let x = pod.x; x < pod.x + 13; x++) {
      if (x !== pod.x + 6) put(x, pod.y, pod.divider);
    }
    put(pod.x + 6, pod.y, pod.sign);
    pod.ids.forEach((id, i) => {
      const [ax, ay] = AGENT_POSITIONS[id];
      put(ax, i < 3 ? ay - 1 : ay + 1, pod.monitor);
      put(ax - 1, i < 3 ? ay - 1 : ay + 1, 'desk');
      put(ax + 1, i < 3 ? ay - 1 : ay + 1, i % 2 ? 'deskLaptop' : 'desk');
    });
    put(pod.x, pod.y + 3, 'plantSmall'); put(pod.x + 12, pod.y + 3, 'plantSmall');
    set('overhead', pod.x + 6, pod.y + 3, 'hangingLamp');
  }

  // ----- recepção e lounge central (17,23) -----
  fill('decor', 17, 24, 13, 6, 'rugNavy');
  row(18, 24, ['reception', 'reception', 'reception', 'reception', 'reception']);
  put(17, 24, 'plantBig'); put(23, 24, 'plantBig');
  row(19, 28, ['sofaLeft', 'sofaMid', 'sofaRight']); put(23, 28, 'sideTable');
  put(26, 28, 'armchair'); put(27, 24, 'tvDecode'); put(28, 28, 'lampFloor');
  set('decor', 20, 26, 'welcomeMat');
  set('overhead', 23, 26, 'hangingLamp');
  put(18, 26, 'armchair'); put(28, 26, 'bookshelf'); put(25, 26, 'tableRound');
  put(17, 28, 'plantBig'); put(29, 24, 'lampFloor');

  // ----- café da equipe (32,23) -----
  fill('decor', 32, 24, 13, 6, 'rugOrange');
  row(33, 24, ['counter', 'coffee', 'counter', 'fridge', 'waterCooler']);
  put(32, 24, 'plantSmall'); put(39, 24, 'posterSunset');
  put(35, 27, 'tableRound'); put(34, 27, 'stoolTeal'); put(36, 27, 'stoolOrange');
  put(41, 27, 'tableRound'); put(40, 27, 'stoolOrange'); put(42, 27, 'stoolTeal');
  put(44, 28, 'plantBig');
  set('overhead', 38, 26, 'hangingLamp');
  put(38, 28, 'tableRound'); put(37, 28, 'stoolTeal'); put(39, 28, 'stoolOrange');
  put(43, 24, 'bookshelf'); put(32, 28, 'plantBig');

  // ----- sala de foco e quadro da equipe (47,23) -----
  fill('decor', 47, 24, 13, 6, 'rugTeal');
  row(48, 24, ['kanban', 'whiteboard', 'server', 'server', 'printer']);
  put(47, 24, 'plantSmall'); put(54, 24, 'focusBooth'); put(56, 24, 'focusBooth'); put(58, 24, 'focusBooth');
  row(49, 27, ['deskMonitorChart', 'desk', 'deskMonitor']);
  put(54, 28, 'bookshelf'); put(57, 28, 'cabinet'); put(59, 28, 'plantBig');
  set('overhead', 53, 26, 'hangingLamp');
  put(49, 25, 'chairTeal'); put(51, 25, 'chairTeal'); put(47, 28, 'plantBig');
  put(59, 25, 'lampFloor'); put(52, 28, 'booksStack');

  // ----- Sala de Descanso -----
  row(2, 32, ['signDescanso', 'window', 'window', 'plantWall', 'posterTeal', 'window', 'clock', 'window', 'window', 'bookshelf', 'window', 'window', 'posterSunset', 'window', 'window', 'plantWall', 'window', 'window']);
  row(3, 35, ['sofaGreenLeft', 'sofaGreenMid', 'sofaGreenRight']); put(7, 35, 'sideTable');
  put(10, 35, 'beanbagPink'); put(12, 35, 'beanbagTeal'); put(14, 35, 'beanbagGold');
  put(17, 34, 'arcade'); put(18, 37, 'guitar'); put(3, 38, 'lampFloor');
  fill('decor', 8, 37, 5, 3, 'rugPurple');
  put(16, 39, 'plantBig'); put(5, 39, 'booksStack'); put(12, 39, 'armchair');
  put(8, 38, 'tableRound'); put(15, 37, 'lampFloor'); put(18, 39, 'plantBig');

  // ----- Refeitório -----
  row(21, 32, ['signRefeitorio', 'counter', 'sink', 'stove', 'counter', 'coffee', 'fridge', 'waterCooler', 'window', 'window', 'posterSunset', 'window', 'window', 'clock', 'window', 'window', 'plantWall', 'window', 'window', 'cabinet']);
  for (const [tx, ty] of [[24, 35], [30, 35], [36, 35], [27, 38], [34, 38]]) {
    put(tx, ty, 'kitchenTable'); put(tx - 1, ty, 'stoolTeal'); put(tx + 1, ty, 'stoolOrange');
  }
  put(22, 39, 'plantBig'); put(39, 39, 'plantBig'); put(39, 34, 'lampFloor');
  put(22, 35, 'cabinet'); put(39, 37, 'bookshelf');

  // ----- Área verde -----
  row(42, 32, ['hedge', 'hedge', 'tree', 'hedge', 'hedge', 'window', 'hedge', 'hedge', 'tree', 'hedge', 'hedge', 'hedge', 'window', 'hedge', 'hedge', 'tree', 'hedge', 'hedge', 'hedge', 'hedge']);
  put(44, 36, 'tree'); put(59, 36, 'tree'); put(46, 39, 'tree'); put(57, 39, 'tree');
  put(51, 36, 'fountain');
  put(47, 37, 'bench'); put(55, 37, 'bench');
  put(43, 39, 'plantBig'); put(60, 39, 'plantBig');
  put(47, 35, 'tableRound'); put(56, 35, 'tableRound');
  put(44, 37, 'flowers'); put(59, 37, 'flowers');
  fill('decor', 45, 38, 13, 1, 'rugGreen');
  set('overhead', 51, 34, 'hangingLamp');

  // vão livre na frente das portas de baixo (fileira de móveis da parede)
  for (const x of [10, 31, 51]) layers.furniture[32 * W + x] = 0;

  // luz pendente nas salas de cima
  for (const x of [7, 20, 34, 47, 52, 57]) set('overhead', x, 4, 'hangingLamp');

  // ----- personagens (32, um sprite próprio por agente) -----
  const charFirstGid = TILE_COUNT + 1;
  CHARACTERS.forEach((c, i) => {
    const [x, y] = AGENT_POSITIONS[c.id];
    layers.characters[y * W + x] = charFirstGid + i;
    layers.furniture[y * W + x] = 0;
  });
  set('start', 7, 8, 'welcomeMat');

  // ----- áreas (salas e agentes) -----
  let oid = 1;
  const area = (name, x, y, w, h, props = {}) => ({
    height: h * 32, id: oid++, name,
    properties: Object.entries(props).map(([n, v]) => ({
      name: n, type: typeof v === 'boolean' ? 'bool' : 'string', value: v,
    })),
    rotation: 0, type: 'area', visible: true, width: w * 32, x: x * 32, y: y * 32,
  });
  const objects = [
    area('big-boss', 2, 2, 12, 9, { roomName: 'Sala do Big Boss' }),
    area('diretoria', 15, 2, 12, 9, { roomName: 'Diretoria — Ella Ribeiro' }),
    area('podka', 28, 2, 14, 9, { jitsiRoom: 'decode-podka', roomName: 'Estúdio Podka' }),
    area('reuniao', 43, 2, 19, 9, { jitsiRoom: 'decode-reuniao', roomName: 'Sala de Reunião' }),
    area('mesas', 2, 14, 60, 16, { roomName: 'Mesas de computador' }),
    area('descanso', 2, 32, 18, 9, { silent: true, roomName: 'Sala de Descanso e Descompressão' }),
    area('refeitorio', 21, 32, 20, 9, { roomName: 'Refeitório' }),
    area('verde', 42, 32, 20, 9, { roomName: 'Área Verde' }),
    area('recepcao', 17, 23, 13, 7, { roomName: 'Recepção e Lounge' }),
    area('cafe', 32, 23, 13, 7, { roomName: 'Café da Equipe' }),
    area('foco', 47, 23, 13, 7, { silent: true, roomName: 'Sala de Foco' }),
  ];
  PODS.forEach((pod, i) => objects.push(area(`dept-${i}`, pod.x, pod.y, 13, 7, { roomName: pod.dept })));
  for (const c of CHARACTERS) {
    const [x, y] = AGENT_POSITIONS[c.id];
    const [name, dept] = NAMES[c.id];
    objects.push(area(`agent-${c.id}`, x, y, 1, 1, {
      agentId: c.id, agentName: name, department: dept,
      roomName: `${name} — ${dept}`, appearance: c.look,
    }));
  }

  const tileLayer = (id, name, data) => ({
    data, height: H, id, name, opacity: 1, type: 'tilelayer', visible: true, width: W, x: 0, y: 0,
  });
  return {
    compressionlevel: -1, height: H, infinite: false,
    layers: [
      tileLayer(1, 'floor', layers.floor),
      tileLayer(2, 'decor', layers.decor),
      tileLayer(3, 'furniture', layers.furniture),
      tileLayer(4, 'characters', layers.characters),
      tileLayer(5, 'start', layers.start),
      { draworder: 'topdown', id: 6, name: 'floorLayer', objects, opacity: 1, type: 'objectgroup', visible: true, x: 0, y: 0 },
      tileLayer(7, 'overhead', layers.overhead),
    ],
    nextlayerid: 8, nextobjectid: oid, orientation: 'orthogonal',
    properties: [
      { name: 'mapName', type: 'string', value: 'Decode Ella Office' },
      { name: 'mapDescription', type: 'string', value: 'Escritório virtual da Decode Analytics com a equipe de agentes da Ella.' },
      { name: 'script', type: 'string', value: 'script.js' },
    ],
    renderorder: 'right-down', tiledversion: '1.10.2',
    tileheight: 32, tilewidth: 32,
    tilesets: [
      {
        columns: TILE_COLUMNS, firstgid: 1, image: 'tileset.png',
        imageheight: Math.ceil(TILE_COUNT / TILE_COLUMNS) * 32,
        imagewidth: TILE_COLUMNS * 32, margin: 0, name: 'decode-ella-office',
        spacing: 0, tilecount: TILE_COUNT, tileheight: 32, tilewidth: 32,
        tiles: COLLIDING_TILES,
      },
      {
        columns: 8, firstgid: charFirstGid, image: 'characters.png',
        imageheight: 128, imagewidth: 256, margin: 0,
        name: 'ella-office-characters', spacing: 0, tilecount: 32,
        tileheight: 32, tilewidth: 32,
      },
    ],
    type: 'map', version: '1.10', width: W,
  };
}
