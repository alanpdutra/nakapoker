/**
 * Cria sessoes de demonstracao ja encerradas, para conhecer o relatorio e a
 * pagina de indicadores sem precisar juntar o time.
 *
 *   npm run seed:demo            # aponta para http://localhost:4000
 *   BASE_URL=http://outro:4000 npm run seed:demo
 *
 * Nao toca no Azure DevOps: os itens sao criados localmente.
 */
import { io as ioClient, type Socket } from 'socket.io-client';
import type { RoomState } from '@nalapoker/shared';

const BASE = process.env.BASE_URL ?? 'http://localhost:4000';
const TEAM = process.env.TEAM ?? 'Squad Demo';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class Player {
  socket: Socket;
  state: RoomState | null = null;

  constructor(readonly name: string) {
    this.socket = ioClient(BASE, { transports: ['websocket'] });
    this.socket.on('room:state', (s: RoomState) => {
      this.state = s;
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

async function waitFor(fn: () => boolean, label: string, timeoutMs = 8000): Promise<void> {
  const start = Date.now();
  while (!fn()) {
    if (Date.now() - start > timeoutMs) throw new Error(`Timeout: ${label}`);
    await sleep(25);
  }
}

interface SprintPlan {
  sprint: string;
  items: Array<{ azureId: number; type: string; title: string }>;
  /** Votos por item, um array por rodada. */
  rounds: number[][][];
  finals: number[];
}

const PLANS: SprintPlan[] = [
  {
    sprint: 'Sprint 39',
    items: [
      { azureId: 3901, type: 'Product Backlog Item', title: 'Cadastro de fornecedores' },
      { azureId: 3902, type: 'Bug', title: 'Filtro de data ignora o fuso horario' },
      { azureId: 3903, type: 'Product Backlog Item', title: 'Exportar backlog em XLSX' },
    ],
    // Time novo: muita divergencia, varias rodadas.
    rounds: [
      [[2, 13, 5], [5, 8, 5]],
      [[1, 8, 3], [3, 3, 5]],
      [[8, 21, 13]],
    ],
    finals: [5, 3, 13],
  },
  {
    sprint: 'Sprint 40',
    items: [
      { azureId: 4001, type: 'Product Backlog Item', title: 'Perfil do usuario com foto' },
      { azureId: 4002, type: 'Bug', title: 'Sessao expira antes do tempo configurado' },
      { azureId: 4003, type: 'Product Backlog Item', title: 'Historico de alteracoes do PBI' },
      { azureId: 4004, type: 'Bug', title: 'Upload falha para arquivos acima de 5 MB' },
    ],
    rounds: [
      [[3, 5, 3], [3, 3, 3]],
      [[2, 2, 3]],
      [[8, 13, 8]],
      [[5, 5, 5]],
    ],
    finals: [3, 2, 8, 5],
  },
  {
    sprint: 'Sprint 41',
    items: [
      { azureId: 4101, type: 'Product Backlog Item', title: 'Notificacoes no navegador' },
      { azureId: 4102, type: 'Product Backlog Item', title: 'Busca com filtros salvos' },
      { azureId: 4103, type: 'Bug', title: 'Grafico quebra sem dados no periodo' },
      { azureId: 4104, type: 'Product Backlog Item', title: 'Modo escuro' },
    ],
    // Time maduro: quase tudo fecha na primeira rodada.
    rounds: [
      [[5, 5, 5]],
      [[8, 8, 8]],
      [[2, 3, 2]],
      [[13, 13, 13]],
    ],
    finals: [5, 8, 2, 13],
  },
];

async function runSprint(plan: SprintPlan, index: number): Promise<void> {
  const res = await fetch(`${BASE}/api/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: `Planning ${plan.sprint}`,
      teamName: TEAM,
      sprintName: plan.sprint,
      deckId: 'fibonacci',
      items: plan.items.map((i) => ({ ...i, state: 'New' })),
    }),
  });

  if (!res.ok) throw new Error(`Falha ao criar a sessao: ${await res.text()}`);
  const { code } = (await res.json()) as { code: string };

  const sm = new Player('Alan Dutra');
  const ana = new Player('Ana Ribeiro');
  const bruno = new Player('Bruno Costa');
  const players = [sm, ana, bruno];

  await sm.emit('session:join', { code, name: sm.name, role: 'scrum_master' });
  await ana.emit('session:join', { code, name: ana.name, role: 'voter' });
  await bruno.emit('session:join', { code, name: bruno.name, role: 'voter' });
  await waitFor(() => sm.state?.participants.length === 3, 'participantes');

  const items = sm.state!.items;

  for (let i = 0; i < items.length; i++) {
    await sm.emit('sm:selectItem', { itemId: items[i].id });

    const roundsForItem = plan.rounds[i] ?? [[5, 5, 5]];

    for (let r = 0; r < roundsForItem.length; r++) {
      if (r === 0) await sm.emit('sm:startRound');
      else await sm.emit('sm:revote');

      await waitFor(() => sm.state?.activeRound?.status === 'voting', 'rodada aberta');

      const [vSm, vAna, vBruno] = roundsForItem[r];
      // Tempos diferentes deixam os indicadores de ritmo com alguma variacao.
      await sleep(120 + index * 40);
      await sm.emit('vote:cast', { value: vSm });
      await sleep(90);
      await ana.emit('vote:cast', { value: vAna });
      await sleep(140);
      await bruno.emit('vote:cast', { value: vBruno });

      await waitFor(
        () => sm.state?.activeRound?.votedParticipantIds.length === 3,
        'votos registrados',
      );
      await sm.emit('sm:reveal');
      await waitFor(() => sm.state?.activeRound?.status === 'revealed', 'rodada revelada');
      await sleep(200);
    }

    await sm.emit('sm:finalize', { value: plan.finals[i], syncToAzure: false });
    await waitFor(() => sm.state?.items[i].status === 'estimated', 'item fechado');
  }

  await sm.emit('sm:endSession');
  await sleep(300);
  for (const p of players) p.close();

  console.log(`  ${plan.sprint} — sala ${code} — ${plan.items.length} itens`);
}

async function main(): Promise<void> {
  try {
    const health = await fetch(`${BASE}/api/health`);
    if (!health.ok) throw new Error('health falhou');
  } catch {
    console.error(`\nNao consegui falar com o servidor em ${BASE}.`);
    console.error('Suba o backend primeiro: npm run dev:server\n');
    process.exit(1);
  }

  console.log(`\nCriando sessoes de demonstracao para "${TEAM}" em ${BASE}:\n`);
  for (let i = 0; i < PLANS.length; i++) await runSprint(PLANS[i], i);

  console.log(`\nPronto. Abra ${BASE}/indicadores e filtre por "${TEAM}".\n`);
  process.exit(0);
}

void main().catch((err) => {
  console.error('\nErro ao criar a demonstracao:', err);
  process.exit(1);
});
