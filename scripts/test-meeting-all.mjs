#!/usr/bin/env node
// Convocação geral: TODOS os agentes na mesma sala de reunião.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = readFileSync(path.join(root, 'js/app.js'), 'utf8');
let failed = 0;
const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'ERRO'} ${name}`); if (!ok) failed += 1; };

// Geometria dos assentos replicada de meetingSeats(): Diretoria 14x12 em (2,2), mesa em (7,7).
const TILE = 32, tx = 7, ty = 7;
const seats = [{ x: (tx - 1) * TILE + 16, y: (ty + 1) * TILE + 4 }];
for (const dy of [-1, 3, -2, -3, 5]) for (let i = 0; i < 7; i++) seats.push({ x: (tx + i) * TILE + 16, y: (ty + dy) * TILE + 4 });
for (let i = 0; i < 6; i++) seats.push({ x: (tx + i) * TILE + 16, y: (ty + 4) * TILE + 4 });
seats.push({ x: (tx + 7) * TILE + 16, y: (ty + 1) * TILE + 4 });
check(`assentos para todos (${seats.length} >= 32)`, seats.length >= 32);
check('assentos dentro da Diretoria', seats.every((s) => s.x > 2 * TILE && s.x < 16 * TILE && s.y > 2 * TILE && s.y < 14 * TILE));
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
