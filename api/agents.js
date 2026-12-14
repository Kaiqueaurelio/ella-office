// /api/agents — agentes do escritório em data/agents.json no repositório.
// Sem arquivo ou sem token, devolve a semente embutida (marcando
// configPending quando falta o token). Escrita sem token = 503.
import { requireSession, requireOwner, sendJson, readBody, cleanString } from './_auth.js';
import { tokenConfigured, getFile, putFile } from './_github.js';
import { SEED_AGENTS } from './_seed.js';

const FILE = 'data/agents.json';
const DEPARTMENTS = [
  'Diretoria', 'Atendimento e Vendas', 'Marketing e Conteúdo',
  'Produção e Personalizados', 'Tecnologia e Projetos', 'Financeiro e Organização',
];

async function loadAgents() {
  if (!tokenConfigured()) return { agents: SEED_AGENTS, sha: null, source: 'seed' };
  const file = await getFile(FILE);
  if (!file) return { agents: SEED_AGENTS, sha: null, source: 'seed' };
  try {
    const parsed = JSON.parse(file.content);
    if (Array.isArray(parsed) && parsed.length) {
      return { agents: parsed, sha: file.sha, source: 'repo' };
    }
  } catch { /* arquivo inválido: cai para a semente */ }
  return { agents: SEED_AGENTS, sha: file.sha, source: 'seed' };
}

function sanitizeAgent(input, existingId) {
  const name = cleanString(input.name, 60);
  const department = DEPARTMENTS.includes(input.department) ? input.department : '';
  const role = cleanString(input.role, 300);
  const balloon = cleanString(input.balloon, 80);
  const appearanceIn = (input.appearance && typeof input.appearance === 'object')
    ? input.appearance : {};
  const color = (v, fallback) => (/^#[0-9a-fA-F]{6}$/.test(v || '') ? v : fallback);
  const hairStyle = ['curto', 'longo', 'cacheado'].includes(appearanceIn.hairStyle)
    ? appearanceIn.hairStyle : 'curto';
  if (!name || !department || !role) return null;
  const id = existingId || cleanString(input.id, 60).toLowerCase().replace(/[^a-z0-9-]/g, '')
    || name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!id) return null;
  return {
    id, name, department, role,
    balloon: balloon || 'Oi!',
    appearance: {
      shirt: color(appearanceIn.shirt, '#2f6fb2'),
      hair: color(appearanceIn.hair, '#1c1c1c'),
      skin: color(appearanceIn.skin, '#f2c9a4'),
      hairStyle,
    },
  };
}

function configPending(res) {
  return sendJson(res, 503, {
    error: 'config_pending',
    message: 'O GITHUB_TOKEN ainda não foi configurado na Vercel, então o agente NÃO foi salvo no servidor.',
  });
}

async function saveAgents(agents, sha, message) {
  await putFile(FILE, JSON.stringify(agents, null, 2) + '\n', message, sha || undefined);
}

export default async function handler(req, res) {
  try {
    const session = await requireSession(req, res);
    if (!session) return;

    if (req.method === 'GET') {
      const { agents, source } = await loadAgents();
      return sendJson(res, 200, {
        agents, source, configPending: !tokenConfigured(),
      });
    }

    if (!(await requireOwner(req, res))) return;
    if (req.method === 'POST' || req.method === 'PUT') {
      const body = await readBody(req);
      const agent = sanitizeAgent(body, req.method === 'PUT' ? cleanString(body.id, 60) : null);
      if (!agent) {
        return sendJson(res, 400, {
          error: 'invalid_agent',
          message: 'Informe nome, departamento válido e função do agente.',
        });
      }
      if (!tokenConfigured()) return configPending(res);
      const { agents, sha } = await loadAgents();
      const idx = agents.findIndex((a) => a.id === agent.id);
      if (req.method === 'POST' && idx >= 0) {
        return sendJson(res, 409, { error: 'already_exists', message: 'Já existe um agente com esse id.' });
      }
      if (req.method === 'PUT' && idx < 0) {
        return sendJson(res, 404, { error: 'not_found', message: 'Agente não encontrado.' });
      }
      const next = idx >= 0
        ? agents.map((a, i) => (i === idx ? agent : a))
        : [...agents, agent];
      await saveAgents(next, sha, `${req.method === 'POST' ? 'Cadastra' : 'Atualiza'} agente ${agent.name} pelo Escritório de IA`);
      return sendJson(res, req.method === 'POST' ? 201 : 200, { ok: true, agent, agents: next });
    }

    if (req.method === 'DELETE') {
      const url = new URL(req.url, 'http://localhost');
      const id = cleanString(url.searchParams.get('id'), 60);
      if (!id) return sendJson(res, 400, { error: 'invalid_id' });
      if (id === 'ella') {
        return sendJson(res, 400, { error: 'protected', message: 'A Ella é a diretora e não pode ser excluída.' });
      }
      if (!tokenConfigured()) return configPending(res);
      const { agents, sha } = await loadAgents();
      if (!agents.some((a) => a.id === id)) {
        return sendJson(res, 404, { error: 'not_found', message: 'Agente não encontrado.' });
      }
      const next = agents.filter((a) => a.id !== id);
      await saveAgents(next, sha, `Remove agente ${id} pelo Escritório de IA`);
      return sendJson(res, 200, { ok: true, agents: next });
    }

    return sendJson(res, 405, { error: 'method_not_allowed' });
  } catch {
    return sendJson(res, 502, {
      error: 'github_error',
      message: 'Não consegui falar com o GitHub agora. Confira o token e tente de novo.',
    });
  }
}
