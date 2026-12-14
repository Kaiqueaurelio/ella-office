// Armazenamento compartilhado do Ella Office.
// Prioridade de persistência dos arquivos JSON (data/*.json):
//   1. Vercel Blob privado (padrão; sem custo no Hobby, sem token manual)
//   2. Repositório privado via Contents API (só se GITHUB_TOKEN existir)
//   3. Memória da instância, com aviso configPending (nunca finge que salvou)
// Presença continua em memória (heartbeat + polling curto, expira sozinha).
import { tokenConfigured, getFile, putFile } from './_github.js';
import { blobConfigured, blobGetJson, blobPutJson } from './_blob.js';

const g = globalThis;
if (!g.__ellaOfficeStore) {
  g.__ellaOfficeStore = {
    presence: new Map(),
    memory: new Map(),
    cache: new Map(),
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
    } catch {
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
      await blobPutJson(path, data);
      return { persisted: true };
    } catch {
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

export function activePresence() {
  const now = Date.now();
  const out = [];
  for (const [id, person] of store.presence) {
    if (now - person.at > 15000) { store.presence.delete(id); continue; }
    out.push(person);
  }
  return out;
}
