// LiveKit (opcional): gera o token de acesso à sala de proximidade.
//
// As credenciais vivem SÓ no servidor, em variáveis de ambiente:
//   LIVEKIT_URL        ex.: wss://seu-projeto.livekit.cloud
//   LIVEKIT_API_KEY    chave do projeto LiveKit Cloud
//   LIVEKIT_API_SECRET segredo do projeto (nunca vai ao cliente nem a log)
//
// Sem as três variáveis, o Ella Office continua no WebRTC direto atual
// (sinalização em /api/voice). Com elas, voz/câmera/tela por proximidade
// passam pelo servidor de mídia do LiveKit, que atravessa redes fechadas
// (NAT/firewall) onde a conexão direta pode falhar.
//
// O token é um JWT HS256 assinado com o segredo, no formato que o
// LiveKit espera (iss = API key, sub = identidade, grant "video").
// Gerado aqui com node:crypto, sem dependência nova no servidor.
import { createHmac } from 'node:crypto';

export const LIVEKIT_ROOM = 'ella-office';
export const LIVEKIT_TOKEN_TTL_SECONDS = 4 * 60 * 60;

// Lê e valida a configuração. Retorna { configured:false } se faltar
// qualquer variável ou se a URL não for ws/wss — nesse caso o cliente
// usa o WebRTC atual, sem erro para o usuário.
export function livekitConfig(env = process.env) {
  const url = String(env.LIVEKIT_URL || '').trim();
  const apiKey = String(env.LIVEKIT_API_KEY || '').trim();
  const apiSecret = String(env.LIVEKIT_API_SECRET || '').trim();
  if (!url || !apiKey || !apiSecret) return { configured: false };
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { configured: false };
  }
  if (parsed.protocol !== 'wss:' && parsed.protocol !== 'ws:') {
    return { configured: false };
  }
  return { configured: true, url: parsed.href.replace(/\/$/, ''), apiKey, apiSecret };
}

function base64urlJson(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

// Token de participante: entra na sala do escritório, publica
// microfone/câmera/tela e assina o que os outros publicarem. Quem
// decide o que realmente ouvir/ver é a proximidade no cliente
// (assinatura ligada só para quem está perto no mapa).
export function createLiveKitToken({
  apiKey,
  apiSecret,
  identity,
  name,
  room = LIVEKIT_ROOM,
  metadata = null,
  ttlSeconds = LIVEKIT_TOKEN_TTL_SECONDS,
  nowSeconds = Math.floor(Date.now() / 1000),
}) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload = {
    iss: apiKey,
    sub: identity,
    nbf: nowSeconds,
    exp: nowSeconds + ttlSeconds,
    name: name || identity,
    video: {
      roomJoin: true,
      room,
      canPublish: true,
      canSubscribe: true,
      canPublishData: false,
      canUpdateOwnMetadata: false,
    },
  };
  if (metadata) payload.metadata = JSON.stringify(metadata);
  const unsigned = `${base64urlJson(header)}.${base64urlJson(payload)}`;
  const signature = createHmac('sha256', apiSecret)
    .update(unsigned)
    .digest('base64url');
  return { token: `${unsigned}.${signature}`, expiresAt: payload.exp * 1000 };
}
