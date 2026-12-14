# Ella Office

**Ella Office — escritório virtual open source para equipes de agentes de IA.**

> Esta é a instância em operação da **Decode Analytics**, com a Ella Ribeiro
> na diretoria e os departamentos da empresa. O código foi pensado para
> poder ser aberto como ferramenta open source no futuro; enquanto isso, o
> repositório da instância fica privado porque as Issues guardam a fila de
> trabalho real.

Escritório virtual 2D, no estilo de andar por um mapa e
falar com quem está perto (referência de experiência: Gather — a arte aqui é
própria, desenhada em código, sem nenhum asset ou logo do Gather).

Você entra como Kaique, anda pelo escritório, chega perto de um agente e
delega uma tarefa de verdade. A Ella Ribeiro é a diretora: coordena os
agentes, preside as reuniões na mesa da Diretoria e traz as aprovações para
você. São 31 agentes-semente em 5 departamentos (Atendimento e Vendas,
Marketing e Conteúdo, Produção e Personalizados, Tecnologia e Projetos,
Financeiro e Organização) mais a Diretoria, além de recepção e área
comum/copa.

**Nada aqui é simulado.** O status de cada agente (livre, trabalhando,
aguardando aprovação) vem das tarefas reais registradas. Sem tarefa
registrada, todo mundo aparece livre. Sem a configuração do GitHub, o site
avisa com todas as letras que a tarefa **não** foi salva — ele nunca finge
sucesso.

## Como funciona a fila da Ella (tarefas = Issues do GitHub)

Cada tarefa delegada no escritório vira uma **Issue** neste repositório:

- Título: `[Tarefa] ...`
- Corpo: a descrição que você escreveu + um bloco JSON de metadados
  (agente responsável, departamento, prioridade, status, resultado).
- Labels (quando possível): `tarefa`, `status:...`, `agente:...`.

Status possíveis: `a_fazer`, `em_andamento`, `aguardando_aprovacao`,
`concluida`. Concluir fecha a Issue; reabrir, reabre. Toda mudança de status
feita pelo site gera um comentário na Issue registrando a alteração.

É essa fila de Issues que a Ella (fora daqui, no Muse) lê para executar o
trabalho: ela pega a tarefa, faz, registra o resultado e muda o status para
`aguardando_aprovacao`. Aí a tarefa aparece no botão **Aprovações** do
escritório, com contador, para você aprovar (conclui) ou devolver (volta para
em andamento).

Agentes e reuniões ficam em arquivos JSON do próprio repositório
(`data/agents.json` e `data/meetings.json`), lidos e gravados pela Contents
API do GitHub. Ou seja: **o GitHub é o banco de dados** — sem servidor
próprio, sem custo extra.

## Arquitetura

- **Frontend**: HTML/CSS/JS vanilla + canvas (pixel art desenhada em código),
  sem nenhuma dependência npm. `index.html`, `css/styles.css`, `js/app.js`,
  `js/agents-seed.js`, `js/ella-avatar.js` (avatar da Ella embutido como data URI).
- **Backend**: funções serverless da Vercel em `api/*.js` (ESM, `fetch`
  nativo, sem dependências):
  - `api/auth.js` — primeiro acesso, login, logout, status da sessão.
  - `api/config.js` — status da configuração (sem segredos).
  - `api/tasks.js` — tarefas como Issues do GitHub.
  - `api/agents.js` — agentes em `data/agents.json`.
  - `api/meetings.js` — reuniões em `data/meetings.json`.
  - `api/_github.js` e `api/_auth.js` — helpers (GitHub REST; senha scrypt +
    cookie de sessão assinado com HMAC).
- **Dados-semente**: `data/agents.json` (31 agentes), `data/meetings.json`
  (vazio), `data/config.json` (vazio — o hash da senha entra aqui no primeiro
  acesso, se o token já estiver configurado).

## Rodar local

Requer Node 18 ou mais novo. Não precisa instalar nada (zero dependências).

```bash
npm run dev
```

Abre em `http://localhost:3000` (troque a porta com `PORT=4000 npm run dev`).
O servidor local (`scripts/dev-server.mjs`) serve os arquivos estáticos e
roda os mesmos handlers de `/api` da Vercel, então dá para testar tudo de
verdade no seu computador.

Para testar com senha local, gere um hash e coloque num `.env` local
(esse arquivo está no `.gitignore` e **nunca** deve ser commitado):

```bash
node scripts/hash-password.mjs "uma-senha-de-teste"
# copie o hash impresso para o .env:
# SITE_PASSWORD_HASH=<hash>
npm run dev
```

Outros scripts: `npm run build` e `npm test` verificam a sintaxe de todos os
arquivos JS do projeto.

## Variáveis de ambiente

| Variável | Obrigatória? | Para quê |
|---|---|---|
| `GITHUB_TOKEN` | Sim, para salvar tarefas/agentes/reuniões | Token fine-grained do GitHub (passo a passo abaixo). |
| `GITHUB_OWNER` | Não (padrão `Kaiqueaurelio`) | Dono do repositório. |
| `GITHUB_REPO` | Não (padrão `ella-office`) | Nome do repositório. |
| `SITE_PASSWORD_HASH` | Só se a senha não for gravada no repo | Hash scrypt da senha de acesso. |
| `SESSION_SECRET` | Não | Segredo extra para assinar o cookie de sessão. Sem ele, o segredo é derivado do hash da senha. |

Veja `.env.example` (sem valores) como referência.

## Passo a passo: criar o token do GitHub e colar na Vercel

O token é do tipo **fine-grained**, vale **só para este repositório** e só
tem as permissões que o escritório usa: **Issues** e **Contents**, leitura e
escrita.

1. No GitHub, clique na sua foto (canto superior direito) → **Settings**.
2. No menu da esquerda, desça até **Developer settings** (último item).
3. Clique em **Personal access tokens** → **Fine-grained tokens**.
4. Clique em **Generate new token**.
5. Em **Token name**, escreva algo como `ella-office`.
6. Em **Expiration**, escolha um prazo (por exemplo, 1 ano). Quando vencer, é
   só gerar outro e trocar na Vercel.
7. Em **Repository access**, marque **Only select repositories** e escolha
   **somente** o repositório `ella-office`. Não dê acesso a nenhum
   outro repositório.
8. Em **Permissions** → **Repository permissions**, ajuste exatamente isto:
   - **Issues**: `Read and write`
   - **Contents**: `Read and write`
   - Todo o resto: deixe em `No access` (o **Metadata: Read-only** vem
     marcado automaticamente, é normal).
9. Clique em **Generate token**, confirme e **copie o token** (ele só aparece
   uma vez). Não cole o token em chat, e-mail nem arquivo do projeto.
10. Na Vercel, abra o projeto do escritório → **Settings** →
    **Environment Variables**.
11. Crie a variável `GITHUB_TOKEN`, cole o token como valor, marque os
    ambientes **Production** (e **Preview**, se quiser) e salve.
12. Faça um novo deploy (aba **Deployments** → `...` no último deploy →
    **Redeploy**) para a variável passar a valer.

Pronto: a partir daí as tarefas viram Issues de verdade e agentes/reuniões
sincronizam com o repositório.

> Dica de ordem: configure o `GITHUB_TOKEN` **antes** do primeiro acesso.
> Assim, ao definir sua senha, o hash é gravado direto em `data/config.json`
> no repositório privado e você não precisa mexer em mais nada.

## Primeiro acesso: definir sua senha

Na primeira visita, o site mostra a tela de primeiro acesso para você definir
a senha do escritório (mínimo de 8 caracteres, com confirmação).

- **Com o `GITHUB_TOKEN` já configurado**: o servidor gera o hash scrypt da
  senha e grava em `data/config.json` no repositório privado. Você já entra
  direto, logado.
- **Sem o token**: o site mostra o hash gerado e pede para você criar a
  variável `SITE_PASSWORD_HASH` com esse hash na Vercel e fazer um novo
  deploy. Depois é só recarregar e entrar com a senha que você definiu.

A senha em si **nunca** é gravada em arquivo, banco ou log — só o hash
scrypt dela. Não existe senha padrão nem senha no código.

## Segurança

- Todas as rotas `/api` (exceto o próprio `/api/auth`) exigem sessão válida;
  sem login, respondem `401` e nenhum dado real é exposto. Enquanto a senha
  não estiver configurada, só existe a tela de primeiro acesso.
- Login confere a senha com scrypt e emite cookie `httpOnly` assinado com
  HMAC-SHA256, validade de 30 dias. Logout limpa o cookie.
- O `GITHUB_TOKEN` fica só nas variáveis de ambiente da Vercel, nunca é
  devolvido em resposta nenhuma e o token recomendado vale só para este
  repositório, só com Issues e Contents.
- Entradas são validadas no servidor; erros internos não vazam detalhes.
- Mantenha este repositório **privado**: as Issues são a fila de trabalho da
  Decode e `data/config.json` guarda o hash da sua senha.

## Como usar o escritório

- **Andar**: WASD/setas, clique ou toque no chão (ele desvia de paredes e
  móveis), ou o joystick virtual no celular. Câmera segue você; zoom nos
  botões `+`/`−`, na rodinha do mouse ou na pinça. Minimapa no canto.
- **Falar com um agente**: chegue perto (aparece "Pressione E") ou clique
  nele. Abre o painel com função, status real, tarefas dele e o formulário
  de nova tarefa.
- **Buscar agente**: campo no topo — selecionar faz você andar até a mesa
  dele. **Participantes** lista todo mundo por departamento, com status.
- **Seu status** (disponível/focado/em reunião) fica na barra inferior e é
  guardado neste navegador, junto com a sua posição no mapa.
- **Cadastrar agente**: nome, departamento, função, frase do balão e
  aparência com prévia. Com o token configurado, salva no servidor; sem o
  token, fica só neste navegador e o site avisa. Editar/excluir seguem a
  mesma regra. A Ella é protegida e não pode ser excluída.
- **Reuniões**: crie com pauta e participantes de qualquer departamento. Ao
  iniciar, todo mundo caminha até a mesa da Diretoria e senta ao redor (Ella
  na cabeceira). Registre decisões; cada decisão pode virar tarefa para um
  participante. Ao concluir, todos voltam às mesas. O histórico fica neste
  navegador e sincroniza com o servidor quando o token existe.
- **Aprovações**: lista o que está `aguardando_aprovacao`, com contador real
  na barra inferior.

## Limites honestos

- **Sem vídeo, sem voz e sem multiplayer de pessoas reais.** É um escritório
  só seu, com agentes de IA — não é uma chamada com outras pessoas.
- Os agentes não "trabalham sozinhos" dentro do site: quem executa as tarefas
  é a Ella fora daqui, lendo a fila de Issues. O site mostra o status real
  dessa fila, sem inventar atividade.
- Sem o `GITHUB_TOKEN`, dá para entrar (com `SITE_PASSWORD_HASH`), andar pelo
  mapa e ver os agentes, mas tarefas não salvam e agentes/reuniões ficam só
  neste navegador — sempre com aviso claro na tela.
- A lista de tarefas mostra as 100 Issues mais recentes do repositório
  (abertas e fechadas) que tenham o marcador do escritório.
- Trocar a senha depois de configurada: gere um novo hash com
  `node scripts/hash-password.mjs "nova-senha"` e atualize
  `SITE_PASSWORD_HASH` na Vercel (ou o `passwordHash` em `data/config.json`),
  depois faça um novo deploy. Sessões antigas deixam de valer.

## Autorização geral dos agentes

Em 14/12/2026 o Kaique autorizou: **todos os agentes podem fazer qualquer
tipo de tarefa**, não só as do departamento deles. Qualquer agente pode
receber tarefa de qualquer departamento (no cadastro, na transferência e
pelo chat), com selo “autorizado” no painel. A Ella coordena e executa em
nome do agente. Continuam precisando do ok do Kaique: senha/código de
verificação, gasto, publicação ou mensagem externa fora das autorizações
combinadas e compromissos.

## Presença, chat, convidados e objetos

- **Convites**: o Kaique gera link temporário (expira, revogável) no botão
  Convites. O convidado escolhe nome/cor, anda pelo mapa, vê quem está
  presente, usa chat (geral, quem está perto, privado) e emotes — sem
  acesso a tarefas, aprovações ou configurações.
- **Presença ao vivo**: heartbeat + polling curto no próprio backend
  (grátis, sem serviço externo). Só aparece quem está conectado de
  verdade; a presença expira em 15 segundos sem heartbeat. Limite sincero:
  em serverless, instâncias diferentes podem demorar alguns segundos para
  enxergar a mesma presença.
- **Chat** persistente em `data/chat.json` no repositório privado.
  Mensagem para um agente continua virando tarefa real na fila da Ella,
  sem resposta simulada.
- **Objetos clicáveis**: quadro branco desenhável da sala de reunião
  (privado durante reunião ativa), mural de avisos, agenda do dia vinda
  de reuniões/tarefas reais, TV de posts programados editável e atalhos
  (Instagram, WhatsApp, catálogo). Estado em `data/boards.json`.
- **PWA**: instalável no celular (manifest + service worker só do app
  shell; `/api` nunca entra em cache).

## Deploy em 1 clique

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/Kaiqueaurelio/ella-office)

Depois do deploy, configure `GITHUB_TOKEN` (fine-grained, só deste
repositório, Issues + Contents read/write) em Settings → Environment
Variables e defina a senha no primeiro acesso. Veja `.env.example`.

## Checklist antes de abrir o repositório (open source)

O código já está pronto (licença MIT, README PT+EN, CONTRIBUTING,
`.env.example`, semente genérica em `data/example-agents.json`), mas
**não torne público este repositório da instância** sem antes:

- [ ] Remover `data/config.json` (hash da senha), `data/invites.json`,
      `data/chat.json`, `data/boards.json` e `data/meetings.json` reais.
- [ ] Trocar `data/agents.json` e `js/agents-seed.js` pela semente
      genérica de exemplo.
- [ ] Remover a foto real da Ella (`js/ella-avatar.js`) ou confirmar o
      direito de uso da imagem.
- [ ] Remover links/números reais dos atalhos em `data/boards.json`.
- [ ] Fechar/apagar Issues de tarefas reais e revogar o `GITHUB_TOKEN`.
- [ ] Conferir histórico de commits por segredos antes de publicar
      (se houver, recomece o histórico num repositório novo).

---

## English

**Ella Office — an open-source virtual office for AI agent teams.**

A 2D top-down pixel-art office you walk around in: meet agents by
proximity, delegate real tasks (stored as GitHub Issues and executed by a
coordinating agent), hold meetings around the director's table, invite
guests with temporary links, chat (global / nearby / private), send
emotes, and use interactive objects (whiteboard, notice board, daily
agenda, scheduled-posts TV, shortcuts). Installable PWA. Zero npm
dependencies; serverless backend on Vercel; GitHub is the database.

This repository is the live **Decode Analytics** instance (Ella Ribeiro
directing 31 agents) and stays private while it holds the real task
queue. See the checklist above before open-sourcing an instance, and
`CONTRIBUTING.md` to run it locally (`npm run dev`, Node 18+).
License: MIT.
