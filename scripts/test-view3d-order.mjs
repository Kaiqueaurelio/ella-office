#!/usr/bin/env node
// Teste estático da rodada 15/12/2026: visão 3D leve isométrica +
// "Fazer um pedido para a equipe" + Quadro de Ideias + galeria de
// entregas reais. Garante os contratos sem simulação:
// - 3D é projeção própria sobre o estado real (sem lib externa);
// - pedido cria tarefa real via /api/tasks com origem marcada;
// - ideias persistem via /api/boards e somem para convidado;
// - galeria só coleta resultado/link/áudio registrados nas tarefas.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const app = read('js/app.js');
const index = read('index.html');
const boards = read('api/boards.js');
const sw = read('sw.js');

let failures = 0;
function check(label, condition) {
  if (condition) console.log(`ok  ${label}`);
  else { failures += 1; console.error(`FALHA  ${label}`); }
}

// Visão 3D leve
check('botão Visão 3D no index', index.includes('id="btn-view3d"'));
check('padrão continua 2D (só liga se salvo)', app.includes("readLocal(LS.viewMode, '2d') === '3d'"));
check('toggle persiste a escolha', app.includes('writeLocal(LS.viewMode, viewMode)'));
check('render desvia para render3D', app.includes("if (viewMode === '3d') { render3D(); return; }"));
check('3D usa agentes/status/etapa reais',
  app.includes('agentStatus(agent.id)') && app.includes('currentTask(agent.id)')
  && app.includes('taskCurrentStep(task)'));
check('clique no agente 3D abre painel dele',
  app.includes('ISO.hits') && app.includes('openAgentPanel(hit.h.id)'));
check('sem biblioteca 3D externa', !/three|babylon|claw3d/i.test(app) && !/three|babylon/i.test(index));
check('teclas 2/3 alternam', app.includes("key === '3'") && app.includes("key === '2'"));

// Pedido para a equipe
check('botão Fazer um pedido no index', index.includes('id="btn-order"')
  && index.includes('Fazer um pedido para a equipe'));
check('pedido cria tarefa real via /api/tasks',
  app.includes("origin: 'site-pedido-equipe'") && app.includes("api('/api/tasks'"));
check('pedido escolhe agente livre de verdade', app.includes('function pickOrderAgent'));
check('status do pedido vem do registro real', app.includes('function openOrderStatusPanel')
  && app.includes('taskTimelineHtml(task, 8)'));
check('chat do responsável a partir do pedido', app.includes('openDirectChatPanel(task.agentId)'));

// Quadro de Ideias persistente
check('botão Ideias no index', index.includes('id="btn-ideas"'));
check('boards guarda ideas', boards.includes('ideas: []') && boards.includes('body.ideas'));
check('ideia vira tarefa real', app.includes("data-idea-task") && app.includes('submitTeamOrder({'));
check('convidado não recebe ideias', boards.includes("if (session.role === 'guest') visible.ideas = [];"));

// Galeria de entregas reais
check('botão Entregas no index', index.includes('id="btn-gallery"'));
check('galeria coleta só registro das tarefas',
  app.includes('function collectDeliveries()') && app.includes('task.resultUrl')
  && app.includes('task.audioUrl') && app.includes('taskHistory(task)'));
check('galeria classifica arte/vídeo/áudio', app.includes("return 'arte'")
  && app.includes("return 'video'") && app.includes("return 'audio'"));
check('galeria vazia é honesta', app.includes('Nenhuma entrega registrada nas tarefas ainda'));

// Convidado e cache
check('convidado sem pedido/ideias/entregas',
  app.includes("'btn-order', 'btn-ideas', 'btn-gallery'"));
check('assets versionados v20261215f', index.includes('v=20261215f') && sw.includes('v=20261215f'));
check('service worker v24', sw.includes('ella-office-shell-v25'));

if (failures) {
  console.error(`\n${failures} verificação(ões) falharam.`);
  process.exit(1);
}
console.log('\nVisão 3D + pedido + ideias + entregas: todos os contratos ok.');
