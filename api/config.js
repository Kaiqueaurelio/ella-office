// /api/config — status da configuração (sem nenhum segredo).
import { requireAuth, sendJson, getPasswordHash } from './_auth.js';
import { repoInfo } from './_github.js';
import { storageConfigured, storageBackend } from './_store.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'method_not_allowed' });
  if (!(await requireAuth(req, res))) return;
  const { owner, repo } = repoInfo();
  let tileworkUrl = null;
  try {
    const parsed = new URL(String(process.env.TILEWORK_URL || '').trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') tileworkUrl = parsed.href;
  } catch { /* sem Tilework configurado: botão fica oculto */ }
  return sendJson(res, 200, {
    tileworkUrl,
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
