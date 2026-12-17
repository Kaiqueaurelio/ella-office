// Conectores do Ella Office (GPT/OpenAI, Muse, Canva, WhatsApp…).
// SEGURANÇA: nenhuma chave em texto puro no código, no repo público ou
// no navegador. A credencial que o Kaique cola no painel é criptografada
// no servidor (AES-256-GCM) com segredo de ambiente da Vercel
// (ELLA_CONNECTOR_SECRET) e só o texto cifrado vai para o armazenamento
// privado. O frontend recebe apenas status — nunca a credencial.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { loadJson, updateJson } from './_store.js';

export const CONNECTORS_FILE = 'data/connectors.json';
const FALLBACK = { credentials: {}, permissions: {}, whatsappAuthorized: false };

export const CONNECTOR_CATALOG = [
  {
    id: 'openai', name: 'GPT (OpenAI)', icon: '🤖',
    env: 'OPENAI_API_KEY', kind: 'api-key',
    use: 'Agentes usam modelos GPT em tarefas que o Kaique pedir.',
    step: 'Cole a chave da OpenAI (platform.openai.com → API keys). Ela é criptografada no servidor e nunca volta para a tela.',
  },
  {
    id: 'anthropic', name: 'Muse (Anthropic)', icon: '🧠',
    env: 'ANTHROPIC_API_KEY', kind: 'api-key',
    use: 'Agentes usam o Claude em tarefas que o Kaique pedir.',
    step: 'Cole a chave da Anthropic (console.anthropic.com → API keys). Ela é criptografada no servidor e nunca volta para a tela.',
  },
  {
    id: 'canva', name: 'Canva', icon: '🎨',
    env: 'CANVA_ACCESS_TOKEN', kind: 'oauth',
    use: 'Agentes criam/editam artes no Canva do Kaique.',
    step: 'O Canva exige login OAuth na conta dele: autorize o acesso no Canva e cole aqui o token gerado, ou conecte pelo conector Canva já autorizado no Muse. Sem esse passo, fica desconectado — nada é inventado.',
  },
  {
    id: 'whatsapp', name: 'WhatsApp', icon: '💬',
    env: null, kind: 'session',
    use: 'Agente atende/vende pelo WhatsApp já autorizado, dentro das regras de vendas da Decode.',
    step: 'Reutiliza a sessão já conectada (uma janela só, regra do Kaique): nenhum QR novo e nenhuma segunda janela. Aqui você só autoriza ou revoga o uso pelos agentes.',
  },
  {
    id: 'nvidia', name: 'NVIDIA (cérebro atual)', icon: '🟢',
    env: 'NVIDIA_API_KEY', kind: 'api-key',
    use: 'Cérebro e vozes dos agentes hoje, com chave própria do Ella Office.',
    step: 'Chave própria já prevista como variável de ambiente na Vercel; conectar outro cérebro não troca o atual sem você mandar.',
  },
];

function encryptionKey() {
  const secret = process.env.ELLA_CONNECTOR_SECRET || '';
  if (secret.length < 16) return null;
  return scryptSync(secret, 'ella-office-connectors-v1', 32);
}
export function vaultConfigured() {
  return Boolean(encryptionKey());
}
export function encryptSecret(plain) {
  const key = encryptionKey();
  if (!key) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return {
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
    at: new Date().toISOString(),
  };
}
export function decryptSecret(record) {
  const key = encryptionKey();
  if (!key || !record) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(record.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(record.tag, 'base64'));
    return Buffer.concat([
      decipher.update(Buffer.from(record.data, 'base64')), decipher.final(),
    ]).toString('utf8');
  } catch {
    return null;
  }
}

export async function connectorsStatus() {
  const { data, persisted } = await loadJson(CONNECTORS_FILE, FALLBACK);
  const stored = { ...structuredClone(FALLBACK), ...data };
  return {
    vaultConfigured: vaultConfigured(),
    configPending: !persisted,
    connectors: CONNECTOR_CATALOG.map((c) => {
      const fromEnv = Boolean(c.env && process.env[c.env]);
      const fromVault = Boolean(stored.credentials[c.id]);
      const whatsappOn = c.id === 'whatsapp' && Boolean(stored.whatsappAuthorized);
      return {
        id: c.id, name: c.name, icon: c.icon, kind: c.kind,
        use: c.use, step: c.step,
        connected: fromEnv || fromVault || whatsappOn,
        source: fromEnv ? 'ambiente da Vercel' : fromVault ? 'cofre criptografado'
          : whatsappOn ? 'sessão já autorizada' : null,
        agents: Array.isArray(stored.permissions[c.id]) ? stored.permissions[c.id] : ['todos'],
      };
    }),
  };
}

/* Uso interno no servidor (nunca devolver ao frontend). */
export async function connectorSecret(id) {
  const catalog = CONNECTOR_CATALOG.find((c) => c.id === id);
  if (!catalog) return null;
  if (catalog.env && process.env[catalog.env]) return process.env[catalog.env];
  const { data } = await loadJson(CONNECTORS_FILE, FALLBACK);
  return decryptSecret(data?.credentials?.[id]);
}

export async function updateConnectors(mutator) {
  return updateJson(CONNECTORS_FILE, FALLBACK, (raw) => {
    const current = { ...structuredClone(FALLBACK), ...raw };
    const next = mutator(current) || current;
    return { data: next };
  }, 'Atualiza conectores do Ella Office (credenciais criptografadas)');
}
