# NalaPoker

Planning Poker em tempo real para times que estimam no Azure DevOps.
O time entra por um link, vota às cegas, o Scrum Master revela as cartas, e o
valor fechado volta para o campo **Effort** do work item, sem sair da reunião.

![Sala de votação com os votos ainda escondidos](docs/screenshots/sala-votando.png)

| Cartas reveladas, com a divergência destacada | Indicadores do time ao longo das sprints |
|---|---|
| ![Cartas reveladas](docs/screenshots/sala-revelada.png) | ![Indicadores](docs/screenshots/indicadores.png) |

---

## O que ele faz

**Durante a sessão**
- Sala em tempo real: todo mundo vê os mesmos itens, votos e resultados no mesmo instante.
- Votação às cegas: o servidor nunca envia o valor de um voto antes da revelação.
- **Consenso** dispara comemoração na tela de todos os participantes.
- **Divergência** nomeia automaticamente quem votou nos extremos, para a conversa começar pelas pessoas certas.
- Painel lateral com todos os campos do item: descrição, critérios de aceitação, passos para reproduzir, responsável, prioridade, severidade, tags e a discussão do work item.
- Modal de edição que grava direto no Azure DevOps e recarrega a mesa para todos ao fechar.
- Revotação quantas vezes forem necessárias, e cada rodada fica registrada.

**Depois da sessão**
- Relatório com nome da sessão, sprint, time, participantes, tempo de participação de cada pessoa, tempo que cada uma levou para votar, e todos os votos de todas as rodadas de cada item.
- Exportação em CSV (votos e participantes) e impressão em PDF.
- Indicadores entre sprints: coesão do time, consenso na primeira rodada, rodadas por item e o viés de estimativa de cada pessoa.

---

## Requisitos

- **Node.js 22+** (ou apenas Docker)
- Um **Personal Access Token** do Azure DevOps, se quiser a integração

---

## Configuração

```bash
cp .env.example .env
```

Abra o `.env` e preencha:

| Variável | Para que serve |
|---|---|
| `AZURE_ORG_URL` | `https://dev.azure.com/SUA-ORG` (cloud) ou `https://servidor/tfs/SuaColecao` (on-premise) |
| `AZURE_PAT` | O token (veja abaixo) |
| `AZURE_DEFAULT_PROJECT` | Opcional: já deixa o projeto pré-selecionado |
| `AZURE_EFFORT_FIELD` | Campo de esforço do seu processo (veja a tabela) |
| `AZURE_BUG_EFFORT_FIELD` | Só se Bug usar campo diferente dos demais |
| `SCRUM_MASTER_PASSWORD` | Opcional: exige senha para criar sessão e assumir o papel de SM |
| `PORT` | Porta do servidor (padrão `4000`) |
| `DATABASE_PATH` | Onde fica o SQLite (padrão `./data/nalapoker.db`) |

### Gerando o PAT

1. Acesse `https://dev.azure.com/SUA-ORG/_usersSettings/tokens`
2. **New Token** → escolha a organização e a validade
3. Marque exatamente estes escopos:
   - **Work Items** → *Read & Write*
   - **Project and Team** → *Read*
4. Copie o token e cole em `AZURE_PAT` no `.env`

> O token fica **apenas no servidor**. O navegador do time nunca o recebe: todas
> as chamadas ao Azure passam pelo backend. Não versione o `.env`.

### Campo de esforço por tipo de processo

| Processo | `AZURE_EFFORT_FIELD` |
|---|---|
| Scrum | `Microsoft.VSTS.Scheduling.Effort` |
| Agile | `Microsoft.VSTS.Scheduling.StoryPoints` |
| CMMI | `Microsoft.VSTS.Scheduling.Size` |

Na dúvida, abra um PBI no Azure, clique nos `...` do campo de esforço e veja o
*reference name*.

---

## Rodando

### Com Docker (recomendado para o time usar)

```bash
docker compose up -d --build
```

Acesse `http://SEU-IP:4000` e compartilhe esse endereço com o time.
O banco fica no volume `nalapoker-data`, então derrubar o container não apaga o histórico.

### Em desenvolvimento

```bash
npm install
npm run dev
```

- Front: `http://localhost:5173` (recarrega ao salvar)
- Backend: `http://localhost:4000`

Para o time acessar sua máquina durante a reunião, use seu IP da rede:
`http://192.168.x.x:5173`.

### Em produção sem Docker

```bash
npm install
npm run build     # gera o front
npm start         # o backend passa a servir o front na mesma porta
```

---

## Como conduzir uma sessão

**Você (Scrum Master)**

1. **Nova sessão** → escolha projeto, time e sprint no Azure.
2. Marque os PBIs e Bugs que vão para a mesa, dê nome à sessão e crie.
3. Compartilhe o **código de 6 letras** (ou o link) com o time.
4. Clique num item no backlog à esquerda → **Abrir votação**.
5. Quando todos votarem, **Revelar cartas**.
   - Consenso → confirme o valor e **Fechar item**.
   - Divergência → a ferramenta mostra quem votou alto e quem votou baixo. Ouça as duas pontas e **Votar de novo**.
6. O valor final é seu: aceite a sugestão ou digite outro número. Com a opção de gravação marcada, ele vai para o Effort no Azure.
7. Ao terminar, **Encerrar sessão** → o relatório é gerado na hora.

**O time**

Abre o link, digita o nome, entra como **Votante** e escolhe uma carta.
Dá para trocar de carta até a revelação. `?` significa "não tenho contexto para
estimar" e não entra na estatística; `☕` pede uma pausa.

### Opções úteis

- **Revelar sozinho quando todos votarem**: dispensa o clique do SM.
- **Observador**: assiste e participa da discussão sem votar (útil para PO ou convidados).
- **Pular item**: tira o item da sessão sem estimativa.

---

## Sobre a edição no Azure DevOps

O Azure DevOps **não pode ser aberto dentro de um iframe**: ele envia
`X-Frame-Options` / `Content-Security-Policy: frame-ancestors`, que bloqueiam o
embedding em qualquer domínio externo. Não há contorno pelo lado do cliente.

O que o NalaPoker faz no lugar:

- **"Ver e editar campos"** abre um modal nativo que lê e grava direto na API do
  Azure: título, estado, tags, prioridade, severidade, descrição, critérios de
  aceitação, passos para reproduzir e comentários.
- **"Abrir no Azure DevOps"** abre o work item em nova aba, para o que o modal não cobre.
- Ao fechar o modal depois de gravar, o item é recarregado do Azure e a mesa é
  atualizada **para todos os participantes**: ninguém fica olhando dado velho.

O campo **Effort** não é editável no modal de propósito: ele é escrito pelo jogo
quando o SM fecha a estimativa, para não conflitar com a votação em andamento.

---

## Entendendo os indicadores

| Indicador | Como ler |
|---|---|
| **Coesão do time** | Média de proximidade das cartas em todas as rodadas. 100% = todo mundo sempre na mesma carta. |
| **Consenso de primeira** | Itens fechados na 1ª rodada, sem revotação. É o melhor sinal de que o time lê os itens da mesma forma. |
| **Distância** | Quantas **posições do baralho** separaram o menor do maior voto. Em Fibonacci, 13 vs 21 é distância 1; 1 vs 5 é distância 3. Comparar valores absolutos esconderia as divergências nos itens pequenos. |
| **Rodadas por item** | Perto de 1 significa que a discussão prévia está funcionando. |
| **Viés de estimativa** | Distância média entre o voto da pessoa e a mediana do time. Positivo = costuma estimar acima; negativo = abaixo. Perto de zero = alinhada. |

Um viés consistentemente alto ou baixo não é um problema de desempenho. Em
geral significa que a pessoa tem um contexto que o resto do time não tem. Vale
ouvi-la primeiro na próxima divergência.

---

## Scripts

```bash
npm run dev          # backend + front em modo desenvolvimento
npm run dev:server   # só o backend
npm run dev:web      # só o front
npm run build        # constrói o front para produção
npm start            # sobe o backend servindo o front construído
npm run typecheck    # verifica os tipos dos dois pacotes
npm run smoke        # teste ponta a ponta do fluxo completo
npm run seed:demo    # cria sessões de exemplo para ver os relatórios
```

O `seed:demo` precisa do backend rodando e cria três sprints encerradas do time
"Squad Demo", útil para conhecer o relatório e a página de indicadores antes de
usar com o time de verdade.

---

## Problemas comuns

**"O Azure DevOps respondeu com uma página de login"**
O PAT expirou ou não tem os escopos certos. Gere outro com *Work Items: Read &
Write* e *Project and Team: Read*.

**A sprint aparece mas não traz itens**
Confira os filtros de tipo na tela de criação. A busca ignora itens em `Removed`,
`Closed` e `Done`, e usa o `IterationPath` do time. Itens sem sprint atribuída
não aparecem.

**O Effort não foi gravado no Azure**
A estimativa nunca se perde: fica registrada localmente e aparece no relatório.
A causa quase sempre é `AZURE_EFFORT_FIELD` apontando para um campo que não
existe no seu processo. Confira a tabela acima. A mensagem exata do Azure
aparece como aviso na sala.

**O time não consegue abrir o link**
Confirme que estão na mesma rede/VPN e que a porta `4000` está liberada no
firewall da máquina que hospeda.

---

## Como está organizado

```
packages/
  shared/    tipos, baralhos e a matemática de consenso, usados pelos dois lados
  server/    Express + Socket.IO + SQLite, e o proxy autenticado do Azure DevOps
  web/       React + Vite + Tailwind
scripts/
  smoke.ts       teste ponta a ponta do fluxo completo
  seed-demo.ts   sessões de exemplo
```

O estado da sala é autoritativo no servidor e persistido em SQLite a cada
mudança: reiniciar o backend no meio de uma sessão não perde a votação, e quem
cair reconecta sozinho no ponto em que estava.
