#!/usr/bin/env node
// Teste da telinha do computador na mesa do agente (Ella Office online).
// Verifica o contrato no código publicado: tela derivada só de tarefa
// real registrada, "aguardando registro" sem etapa, clique abre o
// painel Ao vivo e convidado não vê conteúdo da tarefa.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = readFileSync(path.join(root, 'js/app.js'), 'utf8');
const index = readFileSync(path.join(root, 'index.html'), 'utf8');
const sw = readFileSync(path.join(root, 'sw.js'), 'utf8');

let failed = 0;
function check(name, ok) {
  console.log(`${ok ? 'ok  ' : 'ERRO'} ${name}`);
  if (!ok) failed += 1;
}

check('deskDisplayTask usa tarefa aberta real', app.includes('function deskDisplayTask(agentId)')
  && app.includes('const open = currentTask(agentId);'));
check('concluída mostra resultado por 1 minuto', app.includes("t.status === 'concluida'")
  && app.includes('Date.now() - at < 60_000'));
check('tela só acende com agente sentado na mesa', app.includes('function agentAtDesk(agent, task)')
  && app.includes('agent.moving'));
check('sem etapa mostra aguardando registro', app.includes("'aguardando registro…'"));
check('tela mostra etapa real registrada', app.includes('const step = taskCurrentStep(task);'));
check('tela mostra última ação do histórico', app.includes('taskHistory(task)'));
check('tela indica resultado/prova', app.includes('resultado/prova no Ao vivo'));
check('convidado não vê conteúdo da tela', app.includes('if (isGuest()) return null;') && app.includes('Sem tarefa agora'));
check('clique na tela abre painel Ao vivo', app.includes('const screenAgent = deskScreenHit(world);')
  && app.includes('openLivePanel(screenAgent.id);'));
check('telas desenhadas no mapa', app.includes('drawDeskScreens();'));
check('mesa vinculada ao agente (deskX/deskY)', app.includes('deskX: home.deskX')
  && app.includes('deskY: home.deskY'));
check('delegar manda agente pra mesa', app.includes('sendAgentToWork(agent, task);'));
check('versão de assets atualizada', index.includes('app.js?v=20261217j')
  && sw.includes('app.js?v=20261217j') && sw.includes('ella-office-shell-v29'));

if (failed) {
  console.error(`\n${failed} verificação(ões) da telinha falharam.`);
  process.exit(1);
}
console.log('\nTelinha do computador: todas as verificações passaram.');

check('móveis interativos: rede deita e cadeira senta', app.includes('deitar na rede') && app.includes('sentar na cadeira') && app.includes('takeSeat'));
check('editor de móveis persiste no servidor', app.includes('saveCustomFurniture') && app.includes("furniture: customFurniture"));
check('monitor do agente mostra tarefa real ou livre', app.includes('agentScreenHtml') && app.includes('Tela do computador de'));
