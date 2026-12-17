// /api/config — status da configuração (sem nenhum segredo).
import { requireAuth, requireOwner, sendJson, readBody, cleanString, getPasswordHash } from './_auth.js';
import {
  CONNECTOR_CATALOG, connectorsStatus, encryptSecret, updateConnectors, vaultConfigured,
} from './_connectors.js';
import { repoInfo } from './_github.js';
import { storageConfigured, storageBackend } from './_store.js';

export default async function handler(req, res) {
  const url = new URL(req.url || '/', 'http://localhost');
  // Painel de Conectores: só o dono, status sem segredo, credencial
  // criptografada no servidor (ver api/_connectors.js).
  if (url.searchParams.get('connectors') === '1') {
    if (!(await requireOwner(req, res))) return;
    if (req.method === 'GET') return sendJson(res, 200, await connectorsStatus());
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method_not_allowed' });
    const body = await readBody(req);
    const catalog = CONNECTOR_CATALOG.find((c) => c.id === body.id);
    if (!catalog) return sendJson(res, 400, { error: 'unknown_connector' });
    if (body.action === 'connect') {
      if (catalog.kind === 'session') {
        await updateConnectors((cur) => { cur.whatsappAuthorized = true; return cur; });
        return sendJson(res, 200, { ok: true, ...(await connectorsStatus()) });
      }
      const secret = cleanString(body.secret, 500);
      if (secret.length < 8) {
        return sendJson(res, 400, { error: 'invalid_secret', message: 'Cole a chave/token completo do provedor.' });
      }
      if (!vaultConfigured()) {
        return sendJson(res, 409, {
          error: 'vault_not_configured',
          message: 'Falta um passo seu na Vercel: crie a variável de ambiente ELLA_CONNECTOR_SECRET (um texto longo e aleatório, só seu) em Production e faça um novo deploy. Sem ela eu não guardo chave nenhuma — nada em texto puro.',
        });
      }
      const record = encryptSecret(secret);
      await updateConnectors((cur) => { cur.credentials[catalog.id] = record; return cur; });
      return sendJson(res, 200, { ok: true, ...(await connectorsStatus()) });
    }
    if (body.action === 'disconnect') {
      await updateConnectors((cur) => {
        delete cur.credentials[catalog.id];
        if (catalog.id === 'whatsapp') cur.whatsappAuthorized = false;
        return cur;
      });
      return sendJson(res, 200, { ok: true, ...(await connectorsStatus()) });
    }
    if (body.action === 'permissions') {
      const agents = Array.isArray(body.agents)
        ? body.agents.map((a) => cleanString(a, 60)).filter(Boolean).slice(0, 40)
        : ['todos'];
      await updateConnectors((cur) => {
        cur.permissions[catalog.id] = agents.length ? agents : ['todos'];
        return cur;
      });
      return sendJson(res, 200, { ok: true, ...(await connectorsStatus()) });
    }
    return sendJson(res, 400, { error: 'unknown_action' });
  }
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
