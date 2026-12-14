// /api/tasks — tarefas do escritório como Issues do GitHub.
// Cada tarefa é uma Issue com marcador + bloco JSON de metadados no corpo.
// É essa fila que a Ella (fora daqui) lê e executa; o status volta pela
// própria Issue.
import { requireAuth, sendJson, readBody, cleanString } from './_auth.js';
import {
  tokenConfigured, listIssues, getIssue, createIssue, updateIssue, commentIssue,
} from './_github.js';

const MARKER = '<!-- ella-office:task -->';
const STATUSES = ['a_fazer', 'em_andamento', 'aguardando_aprovacao', 'concluida'];
const PRIORITIES = ['baixa', 'media', 'alta', 'urgente'];
const STATUS_LABEL = {
  a_fazer: 'a fazer',
  em_andamento: 'em andamento',
  aguardando_aprovacao: 'aguardando aprovação',
  concluida: 'concluída',
};

function parseMetadata(body) {
  const match = String(body || '').match(/```json\s*([\s\S]*?)```/);
  if (!match) return null;
  try { return JSON.parse(match[1]); } catch { return null; }
}

function descriptionFromBody(body) {
  const text = String(body || '');
  const idx = text.indexOf(MARKER);
  return (idx >= 0 ? text.slice(0, idx) : text).trim();
}

function buildBody(description, meta) {
  return [
    description || '(sem descrição)',
    '',
    MARKER,
    '```json',
    JSON.stringify(meta, null, 2),
    '```',
    '',
    '_Tarefa criada pelo Ella Office (instância da Decode Analytics). Não edite o bloco JSON acima._',
  ].join('\n');
}

function issueToTask(issue) {
  const meta = parseMetadata(issue.body) || {};
  return {
    id: issue.number,
    title: String(issue.title || '').replace(/^\[Tarefa\]\s*/, ''),
    description: descriptionFromBody(issue.body),
    agentId: meta.agentId || '',
    agentName: meta.agentName || '',
    department: meta.department || '',
    priority: PRIORITIES.includes(meta.priority) ? meta.priority : 'media',
    status: STATUSES.includes(meta.status) ? meta.status : 'a_fazer',
    result: meta.result || '',
    createdAt: issue.created_at,
    updatedAt: issue.updated_at,
    url: issue.html_url,
  };
}

function isOfficeTask(issue) {
  return String(issue.body || '').includes(MARKER);
}

function configPending(res) {
  return sendJson(res, 503, {
    error: 'config_pending',
    message: 'O GITHUB_TOKEN ainda não foi configurado na Vercel, então a tarefa NÃO foi salva. Configure o token (passo a passo no README) e tente de novo.',
  });
}

export default async function handler(req, res) {
  try {
    if (!(await requireAuth(req, res))) return;

    if (req.method === 'GET') {
      if (!tokenConfigured()) {
        return sendJson(res, 200, { tasks: [], configPending: true });
      }
      const issues = await listIssues();
      const tasks = issues.filter(isOfficeTask).map(issueToTask);
      return sendJson(res, 200, { tasks, configPending: false });
    }

    if (req.method === 'POST') {
      const body = await readBody(req);
      const title = cleanString(body.title, 200);
      const description = cleanString(body.description, 4000);
      const agentId = cleanString(body.agentId, 60);
      const agentName = cleanString(body.agentName, 80);
      const department = cleanString(body.department, 80);
      const priority = PRIORITIES.includes(body.priority) ? body.priority : 'media';
      if (!title || !agentId) {
        return sendJson(res, 400, {
          error: 'invalid_task',
          message: 'A tarefa precisa de título e de um agente responsável.',
        });
      }
      if (!tokenConfigured()) return configPending(res);

      const meta = {
        agentId, agentName, department, priority,
        status: 'a_fazer', result: '',
        createdAt: new Date().toISOString(),
      };
      const issue = await createIssue({
        title: `[Tarefa] ${title}`,
        body: buildBody(description, meta),
        labels: ['tarefa', 'status:a_fazer', `agente:${agentId}`],
      });
      return sendJson(res, 201, { ok: true, task: issueToTask(issue) });
    }

    if (req.method === 'PATCH') {
      const body = await readBody(req);
      const id = Number(body.id);
      if (!Number.isInteger(id) || id <= 0) {
        return sendJson(res, 400, { error: 'invalid_id', message: 'Informe o id da tarefa.' });
      }
      if (!tokenConfigured()) return configPending(res);

      const issue = await getIssue(id);
      if (!issue || !isOfficeTask(issue)) {
        return sendJson(res, 404, { error: 'not_found', message: 'Tarefa não encontrada.' });
      }
      const meta = parseMetadata(issue.body) || {};
      const changes = [];

      if (body.status !== undefined) {
        if (!STATUSES.includes(body.status)) {
          return sendJson(res, 400, { error: 'invalid_status' });
        }
        if (body.status !== meta.status) {
          changes.push(`status: ${STATUS_LABEL[meta.status] || meta.status || '—'} → ${STATUS_LABEL[body.status]}`);
          meta.status = body.status;
        }
      }
      if (body.result !== undefined) {
        meta.result = cleanString(body.result, 4000);
        changes.push('resultado atualizado');
      }
      if (body.agentId !== undefined) {
        meta.agentId = cleanString(body.agentId, 60);
        meta.agentName = cleanString(body.agentName, 80) || meta.agentName;
        meta.department = cleanString(body.department, 80) || meta.department;
        changes.push(`responsável: ${meta.agentName || meta.agentId}`);
      }
      if (body.priority !== undefined && PRIORITIES.includes(body.priority)) {
        meta.priority = body.priority;
      }
      meta.updatedAt = new Date().toISOString();

      const updated = await updateIssue(id, {
        body: buildBody(descriptionFromBody(issue.body), meta),
        state: meta.status === 'concluida' ? 'closed' : 'open',
        labels: ['tarefa', `status:${meta.status}`, `agente:${meta.agentId}`],
      });

      if (changes.length) {
        try {
          await commentIssue(id, `Atualização pelo Escritório de IA: ${changes.join('; ')}.`);
        } catch { /* comentário é registro, não pode derrubar a atualização */ }
      }
      return sendJson(res, 200, { ok: true, task: issueToTask(updated) });
    }

    return sendJson(res, 405, { error: 'method_not_allowed' });
  } catch {
    return sendJson(res, 502, {
      error: 'github_error',
      message: 'Não consegui falar com o GitHub agora. Confira o token e tente de novo.',
    });
  }
}
