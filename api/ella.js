// /api/ella — API protegida para a Ella operar a fila do site.
// Autenticação: Authorization: Bearer <ELLA_API_TOKEN> (variável de
// ambiente na Vercel; o token nunca aparece em resposta nenhuma).
//   GET    /api/ella?status=a_fazer   lista tarefas (filtro opcional)
//   POST   /api/ella                  cria tarefa
//   PATCH  /api/ella  {id,status,result,resultUrl,audioUrl,step,stepKind,stepUrl,agentId,...}
//          step registra a etapa REAL atual no histórico “Ao vivo”;
//          concluir exige result/resultUrl como prova quando houver.
//   DELETE /api/ella?id=123           exclui (arquiva no modo GitHub)
import { createHash, timingSafeEqual } from 'node:crypto';
import { sendJson, readBody } from './_auth.js';
import { listTasks, createTask, updateTask, deleteTask } from './_tasks.js';

function authorized(req) {
  const expected = process.env.ELLA_API_TOKEN || '';
  if (!expected) return false;
  const header = String(req.headers.authorization || '');
  const presented = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!presented) return false;
  const a = createHash('sha256').update(presented).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

export default async function handler(req, res) {
  try {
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
      const url = new URL(req.url, 'http://localhost');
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
