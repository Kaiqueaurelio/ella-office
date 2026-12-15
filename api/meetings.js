// /api/meetings — histórico de reuniões em data/meetings.json no
// armazenamento privado (Vercel Blob; repositório só como opção).
import { requireSession, requireOwner, sendJson, readBody, cleanString } from './_auth.js';
import { loadJson, saveJson, storageConfigured } from './_store.js';

const FILE = 'data/meetings.json';

async function loadMeetings() {
  const { data, persisted } = await loadJson(FILE, []);
  return { meetings: Array.isArray(data) ? data : [], persisted };
}

async function saveMeetings(meetings, message) {
  const saved = await saveJson(FILE, meetings, message);
  if (!saved.persisted) {
    const err = new Error('Não consegui salvar a reunião no armazenamento do escritório.');
    err.status = 502;
    throw err;
  }
}

function sanitizeMeeting(input) {
  const id = cleanString(input.id, 80);
  const title = cleanString(input.title, 200);
  const agenda = cleanString(input.agenda, 4000);
  if (!id || !title) return null;
  const participants = Array.isArray(input.participants)
    ? input.participants.map((p) => cleanString(p, 60)).filter(Boolean).slice(0, 40)
    : [];
  const decisions = Array.isArray(input.decisions)
    ? input.decisions.map((d) => (typeof d === 'string'
      ? { text: cleanString(d, 500), agentId: '', taskId: null, taskTitle: '' }
      : {
        text: cleanString(d && d.text, 500),
        agentId: cleanString(d && d.agentId, 60),
        taskId: Number.isFinite(Number(d && d.taskId)) && Number(d.taskId) > 0 ? Number(d.taskId) : null,
        taskTitle: cleanString(d && d.taskTitle, 200),
      })).filter((d) => d.text).slice(0, 50)
    : [];
  const messages = Array.isArray(input.messages)
    ? input.messages.map((m) => ({
      agentId: cleanString(m && m.agentId, 60) || 'kaique',
      name: cleanString(m && m.name, 80),
      text: cleanString(m && m.text, 1200),
      at: cleanString(m && m.at, 40) || new Date().toISOString(),
      source: cleanString(m && m.source, 40),
    })).filter((m) => m.text).slice(-200)
    : [];
  const status = ['agendada', 'em_andamento', 'concluida'].includes(input.status)
    ? input.status : 'agendada';
  // Transcrição da reunião com pessoas reais (reconhecimento do
  // navegador de quem gravou) e metadados da gravação local. O arquivo
  // de áudio/vídeo fica no aparelho de quem gravou (download), para não
  // consumir a cota gratuita do Blob; aqui só o registro.
  const transcript = Array.isArray(input.transcript)
    ? input.transcript.map((t) => ({
      name: cleanString(t && t.name, 80) || 'Kaique',
      text: cleanString(t && t.text, 1200),
      at: cleanString(t && t.at, 40) || new Date().toISOString(),
    })).filter((t) => t.text).slice(-300)
    : [];
  const recording = input.recording && typeof input.recording === 'object' ? {
    fileName: cleanString(input.recording.fileName, 160),
    mimeType: cleanString(input.recording.mimeType, 80),
    durationSec: Math.max(0, Math.min(86400, Number(input.recording.durationSec) || 0)),
    sizeBytes: Math.max(0, Number(input.recording.sizeBytes) || 0),
    recordedAt: cleanString(input.recording.recordedAt, 40) || null,
    note: cleanString(input.recording.note, 300),
  } : null;
  return {
    id, title, agenda, participants, decisions, messages, transcript, recording, status,
    createdAt: cleanString(input.createdAt, 40) || new Date().toISOString(),
    startedAt: cleanString(input.startedAt, 40) || null,
    endedAt: cleanString(input.endedAt, 40) || null,
  };
}

function configPending(res) {
  return sendJson(res, 503, {
    error: 'config_pending',
    message: 'O armazenamento do escritório ainda não foi configurado, então a reunião NÃO foi sincronizada com o servidor.',
  });
}

export default async function handler(req, res) {
  try {
    const session = await requireSession(req, res);
    if (!session) return;

    if (req.method === 'GET') {
      const { meetings, persisted } = await loadMeetings();
      // Sala privada: convidado fora da reunião não vê pauta nem decisões.
      const visible = session.role === 'owner' ? meetings : meetings.map((m) => ({
        id: m.id, title: 'Reunião em andamento', status: m.status,
        participants: m.participants, decisions: [], messages: [], transcript: [], recording: null, agenda: '',
      }));
      return sendJson(res, 200, { meetings: visible, configPending: !persisted });
    }
    if (!(await requireOwner(req, res))) return;

    if (req.method === 'POST' || req.method === 'PUT') {
      const body = await readBody(req);
      const meeting = sanitizeMeeting(body);
      if (!meeting) {
        return sendJson(res, 400, {
          error: 'invalid_meeting',
          message: 'A reunião precisa de id e título/pauta.',
        });
      }
      if (!storageConfigured()) return configPending(res);
      const { meetings } = await loadMeetings();
      const idx = meetings.findIndex((m) => m.id === meeting.id);
      const next = idx >= 0
        ? meetings.map((m, i) => (i === idx ? meeting : m))
        : [...meetings, meeting];
      await saveMeetings(next, `Registra reunião "${meeting.title}" pelo Ella Office`);
      return sendJson(res, idx >= 0 ? 200 : 201, { ok: true, meeting, meetings: next });
    }

    if (req.method === 'DELETE') {
      const url = new URL(req.url, 'http://localhost');
      const id = cleanString(url.searchParams.get('id'), 80);
      if (!id) return sendJson(res, 400, { error: 'invalid_id' });
      if (!storageConfigured()) return configPending(res);
      const { meetings } = await loadMeetings();
      const next = meetings.filter((m) => m.id !== id);
      await saveMeetings(next, 'Remove reunião pelo Ella Office');
      return sendJson(res, 200, { ok: true, meetings: next });
    }

    return sendJson(res, 405, { error: 'method_not_allowed' });
  } catch {
    return sendJson(res, 502, {
      error: 'storage_error',
      message: 'Não consegui falar com o armazenamento do escritório agora. Tente de novo.',
    });
  }
}
