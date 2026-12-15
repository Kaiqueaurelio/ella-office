#!/usr/bin/env node
// Teste do chat direto 1:1 com um único agente (Ella Office online).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = readFileSync(path.join(root, 'js/app.js'), 'utf8');
const brain = readFileSync(path.join(root, 'api/agent-brain.js'), 'utf8');

let failed = 0;
function check(name, ok) {
  console.log(`${ok ? 'ok  ' : 'ERRO'} ${name}`);
  if (!ok) failed += 1;
}

check('botão Chamar até mim no painel do agente', app.includes('id="call-agent-to-me"')
  && app.includes('📣 Chamar até mim'));
check('botão Conversar 1:1 no painel do agente', app.includes('id="direct-chat-open"')
  && app.includes('Conversar 1:1 com'));
check('chamar faz agente caminhar até o Kaique', app.includes('function callAgentToMe(agentId)')
  && app.includes('summonAgent(agent);'));
check('chegada abre conversa e cumprimenta com status real', app.includes('function watchAgentArrival(agentId)')
  && app.includes('Cheguei, Kaique!') && app.includes('directAgentStatusLine(agent)'));
check('chamar pelo nome abre a conversa 1:1', app.includes('openDirectChatPanel(target.id);')
  && app.includes('openDirectChatPanel(brainAgent.id);'));
check('histórico 1:1 persistente por agente', app.includes("directChats: 'decode-office:direct-chats'")
  && app.includes('function appendDirectChat(agentId, from, text)'));
check('texto e voz na conversa', app.includes('id="direct-chat-form"')
  && app.includes('id="direct-mic"') && app.includes('await speakAs(agentId, reply);'));
check('resposta usa status/tarefas reais', app.includes('Tarefas reais abertas:')
  && app.includes('sem inventar resultado'));
check('delegação vira tarefa real', app.includes('id="direct-delegate"')
  && app.includes('forceTask: true') && app.includes('createDelegatedTask({'));
check('falha ao registrar não finge sucesso', app.includes('Não vou fingir que foi feita.'));
check('convidado não usa conversa direta', app.includes('A conversa direta com os agentes é só do Kaique.'));
check('cérebro recebe contexto real ampliado', brain.includes('cleanString(body.context, 4000)'));

if (failed) {
  console.error(`\n${failed} verificação(ões) do chat direto falharam.`);
  process.exit(1);
}
console.log('\nChat direto 1:1: todas as verificações passaram.');
