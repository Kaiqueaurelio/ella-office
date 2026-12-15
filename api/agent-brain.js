// Cérebro dos agentes via NVIDIA (chave própria do Ella Office).
// A chave vive SÓ no servidor (env NVIDIA_API_KEY, separada por
// aplicativo) — nunca vai para o cliente nem para log. Sem chave, o
// endpoint responde configured:false e o cliente usa o fallback local
// honesto baseado em status real, sem fingir pensamento de IA.
import { requireOwner, readBody, sendJson, cleanString } from './_auth.js';
import { voiceProfileFor, nvidiaVoiceName, voiceProfileSummary } from '../js/voice-profiles.js';

const NVIDIA_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';

/* Voz dos agentes via NVIDIA Magpie TTS (mode:"voice" neste mesmo
   endpoint — o plano Hobby da Vercel limita 12 funções serverless, e
   o escritório já usa todas). Chave só no servidor; sem chave ou sem
   áudio da NVIDIA, JSON pedindo o fallback honesto da voz do
   navegador com o perfil do agente. */
async function handleAgentVoice(res, body) {
  const agentId = cleanString(body.agentId, 60) || 'ella';
  const text = cleanString(body.text, 700);
  if (!text) return sendJson(res, 400, { error: 'Texto vazio.' });
  const profile = voiceProfileFor(agentId);
  const voice = voiceProfileSummary(agentId, profile);
  const fallback = (configured, message) => sendJson(res, 200, {
    configured, source: 'browser-fallback', message, voice,
  });
  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) return fallback(false, 'Chave NVIDIA ainda não configurada; usando a voz do navegador.');

  const functionId = process.env.NVIDIA_TTS_FUNCTION_ID || '877104f7-e885-42b9-8de8-f6e4c6303969';
  const ttsUrl = process.env.NVIDIA_TTS_URL
    || `https://${functionId}.invocation.api.nvcf.nvidia.com/v1/audio/synthesize`;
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
    const response = await fetch(ttsUrl, {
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
      return fallback(true, `NVIDIA TTS respondeu ${response.status}; usando a voz do navegador.`);
    }
    if (contentType.includes('application/json')) {
      const data = await response.json().catch(() => null);
      const encoded = data?.audio || data?.audioContent || data?.data?.audio;
      if (typeof encoded === 'string' && encoded.length > 100) {
        res.writeHead(200, {
          'Content-Type': 'audio/wav', 'Cache-Control': 'no-store',
          'X-Voice-Source': 'nvidia-magpie', 'X-Voice-Agent': agentId,
          'X-Voice-Speaker': profile.speaker, 'X-Voice-Detune': String(profile.detune),
          'X-Voice-Rate': String(profile.rate),
        });
        return res.end(Buffer.from(encoded, 'base64'));
      }
      return fallback(true, 'NVIDIA TTS não devolveu áudio agora; usando a voz do navegador.');
    }
    const audio = Buffer.from(await response.arrayBuffer());
    if (audio.length < 100) return fallback(true, 'NVIDIA TTS devolveu áudio vazio; usando a voz do navegador.');
    res.writeHead(200, {
      'Content-Type': contentType.includes('audio') ? contentType : 'audio/wav',
      'Cache-Control': 'no-store',
      'X-Voice-Source': 'nvidia-magpie', 'X-Voice-Agent': agentId,
      'X-Voice-Speaker': profile.speaker, 'X-Voice-Detune': String(profile.detune),
      'X-Voice-Rate': String(profile.rate),
    });
    return res.end(audio);
  } catch {
    return fallback(true, 'Falha ao chamar a NVIDIA TTS agora; usando a voz do navegador.');
  }
}


/* Reunião ao vivo (mode:"meeting"): Ella preside e os agentes da mesa
   respondem um por vez com ideias concretas, usando pedido, regras da
   frente, histórico da reunião e status real. Decisões só viram tarefa
   no cliente depois de criadas de verdade; aqui nada é executado. */
async function handleMeetingBrain(res, body) {
  const message = cleanString(body.message, 1200);
  if (!message) return sendJson(res, 400, { error: 'Mensagem vazia.' });
  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) return sendJson(res, 200, { configured: false, source: 'local-fallback', replies: [], decisions: [] });
  const agents = Array.isArray(body.agents) ? body.agents.slice(0, 12) : [];
  const history = Array.isArray(body.history) ? body.history.slice(-16) : [];
  const roster = agents.map((a) => `- ${cleanString(a.id, 40)}: ${cleanString(a.name, 60)} (${cleanString(a.department, 80)}; ${cleanString(a.role, 180)}; status real: ${cleanString(a.status, 180)})`).join('\n');
  const transcript = history.map((m) => `${cleanString(m.name, 60) || cleanString(m.agentId, 40)}: ${cleanString(m.text, 500)}`).join('\n');
  const system = [
    'Você conduz uma reunião ao vivo no escritório virtual Ella Office, em português brasileiro.',
    'A Ella Ribeiro preside a mesa. O Kaique acabou de falar; responda com uma rodada curta: primeiro a Ella organiza o pedido e chama quem vai opinar, depois 2 a 4 agentes relevantes dão ideias concretas e diferentes, um por vez, cada um na sua voz e função. Se o Kaique pedir a opinião de um agente pelo nome, esse agente responde primeiro depois da Ella. Se ele só conversar/perguntar, responda à pergunta sem inventar tarefa.',
    'Participantes na mesa (use somente estes ids):',
    roster,
    cleanString(body.title, 200) ? `Reunião: ${cleanString(body.title, 200)}` : '',
    cleanString(body.agenda, 1000) ? `Pauta: ${cleanString(body.agenda, 1000)}` : '',
    cleanString(body.frontLabel, 80) ? `Frente: ${cleanString(body.frontLabel, 80)}` : '',
    cleanString(body.frontRules, 1600) ? `Regras/treinamento da frente: ${cleanString(body.frontRules, 1600)}` : '',
    transcript ? `Histórico real da reunião até aqui:\n${transcript}` : '',
    'Regras duras: nunca invente cliente, valor, prazo, publicação, resultado ou tarefa concluída; status citado tem que ser o status real informado. Ideia tem que ser acionável e respeitar as regras da frente. Senha/código, gasto, publicação/mensagem externa fora das autorizações nomeadas e compromisso dependem do ok do Kaique — nesses casos a decisão deve dizer que aguarda o ok dele.',
    'Decisões: inclua em "decisions" somente o que o Kaique pediu para fazer ou o que ficou combinado de executar agora, com responsável da mesa e título de tarefa curto e executável. Se ele só pediu ideias/opinião, decisions fica vazio. No máximo 4 decisões.',
    'Cada fala: 1 a 3 frases curtas, naturais, próprias para ouvir em voz alta. Nada de markdown.',
    'Responda SOMENTE com JSON válido: {"replies":[{"agentId":"ella","text":"fala"}],"decisions":[{"text":"decisão combinada","agentId":"id do responsável","taskTitle":"título curto da tarefa"}]}',
  ].filter(Boolean).join('\n');
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25_000);
    const response = await fetch(NVIDIA_URL, {
      method: 'POST', signal: controller.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: process.env.NVIDIA_MODEL || 'z-ai/glm-5.3-flash',
        messages: [{ role: 'system', content: system }, { role: 'user', content: `Kaique disse na reunião: ${message}` }],
        temperature: 0.55, max_tokens: 900,
      }),
    });
    clearTimeout(timer);
    if (!response.ok) return sendJson(res, 200, { configured: true, source: 'local-fallback', replies: [], decisions: [], error: `NVIDIA respondeu ${response.status}.` });
    const data = await response.json();
    const text = data?.choices?.[0]?.message?.content || '';
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return sendJson(res, 200, { configured: true, source: 'local-fallback', replies: [], decisions: [] });
    const parsed = JSON.parse(match[0]);
    const validIds = new Set(agents.map((a) => cleanString(a.id, 40)));
    const replies = (Array.isArray(parsed.replies) ? parsed.replies : [])
      .map((r) => ({ agentId: cleanString(r?.agentId, 40), text: cleanString(r?.text, 700) }))
      .filter((r) => validIds.has(r.agentId) && r.text).slice(0, 6);
    if (!replies.length) return sendJson(res, 200, { configured: true, source: 'local-fallback', replies: [], decisions: [] });
    const decisions = (Array.isArray(parsed.decisions) ? parsed.decisions : [])
      .map((d) => ({ text: cleanString(d?.text, 500), agentId: cleanString(d?.agentId, 40), taskTitle: cleanString(d?.taskTitle, 180) }))
      .filter((d) => d.text && d.taskTitle && validIds.has(d.agentId)).slice(0, 4);
    return sendJson(res, 200, { configured: true, source: 'nvidia', replies, decisions });
  } catch {
    return sendJson(res, 200, { configured: true, source: 'local-fallback', replies: [], decisions: [], error: 'Falha ao chamar a NVIDIA agora.' });
  }
}


export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Método não permitido.' });
  const session = await requireOwner(req, res);
  if (!session) return;

  const body = await readBody(req).catch(() => ({}));
  if (body.mode === 'voice') return handleAgentVoice(res, body);
  if (body.mode === 'meeting') return handleMeetingBrain(res, body);
  const command = cleanString(body.command, 600);
  const agents = Array.isArray(body.agents) ? body.agents.slice(0, 40) : [];
  const context = cleanString(body.context, 4000);
  if (!command) return sendJson(res, 400, { error: 'Comando vazio.' });

  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) {
    return sendJson(res, 200, { configured: false, source: 'local-fallback' });
  }

  const roster = agents
    .map((a) => `- ${cleanString(a.id, 40)}: ${cleanString(a.name, 60)} (${cleanString(a.role, 120)}; status real: ${cleanString(a.status, 120)})`)
    .join('\n');
  const system = [
    'Você interpreta comandos de voz do Kaique dentro do escritório virtual Ella Office e responde COMO o agente chamado, em português brasileiro, curto e natural (1-2 frases, será falado em voz alta).',
    'Agentes disponíveis:',
    roster,
    '- miguel: Miguel Costa (co-host do Podka Podcast)',
    'Intenções possíveis: "summon" (agente vir até a sala do Kaique / perto dele), "task" (passar uma tarefa real para um agente), "podcast" (gravar episódio do Podka com Ella e Miguel), "chat" (conversa/pergunta).',
    'Regras: nunca invente tarefa concluída, cliente, valor ou publicação; status citado tem que ser o status real informado. Se o comando não nomear agente, o responsável é ella.',
    context ? `Contexto real agora: ${context}` : '',
    'Responda SOMENTE com JSON válido: {"intent":"summon|task|podcast|chat","agentId":"id do agente","taskTitle":"título curto da tarefa ou vazio","reply":"resposta falada do agente"}',
  ].filter(Boolean).join('\n');

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    const response = await fetch(NVIDIA_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: process.env.NVIDIA_MODEL || 'z-ai/glm-5.3-flash',
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: command },
        ],
        temperature: 0.4,
        max_tokens: 300,
      }),
    });
    clearTimeout(timer);
    if (!response.ok) {
      return sendJson(res, 200, { configured: true, source: 'local-fallback', error: `NVIDIA respondeu ${response.status}.` });
    }
    const data = await response.json();
    const text = data?.choices?.[0]?.message?.content || '';
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return sendJson(res, 200, { configured: true, source: 'local-fallback' });
    const parsed = JSON.parse(match[0]);
    const intent = ['summon', 'task', 'podcast', 'chat'].includes(parsed.intent) ? parsed.intent : 'chat';
    return sendJson(res, 200, {
      configured: true,
      source: 'nvidia',
      intent,
      agentId: cleanString(parsed.agentId, 40) || 'ella',
      taskTitle: cleanString(parsed.taskTitle, 180),
      reply: cleanString(parsed.reply, 400),
    });
  } catch {
    return sendJson(res, 200, { configured: true, source: 'local-fallback', error: 'Falha ao chamar a NVIDIA agora.' });
  }
}
