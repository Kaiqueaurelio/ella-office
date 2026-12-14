// Helper da API REST do GitHub (fetch nativo, sem dependências).
// O token vem só da variável de ambiente GITHUB_TOKEN e nunca é
// devolvido em resposta nenhuma.

export function tokenConfigured() {
  return Boolean(process.env.GITHUB_TOKEN);
}

export function repoInfo() {
  return {
    owner: process.env.GITHUB_OWNER || 'Kaiqueaurelio',
    repo: process.env.GITHUB_REPO || 'ella-office',
  };
}

async function githubFetch(path, options = {}) {
  const { owner, repo } = repoInfo();
  const url = `https://api.github.com/repos/${owner}/${repo}${path}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'ella-office',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });
  return res;
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// Lê um arquivo do repositório via Contents API.
// Retorna { content, sha } ou null quando o arquivo não existe (404).
export async function getFile(path) {
  const res = await githubFetch(`/contents/${encodeURIComponent(path).replaceAll('%2F', '/')}`);
  if (res.status === 404) return null;
  if (!res.ok) throw httpError(res.status, 'github_get_file_failed');
  const data = await res.json();
  const content = Buffer.from(data.content || '', 'base64').toString('utf8');
  return { content, sha: data.sha };
}

// Cria ou atualiza um arquivo via Contents API. Passe o sha atual
// quando o arquivo já existir.
export async function putFile(path, content, message, sha) {
  const body = {
    message,
    content: Buffer.from(content, 'utf8').toString('base64'),
  };
  if (sha) body.sha = sha;
  const res = await githubFetch(`/contents/${encodeURIComponent(path).replaceAll('%2F', '/')}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
  if (!res.ok) throw httpError(res.status, 'github_put_file_failed');
  return res.json();
}

export async function listIssues() {
  const res = await githubFetch('/issues?state=all&per_page=100&sort=updated&direction=desc');
  if (!res.ok) throw httpError(res.status, 'github_list_issues_failed');
  const data = await res.json();
  // A listagem de issues também traz pull requests; eles não são tarefas.
  return data.filter((issue) => !issue.pull_request);
}

export async function getIssue(number) {
  const res = await githubFetch(`/issues/${number}`);
  if (res.status === 404) return null;
  if (!res.ok) throw httpError(res.status, 'github_get_issue_failed');
  return res.json();
}

export async function createIssue({ title, body, labels }) {
  let res = await githubFetch('/issues', {
    method: 'POST',
    body: JSON.stringify({ title, body, labels }),
  });
  if (res.status === 422 && labels && labels.length) {
    // Labels inexistentes podem derrubar a criação em alguns casos:
    // tenta de novo sem labels (o marcador no corpo é o que importa).
    res = await githubFetch('/issues', {
      method: 'POST',
      body: JSON.stringify({ title, body }),
    });
  }
  if (!res.ok) throw httpError(res.status, 'github_create_issue_failed');
  return res.json();
}

export async function updateIssue(number, patch) {
  let res = await githubFetch(`/issues/${number}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  if (res.status === 422 && patch.labels) {
    const { labels, ...rest } = patch;
    res = await githubFetch(`/issues/${number}`, {
      method: 'PATCH',
      body: JSON.stringify(rest),
    });
  }
  if (!res.ok) throw httpError(res.status, 'github_update_issue_failed');
  return res.json();
}

export async function commentIssue(number, body) {
  const res = await githubFetch(`/issues/${number}/comments`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  });
  if (!res.ok) throw httpError(res.status, 'github_comment_failed');
  return res.json();
}
