// Armazenamento compartilhado do Ella Office.
// - Presença: memória da instância serverless (heartbeat + polling curto).
//   É a melhor versão gratuita sem serviço externo: funciona em tempo quase
//   real enquanto as pessoas estão conectadas; presença expira sozinha.
// - Convites, chat e quadros: arquivo JSON no repositório privado via
//   Contents API quando o GITHUB_TOKEN existe; sem token, memória da
//   instância com aviso configPending (nunca finge que salvou).
import { tokenConfigured, getFile, putFile } from './_github.js';

const g = globalThis;
if (!g.__ellaOfficeStore) {
  g.__ellaOfficeStore = {
    presence: new Map(), // id -> {id,name,role,x,y,dir,moving,appearance,status,emote,emoteAt,at}
    memory: new Map(), // path -> {data, sha}
    cache: new Map(), // path -> {data, sha, at}
  };
}
export const store = g.__ellaOfficeStore;

export async function loadJson(path, fallback) {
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
