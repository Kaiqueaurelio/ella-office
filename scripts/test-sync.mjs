// Teste da sincronização espaço Muse <-> site sem rede real:
// mock da Contents API do GitHub em memória.
process.env.GITHUB_TOKEN = 'teste';
process.env.GITHUB_OWNER = 'Kaiqueaurelio';
process.env.GITHUB_REPO = 'ella-office-data';
let file = null;
globalThis.fetch = async (url, options = {}) => {
  if ((options.method || 'GET') === 'GET') {
    if (!file) return new Response('{}', { status: 404 });
    return Response.json({ content: Buffer.from(file).toString('base64'), sha: 'sha1' });
  }
  const body = JSON.parse(options.body);
  file = Buffer.from(body.content, 'base64').toString('utf8');
  return Response.json({ content: { sha: 'sha2' } });
};
const { createTask, listTasks, updateTask } = await import('../api/_tasks.js');
const assert = (cond, msg) => { if (!cond) { console.error('FALHOU', msg); process.exit(1); } console.log('ok ', msg); };

const a = await createTask({ title: '[teste sync] espaço→site', agentId: 'pedro', agentName: 'Pedro', origin: 'muse', externalId: 'muse:999' });
const b = await createTask({ title: '[teste sync] espaço→site', agentId: 'pedro', origin: 'muse', externalId: 'muse:999' });
assert(a.id === b.id, 'mesmo externalId não duplica');
assert(a.origin === 'muse' && a.externalId === 'muse:999', 'origem/externalId preservados');
const c = await createTask({ title: '[teste sync] site→espaço', agentId: 'sara', agentName: 'Sara', origin: 'site' });
assert(c.id !== a.id, 'tarefa do site ganha id próprio');
await updateTask(a.id, { status: 'em_andamento', step: 'espelhando etapa' });
const { tasks, backend } = await listTasks({});
assert(backend === 'github' && tasks.length === 2, 'lista volta do armazenamento GitHub');
assert(tasks.find((t) => t.id === a.id).currentStep === 'espelhando etapa', 'etapa volta pros dois lados');
console.log('testes de sincronização passaram');
