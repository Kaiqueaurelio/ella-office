// Handler do /api/livekit (rewrite p/ /api/voice?livekit=1 —
// fundido na função de voz p/ não passar das 12 funções do Hobby) — token da sala de proximidade no LiveKit Cloud.
//
// Só para sessão válida (dono ou convidado por link, igual à presença e
// à sinalização WebRTC). A resposta traz apenas a URL pública do
// projeto e um token de participante com validade curta; a API key e
// o segredo ficam no servidor e nunca são devolvidos nem logados.
//
// Sem LIVEKIT_URL/LIVEKIT_API_KEY/LIVEKIT_API_SECRET configuradas,
// responde { configured:false } e o cliente segue no WebRTC atual.
import { requireSession, sendJson, readBody, cleanString } from './_auth.js';
import { livekitConfig, createLiveKitToken, LIVEKIT_ROOM } from './_livekit.js';

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method_not_allowed' });
    const session = await requireSession(req, res);
    if (!session) return;

    const config = livekitConfig();
    if (!config.configured) {
      return sendJson(res, 200, { configured: false, transport: 'webrtc' });
    }

    const body = await readBody(req);
    // Uma identidade por aba (clientId da presença), para duas abas da
    // mesma pessoa não se derrubarem na sala. O personId no metadata é
    // o id usado no mapa/presença, para o cliente medir a proximidade.
    const clientId = cleanString(body.clientId, 80).replace(/[^a-zA-Z0-9-]/g, '');
    const person = session.role === 'owner'
      ? { id: 'kaique', name: 'Kaique' }
      : { id: String(session.guestId || 'convidado'), name: session.name || 'Convidado' };
    const identity = clientId ? `${person.id}:${clientId}` : person.id;

    const { token, expiresAt } = createLiveKitToken({
      apiKey: config.apiKey,
      apiSecret: config.apiSecret,
      identity,
      name: person.name,
      room: LIVEKIT_ROOM,
      metadata: { personId: person.id, role: session.role },
    });

    return sendJson(res, 200, {
      configured: true,
      transport: 'livekit',
      url: config.url,
      room: LIVEKIT_ROOM,
      identity,
      token,
      expiresAt,
    });
  } catch {
    return sendJson(res, 500, { error: 'livekit_failed' });
  }
}
