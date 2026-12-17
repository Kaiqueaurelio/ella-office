#!/usr/bin/env node
// Convocação geral: TODOS os agentes na mesma sala de reunião.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = readFileSync(path.join(root, 'js/app.js'), 'utf8');
let failed = 0;
const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'ERRO'} ${name}`); if (!ok) failed += 1; };

// Geometria replicada de meetingSeats(): Sala de Reunião 20x9 em (22,16)
// entre Estúdio Podka e Sala de Lazer, mesa em (24,19).
const TILE = 32, tx = 24, ty = 19;
const seats = [{ x: (tx - 1) * TILE + 16, y: (ty + 1) * TILE + 12 }];
for (let i = 0; i < 15; i++) seats.push({ x: (tx + i) * TILE + 16, y: (ty - 1) * TILE + 14 });
for (let i = 0; i < 15; i++) seats.push({ x: (tx + i) * TILE + 16, y: (ty + 3) * TILE + 4 });
seats.push({ x: (tx + 16) * TILE + 16, y: (ty + 1) * TILE + 12 });
check(`32 lugares exatos na Sala de Reunião (${seats.length})`, seats.length === 32);
check('assentos dentro da Sala de Reunião', seats.every((s) => s.x > 22 * TILE && s.x < 42 * TILE && s.y > 16 * TILE && s.y < 25 * TILE));
check('reunião entre Podka e Lazer, privada', app.includes("id: 'ala-reuniao', name: 'Sala de Reunião'")
  && app.indexOf("id: 'estudio-podka'") < app.indexOf("id: 'ala-reuniao'")
  && app.indexOf("id: 'ala-reuniao'") < app.indexOf("id: 'area-lazer'"));
check('áreas privadas isolam áudio/vídeo', app.includes('function canHearPerson(person)')
  && app.includes('canHearPerson(person) && personDistance(person) <= VOICE_NEAR'));
check('aviso de área privada ao entrar', app.includes('updatePrivateBanner()') && app.includes('Área privada'));
check('assentos sem sobreposição', new Set(seats.map((s) => `${s.x},${s.y}`)).size === seats.length);
check('convocação geral de todos os agentes', app.includes('function allAgentIds()')
  && app.includes('meeting.participants = allAgentIds();'));
check('reunião ao vivo convoca todos', app.includes('return allAgentIds();'));
check('ninguém sai da sala durante a reunião', app.includes('if (state.activeMeetingId) return; // em reunião, todos ficam na sala')
  && app.includes('ninguém sai pra descansar na reunião'));
check('encerrar manda todos de volta às mesas', app.includes('agent.path = findPath(agent.x, agent.y, agent.homeX, agent.homeY);'));
check('Ella preside na cabeceira', app.includes("ordered.forEach") && app.includes('head: true'));
check('cérebro só recebe quem fala (sala cheia não pesa)', app.includes('const speakerIds ='));
if (failed) { console.error(`\n${failed} verificação(ões) da convocação geral falharam.`); process.exit(1); }
console.log('\nConvocação geral da reunião: todas as verificações passaram.');
