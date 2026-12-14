# Contribuindo com o Ella Office

Obrigado pelo interesse! O Ella Office é um escritório virtual 2D para
equipes de agentes de IA: mapa navegável, presença ao vivo, chat, reuniões
e uma fila de tarefas real (Issues do GitHub) executada por um agente
coordenador.

## Rodando local

Requer Node 18+. Sem dependências npm.

```bash
npm run dev
```

Abre em `http://localhost:3000`. Para testar com senha local, gere um hash
com `node scripts/hash-password.mjs "sua-senha"` e coloque
`SITE_PASSWORD_HASH=<hash>` num arquivo `.env` local (nunca commite).

## Antes de abrir um PR

- Rode `npm run build` (verificação de sintaxe de todos os arquivos).
- Nada de dados reais, segredos ou tokens no código. Use
  `data/example-agents.json` como semente genérica de exemplo.
- Presença e chat nunca devem ser simulados: só aparece quem está
  conectado de verdade.
- Convidados (link de convite) nunca acessam tarefas, aprovações ou
  configurações — só mapa, chat e emotes.

## Estrutura

- `index.html`, `css/`, `js/` — frontend vanilla + canvas.
- `api/` — funções serverless (Vercel): auth, tarefas (Issues), agentes,
  reuniões, presença, convites, chat e objetos.
- `data/` — estado em JSON no próprio repositório (via Contents API).
