// Fila de tarefas do Ella Office.
// Backend padrão: data/tasks.json no armazenamento privado (Vercel Blob).
// GitHub Issues continua como opção apenas quando não há Blob e o
// GITHUB_TOKEN existe. Sem nenhum armazenamento, configPending (503 na
// escrita, nunca finge que salvou).
import { loadJson, saveJson, storageConfigured, storageBackend } from './_store.js';
import {
  tokenConfigured, listIssues, getIssue, createIssue, updateIssue, commentIssue,
} from './_github.js';
import { cleanString } from './_auth.js';

export const STATUSES = ['a_fazer', 'em_andamento', 'aguardando_aprovacao', 'concluida'];
export const PRIORITIES = ['baixa', 'media', 'alta', 'urgente'];
const FILE = 'data/tasks.json';
const MARKER = '<!-- ella-office:task -->';
const STATUS_LABEL = {
  a_fazer: 'a fazer',
  em_andamento: 'em andamento',
  aguardando_aprovacao: 'aguardando aprovação',
  concluida: 'concluída',
};

export function tasksBackend() {
  return storageBackend();
}

export function tasksConfigured() {
  return storageConfigured();
}

const HISTORY_KINDS = ['criada', 'inicio', 'etapa', 'status', 'resultado', 'passada', 'bloqueio', 'aprovacao', 'concluida', 'arquivada', 'desarquivada'];

function normalizeHistory(rawHistory) {
  if (!Array.isArray(rawHistory)) return [];
  return rawHistory.slice(-100).map((entry) => ({
    at: cleanString(entry && entry.at, 40) || new Date().toISOString(),
    kind: HISTORY_KINDS.includes(entry && entry.kind) ? entry.kind : 'etapa',
    note: cleanString(entry && entry.note, 1000),
    url: cleanString(entry && entry.url, 1000),
  })).filter((entry) => entry.note || entry.url || entry.kind !== 'etapa');
}

function normalizeTask(raw) {
  const history = normalizeHistory(raw.history);
  const lastStep = [...history].reverse().find((entry) => ['inicio', 'etapa', 'bloqueio', 'aprovacao', 'concluida'].includes(entry.kind) && entry.note);
  return {
    id: Number(raw.id),
    title: cleanString(raw.title, 200),
    description: cleanString(raw.description, 4000),
    agentId: cleanString(raw.agentId, 60),
    agentName: cleanString(raw.agentName, 80),
    department: cleanString(raw.department, 80),
    priority: PRIORITIES.includes(raw.priority) ? raw.priority : 'media',
    status: STATUSES.includes(raw.status) ? raw.status : 'a_fazer',
    result: cleanString(raw.result, 4000),
    resultUrl: cleanString(raw.resultUrl, 1000),
    audioUrl: cleanString(raw.audioUrl, 1000),
    currentStep: cleanString(raw.currentStep, 1000) || (lastStep ? lastStep.note : ''),
    stepUpdatedAt: cleanString(raw.stepUpdatedAt, 40) || (lastStep ? lastStep.at : ''),
    archived: Boolean(raw.archived),
    // Sincronização espaço Muse <-> site: origem + id externo evitam
    // loop/duplicidade; quem executa é uma fila só, a outra espelha.
    origin: cleanString(raw.origin, 40) || 'site',
    externalId: cleanString(raw.externalId, 120),
    history,
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || raw.createdAt || new Date().toISOString(),
    url: raw.url || '',
  };
}

async function loadTaskFile() {
  const { data, persisted } = await loadJson(FILE, { nextId: 1, tasks: [] });
  const tasks = Array.isArray(data && data.tasks) ? data.tasks.map(normalizeTask) : [];
  const nextId = Number(data && data.nextId) > 0
    ? Number(data.nextId)
    : tasks.reduce((max, t) => Math.max(max, t.id || 0), 0) + 1;
  return { nextId, tasks, persisted };
}

async function saveTaskFile(state, message) {
  return saveJson(FILE, { nextId: state.nextId, tasks: state.tasks }, message);
}

/* ---------- GitHub Issues (opção legada, só com GITHUB_TOKEN) ---------- */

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
    '_Tarefa criada pelo Ella Office. Não edite o bloco JSON acima._',
  ].join('\n');
}

function issueToTask(issue) {
  const meta = parseMetadata(issue.body) || {};
  return normalizeTask({
    id: issue.number,
    title: String(issue.title || '').replace(/^\[Tarefa\]\s*/, ''),
    description: descriptionFromBody(issue.body),
    agentId: meta.agentId,
    agentName: meta.agentName,
    department: meta.department,
    priority: meta.priority,
    status: meta.status,
    result: meta.result,
    resultUrl: meta.resultUrl,
    audioUrl: meta.audioUrl,
    currentStep: meta.currentStep,
    stepUpdatedAt: meta.stepUpdatedAt,
    history: meta.history,
    createdAt: issue.created_at,
    updatedAt: issue.updated_at,
    url: issue.html_url,
  });
}

function isOfficeTask(issue) {
  return String(issue.body || '').includes(MARKER);
}

function useGithubIssues() {
  // Padrão: arquivo data/tasks.json no repositório de dados (Contents
  // API). Issues só se ELLA_TASKS_BACKEND=issues for definido.
  return process.env.ELLA_TASKS_BACKEND === 'issues' && tokenConfigured();
}

/* ---------- API da fila (usada pelo site e pela Ella) ---------- */

export async function listTasks({ status = '', includeArchived = false } = {}) {
  if (useGithubIssues()) {
    const issues = await listIssues();
    let tasks = issues.filter(isOfficeTask).map(issueToTask);
    if (status) tasks = tasks.filter((t) => t.status === status);
    return { tasks, configPending: false, backend: 'github' };
  }
  if (!tasksConfigured()) return { tasks: [], configPending: true, backend: 'memory' };
  const state = await loadTaskFile();
  let tasks = state.tasks.filter((t) => includeArchived || !t.archived);
  if (status) tasks = tasks.filter((t) => t.status === status);
  tasks = [...tasks].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return { tasks, configPending: !state.persisted, backend: tasksBackend() };
}

export async function createTask(input) {
  const title = cleanString(input.title, 200);
  const description = cleanString(input.description, 4000);
  const agentId = cleanString(input.agentId, 60);
  const agentName = cleanString(input.agentName, 80);
  const department = cleanString(input.department, 80);
  const priority = PRIORITIES.includes(input.priority) ? input.priority : 'media';
  if (!title || !agentId) {
    const err = new Error('A tarefa precisa de título e de um agente responsável.');
    err.status = 400; err.code = 'invalid_task';
    throw err;
  }
  if (!tasksConfigured()) {
    const err = new Error('O armazenamento do escritório ainda não foi configurado, então a tarefa NÃO foi salva.');
    err.status = 503; err.code = 'config_pending';
    throw err;
  }
  if (useGithubIssues()) {
    const meta = {
      agentId, agentName, department, priority,
      status: 'a_fazer', result: '', createdAt: new Date().toISOString(),
    };
    const issue = await createIssue({
      title: `[Tarefa] ${title}`,
      body: buildBody(description, meta),
      labels: ['tarefa', 'status:a_fazer', `agente:${agentId}`],
    });
    return issueToTask(issue);
  }
  const state = await loadTaskFile();
  const externalId = cleanString(input.externalId, 120);
  if (externalId) {
    const existing = state.tasks.find((t) => t.externalId === externalId);
    if (existing) return existing; // espelho já existe: não duplica
  }
  const now = new Date().toISOString();
  const task = normalizeTask({
    id: state.nextId, title, description, agentId, agentName, department,
    priority, status: 'a_fazer', result: '', createdAt: now, updatedAt: now,
    origin: cleanString(input.origin, 40) || 'site', externalId,
    history: [{ at: now, kind: 'criada', note: `Tarefa criada e delegada para ${agentName || agentId}.` }],
  });
  state.nextId += 1;
  state.tasks.push(task);
  const saved = await saveTaskFile(state, `Cria tarefa "${title}" pelo Ella Office`);
  if (!saved.persisted) {
    const err = new Error('Não consegui salvar a tarefa no armazenamento do escritório. Tente de novo.');
    err.status = 502; err.code = 'storage_error';
    throw err;
  }
  return task;
}

export async function updateTask(id, patch) {
  if (!Number.isInteger(id) || id <= 0) {
    const err = new Error('Informe o id da tarefa.');
    err.status = 400; err.code = 'invalid_id';
    throw err;
  }
  if (!tasksConfigured()) {
    const err = new Error('O armazenamento do escritório ainda não foi configurado, então nada foi salvo.');
    err.status = 503; err.code = 'config_pending';
    throw err;
  }
  if (patch.status !== undefined && !STATUSES.includes(patch.status)) {
    const err = new Error('Status inválido.');
    err.status = 400; err.code = 'invalid_status';
    throw err;
  }

  if (useGithubIssues()) {
    const issue = await getIssue(id);
    if (!issue || !isOfficeTask(issue)) {
      const err = new Error('Tarefa não encontrada.');
      err.status = 404; err.code = 'not_found';
      throw err;
    }
    const meta = parseMetadata(issue.body) || {};
    const changes = [];
    if (patch.status !== undefined && patch.status !== meta.status) {
      changes.push(`status: ${STATUS_LABEL[meta.status] || meta.status || '—'} → ${STATUS_LABEL[patch.status]}`);
      meta.status = patch.status;
    }
    if (patch.result !== undefined) {
      meta.result = cleanString(patch.result, 4000);
      changes.push('resultado atualizado');
    }
    if (patch.agentId !== undefined) {
      meta.agentId = cleanString(patch.agentId, 60);
      meta.agentName = cleanString(patch.agentName, 80) || meta.agentName;
      meta.department = cleanString(patch.department, 80) || meta.department;
      changes.push(`responsável: ${meta.agentName || meta.agentId}`);
    }
    if (patch.priority !== undefined && PRIORITIES.includes(patch.priority)) {
      meta.priority = patch.priority;
    }
    const now = new Date().toISOString();
    meta.history = normalizeHistory(meta.history);
    const stepNote = cleanString(patch.step ?? patch.progressNote ?? patch.actionNote, 1000);
    if (stepNote) {
      meta.currentStep = stepNote;
      meta.stepUpdatedAt = now;
      meta.history.push({ at: now, kind: cleanString(patch.stepKind, 30) === 'bloqueio' ? 'bloqueio' : 'etapa', note: stepNote, url: cleanString(patch.stepUrl, 1000) });
      changes.push(`etapa: ${stepNote}`);
    }
    if (patch.resultUrl !== undefined) meta.resultUrl = cleanString(patch.resultUrl, 1000);
    if (patch.audioUrl !== undefined) meta.audioUrl = cleanString(patch.audioUrl, 1000);
    if (patch.status === 'em_andamento' && !stepNote) {
      meta.currentStep = `Começou a tarefa: ${issue.title.replace(/^\[Tarefa\]\s*/, '')}`;
      meta.stepUpdatedAt = now;
      meta.history.push({ at: now, kind: 'inicio', note: meta.currentStep, url: '' });
    }
    if (patch.status === 'concluida') {
      const proof = cleanString(patch.result ?? meta.result, 1000);
      meta.currentStep = proof ? `Concluiu: ${proof}` : 'Concluiu a tarefa.';
      meta.stepUpdatedAt = now;
      meta.history.push({ at: now, kind: 'concluida', note: meta.currentStep, url: cleanString(patch.resultUrl ?? meta.resultUrl, 1000) });
    }
    meta.history = meta.history.slice(-100);
    meta.updatedAt = now;
    const updated = await updateIssue(id, {
      body: buildBody(descriptionFromBody(issue.body), meta),
      state: meta.status === 'concluida' || patch.archived ? 'closed' : 'open',
      labels: ['tarefa', `status:${meta.status}`, `agente:${meta.agentId}`],
    });
    if (changes.length) {
      try {
        await commentIssue(id, `Atualização pelo Ella Office: ${changes.join('; ')}.`);
      } catch { /* comentário é registro, não derruba a atualização */ }
    }
    return issueToTask(updated);
  }

  const state = await loadTaskFile();
  const idx = state.tasks.findIndex((t) => t.id === id);
  if (idx < 0) {
    const err = new Error('Tarefa não encontrada.');
    err.status = 404; err.code = 'not_found';
    throw err;
  }
  const task = { ...state.tasks[idx] };
  const now = new Date().toISOString();
  const history = [...(task.history || [])];
  const previousStatus = task.status;
  if (patch.status !== undefined && patch.status !== task.status) {
    history.push({ at: now, kind: 'status', note: `${STATUS_LABEL[task.status]} → ${STATUS_LABEL[patch.status]}`, url: '' });
    task.status = patch.status;
  }
  if (patch.result !== undefined) {
    task.result = cleanString(patch.result, 4000);
    if (task.result) history.push({ at: now, kind: 'resultado', note: task.result.slice(0, 1000), url: cleanString(patch.resultUrl ?? task.resultUrl, 1000) });
  }
  if (patch.resultUrl !== undefined) task.resultUrl = cleanString(patch.resultUrl, 1000);
  if (patch.audioUrl !== undefined) task.audioUrl = cleanString(patch.audioUrl, 1000);
  const stepNote = cleanString(patch.step ?? patch.progressNote ?? patch.actionNote, 1000);
  if (stepNote) {
    task.currentStep = stepNote;
    task.stepUpdatedAt = now;
    history.push({
      at: now,
      kind: cleanString(patch.stepKind, 30) === 'bloqueio' ? 'bloqueio' : 'etapa',
      note: stepNote,
      url: cleanString(patch.stepUrl, 1000),
    });
  } else if (patch.status === 'em_andamento' && previousStatus !== 'em_andamento') {
    task.currentStep = `Começou a tarefa: ${task.title}`;
    task.stepUpdatedAt = now;
    history.push({ at: now, kind: 'inicio', note: task.currentStep, url: '' });
  } else if (patch.status === 'aguardando_aprovacao' && previousStatus !== 'aguardando_aprovacao') {
    task.currentStep = cleanString(patch.result ?? task.result, 1000) || `Aguardando aprovação do Kaique: ${task.title}`;
    task.stepUpdatedAt = now;
    history.push({ at: now, kind: 'aprovacao', note: task.currentStep, url: cleanString(patch.resultUrl ?? task.resultUrl, 1000) });
  }
  if (patch.status === 'concluida' && previousStatus !== 'concluida') {
    const proof = cleanString(patch.result ?? task.result, 1000);
    task.currentStep = proof ? `Concluiu: ${proof}` : 'Concluiu a tarefa.';
    task.stepUpdatedAt = now;
    history.push({ at: now, kind: 'concluida', note: task.currentStep, url: cleanString(patch.resultUrl ?? task.resultUrl, 1000) });
  }
  if (patch.agentId !== undefined) {
    task.agentId = cleanString(patch.agentId, 60);
    task.agentName = cleanString(patch.agentName, 80) || task.agentName;
    task.department = cleanString(patch.department, 80) || task.department;
    history.push({ at: now, kind: 'passada', note: `Tarefa passada para ${task.agentName || task.agentId}.`, url: '' });
  }
  if (patch.priority !== undefined && PRIORITIES.includes(patch.priority)) {
    task.priority = patch.priority;
  }
  if (patch.title !== undefined) task.title = cleanString(patch.title, 200) || task.title;
  if (patch.description !== undefined) task.description = cleanString(patch.description, 4000);
  if (patch.archived !== undefined) {
    task.archived = Boolean(patch.archived);
    history.push({ at: now, kind: task.archived ? 'arquivada' : 'desarquivada', note: task.archived ? 'Tarefa arquivada.' : 'Tarefa desarquivada.', url: '' });
  }
  task.history = history.slice(-100);
  task.updatedAt = now;
  state.tasks[idx] = normalizeTask(task);
  const saved = await saveTaskFile(state, `Atualiza tarefa ${id} pelo Ella Office`);
  if (!saved.persisted) {
    const err = new Error('Não consegui salvar a atualização no armazenamento do escritório.');
    err.status = 502; err.code = 'storage_error';
    throw err;
  }
  return state.tasks[idx];
}

export async function deleteTask(id) {
  if (useGithubIssues()) {
    // Issue não se apaga: arquiva fechando.
    return updateTask(id, { archived: true, status: 'concluida' });
  }
  const state = await loadTaskFile();
  const before = state.tasks.length;
  state.tasks = state.tasks.filter((t) => t.id !== id);
  if (state.tasks.length === before) {
    const err = new Error('Tarefa não encontrada.');
    err.status = 404; err.code = 'not_found';
    throw err;
  }
  const saved = await saveTaskFile(state, `Exclui tarefa ${id} pelo Ella Office`);
  if (!saved.persisted) {
    const err = new Error('Não consegui excluir a tarefa no armazenamento do escritório.');
    err.status = 502; err.code = 'storage_error';
    throw err;
  }
  return { ok: true, id };
}
