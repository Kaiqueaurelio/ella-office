// /api/auth — status, primeiro acesso (setup), login e logout.
import {
  hashPassword, verifyPassword, getPasswordHash, rememberPasswordHash,
  createSessionCookie, clearSessionCookie, isAuthenticated, getSession,
  sendJson, readBody, cleanString,
} from './_auth.js';
import { loadJson, saveJson, storageConfigured, storageBackend } from './_store.js';

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const hash = await getPasswordHash();
      const session = hash ? await getSession(req) : null;
      return sendJson(res, 200, {
        passwordConfigured: Boolean(hash),
        authenticated: Boolean(session && session.role === 'owner'),
        role: session ? session.role : null,
        guestName: session && session.role === 'guest' ? session.name : null,
        guestAppearance: session && session.role === 'guest' ? session.appearance : null,
        storageConfigured: storageConfigured(),
        storageBackend: storageBackend(),
      });
    }

    if (req.method !== 'POST') {
      return sendJson(res, 405, { error: 'method_not_allowed' });
    }

    const body = await readBody(req);
    const action = cleanString(body.action, 20);

    if (action === 'logout') {
      return sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearSessionCookie() });
    }

    if (action === 'setup') {
      const existing = await getPasswordHash();
      if (existing) {
        return sendJson(res, 409, {
          error: 'already_configured',
          message: 'A senha já está configurada. Faça login.',
        });
      }
      const password = typeof body.password === 'string' ? body.password : '';
      if (password.length < 8) {
        return sendJson(res, 400, {
          error: 'weak_password',
          message: 'A senha precisa ter pelo menos 8 caracteres.',
        });
      }
      const hash = await hashPassword(password);

      if (storageConfigured()) {
        try {
          const { data } = await loadJson('data/config.json', {});
          const config = (data && typeof data === 'object') ? data : {};
          config.passwordHash = hash;
          config.passwordSetAt = new Date().toISOString();
          const saved = await saveJson(
            'data/config.json', config,
            'Configura a senha do Ella Office (hash scrypt)',
          );
          if (saved.persisted) {
            rememberPasswordHash(hash);
            return sendJson(res, 200, { ok: true, savedTo: storageBackend() }, {
              'Set-Cookie': createSessionCookie(req, hash),
            });
          }
        } catch {
          // Cai para o caminho manual abaixo, sem fingir que salvou.
        }
      }

      // Sem armazenamento (ou falha ao gravar): devolve só o hash
      // colar como SITE_PASSWORD_HASH na Vercel. A senha em si nunca sai
      // daqui nem é gravada.
      return sendJson(res, 200, {
        ok: false,
        setupPending: true,
        passwordHash: hash,
        message: 'Não consegui gravar a senha no armazenamento do servidor. Copie o hash abaixo, crie a variável SITE_PASSWORD_HASH com ele na Vercel, faça um novo deploy e volte para entrar com a senha que você acabou de definir.',
      });
    }

    if (action === 'login') {
      const hash = await getPasswordHash();
      if (!hash) {
        return sendJson(res, 409, {
          error: 'setup_required',
          message: 'A senha ainda não foi configurada. Faça o primeiro acesso.',
        });
      }
      const password = typeof body.password === 'string' ? body.password : '';
      if (!password || !(await verifyPassword(password, hash))) {
        return sendJson(res, 401, { error: 'invalid_password', message: 'Senha incorreta.' });
      }
      return sendJson(res, 200, { ok: true }, {
        'Set-Cookie': createSessionCookie(req, hash),
      });
    }

    return sendJson(res, 400, { error: 'unknown_action' });
  } catch {
    return sendJson(res, 500, { error: 'internal_error', message: 'Algo deu errado. Tente de novo.' });
  }
}
