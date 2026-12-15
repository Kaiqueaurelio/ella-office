'use strict';
/*
 * Decode Ella Office no WorkAdventure (Scripting API).
 * Sala de visita ligada à fila REAL do Ella Office pela ponte pública
 * sanitizada em /api/ella?wa=... (sem token, sem título/etapa privada).
 * Comandos no chat:
 *   status
 *   agentes
 *   delegar <agente>: <tarefa>            -> tarefa real aguardando aprovação
 *   delegar <agente>: <tarefa> | <código> -> direta, se o código estiver configurado
 *   ir reuniao|podka|descanso|refeitorio|diretoria|big-boss|mesas
 *   painel
 */
const BRIDGE = 'https://ella-office.vercel.app/api/ella';
const AGENTS = [
  ['ella', 'Ella Ribeiro', 'Diretoria'], ['bia', 'Bia', 'Atendimento e Vendas'],
  ['rafa', 'Rafa', 'Atendimento e Vendas'], ['camila', 'Camila', 'Atendimento e Vendas'],
  ['diego', 'Diego', 'Atendimento e Vendas'], ['paula', 'Paula', 'Atendimento e Vendas'],
  ['igor', 'Igor', 'Atendimento e Vendas'], ['leo', 'Léo', 'Marketing e Conteúdo'],
  ['nina', 'Nina', 'Marketing e Conteúdo'], ['gabi', 'Gabi', 'Marketing e Conteúdo'],
  ['enzo', 'Enzo', 'Marketing e Conteúdo'], ['julia', 'Júlia', 'Marketing e Conteúdo'],
  ['caio', 'Caio', 'Marketing e Conteúdo'], ['teo', 'Téo', 'Produção e Personalizados'],
  ['maya', 'Maya', 'Produção e Personalizados'], ['ruan', 'Ruan', 'Produção e Personalizados'],
  ['alice', 'Alice', 'Produção e Personalizados'], ['bruno', 'Bruno', 'Produção e Personalizados'],
  ['sofia', 'Sofia', 'Produção e Personalizados'], ['ivo', 'Ivo', 'Tecnologia e Projetos'],
  ['sara', 'Sara', 'Tecnologia e Projetos'], ['pedro', 'Pedro', 'Tecnologia e Projetos'],
  ['larissa', 'Larissa', 'Tecnologia e Projetos'], ['felipe', 'Felipe', 'Tecnologia e Projetos'],
  ['marina', 'Marina', 'Tecnologia e Projetos'], ['otto', 'Otto', 'Financeiro e Organização'],
  ['lina', 'Lina', 'Financeiro e Organização'], ['andre', 'André', 'Financeiro e Organização'],
  ['beatriz', 'Beatriz', 'Financeiro e Organização'], ['thiago', 'Thiago', 'Financeiro e Organização'],
  ['renata', 'Renata', 'Financeiro e Organização'], ['miguel', 'Miguel Costa', 'Estúdio Podka'],
];
const LOOKS = {
  ella: 'cabelo vermelho longo ondulado, regata verde, jeans azul e colar de coração',
  bia: 'cabelo castanho longo, blusa rosa e headset de atendimento',
  rafa: 'cabelo curto preto, barba, camisa azul',
  camila: 'rabo de cavalo castanho, blusa roxa e brinco dourado',
  diego: 'franja preta, óculos e camisa verde-água',
  paula: 'coque ruivo, blusa laranja e lenço no pescoço',
  igor: 'cabelo raspado, barba cheia e camisa grafite',
  leo: 'moicano preto, brinco e camiseta vermelha',
  nina: 'cabelo vermelho longo, óculos e blusa azul',
  gabi: 'cabelo cacheado com tiara, blusa rosa',
  enzo: 'cabelo castanho curto, headset e camisa azul-marinho',
  julia: 'cabelo preto longo, blusa verde e brinco',
  caio: 'franja, barba curta e camisa roxa',
  teo: 'boné de produção e camisa laranja',
  maya: 'rabo de cavalo, blusa verde-água e lenço',
  ruan: 'cabelo raspado, óculos e camisa grafite',
  alice: 'cabelo loiro longo com tiara e blusa vermelha',
  bruno: 'cabelo curto, barba e camisa azul',
  sofia: 'cabelo cacheado castanho, óculos e blusa roxa',
  ivo: 'franja preta, headset de tecnologia e camisa escura',
  sara: 'coque castanho, óculos e blusa verde',
  pedro: 'cabelo curto, barba e camisa rosa',
  larissa: 'cabelo cacheado preto, blusa verde-água e brinco',
  felipe: 'moicano castanho, óculos e camisa grafite',
  marina: 'cabelo ruivo longo, blusa laranja e lenço',
  otto: 'cabelo grisalho, camisa azul e gravata',
  lina: 'rabo de cavalo preto, óculos e blusa vermelha',
  andre: 'cabelo castanho curto, camisa verde e gravata',
  beatriz: 'cabelo castanho longo com tiara e blusa roxa',
  thiago: 'franja preta, barba e camisa azul-marinho',
  renata: 'cabelo cacheado, blusa rosa e lenço',
  miguel: 'cabelo cacheado, óculos retangulares pretos, barba aparada e polo preta',
};
const ROOMS = {
  'big-boss': 'Sala do Big Boss', diretoria: 'Diretoria — Ella Ribeiro',
  podka: 'Estúdio Podka', reuniao: 'Sala de Reunião', mesas: 'Mesas de computador',
  descanso: 'Sala de Descanso e Descompressão', refeitorio: 'Refeitório',
};
const STATUS_LABEL = {
  trabalhando: 'trabalhando agora', aguardando_aprovacao: 'aguardando aprovação do Kaique',
  na_fila: 'com tarefa na fila', livre: 'livre',
};
let lastStatus = null;

function norm(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}
function findAgent(name) {
  const n = norm(name);
  return AGENTS.find(([id, label]) => norm(id) === n || norm(label) === n || norm(label).split(' ')[0] === n);
}
async function bridge(action, options) {
  const res = await fetch(`${BRIDGE}?wa=${action}`, options);
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error((data && data.message) || `HTTP ${res.status}`);
  return data;
}
async function refreshStatus(announce) {
  const s = await bridge('status');
  const changed = lastStatus && JSON.stringify(s.counts) !== JSON.stringify(lastStatus.counts);
  lastStatus = s;
  if (announce || changed) {
    WA.chat.sendChatMessage(
      `Fila real do Ella Office: ${s.counts.em_andamento} em andamento, ${s.counts.a_fazer} a fazer, ` +
      `${s.counts.aguardando_aprovacao} aguardando aprovação, ${s.counts.concluida} concluídas.`,
      'Ella Ribeiro',
    );
  }
  return s;
}
function agentLine(id) {
  const a = AGENTS.find(([x]) => x === id);
  const st = lastStatus && lastStatus.agents.find((x) => x.id === id);
  const label = st ? STATUS_LABEL[st.status] || st.status : 'status ainda não lido';
  const extra = st && st.open ? ` (${st.open} tarefa(s) aberta(s))` : '';
  return `${a[1]} — ${a[2]} (${LOOKS[id]}): ${label}${extra}.`;
}

WA.onInit().then(async () => {
  WA.chat.sendChatMessage(
    'Bem-vindo ao Ella Office no WorkAdventure! Sou a Ella Ribeiro. ' +
    'Digite "status", "agentes", "delegar Diego: revisar os pedidos" ou "ir reuniao". ' +
    'Cada agente tem personagem próprio no mapa. Chegue perto de um agente para ver quem é e o status real dele.',
    'Ella Ribeiro',
  );
  try { await refreshStatus(true); } catch (e) {
    WA.chat.sendChatMessage(`Não consegui ler a fila real agora: ${e.message}`, 'Ella Ribeiro');
  }
  setInterval(() => { refreshStatus(false).catch(() => {}); }, 30000);

  for (const [area, label] of Object.entries(ROOMS)) {
    try {
      WA.room.area.onEnter(area).subscribe(() => {
        if (WA.ui && WA.ui.displayBubbleMessage) WA.ui.displayBubbleMessage(`Você entrou: ${label}`);
      });
    } catch { /* área opcional */ }
  }
  for (const [id, label] of AGENTS) {
    try {
      WA.room.area.onEnter(`agent-${id}`).subscribe(async () => {
        try { await refreshStatus(false); } catch { /* usa último status */ }
        const msg = agentLine(id);
        try {
          if (WA.ui && WA.ui.openPopup) {
            WA.ui.openPopup(`agent-${id}`, msg, [{ label: 'Fechar', className: 'normal', callback: () => {} }]);
            return;
          }
        } catch { /* cai para o chat */ }
        WA.chat.sendChatMessage(msg, label);
      });
    } catch { /* agente opcional */ }
  }

  if (!WA.chat.onChatMessage) return;
  WA.chat.onChatMessage(async (message) => {
    const text = String(message || '').trim();
    try {
      if (/^status$/i.test(text)) {
        await refreshStatus(true);
      } else if (/^agentes$/i.test(text)) {
        await refreshStatus(false);
        const busy = AGENTS.filter(([id]) => {
          const st = lastStatus.agents.find((x) => x.id === id);
          return st && st.status !== 'livre';
        });
        WA.chat.sendChatMessage(
          busy.length
            ? `Ocupados agora: ${busy.map(([id]) => agentLine(id)).join(' ')} Os demais estão livres.`
            : 'Todos os 32 agentes estão livres agora, sem tarefa aberta na fila real.',
          'Ella Ribeiro',
        );
      } else if (/^delegar\s+/i.test(text)) {
        const m = text.match(/^delegar\s+([^:]+):\s*(.+)$/i);
        if (!m) throw new Error('use: delegar <agente>: <tarefa>');
        const agent = findAgent(m[1]);
        if (!agent) throw new Error(`agente "${m[1].trim()}" não encontrado. Digite "agentes".`);
        let title = m[2].trim();
        let code = '';
        const parts = title.split('|');
        if (parts.length > 1) { title = parts[0].trim(); code = parts.slice(1).join('|').trim(); }
        const r = await bridge('delegate', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ agentId: agent[0], title, code }),
        });
        WA.chat.sendChatMessage(
          r.direct
            ? `Tarefa #${r.task.id} delegada para ${agent[1]} na fila real. Acompanhe no painel do Ella Office.`
            : `Tarefa #${r.task.id} criada para ${agent[1]} e aguardando aprovação do Kaique no painel do Ella Office.`,
          'Ella Ribeiro',
        );
        await refreshStatus(false);
      } else if (/^ir\s+/i.test(text)) {
        const area = norm(text.replace(/^ir\s+/i, '')).replace(/\s+/g, '-');
        if (ROOMS[area] && WA.nav && WA.nav.goToRoom) await WA.nav.goToRoom(`#${area}`);
        else throw new Error(`sala não encontrada. Opções: ${Object.keys(ROOMS).join(', ')}`);
      } else if (/^painel$/i.test(text)) {
        WA.chat.sendChatMessage('Painel/monitoramento/histórico: https://ella-office.vercel.app', 'Ella Ribeiro');
        if (WA.nav && WA.nav.openTab) WA.nav.openTab('https://ella-office.vercel.app');
      }
    } catch (error) {
      WA.chat.sendChatMessage(`Não consegui: ${error.message}`, 'Ella Ribeiro');
    }
  });
});
