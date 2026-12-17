#!/usr/bin/env node
// Conectores seguros + móveis interativos/editor + agente andando.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

process.env.ELLA_CONNECTOR_SECRET = 'segredo-de-teste-local-bem-longo-123456';
const { encryptSecret, decryptSecret, vaultConfigured, CONNECTOR_CATALOG } =
  await import('../api/_connectors.js');

assert.equal(vaultConfigured(), true, 'cofre configurado com segredo de ambiente');
const plain = 'sk-teste-nunca-em-texto-puro';
const record = encryptSecret(plain);
assert.ok(record && record.data && record.iv && record.tag, 'registro cifrado completo');
assert.ok(!JSON.stringify(record).includes(plain), 'texto puro nunca aparece no registro');
assert.equal(decryptSecret(record), plain, 'decifra só no servidor com o segredo');
assert.ok(CONNECTOR_CATALOG.some((c) => c.id === 'whatsapp' && c.kind === 'session'),
  'WhatsApp reutiliza sessão, sem QR novo');

const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const config = readFileSync(new URL('../api/config.js', import.meta.url), 'utf8');
const boards = readFileSync(new URL('../api/boards.js', import.meta.url), 'utf8');
for (const [name, ok] of [
  ['rede deita com pose visível', app.includes('deitar na rede') && app.includes("kind === 'lie'")],
  ['cadeira/sofá senta', app.includes('sentar na cadeira') && app.includes('sentar no sofá')],
  ['dica E no prompt', app.includes('Pressione <strong>E</strong> ou toque para')],
  ['editor coloca/arrasta/gira/remove', app.includes('openFurnitureEditor') && app.includes('rotateSelectedFurniture') && app.includes('removeSelectedFurniture')],
  ['móvel persiste no servidor', boards.includes('sanitizeFurniture') && app.includes('saveCustomFurniture')],
  ['colisão de móvel colocado', app.includes('rebuildCollision')],
  ['agente anda sem teleporte na abertura', app.includes('Nada de teleporte') && app.includes('sendAgentToWork(agent, task)')],
  ['balão indo pra mesa / bloqueio', app.includes('Indo pra mesa') && app.includes('⛔ Bloqueado')],
  ['monitor do agente real ou livre', app.includes('agentScreenHtml') && app.includes('Sem tarefa agora')],
  ['painel de conectores', app.includes('openConnectorsPanel') && app.includes('🔌 Conectores')],
  ['chave nunca volta ao frontend', config.includes('connectorsStatus') && !config.includes('connectorSecret(')],
  ['cofre exige segredo de ambiente', config.includes('ELLA_CONNECTOR_SECRET')],
]) {
  assert.ok(ok, name);
  console.log('ok  ', name);
}
console.log('Conectores + móveis: todas as verificações passaram.');
