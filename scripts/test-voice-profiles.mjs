#!/usr/bin/env node
// Voz própria por agente: 32 perfis distintos e estáveis, gênero certo,
// vizinhos de mesma voz-base perceptivelmente separados (detune/ritmo/
// timbre) e todos os caminhos de fala passando pelo speakAs.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VOICE_PROFILES, voiceProfileFor, nvidiaVoiceName } from '../js/voice-profiles.js';
import { SEED_AGENTS } from '../js/agents-seed.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = readFileSync(path.join(root, 'js/app.js'), 'utf8');
const brain = readFileSync(path.join(root, 'api/agent-brain.js'), 'utf8');
let failed = 0;
const check = (label, ok) => {
  console.log(`${ok ? 'ok  ' : 'ERRO'} ${label}`);
  if (!ok) failed += 1;
};

const entries = Object.entries(VOICE_PROFILES);
const FEM = ['ella', 'bia', 'camila', 'paula', 'nina', 'gabi', 'julia', 'maya',
  'alice', 'sofia', 'sara', 'larissa', 'marina', 'lina', 'beatriz', 'renata'];
const MASC = ['rafa', 'diego', 'igor', 'leo', 'enzo', 'caio', 'teo', 'ruan',
  'bruno', 'ivo', 'pedro', 'felipe', 'otto', 'andre', 'thiago', 'miguel'];

check('32 perfis (31 agentes + Miguel)', entries.length === 32
  && SEED_AGENTS.every((a) => VOICE_PROFILES[a.id]) && Boolean(VOICE_PROFILES.miguel));
check('16 femininas e 16 masculinas, gênero certo por agente',
  FEM.every((id) => VOICE_PROFILES[id].gender === 'feminina')
  && MASC.every((id) => VOICE_PROFILES[id].gender === 'masculina'));
check('vozes-base Magpie pt-BR variadas (Louise 8, Isabela 8, Diego 16)',
  ['Louise', 'Isabela', 'Diego'].map((s) => entries.filter(([, p]) => p.speaker === s).length)
    .join(',') === '8,8,16'
  && FEM.every((id) => ['Louise', 'Isabela'].includes(VOICE_PROFILES[id].speaker))
  && MASC.every((id) => VOICE_PROFILES[id].speaker === 'Diego'));
check('nome NVIDIA Magpie pt-BR por perfil',
  nvidiaVoiceName(VOICE_PROFILES.ella) === 'Magpie-Multilingual.PT-BR.Louise'
  && nvidiaVoiceName(VOICE_PROFILES.miguel) === 'Magpie-Multilingual.PT-BR.Diego');

// O defeito antigo: vizinhos a 2–14 cents líquidos soavam iguais.
for (const speaker of ['Louise', 'Isabela', 'Diego']) {
  const group = entries.filter(([, p]) => p.speaker === speaker)
    .map(([, p]) => p).sort((a, b) => a.detune - b.detune);
  const minGap = Math.min(...group.slice(1).map((p, i) => p.detune - group[i].detune));
  const minRateGap = Math.min(...group.slice(1).map((p, i) => Math.abs(p.rate - group[i].rate)));
  check(`${speaker}: vizinhos a >=50 cents e ritmo vizinho difere >=0.04`,
    minGap >= 50 && minRateGap >= 0.04);
}
check('assinatura completa única por agente (base+detune+ritmo+EQ)',
  new Set(entries.map(([, p]) => [p.speaker, p.detune, p.rate, p.eq.join('/')].join('|'))).size === 32);
check('EQ de timbre próprio e único dentro da voz-base',
  entries.every(([, p]) => Array.isArray(p.eq) && p.eq.length === 3
    && p.eq.every((g) => g >= -6 && g <= 6))
  && ['Louise', 'Isabela', 'Diego'].every((s) => {
    const eqs = entries.filter(([, p]) => p.speaker === s).map(([, p]) => p.eq.join('/'));
    return new Set(eqs).size === eqs.length;
  }));
check('pitch do navegador espaçado e no gênero (fem 0.84–1.38, masc 0.57–0.98)',
  FEM.every((id) => VOICE_PROFILES[id].pitch >= 0.84 && VOICE_PROFILES[id].pitch <= 1.38)
  && MASC.every((id) => VOICE_PROFILES[id].pitch >= 0.57 && VOICE_PROFILES[id].pitch <= 0.98)
  && new Set(FEM.map((id) => VOICE_PROFILES[id].pitch)).size >= 14
  && new Set(MASC.map((id) => VOICE_PROFILES[id].pitch)).size === 16);
check('voiceSlot de rodízio único por gênero (0–15)',
  [FEM, MASC].every((ids) => new Set(ids.map((id) => VOICE_PROFILES[id].voiceSlot)).size === 16));
check('Ella é a referência natural e Otto o mais grave, Nina a mais aguda',
  Math.abs(VOICE_PROFILES.ella.detune) <= 10
  && VOICE_PROFILES.otto.detune === Math.min(...MASC.map((id) => VOICE_PROFILES[id].detune))
  && VOICE_PROFILES.nina.detune === Math.max(...FEM.map((id) => VOICE_PROFILES[id].detune)));
check('agente novo ganha perfil estável e espaçado derivado do id',
  JSON.stringify(voiceProfileFor('novo-agente', { appearance: { hairStyle: 'curto' } }))
    === JSON.stringify(voiceProfileFor('novo-agente', { appearance: { hairStyle: 'curto' } }))
  && voiceProfileFor('novo-agente', { appearance: { hairStyle: 'curto' } }).gender === 'masculina'
  && voiceProfileFor('nova-agente', { appearance: { hairStyle: 'longo' } }).gender === 'feminina');

// Cliente: tom líquido exato, timbre e fallback que mantém a diferença.
check('Magpie compensa playbackRate no detune (tom líquido = perfil)',
  app.includes('profile.detune - 1200 * Math.log2(profile.rate)'));
check('Magpie aplica EQ de timbre por agente (3 bandas WebAudio)',
  app.includes("['lowshelf', 220, profile.eq[0]]")
  && app.includes("['peaking', 2800, profile.eq[1]]")
  && app.includes("['highshelf', 6500, profile.eq[2]]"));
check('fallback espera vozes, roda pelo voiceSlot e nunca voices[0] para todos',
  app.includes("addEventListener('voiceschanged'")
  && app.includes('pool[profile.voiceSlot % pool.length]')
  && !app.includes(': voices[0]'));
check('fallback usa pitch/rate do perfil e voz do gênero quando existe',
  app.includes('utter.pitch = profile.pitch') && app.includes('utter.rate = profile.rate')
  && app.includes('genderPool.length ? genderPool : voices'));

// Todos os caminhos de fala (chat 1:1, chamar, reunião, Ao vivo, comando
// de voz) passam pelo speakAs; nenhum speechSynthesis solto fora dele.
const speakCalls = (app.match(/speakAs\(/g) || []).length;
check(`chat 1:1, chamar, reunião e Ao vivo falam via speakAs (${speakCalls} chamadas)`,
  speakCalls >= 12
  && app.includes('await speakAs(agent.id, reply)') // chat direto 1:1
  && app.includes('await speakAs(agentId, greeting)') // chamar até mim
  && app.includes('await speakAs(agent.id, reply.text)') // reunião ao vivo
  && app.includes('await speakAs(agentId, line, { force: true })')); // Ao vivo
check('servidor devolve identidade da voz (headers e fallback)',
  brain.includes("'X-Voice-Speaker': profile.speaker")
  && brain.includes('voiceProfileSummary(agentId, profile)'));

if (failed) { console.error(`\n${failed} verificação(ões) de voz falharam.`); process.exit(1); }
console.log('\nVozes dos agentes: todas as verificações passaram.');
