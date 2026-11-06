/**
 * Teste de fumaca do NalaPoker.
 *
 * Sobe um servidor real, cria uma sessao, conecta tres clientes de socket e
 * percorre o fluxo inteiro: consenso, divergencia, revotacao, finalizacao e
 * relatorio. Nao toca no Azure DevOps - os itens sao criados manualmente.
 *
 *   npm run smoke
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { io as ioClient, type Socket } from 'socket.io-client';
import type { RoomState } from '@nalapoker/shared';

const PORT = 4123;
const BASE = `http://localhost:${PORT}`;
const DB = path.resolve('./data/smoke.db');

let failures = 0;

function check(label: string, condition: boolean, detail?: unknown): void {
  if (condition) {
    console.log(`  ok   ${label}`);
  } else {
    failures++;
    console.log(`  FALHA ${label}`);
    if (detail !== undefined) console.log('        ', JSON.stringify(detail));
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor<T>(fn: () => T | null | undefined, label: string, timeoutMs = 5000): Promise<T> {
  const start = Date.now();
  for (;;) {
    const v = fn();
    if (v !== null && v !== undefined && v !== false) return v as T;
    if (Date.now() - start > timeoutMs) throw new Error(`Timeout esperando: ${label}`);
    await sleep(25);
  }
}

/** Cliente de socket que guarda o ultimo estado recebido. */
class Client {
  socket: Socket;
  state: RoomState | null = null;
  revealed: unknown = null;

  constructor(readonly label: string) {
    this.socket = ioClient(BASE, { transports: ['websocket'] });
    this.socket.on('room:state', (s: RoomState) => {
      this.state = s;
    });
    this.socket.on('round:revealed', (p: unknown) => {
      this.revealed = p;
    });
  }

  emit<T>(event: string, payload?: unknown): Promise<T> {
    return new Promise((resolve) => {
      if (payload === undefined) this.socket.emit(event, resolve);
      else this.socket.emit(event, payload, resolve);
    });
  }

  close(): void {
    this.socket.close();
  }
}

async function main(): Promise<void> {
  if (fs.existsSync(DB)) fs.rmSync(DB);
  for (const suffix of ['-wal', '-shm']) {
    if (fs.existsSync(DB + suffix)) fs.rmSync(DB + suffix);
  }

  // detached para o kill alcancar o grupo inteiro: spawnar via `npx` deixa um
  // wrapper no meio, e matar so o wrapper abandona o servidor segurando a
  // porta - a rodada seguinte falaria com a instancia velha.
  const server = spawn('npx', ['tsx', 'packages/server/src/index.ts'], {
    detached: true,
    env: {
      ...process.env,
      PORT: String(PORT),
      DATABASE_PATH: DB,
      WEB_ORIGIN: '*',
      AZURE_ORG_URL: '',
      AZURE_PAT: '',
      SCRUM_MASTER_PASSWORD: '',
    },
    stdio: 'pipe',
  });
  server.stderr.on('data', (d) => process.stderr.write(`[server] ${d}`));

  const stop = () => {
    try {
      if (server.pid) process.kill(-server.pid, 'SIGKILL');
    } catch {
      server.kill('SIGKILL');
    }
  };

  // Ctrl+C nao pode deixar o servidor de teste para tras.
  process.on('SIGINT', () => {
    stop();
    process.exit(130);
  });

  try {
    // Espera o servidor responder, mas confirma que e o NOSSO servidor: se a
    // porta ja estiver ocupada, testar contra a instancia errada daria
    // resultados sem sentido.
    let up = false;
    for (let i = 0; i < 200; i++) {
      try {
        const r = await fetch(`${BASE}/api/health`);
        if (r.ok) {
          up = true;
          break;
        }
      } catch {
        /* ainda subindo */
      }
      if (server.exitCode !== null) {
        throw new Error(
          `O servidor de teste morreu ao subir (codigo ${server.exitCode}). ` +
            `A porta ${PORT} provavelmente ja esta em uso.`,
        );
      }
      await sleep(50);
    }
    if (!up) throw new Error(`O servidor de teste nao respondeu em ${BASE}.`);

    console.log('\n1. Criacao da sessao');

    const createRes = await fetch(`${BASE}/api/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Planning Sprint 42',
        teamName: 'Time Nala',
        sprintName: 'Sprint 42',
        deckId: 'fibonacci',
        autoReveal: false,
        items: [
          { azureId: 1001, type: 'Product Backlog Item', title: 'Login com SSO', state: 'New' },
          { azureId: 1002, type: 'Bug', title: 'Erro 500 no relatorio', state: 'Active' },
        ],
      }),
    });
    check('POST /api/sessions responde 201', createRes.status === 201, await createRes.clone().text());
    const { id: sessionId, code } = (await createRes.json()) as { id: string; code: string };
    check('sessao recebeu codigo de 6 letras', /^[A-Z2-9]{6}$/.test(code), code);

    console.log('\n2. Entrada dos participantes');

    const sm = new Client('SM');
    const ana = new Client('Ana');
    const bruno = new Client('Bruno');

    const joinSm = await sm.emit<{ ok: boolean; error?: string }>('session:join', {
      code, name: 'Alan', role: 'scrum_master',
    });
    check('Scrum Master entrou', joinSm.ok, joinSm);

    const joinAna = await ana.emit<{ ok: boolean }>('session:join', {
      code, name: 'Ana', role: 'voter',
    });
    const joinBruno = await bruno.emit<{ ok: boolean }>('session:join', {
      code, name: 'Bruno', role: 'voter',
    });
    check('votantes entraram', joinAna.ok && joinBruno.ok);

    const bad = await new Client('X').emit<{ ok: boolean; error?: string }>('session:join', {
      code: 'ZZZZZZ', name: 'Fantasma', role: 'voter',
    });
    check('codigo invalido e recusado', !bad.ok);

    await waitFor(() => sm.state?.participants.length === 3, 'tres participantes');
    check('todos veem 3 participantes', sm.state!.participants.length === 3);

    // Um segundo SM deve ser rebaixado a votante.
    const sm2 = new Client('SM2');
    await sm2.emit('session:join', { code, name: 'Carla', role: 'scrum_master' });
    await waitFor(() => sm.state?.participants.length === 4, 'quarto participante');
    const carla = sm.state!.participants.find((p) => p.name === 'Carla');
    check('segundo Scrum Master vira votante', carla?.role === 'voter', carla);

    console.log('\n3. Rodada com consenso');

    const items = sm.state!.items;
    check('dois itens carregados', items.length === 2);

    await sm.emit('sm:selectItem', { itemId: items[0].id });
    const startRes = await sm.emit<{ ok: boolean; error?: string }>('sm:startRound');
    check('SM abriu a votacao', startRes.ok, startRes);

    const votanteTentaAbrir = await ana.emit<{ ok: boolean; error?: string }>('sm:startRound');
    check('votante nao pode abrir rodada', !votanteTentaAbrir.ok, votanteTentaAbrir);

    await sleep(120); // gera um tempo-ate-votar mensuravel
    await ana.emit('vote:cast', { value: 5 });
    await bruno.emit('vote:cast', { value: 5 });
    await sm2.emit('vote:cast', { value: 5 });

    await waitFor(
      () => ana.state?.activeRound?.votedParticipantIds.length === 3,
      'tres votos registrados',
    );
    check(
      'valores ficam ocultos antes da revelacao',
      ana.state!.activeRound!.votes.length === 0,
      ana.state!.activeRound!.votes,
    );

    const cartaInvalida = await ana.emit<{ ok: boolean }>('vote:cast', { value: 7 });
    check('carta fora do baralho e recusada', !cartaInvalida.ok);

    await sm.emit('sm:reveal');
    await waitFor(() => ana.state?.activeRound?.status === 'revealed', 'rodada revelada');

    const c1 = ana.state!.activeRound!.consensus!;
    check('resultado e unanimidade', c1.outcome === 'unanimous', c1.outcome);
    check('distancia zero', c1.spread === 0);
    check('valor sugerido e 5', c1.suggested === 5, c1.suggested);
    check('votos agora visiveis', ana.state!.activeRound!.votes.length === 3);
    check('tempo ate votar foi medido', ana.state!.activeRound!.votes.every((v) => v.msToVote > 0));
    check('evento round:revealed chegou a todos', bruno.revealed !== null);

    await sm.emit('sm:finalize', { value: 5, syncToAzure: false });
    await waitFor(() => sm.state?.items[0].status === 'estimated', 'item estimado');
    check('esforco final gravado', sm.state!.items[0].finalEffort === 5);

    console.log('\n4. Rodada com divergencia e revotacao');

    await sm.emit('sm:selectItem', { itemId: items[1].id });
    await sm.emit('sm:startRound');

    await ana.emit('vote:cast', { value: 1 });
    await bruno.emit('vote:cast', { value: 21 });
    await sm2.emit('vote:cast', { value: '?' });

    await waitFor(
      () => ana.state?.activeRound?.votedParticipantIds.length === 3,
      'tres votos na rodada 2',
    );
    await sm.emit('sm:reveal');
    await waitFor(() => ana.state?.activeRound?.status === 'revealed', 'rodada 2 revelada');

    const c2 = ana.state!.activeRound!.consensus!;
    check('resultado e divergencia', c2.outcome === 'diverged', c2.outcome);
    check('distancia maior que 1', c2.spread > 1, c2.spread);
    check('destaca quem votou baixo', c2.spotlight.lowest.some((v) => v.participantName === 'Ana'));
    check('destaca quem votou alto', c2.spotlight.highest.some((v) => v.participantName === 'Bruno'));
    check("quem votou '?' aparece separado", c2.unsure.length === 1, c2.unsure);
    check("'?' nao entra na estatistica", c2.numericVotes.length === 2);

    await sm.emit('sm:revote');
    await waitFor(() => ana.state?.activeRound?.status === 'voting', 'rodada 3 aberta');
    check('numero da rodada avancou', ana.state!.activeRound!.roundNumber === 2);
    check('historico guardou a rodada anterior', ana.state!.roundHistory.length === 1);

    await ana.emit('vote:cast', { value: 8 });
    await bruno.emit('vote:cast', { value: 13 });
    await sm2.emit('vote:cast', { value: 8 });
    await waitFor(
      () => ana.state?.activeRound?.votedParticipantIds.length === 3,
      'votos da rodada 3',
    );
    await sm.emit('sm:reveal');
    await waitFor(() => ana.state?.activeRound?.status === 'revealed', 'rodada 3 revelada');

    const c3 = ana.state!.activeRound!.consensus!;
    check('cartas vizinhas contam como quase-consenso', c3.outcome === 'near', c3.outcome);
    check('maioria sugere 8', c3.suggested === 8, { s: c3.suggested, r: c3.suggestedReason });

    // O SM bate o martelo num valor diferente do sugerido.
    await sm.emit('sm:finalize', { value: 13, syncToAzure: false });
    await waitFor(() => sm.state?.items[1].status === 'estimated', 'segundo item estimado');
    check('valor do SM prevalece', sm.state!.items[1].finalEffort === 13);

    console.log('\n5. Presenca e desconexao');

    bruno.close();
    await waitFor(
      () => sm.state?.participants.find((p) => p.name === 'Bruno')?.connected === false,
      'Bruno marcado offline',
    );
    check('desconexao refletida em tempo real', true);

    console.log('\n6. Encerramento e relatorio');

    await sm.emit('sm:endSession');
    await sleep(200);

    const report = (await (await fetch(`${BASE}/api/reports/${sessionId}`)).json()) as any;

    check('relatorio traz o nome da sessao', report.session.name === 'Planning Sprint 42');
    check('relatorio traz o time', report.session.teamName === 'Time Nala');
    check('relatorio traz a sprint', report.session.sprintName === 'Sprint 42');
    check('relatorio lista 4 participantes', report.participants.length === 4, report.participants.length);

    const anaRep = report.participants.find((p: any) => p.name === 'Ana');
    check('tempo de participacao medido', anaRep.presenceMs > 0, anaRep.presenceMs);
    check('tempo medio ate votar medido', anaRep.avgMsToVote > 0, anaRep.avgMsToVote);
    check('contagem de votos por pessoa', anaRep.votesCast === 3, anaRep.votesCast);
    check('vies de estimativa calculado', typeof anaRep.estimationBias === 'number', anaRep.estimationBias);

    const bug = report.items.find((i: any) => i.azureId === 1002);
    check('bug teve 2 rodadas registradas', bug.rounds.length === 2, bug.rounds.length);
    check('todos os votos de cada rodada estao no relatorio',
      bug.rounds[0].votes.length === 3 && bug.rounds[1].votes.length === 3);
    check('valor final do bug e 13', bug.finalEffort === 13);
    check('tempo de discussao do item medido', bug.discussionMs > 0, bug.discussionMs);

    const ind = report.indicators;
    check('total de itens estimados', ind.itemsEstimated === 2, ind.itemsEstimated);
    check('soma de pontos', ind.pointsTotal === 18, ind.pointsTotal);
    check('media de rodadas por item', ind.avgRoundsPerItem === 1.5, ind.avgRoundsPerItem);
    check('indice de coesao calculado', typeof ind.cohesionScore === 'number', ind.cohesionScore);
    check('item mais divergente identificado',
      ind.mostDivergent[0]?.azureId === 1002, ind.mostDivergent[0]);

    const votosCsv = await (await fetch(`${BASE}/api/reports/${sessionId}/votes.csv`)).text();
    check('CSV de votos tem cabecalho', votosCsv.includes('Tempo ate votar'));
    check('CSV de votos tem uma linha por voto', votosCsv.trim().split('\n').length === 10,
      votosCsv.trim().split('\n').length);

    const partCsv = await (await fetch(`${BASE}/api/reports/${sessionId}/participantes.csv`)).text();
    check('CSV de participantes gerado', partCsv.includes('Vies de estimativa'));

    const trends = (await (await fetch(`${BASE}/api/reports/trends?team=Time+Nala`)).json()) as any[];
    check('tendencias do time incluem a sessao', trends.length === 1, trends.length);
    check('tendencia traz coesao', typeof trends[0].cohesionScore === 'number');

    const people = (await (await fetch(`${BASE}/api/reports/people?team=Time+Nala`)).json()) as any[];
    check('indicadores por pessoa gerados', people.length === 4, people.length);

    console.log('\n7. Sessao encerrada bloqueia nova entrada');
    const late = new Client('Atrasado');
    const lateJoin = await late.emit<{ ok: boolean; error?: string }>('session:join', {
      code, name: 'Atrasado', role: 'voter',
    });
    check('entrada apos encerramento e recusada', !lateJoin.ok, lateJoin);

    for (const c of [sm, ana, sm2, late]) c.close();
  } finally {
    stop();
  }

  console.log(
    failures === 0
      ? '\nTodos os testes passaram.\n'
      : `\n${failures} verificacao(oes) falharam.\n`,
  );
  process.exit(failures === 0 ? 0 : 1);
}

void main().catch((err) => {
  console.error('\nErro no teste de fumaca:', err);
  process.exit(1);
});
