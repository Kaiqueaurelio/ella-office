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
| `BLOB_READ_WRITE_TOKEN` | Automática | Injetada pela Vercel ao ligar um Blob privado ao projeto. É o armazenamento padrão de tarefas/agentes/reuniões/chat/objetos — nenhum passo manual. |
| `ELLA_API_TOKEN` | Para a Ella operar a fila | Token Bearer da API `/api/ella`. Gere um valor aleatório longo e cadastre na Vercel; nunca commite. |
| `GITHUB_TOKEN` | Não (opcional) | Só se quiser o modo legado com GitHub Issues/arquivos no repo em vez do Blob. |
| `GITHUB_OWNER` | Não (padrão `Kaiqueaurelio`) | Dono do repositório. |
| `GITHUB_REPO` | Não (padrão `ella-office`) | Nome do repositório. |
| `SITE_PASSWORD_HASH` | Só se a senha não for gravada no repo | Hash scrypt da senha de acesso. |
| `SESSION_SECRET` | Não | Segredo extra para assinar o cookie de sessão. Sem ele, o segredo é derivado do hash da senha. |

Veja `.env.example` (sem valores) como referência.

## Armazenamento (sem passo manual)

O padrão é um **Vercel Blob privado** ligado ao projeto: tarefas, agentes,
reuniões, chat, quadros, convites e o hash da senha persistem nele, sem
custo no plano Hobby e sem token manual. A API protegida `/api/ella`
(Bearer `ELLA_API_TOKEN`) lista tarefas a fazer, marca em andamento,
aguardando aprovação e conclui com resultado — é por ela que a Ella opera
a fila do site.

## Opcional: token do GitHub (modo legado)

Só é necessário se você quiser trocar o Blob por GitHub Issues/arquivos no
repositório. Nesse modo, o token é do tipo **fine-grained**, vale **só para
este repositório** e só tem as permissões que o escritório usa: **Issues**
e **Contents**, leitura e escrita. Passo a passo:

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

Pronto: nesse modo legado, as tarefas viram Issues e agentes/reuniões
sincronizam com o repositório. Com o Blob ligado, nada disso é necessário.

> Com o Blob privado ligado ao projeto, ao definir sua senha o hash é
> gravado direto no armazenamento privado e você não precisa mexer em
> mais nada.

## Primeiro acesso: definir sua senha

Na primeira visita, o site mostra a tela de primeiro acesso para você definir
a senha do escritório (mínimo de 8 caracteres, com confirmação).

- **Com o armazenamento configurado (Blob privado)**: o servidor gera o
  hash scrypt da senha e grava no armazenamento privado. Você já entra
  direto, logado.
- **Sem armazenamento**: o site mostra o hash gerado e pede para você criar a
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
- Tokens (`BLOB_READ_WRITE_TOKEN`, `ELLA_API_TOKEN`, o opcional
  `GITHUB_TOKEN` e o `LIVEKIT_API_SECRET`) ficam só nas variáveis de
  ambiente da Vercel e nunca são devolvidos em resposta nenhuma. O
  cliente recebe de `/api/livekit` apenas um token temporário de
  participante, válido só para a sala do escritório.
- Entradas são validadas no servidor; erros internos não vazam detalhes.
- Mantenha o Blob **privado** e este repositório privado enquanto ele tiver
  dados reais da Decode.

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
  aparência com prévia. Salva no servidor (Blob privado); sem armazenamento
  configurado, fica só neste navegador e o site avisa. Editar/excluir seguem a
  mesma regra. A Ella é protegida e não pode ser excluída.
- **Reuniões**: crie com pauta e participantes de qualquer departamento. Ao
  iniciar, todo mundo caminha até a mesa da Diretoria e senta ao redor (Ella
  na cabeceira). Registre decisões; cada decisão pode virar tarefa para um
  participante. Ao concluir, todos voltam às mesas. O histórico fica neste
  navegador e sincroniza com o servidor.
- **Aprovações**: lista o que está `aguardando_aprovacao`, com contador real
  na barra inferior.
- **Ao vivo (transparência do trabalho real)**: botão **🔴 Ao vivo** mostra
  quem está com tarefa agora, a etapa atual em linguagem simples, as últimas
  ações reais registradas com horário e o resultado/prova ao concluir.
  Clicar num agente mostra a mesma linha do tempo no painel dele, e o balão
  no mapa reflete a etapa registrada. Ao delegar, o agente caminha até a
  mesa dele, senta e a **telinha do computador acende** mostrando tarefa,
  etapa atual real, última ação registrada e resultado/prova ao concluir
  (sem etapa, “aguardando registro”); clicar na telinha abre o painel
  Ao vivo daquele agente. Convidado não vê o conteúdo das telinhas.
- **Chat direto 1:1 com um agente**: no painel do agente, **💬 Conversar
  1:1** abre conversa só com ele (texto e voz própria, histórico por
  agente neste navegador) e **📣 Chamar até mim** faz o agente caminhar
  até perto do seu avatar e abrir a conversa ao chegar — chamar pelo
  nome por voz (“Diego, vem até minha sala”) faz o mesmo. Ele responde
  no papel dele com status/tarefas reais; delegação na conversa (pedido
  direto ou botão **Delegar como tarefa**) vira tarefa real na fila,
  sem resultado inventado. Botão de ouvir faz o agente falar, com
  a voz própria, exatamente o status registrado; no Estúdio Podka, episódio
  com `audioUrl` (ou `resultUrl` de áudio) ganha player no painel. Sem
  registro da fila, a tela diz “sem atividade registrada agora” — nada é
  inventado. A fila automática registra os passos pela API protegida:
  `PATCH /api/ella` com `{id, status:"em_andamento"}` ao começar,
  `{id, step:"...", stepUrl:"..."}` a cada etapa real (use
  `stepKind:"bloqueio"` quando travar) e
  `{id, status:"concluida", result:"...", resultUrl:"...", audioUrl:"..."}`
  ao concluir com prova.

- **Visão 3D leve (isométrica)**: botão **🧊 Visão 3D** (teclas `3`/`2`)
  alterna o mapa para uma projeção isométrica própria em canvas — sem
  biblioteca 3D e sem custo — sobre o mesmo estado real: salas, mesas,
  agentes nas posições reais, plaquinha de status e, para quem tem
  tarefa, status + título + etapa registrada. Clicar/tocar num agente
  abre o painel e o chat dele; arrastar move a câmera, rodinha/pinça e
  botões `+`/`−` dão zoom. O padrão continua 2D, a escolha fica salva
  neste aparelho e no celular o 3D abre aproximado nas salas do norte
  (modo leve, desligável a qualquer momento).
- **Fazer um pedido para a equipe**: botão **📋 Fazer um pedido para a
  equipe** abre o formulário (o que precisa, detalhes, tipo, para quem,
  prioridade e prazo opcional). O pedido vira **tarefa real na fila**,
  delegada para a Ella distribuir, para quem estiver livre no
  departamento ou para um agente específico; a tela de status mostra
  responsável, status e etapa registrados, com atalho para perguntar o
  status no chat 1:1 com o responsável.
- **Quadro de Ideias**: botão **💡 Ideias** (também em Objetos) guarda
  ideias de forma persistente no armazenamento de quadros, com status
  (nova/em análise/virando tarefa/arquivada). **Virar pedido para a
  equipe** cria a tarefa real a partir da ideia e liga os dois registros.
  Convidado não recebe o quadro.
- **Entregas da equipe (galeria)**: botão **🖼 Entregas** mostra só o
  que a fila registrou nas tarefas — arte, vídeo, áudio, link de prova
  ou resultado em texto — agrupado em entregas de hoje e anteriores,
  com filtro por tipo. Sem registro, a galeria fica vazia e diz isso:
  nenhuma arte é inventada.

## Limites honestos

- **Sem vídeo.** Voz por proximidade (WebRTC entre pessoas reais presentes,
  com permissão explícita de microfone e sinalização no próprio backend)
  já existe; a qualidade depende da rede/NAT dos dois lados. É um escritório
  só seu, com agentes de IA — não é uma chamada com outras pessoas.
- Os agentes não "trabalham sozinhos" dentro do site: quem executa as tarefas
  é a Ella fora daqui, operando a fila pela API protegida `/api/ella`. O site
  mostra o status real dessa fila, sem inventar atividade.
- Sem nenhum armazenamento configurado (nem Blob, nem `GITHUB_TOKEN`), dá
  para entrar (com `SITE_PASSWORD_HASH`), andar pelo mapa e ver os agentes,
  mas tarefas não salvam — sempre com aviso claro na tela, sem bloquear o mapa.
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
- **Objetos clicáveis**: quadro branco **colaborativo em tempo real** da
  sala de reunião — dono e convidado desenham juntos, traço a traço com
  autor, cor e espessura, sincronização por polling curto e persistência
  (privado durante reunião ativa; anotação e apagar são do dono) —, mural
  de avisos, agenda do dia vinda
  de reuniões/tarefas reais, TV de posts programados editável e atalhos
  (Instagram, WhatsApp, catálogo). Estado em `data/boards.json`.
- **Câmera, tela e avisos**: botões 📷 Câmera e 🖥️ Tela na mesma conexão
  da voz por proximidade (permissão explícita, nada gravado) e 🔔 Avisos
  com a Notification API do navegador (opt-in, sem servidor de push).
  Com `LIVEKIT_URL`, `LIVEKIT_API_KEY` e `LIVEKIT_API_SECRET` cadastradas
  no servidor (projeto LiveKit Cloud, plano Build gratuito), a mídia passa
  pelo servidor do LiveKit e atravessa rede fechada/NAT; o cliente só
  ouve/vê quem está perto no mapa e só conecta quando há mídia ligada
  por perto. Sem essas variáveis — ou se o LiveKit falhar — a proximidade
  usa o WebRTC direto entre navegadores (sinalização em `/api/voice`),
  que em rede muito fechada pode não conectar.
- **Gravação e transcrição de reunião**: na reunião ativa, ⏺ Gravar
  reunião mistura seu microfone + áudio de quem está perto (e tela/câmera
  se ligadas) com MediaRecorder e baixa o arquivo no seu aparelho, sem
  custo de armazenamento. A transcrição usa o reconhecimento de fala do
  navegador em pt-BR quando ele suporta (qualidade varia; ouve
  principalmente quem grava), fica salva na reunião e cada fala pode
  virar decisão e depois tarefa real.
- **PWA**: instalável no celular (manifest + service worker só do app
  shell; `/api` nunca entra em cache).
- **Estúdio Podka**: junto da Diretoria, com mesa de podcast, dois
  microfones, fones, painéis acústicos, câmeras, luz de gravação, placa
  PODKA e letreiro NO AR. Miguel Costa (co-host, aparência fixa: óculos,
  barba aparada, polo preta) trabalha junto da Ella; ao gravar, os dois
  andam juntos até o estúdio e ficam lá enquanto o episódio — uma tarefa
  real da Ella — estiver em andamento. Status do episódio deriva da
  tarefa (a gravar, gravando, gravado aguardando publicação,
  gravado/publicado), sem inventar publicação.
- **Comando por voz** (microfone grande na tela, fácil no celular, ou
  botão Falar): um toque e o reconhecimento de fala do navegador ouve,
  com permissão explícita. “Diego, vem até minha sala” faz o agente
  andar até perto do Kaique e responder por áudio com voz própria;
  “Ella, gravar podcast” cria o episódio e já entra gravando; e
  “<Nome>, precisa fazer tal coisa” cria tarefa real delegada, o agente
  confirma por áudio e já vai fazer na mesa. Vale para qualquer agente
  pelo nome e para a Ella (voz feminina).
- **Voz própria de cada agente** (32 vozes: 31 agentes + Miguel Costa,
  16 femininas e 16 masculinas): perfil fixo e estável por pessoa em
  `js/voice-profiles.js` — gênero certo, voz-base, tom espaçado de
  verdade entre vizinhos da mesma base (passos de 50–85 cents), ritmo
  próprio e timbre próprio (EQ de 3 bandas no áudio). A Magpie em
  pt-BR só oferece Louise/Isabela/Diego, então a identidade vem dessa
  combinação, não de 32 vozes-base. Vale no chat 1:1, ao chamar o
  agente, na reunião ao vivo e no painel Ao vivo, com “ouvir de novo”
  e botão para silenciar as vozes. Servidor tenta primeiro a API de
  áudio NVIDIA Magpie TTS (`/api/agent-brain` mode=voice, chave só no
  servidor); sem chave ou sem áudio da NVIDIA, usa a voz pt-BR do
  navegador mantendo tom/ritmo do perfil, com rodízio estável entre as
  vozes do aparelho, e mostrando a fonte real.
- **Cérebro dos agentes via NVIDIA** (`/api/agent-brain`): com
  `NVIDIA_API_KEY` própria do Ella Office cadastrada no servidor
  (chave separada por aplicativo, nunca exposta no cliente nem em
  logs), um modelo NVIDIA interpreta o comando e responde como o
  agente, usando só o status real informado. Sem a chave, fallback
  local honesto baseado em status real — sem fingir pensamento de IA.
  Sem suporte a reconhecimento, aviso honesto e o mesmo comando por
  texto. Toda delegação registra a frente de origem (Instagram, vagas,
  WhatsApp, propostas, apps, financeiro, LinkedIn, podcast) e as
  regras/treinamento daquela frente na descrição da tarefa.
- **Lazer e descanso**: Área de Lazer (sofás, TV, videogame, mesa de
  jogos, café), Sala de Descanso/Descompressão (poltronas, puffs, rede,
  luz baixa, plantas) e Área Verde externa acessível andando (grama,
  árvores, bancos, caminho, céu, portão ligando ao prédio). Agente livre
  pode ir descansar com balão de descanso e volta correndo quando recebe
  tarefa — status sempre real.

## Deploy em 1 clique

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/Kaiqueaurelio/ella-office)

Depois do deploy, ligue um Blob privado ao projeto (a Vercel injeta
`BLOB_READ_WRITE_TOKEN` sozinha) e cadastre um `ELLA_API_TOKEN` aleatório
para a Ella operar a fila. `GITHUB_TOKEN` é opcional, só para o modo legado
(fine-grained, só deste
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
- [ ] Apagar os dados reais do Blob privado e revogar `ELLA_API_TOKEN` (e o `GITHUB_TOKEN`, se existir).
- [ ] Conferir histórico de commits por segredos antes de publicar
      (se houver, recomece o histórico num repositório novo).

---

## English

**Ella Office — an open-source virtual office for AI agent teams.**

A 2D top-down pixel-art office you walk around in: meet agents by
proximity, delegate real tasks (stored in a private Vercel Blob and executed by a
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

## Ella Office no WorkAdventure (sala de visita)

Mapa Tiled em `workadventure/`, gerado no build por
`scripts/workadventure-tiles.mjs` + `scripts/workadventure-map.mjs`
(tileset pixel-art detalhado, salas organizadas e mobiliadas: Big Boss,
Diretoria, Estúdio Podka, reunião, pods dos 5 departamentos com placa,
recepção, café, sala de foco, descanso, refeitório e área verde; 32
agentes representados, cada um com personagem próprio), servido pelo
próprio site com CORS e aberto no WorkAdventure SaaS gratuito:
https://play.workadventu.re/_/global/ella-office.vercel.app/workadventure/decode-ella-office.tmj

O script do mapa lê o status real pela ponte pública sanitizada
`GET /api/ella?wa=status` (sem token e sem dado privado) e delega com
`POST /api/ella?wa=delegate`: sem código, a tarefa entra aguardando
aprovação do Kaique; com `WORKADVENTURE_DELEGATE_CODE` configurado na
Vercel e informado no chat (`delegar Diego: tarefa | código`), entra
direta na fila. Monitoramento e histórico continuam neste painel.
Limite do gratuito: até 10 pessoas simultâneas na sala; os agentes são
representações (NPCs/marcadores), quem executa é a fila do Ella Office.
