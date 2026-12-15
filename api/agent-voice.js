// /api/agent-voice — voz dos agentes via NVIDIA Magpie TTS.
// A NVIDIA_API_KEY própria do Ella Office vive só no servidor: nunca
// vai para o cliente nem para log. Sem chave, ou se a NVIDIA não
// responder áudio, devolve JSON pedindo o fallback honesto da voz do
// navegador (com o mesmo perfil por agente) — nunca finge que o áudio
// do navegador veio da NVIDIA.
import { requireOwner, readBody, sendJson, cleanString } from './_auth.js';
import { voiceProfileFor, nvidiaVoiceName } from '../js/voice-profiles.js';

const FUNCTION_ID = process.env.NVIDIA_TTS_FUNCTION_ID || '877104f7-e885-42b9-8de8-f6e4c6303969';
const TTS_URL = process.env.NVIDIA_TTS_URL
  || `https://${FUNCTION_ID}.invocation.api.nvcf.nvidia.com/v1/audio/synthesize`;

function fallback(res, configured, reason) {
  return sendJson(res, 200, {
    configured,
    source: 'browser-fallback',
    message: reason,
  });
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Método não permitido.' });
  const session = await requireOwner(req, res);
  if (!session) return;

  const body = await readBody(req).catch(() => ({}));
  const agentId = cleanString(body.agentId, 60) || 'ella';
  const text = cleanString(body.text, 700);
  if (!text) return sendJson(res, 400, { error: 'Texto vazio.' });

  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) return fallback(res, false, 'Chave NVIDIA ainda não configurada; usando a voz do navegador.');

  const profile = voiceProfileFor(agentId);
  const form = new FormData();
  form.set('text', text);
  form.set('language', 'pt-BR');
  form.set('voice', nvidiaVoiceName(profile));
  form.set('model', process.env.NVIDIA_TTS_MODEL || 'magpie-tts-multilingual');
  form.set('sample_rate_hz', '22050');
  form.set('encoding', 'LINEAR_PCM');

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    const response = await fetch(TTS_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'audio/wav, application/json',
        'NVCF-POLL-SECONDS': '10',
      },
      body: form,
    });
    clearTimeout(timer);

    const contentType = response.headers.get('content-type') || '';
    if (!response.ok) {
      return fallback(res, true, `NVIDIA TTS respondeu ${response.status}; usando a voz do navegador.`);
    }

    if (contentType.includes('application/json')) {
      const data = await response.json().catch(() => null);
      const encoded = data?.audio || data?.audioContent || data?.data?.audio;
      if (typeof encoded === 'string' && encoded.length > 100) {
        const audio = Buffer.from(encoded, 'base64');
        res.writeHead(200, {
          'Content-Type': 'audio/wav',
          'Cache-Control': 'no-store',
          'X-Voice-Source': 'nvidia-magpie',
          'X-Voice-Agent': agentId,
        });
        return res.end(audio);
      }
      return fallback(res, true, 'NVIDIA TTS não devolveu áudio agora; usando a voz do navegador.');
    }

    const audio = Buffer.from(await response.arrayBuffer());
    if (audio.length < 100) {
      return fallback(res, true, 'NVIDIA TTS devolveu áudio vazio; usando a voz do navegador.');
    }
    res.writeHead(200, {
      'Content-Type': contentType.includes('audio') ? contentType : 'audio/wav',
      'Cache-Control': 'no-store',
      'X-Voice-Source': 'nvidia-magpie',
      'X-Voice-Agent': agentId,
    });
    return res.end(audio);
  } catch {
    return fallback(res, true, 'Falha ao chamar a NVIDIA TTS agora; usando a voz do navegador.');
  }
}
