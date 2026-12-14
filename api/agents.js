// /api/agents — agentes do escritório em data/agents.json no
// armazenamento privado (Vercel Blob; repositório só se houver
// GITHUB_TOKEN e não houver Blob). Sem arquivo, devolve a semente.
import { requireSession, requireOwner, sendJson, readBody, cleanString } from './_auth.js';
import { loadJson, saveJson, storageConfigured } from './_store.js';
import { SEED_AGENTS } from './_seed.js';

const FILE = 'data/agents.json';
const DEPARTMENTS = [
  'Diretoria', 'Atendimento e Vendas', 'Marketing e Conteúdo',
  'Produção e Personalizados', 'Tecnologia e Projetos', 'Financeiro e Organização',
];

async function loadAgents() {
  const { data, persisted } = await loadJson(FILE, SEED_AGENTS);
  if (Array.isArray(data) && data.length) {
    return { agents: data, source: persisted ? 'storage' : 'seed', persisted };
  }
  return { agents: SEED_AGENTS, source: 'seed', persisted };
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
    message: 'O armazenamento do escritório ainda não foi configurado, então o agente NÃO foi salvo no servidor.',
  });
}

async function saveAgents(agents, message) {
  const saved = await saveJson(FILE, agents, message);
  if (!saved.persisted) {
    const err = new Error('Não consegui salvar os agentes no armazenamento do escritório.');
    err.status = 502;
    throw err;
  }
}

export default async function handler(req, res) {
  try {
    const session = await requireSession(req, res);
    if (!session) return;

    if (req.method === 'GET') {
      const { agents, source, persisted } = await loadAgents();
      return sendJson(res, 200, {
        agents, source, configPending: !persisted,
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
      if (!storageConfigured()) return configPending(res);
      const { agents } = await loadAgents();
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
      await saveAgents(next, `${req.method === 'POST' ? 'Cadastra' : 'Atualiza'} agente ${agent.name} pelo Ella Office`);
      return sendJson(res, req.method === 'POST' ? 201 : 200, { ok: true, agent, agents: next });
    }

    if (req.method === 'DELETE') {
      const url = new URL(req.url, 'http://localhost');
      const id = cleanString(url.searchParams.get('id'), 60);
      if (!id) return sendJson(res, 400, { error: 'invalid_id' });
      if (id === 'ella') {
        return sendJson(res, 400, { error: 'protected', message: 'A Ella é a diretora e não pode ser excluída.' });
      }
      if (!storageConfigured()) return configPending(res);
      const { agents } = await loadAgents();
      if (!agents.some((a) => a.id === id)) {
        return sendJson(res, 404, { error: 'not_found', message: 'Agente não encontrado.' });
      }
      const next = agents.filter((a) => a.id !== id);
      await saveAgents(next, `Remove agente ${id} pelo Ella Office`);
      return sendJson(res, 200, { ok: true, agents: next });
    }

    return sendJson(res, 405, { error: 'method_not_allowed' });
  } catch {
    return sendJson(res, 502, {
      error: 'storage_error',
      message: 'Não consegui falar com o armazenamento do escritório agora. Tente de novo.',
    });
  }
}
