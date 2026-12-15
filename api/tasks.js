// /api/tasks — tarefas do escritório (dono logado).
// Persistência no armazenamento privado (Vercel Blob); GitHub Issues só
// como opção quando não há Blob e o GITHUB_TOKEN existe.
import { requireAuth, requireSession, sendJson, readBody } from './_auth.js';
import { listTasks, createTask, updateTask, deleteTask } from './_tasks.js';

function guestPodkaTask(task) {
  const isPodka = String(task.description || '').includes('[podka-episode]')
    || /^podka[:\s]/i.test(task.title || '');
  if (!isPodka) return null;
  return {
    id: task.id,
    title: task.title,
    description: '[podka-episode]',
    status: task.status,
    agentId: 'ella',
    agentName: 'Ella Ribeiro',
    department: 'Marketing e Conteúdo',
    priority: task.priority,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    result: task.result || '',
    resultUrl: task.resultUrl || '',
    audioUrl: task.audioUrl || '',
    currentStep: task.currentStep || '',
    stepUpdatedAt: task.stepUpdatedAt || null,
    history: (Array.isArray(task.history) ? task.history : []).map((entry) => ({
      kind: entry.kind, note: entry.note, url: entry.url || '', at: entry.at,
    })),
  };
}

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const session = await requireSession(req, res);
      if (!session) return;
      const url = new URL(req.url, 'http://localhost');
      const status = url.searchParams.get('status') || '';
      const { tasks, configPending, backend } = await listTasks({ status });
      if (session.role === 'guest') {
        // Convidado vê só os episódios do Podka, sanitizados e iguais
        // aos do Admin — nenhuma outra tarefa, descrição ou regra.
        return sendJson(res, 200, {
          tasks: tasks.map(guestPodkaTask).filter(Boolean),
          configPending, backend, guestPodkaOnly: true,
        });
      }
      return sendJson(res, 200, { tasks, configPending, backend });
    }

    if (!(await requireAuth(req, res))) return;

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
      const url = new URL(req.url, 'http://localhost');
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
