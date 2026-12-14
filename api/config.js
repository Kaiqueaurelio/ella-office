// /api/config — status da configuração (sem nenhum segredo).
import { requireAuth, sendJson, getPasswordHash } from './_auth.js';
import { repoInfo } from './_github.js';
import { storageConfigured, storageBackend } from './_store.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'method_not_allowed' });
  if (!(await requireAuth(req, res))) return;
  const { owner, repo } = repoInfo();
  return sendJson(res, 200, {
    storageConfigured: storageConfigured(),
    storageBackend: storageBackend(),
    // Compatibilidade: clientes antigos liam tokenConfigured como
    // "persistência configurada".
    tokenConfigured: storageConfigured(),
    passwordConfigured: Boolean(await getPasswordHash()),
    githubOwner: owner,
    githubRepo: repo,
  });
}
