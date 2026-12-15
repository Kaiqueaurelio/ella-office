# Sincronização espaço Muse <-> site Ella Office

Autorizada por Kaique em 15/12/2026. Uma fila executa, a outra espelha.

## Identidade (anti-loop / anti-duplicidade)
- Toda tarefa tem `origin` (`site` ou `muse`) e `externalId`.
- Tarefa nascida no espaço Muse entra no site com `origin:"muse"` e
  `externalId:"muse:<id do espaço>"`. `POST /api/ella` com o mesmo
  `externalId` devolve a tarefa existente, nunca duplica.
- Tarefa nascida no site entra no espaço com a descrição começando por
  `[sync:site:<id do site>]` (o espaço ainda não tem campo externalId).
- Espelho nunca gera novo espelho: quem sincroniza ignora tarefas cuja
  origem é o outro lado já espelhadas.

## Quem executa
- A fila do site (`ella-office-fila-site`, 1 min) é a executora única.
- A fila do espaço só espelha status/etapa/resultado e cria no site o
  que nascer no espaço; não executa tarefa já espelhada.

## Fluxo (a cada rodada da fila)
1. Ler tarefas do espaço e do site.
2. Espaço sem espelho no site -> criar no site (origin muse, externalId).
3. Site sem espelho no espaço -> criar no espaço com tag [sync:site:id].
4. Status/etapa/resultado mais recentes vencem e são copiados pro outro
   lado (PATCH /api/ella com step; recordtaskprogress/completetask no espaço).
5. Concluída num lado conclui no outro com o mesmo resultado/link.

## Armazenamento do site
GitHub (Contents API) no repositório privado de dados, variáveis
`GITHUB_TOKEN` (fine-grained, só esse repo, Contents read/write),
`GITHUB_OWNER`, `GITHUB_REPO`. Blob virou legado após a suspensão por
limite de operações do Hobby em 14/12/2026. Presença e sinais de voz
são efêmeros em memória; polling do cliente reduzido (heartbeat 8s,
chat 8s, tarefas 15s, voz 2,5s) e leitura com cache de 10s.
