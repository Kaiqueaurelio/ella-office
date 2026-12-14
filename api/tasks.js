// /api/tasks — tarefas do escritório (dono logado).
// Persistência no armazenamento privado (Vercel Blob); GitHub Issues só
// como opção quando não há Blob e o GITHUB_TOKEN existe.
import { requireAuth, sendJson, readBody } from './_auth.js';
import { listTasks, createTask, updateTask, deleteTask } from './_tasks.js';

export default async function handler(req, res) {
  try {
    if (!(await requireAuth(req, res))) return;

    if (req.method === 'GET') {
      const url = new URL(req.url, 'http://localhost');
      const status = url.searchParams.get('status') || '';
      const { tasks, configPending, backend } = await listTasks({ status });
      return sendJson(res, 200, { tasks, configPending, backend });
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
