// Vercel Blob privado: armazenamento padrão do Ella Office.
// A variável BLOB_READ_WRITE_TOKEN é injetada pela Vercel quando o
// store privado é ligado ao projeto; ela nunca sai do servidor.
import { put, get } from '@vercel/blob';

export function blobConfigured() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

export async function blobGetJson(path) {
  const result = await get(path, { access: 'private', useCache: false });
  if (!result || !result.stream) return null;
  const text = await new Response(result.stream).text();
  if (!text) return null;
  return JSON.parse(text);
}

export async function blobPutJson(path, data) {
  await put(path, JSON.stringify(data, null, 2) + '\n', {
    access: 'private',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json',
    cacheControlMaxAge: 0,
  });
}
