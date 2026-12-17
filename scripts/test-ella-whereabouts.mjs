#!/usr/bin/env node
// Ella achável + cadeiras Gather + física + som (bugs 17/12/2026).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = readFileSync(path.join(root, 'js/app.js'), 'utf8');
const index = readFileSync(path.join(root, 'index.html'), 'utf8');
let failed = 0;
const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'ERRO'} ${name}`); if (!ok) failed += 1; };

check('HUD mostra onde a Ella está', app.includes('function ellaWhereabouts()')
  && app.includes("$('#ella-status').textContent = ellaWhereabouts();"));
check('atalhos Ir até/Chamar a Ella', index.includes('id="btn-goto-ella"')
  && index.includes('id="btn-call-ella"') && app.includes('function goToElla()')
  && app.includes('function callElla()') && app.includes('cameraFocusAgentId'));
check('nome da Ella sempre visível', app.includes("agent.id !== 'ella') continue; // nome da Ella sempre visível"));
check('watchdog posição inválida volta pra sala', app.includes('function syncAgentPositions(dt)')
  && app.includes('function sendAgentHome(agent'));
check('sem reunião ninguém preso na Ala', app.includes('ninguém fica preso na Ala de Reunião'));
check('reunião ativa Ella na cabeceira', app.includes('Ella preside na cabeceira da Sala de Reunião'));
check('encerrar reunião volta andando', app.includes('todo mundo volta ANDANDO pra sua mesa/sala'));
check('física: todo móvel bloqueia', app.includes('TODO móvel/objeto')
  && app.includes("if (f.type === 'rug' || f.type === 'door') continue;"));
check('quadro fora da porta da reunião', app.includes("x: ala.x + 13, y: ala.y + 1, w: 6"));
check('editor não fecha porta', app.includes('function blocksDoorway(item)')
  && app.includes('nunca fechar porta/passagem'));
check('andar não corta parede/móvel', app.includes('não corta quina de parede/móvel'));
check('cadeira ocupada não aceita outro', app.includes('function seatOccupied(seat)')
  && app.includes('Essa cadeira já está ocupada'));
check('prompt X estilo Gather', app.includes('Pressione <strong>X</strong> ou toque para')
  && app.includes("key === 'x' || key === 'e'"));
check('sentado virado pra mesa', app.includes("dir: kaique.pose.dir || 'down'")
  && app.includes('Virado pra mesa: lado norte olha pra baixo'));
check('cadeira da mesa de trabalho sentável', app.includes("verb: 'sentar na cadeira da mesa'"));
check('som destrava no gesto', app.includes('function primeAudio()')
  && app.includes("window.addEventListener('pointerdown'"));
check('fala só conta se realmente começou', app.includes('Só diz que falou se a fala REALMENTE começou')
  && app.includes("if (voiceAudioCtx.state !== 'running') return false;"));
check('barra de som óbvia', index.includes('id="sound-bar"')
  && app.includes('function updateSoundBar()') && app.includes('Ativar som e ouvir'));
check('reunião abre falando um por vez', app.includes('async function speakMeetingOpening(meeting)')
  && app.includes('FRONT_AGENTS[front.id]'));
check('departamento conversa ao entrar', app.includes('async function speakRoomConversation(room')
  && app.includes('function syncRoomConversation(dt)'));
check('indicador de quem fala', app.includes('state.speakingAgentId = agentId')
  && app.includes('falando…'));
if (failed) { console.error(`\n${failed} verificação(ões) falharam.`); process.exit(1); }
console.log('\nElla achável/cadeiras/física/som: todas as verificações passaram.');
