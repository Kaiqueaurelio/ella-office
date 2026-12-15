// Vercel Blob privado: armazenamento padrão do Ella Office.
// A variável BLOB_READ_WRITE_TOKEN é injetada pela Vercel quando o
// store privado é ligado ao projeto; ela nunca sai do servidor.
import { put, get, list } from '@vercel/blob';

export function blobConfigured() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function blobGetJson(path) {
  const found = await blobGetJsonWithEtag(path);
  return found ? found.data : null;
}

export async function blobGetJsonWithEtag(path) {
  // Leitura resiliente: tenta origem (useCache:false), depois cache do
  // Blob e origem de novo. Falha transitória/rate-limit não pode virar
  // "arquivo vazio" — quem chama trata erro como configPending e NÃO
  // sobrescreve o dado real (ver saveJson em _store.js).
  const attempts = [
    { access: 'private', useCache: true },
    { access: 'private', useCache: false },
    { access: 'public', useCache: true },
  ];
  let lastError = null;
  for (let i = 0; i < attempts.length; i += 1) {
    try {
      const result = await get(path, attempts[i]);
      if (!result || !result.stream) return null;
      const text = await new Response(result.stream).text();
      if (!text) return null;
      return { data: JSON.parse(text), etag: result.blob?.etag || null };
    } catch (err) {
      lastError = err;
      console.error('[blob] get falhou', path, `tentativa ${i + 1}`,
        err?.name || 'Error', String(err?.message || err).slice(0, 300));
      if (i < attempts.length - 1) await sleep(250 * (i + 1));
    }
  }
  // Diagnóstico: list() costuma funcionar mesmo quando o download é
  // bloqueado (cota de transferência) — registra tamanho/existência.
  try {
    const found = await list({ prefix: path, limit: 1 });
    const blob = found?.blobs?.[0];
    console.error('[blob] list', path, blob
      ? `existe size=${blob.size} uploadedAt=${blob.uploadedAt}`
      : 'não encontrado');
  } catch (err) {
    console.error('[blob] list falhou', path, err?.name || 'Error',
      String(err?.message || err).slice(0, 300));
  }
  throw lastError;
}

export async function blobPutJson(path, data, options = {}) {
  return put(path, JSON.stringify(data, null, 2) + '\n', {
    access: 'private',
    addRandomSuffix: false,
    allowOverwrite: options.allowOverwrite !== false,
    ...(options.ifMatch ? { ifMatch: options.ifMatch } : {}),
    contentType: 'application/json',
    cacheControlMaxAge: 0,
  });
}
