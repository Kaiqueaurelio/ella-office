// Armazenamento compartilhado do Ella Office.
// Prioridade de persistência dos arquivos JSON (data/*.json):
//   1. Vercel Blob privado (padrão; sem custo no Hobby, sem token manual)
//   2. Repositório privado via Contents API (só se GITHUB_TOKEN existir)
//   3. Memória da instância, com aviso configPending (nunca finge que salvou)
// Presença continua em memória (heartbeat + polling curto, expira sozinha).
import { tokenConfigured, getFile, putFile } from './_github.js';
import { blobConfigured, blobGetJson, blobGetJsonWithEtag, blobPutJson } from './_blob.js';

const g = globalThis;
if (!g.__ellaOfficeStore) {
  g.__ellaOfficeStore = {
    presence: new Map(),
    memory: new Map(),
    cache: new Map(),
    locks: new Map(),
  };
}
export const store = g.__ellaOfficeStore;

export function storageConfigured() {
  return blobConfigured() || tokenConfigured();
}

export function storageBackend() {
  if (blobConfigured()) return 'blob';
  if (tokenConfigured()) return 'github';
  return 'memory';
}

export async function loadJson(path, fallback) {
  if (blobConfigured()) {
    try {
      const data = await blobGetJson(path);
      if (data === null || data === undefined) {
        return { data: structuredClone(fallback), sha: null, persisted: true };
      }
      store.memory.set(path, { data });
      return { data, sha: null, persisted: true };
    } catch (err) {
      console.error('[store] load falhou', path,
        err?.name || 'Error', String(err?.message || err).slice(0, 300));
      const mem = store.memory.get(path);
      return { data: mem ? mem.data : structuredClone(fallback), sha: null, persisted: false };
    }
  }
  if (!tokenConfigured()) {
    const mem = store.memory.get(path);
    return { data: mem ? mem.data : structuredClone(fallback), sha: null, persisted: false };
  }
  const cached = store.cache.get(path);
  if (cached && Date.now() - cached.at < 5000) {
    return { data: cached.data, sha: cached.sha, persisted: true };
  }
  try {
    const file = await getFile(path);
    if (!file) return { data: structuredClone(fallback), sha: null, persisted: true };
    const data = JSON.parse(file.content || 'null') ?? structuredClone(fallback);
    store.cache.set(path, { data, sha: file.sha, at: Date.now() });
    return { data, sha: file.sha, persisted: true };
  } catch {
    const mem = store.memory.get(path);
    return { data: mem ? mem.data : structuredClone(fallback), sha: null, persisted: false };
  }
}

export async function saveJson(path, data, message) {
  store.memory.set(path, { data });
  if (blobConfigured()) {
    try {
      // Proteção de dados: se não dá para LER o arquivo atual, não
      // sobrescreve — uma falha de leitura não pode apagar a fila real
      // gravando o fallback vazio por cima.
      await blobGetJson(path);
      await blobPutJson(path, data);
      return { persisted: true };
    } catch (err) {
      console.error('[store] save recusado/falhou', path,
        err?.name || 'Error', String(err?.message || err).slice(0, 300));
      return { persisted: false };
    }
  }
  if (!tokenConfigured()) return { persisted: false };
  try {
    const current = await getFile(path);
    const result = await putFile(
      path,
      JSON.stringify(data, null, 2) + '\n',
      message,
      current ? current.sha : undefined,
    );
    const sha = result && result.content ? result.content.sha : null;
    store.cache.set(path, { data, sha, at: Date.now() });
    return { persisted: true };
  } catch {
    return { persisted: false };
  }
}

export function activePresence(now = Date.now()) {
  const out = [];
  for (const [id, person] of store.presence) {
    if (now - person.at > 15000) { store.presence.delete(id); continue; }
    out.push(person);
  }
  return out;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isPreconditionFailure(err) {
  return err?.name === 'BlobPreconditionFailedError'
    || /precondition|etag|already exists/i.test(String(err?.message || err || ''));
}

/**
 * Atualização compartilhada e segura entre instâncias serverless.
 * No Blob, lê com ETag e grava condicionalmente; se outra instância
 * gravar no meio, relê e reaplica o mutator (sem perder a outra escrita).
 * O mutator recebe uma cópia e devolve { data, result, changed }.
 * changed=false evita escrita (leituras/claims vazios).
 */
export async function updateJson(path, fallback, mutator, message) {
  if (blobConfigured()) {
    let lastError = null;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      try {
        const found = await blobGetJsonWithEtag(path);
        const current = found ? found.data : structuredClone(fallback);
        const outcome = await mutator(structuredClone(current));
        const next = outcome?.data ?? current;
        if (outcome?.changed === false) {
          store.memory.set(path, { data: next });
          return { data: next, result: outcome?.result, persisted: true, changed: false };
        }
        await blobPutJson(path, next, found?.etag
          ? { ifMatch: found.etag }
          : { allowOverwrite: false });
        store.memory.set(path, { data: next });
        return { data: next, result: outcome?.result, persisted: true, changed: true };
      } catch (err) {
        lastError = err;
        if (!isPreconditionFailure(err) || attempt === 7) break;
        await sleep(25 + attempt * 35 + Math.random() * 45);
      }
    }
    // Não finge persistência: devolve o último estado conhecido e sinaliza.
    const mem = store.memory.get(path);
    const current = mem ? mem.data : structuredClone(fallback);
    const outcome = await mutator(structuredClone(current));
    const next = outcome?.data ?? current;
    store.memory.set(path, { data: next });
    return {
      data: next, result: outcome?.result, persisted: false,
      changed: outcome?.changed !== false, error: lastError,
    };
  }

  // Memória/GitHub: serializa neste processo para não perder escritas
  // concorrentes locais. No GitHub continua sendo o caminho legado.
  const previous = store.locks.get(path) || Promise.resolve();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  store.locks.set(path, previous.then(() => gate));
  await previous;
  try {
    const { data } = await loadJson(path, fallback);
    const outcome = await mutator(structuredClone(data));
    const next = outcome?.data ?? data;
    if (outcome?.changed === false) {
      store.memory.set(path, { data: next });
      return { data: next, result: outcome?.result, persisted: storageConfigured(), changed: false };
    }
    const saved = await saveJson(path, next, message);
    return { data: next, result: outcome?.result, persisted: saved.persisted, changed: true };
  } finally {
    release();
  }
}

export const PRESENCE_FILE = 'data/presence.json';
export const PRESENCE_TTL_MS = 15_000;

export function prunePresenceState(state, now = Date.now()) {
  const next = {
    people: state && typeof state.people === 'object' && state.people ? state.people : {},
    left: state && typeof state.left === 'object' && state.left ? state.left : {},
  };
  for (const [id, person] of Object.entries(next.people)) {
    if (!person || now - Number(person.at || 0) > PRESENCE_TTL_MS) delete next.people[id];
  }
  for (const [key, at] of Object.entries(next.left)) {
    if (now - Number(at || 0) > 5 * 60_000) delete next.left[key];
  }
  return next;
}

export async function readPresence() {
  const { data } = await loadJson(PRESENCE_FILE, { people: {}, left: {} });
  const state = prunePresenceState(data);
  // Mantém o mapa local sincronizado para consumidores legados.
  store.presence.clear();
  for (const person of Object.values(state.people)) store.presence.set(person.id, person);
  return Object.values(state.people);
}
