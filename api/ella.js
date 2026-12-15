// /api/ella — API protegida para a Ella operar a fila do site.
// Autenticação: Authorization: Bearer <ELLA_API_TOKEN> (variável de
// ambiente na Vercel; o token nunca aparece em resposta nenhuma).
//   GET    /api/ella?status=a_fazer   lista tarefas (filtro opcional)
//   POST   /api/ella                  cria tarefa
//   PATCH  /api/ella  {id,status,result,resultUrl,audioUrl,step,stepKind,stepUrl,agentId,...}
//          step registra a etapa REAL atual no histórico “Ao vivo”;
//          concluir exige result/resultUrl como prova quando houver.
//   DELETE /api/ella?id=123           exclui (arquiva no modo GitHub)
//
// Ponte pública do WorkAdventure (sala de visita, sem token):
//   GET  /api/ella?wa=status    contagens + status por agente (sanitizado:
//                               sem título, etapa, resultado ou dado privado)
//   POST /api/ella?wa=delegate  {agentId,title,code?} cria tarefa real.
//                               Sem código válido, entra aguardando aprovação
//                               do Kaique; com WORKADVENTURE_DELEGATE_CODE
//                               configurado e conferindo, entra direta.
import { createHash, timingSafeEqual } from 'node:crypto';
import { sendJson, readBody } from './_auth.js';
import { listTasks, createTask, updateTask, deleteTask } from './_tasks.js';

const WA_AGENTS = [
  ['ella', 'Ella Ribeiro', 'Diretoria'], ['bia', 'Bia', 'Atendimento e Vendas'],
  ['rafa', 'Rafa', 'Atendimento e Vendas'], ['camila', 'Camila', 'Atendimento e Vendas'],
  ['diego', 'Diego', 'Atendimento e Vendas'], ['paula', 'Paula', 'Atendimento e Vendas'],
  ['igor', 'Igor', 'Atendimento e Vendas'], ['leo', 'Léo', 'Marketing e Conteúdo'],
  ['nina', 'Nina', 'Marketing e Conteúdo'], ['gabi', 'Gabi', 'Marketing e Conteúdo'],
  ['enzo', 'Enzo', 'Marketing e Conteúdo'], ['julia', 'Júlia', 'Marketing e Conteúdo'],
  ['caio', 'Caio', 'Marketing e Conteúdo'], ['teo', 'Téo', 'Produção e Personalizados'],
  ['maya', 'Maya', 'Produção e Personalizados'], ['ruan', 'Ruan', 'Produção e Personalizados'],
  ['alice', 'Alice', 'Produção e Personalizados'], ['bruno', 'Bruno', 'Produção e Personalizados'],
  ['sofia', 'Sofia', 'Produção e Personalizados'], ['ivo', 'Ivo', 'Tecnologia e Projetos'],
  ['sara', 'Sara', 'Tecnologia e Projetos'], ['pedro', 'Pedro', 'Tecnologia e Projetos'],
  ['larissa', 'Larissa', 'Tecnologia e Projetos'], ['felipe', 'Felipe', 'Tecnologia e Projetos'],
  ['marina', 'Marina', 'Tecnologia e Projetos'], ['otto', 'Otto', 'Financeiro e Organização'],
  ['lina', 'Lina', 'Financeiro e Organização'], ['andre', 'André', 'Financeiro e Organização'],
  ['beatriz', 'Beatriz', 'Financeiro e Organização'], ['thiago', 'Thiago', 'Financeiro e Organização'],
  ['renata', 'Renata', 'Financeiro e Organização'], ['miguel', 'Miguel Costa', 'Estúdio Podka'],
];
const WA_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
};
const waHits = new Map();

function secretEquals(presented, expected) {
  if (!presented || !expected) return false;
  const a = createHash('sha256').update(String(presented)).digest();
  const b = createHash('sha256').update(String(expected)).digest();
  return timingSafeEqual(a, b);
}

function authorized(req) {
  const header = String(req.headers.authorization || '');
  const presented = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  return secretEquals(presented, process.env.ELLA_API_TOKEN || '');
}

async function workadventure(req, res, action) {
  if (req.method === 'OPTIONS') return sendJson(res, 204, {}, WA_CORS);
  if (action === 'status' && req.method === 'GET') {
    const { tasks } = await listTasks({});
    const counts = { a_fazer: 0, em_andamento: 0, aguardando_aprovacao: 0, concluida: 0 };
    const byAgent = new Map(WA_AGENTS.map(([id, name, department]) => [id, {
      id, name, department, status: 'livre', open: 0,
    }]));
    for (const t of tasks || []) {
      if (t.archived) continue;
      if (t.status in counts) counts[t.status] += 1;
      const a = byAgent.get(t.agentId);
      if (!a || t.status === 'concluida') continue;
      a.open += 1;
      if (t.status === 'em_andamento') a.status = 'trabalhando';
      else if (t.status === 'aguardando_aprovacao' && a.status !== 'trabalhando') a.status = 'aguardando_aprovacao';
      else if (t.status === 'a_fazer' && a.status === 'livre') a.status = 'na_fila';
    }
    return sendJson(res, 200, {
      ok: true, source: 'ella-office', counts, agents: [...byAgent.values()],
      updatedAt: new Date().toISOString(),
    }, WA_CORS);
  }
  if (action === 'delegate' && req.method === 'POST') {
    const ip = String(req.headers['x-forwarded-for'] || 'local').split(',')[0].trim();
    const now = Date.now();
    const hits = (waHits.get(ip) || []).filter((t) => now - t < 3600000);
    if (hits.length >= 10) {
      return sendJson(res, 429, { error: 'rate_limited', message: 'Muitas delegações seguidas. Tente de novo mais tarde.' }, WA_CORS);
    }
    const body = await readBody(req);
    const agent = WA_AGENTS.find(([id]) => id === String(body.agentId || ''));
    const title = String(body.title || '').trim().slice(0, 160);
    if (!agent) return sendJson(res, 400, { error: 'invalid_agent', message: 'Agente não encontrado.' }, WA_CORS);
    if (title.length < 3) return sendJson(res, 400, { error: 'invalid_title', message: 'Descreva a tarefa.' }, WA_CORS);
    hits.push(now); waHits.set(ip, hits);
    const direct = secretEquals(body.code, process.env.WORKADVENTURE_DELEGATE_CODE || '');
    let task = await createTask({
      title, agentId: agent[0], agentName: agent[1], department: agent[2],
      priority: 'media', origin: 'workadventure',
      description: 'Delegada pela sala do Ella Office no WorkAdventure.' +
        (direct ? '' : ' Entrou aguardando aprovação do Kaique (sem código de delegação direta).'),
    });
    if (!direct) {
      task = await updateTask(task.id, {
        status: 'aguardando_aprovacao',
        step: 'Delegada pelo WorkAdventure; aguardando aprovação do Kaique para executar.',
        stepKind: 'aprovacao',
      });
    }
    return sendJson(res, 201, {
      ok: true, direct,
      task: { id: task.id, agentId: task.agentId, agentName: task.agentName, status: task.status },
    }, WA_CORS);
  }
  return sendJson(res, 405, { error: 'method_not_allowed' }, WA_CORS);
}

export default async function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    const wa = url.searchParams.get('wa');
    if (wa) return await workadventure(req, res, wa);
    if (!process.env.ELLA_API_TOKEN) {
      return sendJson(res, 503, {
        error: 'ella_api_not_configured',
        message: 'A API da Ella ainda não foi configurada neste servidor.',
      });
    }
    if (!authorized(req)) {
      return sendJson(res, 401, { error: 'unauthorized', message: 'Token da Ella inválido.' });
    }

    if (req.method === 'GET') {
      const status = url.searchParams.get('status') || '';
      const { tasks, configPending, backend } = await listTasks({ status });
      return sendJson(res, 200, { ok: true, tasks, configPending, backend });
    }
    if (req.method === 'POST') {
      const body = await readBody(req);
      const task = await createTask(body);
      return sendJson(res, 201, { ok: true, task });
    }
    if (req.method === 'PATCH') {
      const body = await readBody(req);
      const task = await updateTask(Number(body.id), body);
      return sendJson(res, 200, { ok: true, task });
    }
    if (req.method === 'DELETE') {
      const result = await deleteTask(Number(url.searchParams.get('id')));
      return sendJson(res, 200, result);
    }
    return sendJson(res, 405, { error: 'method_not_allowed' });
  } catch (err) {
    return sendJson(res, err.status || 502, {
      error: err.code || 'storage_error',
      message: err.message || 'Não consegui falar com o armazenamento do escritório agora.',
    });
  }
}
