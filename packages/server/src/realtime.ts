import type { Server, Socket } from 'socket.io';
import type {
  ClientToServerEvents,
  Role,
  ServerToClientEvents,
} from '@nalapoker/shared';
import { config } from './config.js';
import { rooms } from './rooms.js';
import { getComments, getWorkItem, writeEffort, AzureError } from './azure.js';
import { logEvent } from './db.js';

export interface SocketData {
  sessionId: string;
  participantId: string;
  role: Role;
  name: string;
}

export type IO = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type Sock = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Erro inesperado.';
}

export function registerRealtime(io: IO): void {
  /** Reenvia o estado para todos, personalizando o campo `me` de cada socket. */
  async function broadcast(sessionId: string): Promise<void> {
    const sockets = await io.in(sessionId).fetchSockets();
    for (const s of sockets) {
      const data = s.data as SocketData;
      s.emit('room:state', rooms.getState(sessionId, { id: data.participantId, role: data.role }));
    }
  }

  io.on('connection', (socket: Sock) => {
    socket.on('session:join', (payload, ack) => {
      try {
        const session = rooms.getSessionByCode(payload.code);
        if (!session) return ack({ ok: false, error: 'Sala nao encontrada. Confira o codigo.' });
        if (session.status === 'finished') {
          return ack({ ok: false, error: 'Esta sessao ja foi encerrada.' });
        }

        let role = payload.role;
        if (role === 'scrum_master' && config.scrumMasterPassword) {
          if (payload.scrumMasterPassword !== config.scrumMasterPassword) {
            return ack({ ok: false, error: 'Senha de Scrum Master incorreta.' });
          }
        }

        // Um unico Scrum Master por sala: quem chegar depois entra como votante.
        const existingSm = rooms
          .getParticipants(session.id)
          .find((p) => p.role === 'scrum_master' && p.connected && p.name !== payload.name.trim());
        if (role === 'scrum_master' && existingSm) {
          role = 'voter';
        }

        const participant = rooms.join(session.id, socket.id, payload.name, role);

        socket.data.sessionId = session.id;
        socket.data.participantId = participant.id;
        socket.data.role = participant.role;
        socket.data.name = participant.name;
        void socket.join(session.id);

        ack({
          ok: true,
          state: rooms.getState(session.id, { id: participant.id, role: participant.role }),
        });
        void broadcast(session.id);
      } catch (err) {
        ack({ ok: false, error: errorMessage(err) });
      }
    });

    // -- votacao -----------------------------------------------------------

    socket.on('vote:cast', (payload, ack) => {
      const { sessionId, participantId, role } = socket.data;
      if (!sessionId) return ack({ ok: false, error: 'Voce nao esta em uma sala.' });
      if (role === 'observer') return ack({ ok: false, error: 'Observadores nao votam.' });

      try {
        rooms.castVote(sessionId, participantId, payload.value);
        ack({ ok: true });

        if (rooms.getSession(sessionId)?.autoReveal && rooms.everyoneVoted(sessionId)) {
          const round = rooms.reveal(sessionId);
          void broadcast(sessionId).then(() => {
            io.to(sessionId).emit('round:revealed', {
              roundId: round.id,
              consensus: round.consensus!,
            });
          });
          return;
        }
        void broadcast(sessionId);
      } catch (err) {
        ack({ ok: false, error: errorMessage(err) });
      }
    });

    socket.on('vote:retract', (ack) => {
      const { sessionId, participantId } = socket.data;
      if (!sessionId) return ack({ ok: false, error: 'Voce nao esta em uma sala.' });
      try {
        rooms.retractVote(sessionId, participantId);
        ack({ ok: true });
        void broadcast(sessionId);
      } catch (err) {
        ack({ ok: false, error: errorMessage(err) });
      }
    });

    // -- acoes restritas ao Scrum Master ------------------------------------

    function requireSm(ack: (r: { ok: boolean; error?: string }) => void): string | null {
      const { sessionId, role } = socket.data;
      if (!sessionId) {
        ack({ ok: false, error: 'Voce nao esta em uma sala.' });
        return null;
      }
      if (role !== 'scrum_master') {
        ack({ ok: false, error: 'Apenas o Scrum Master pode fazer isso.' });
        return null;
      }
      return sessionId;
    }

    socket.on('sm:selectItem', (payload, ack) => {
      const sessionId = requireSm(ack);
      if (!sessionId) return;
      try {
        rooms.selectItem(sessionId, payload.itemId);
        ack({ ok: true });
        void broadcast(sessionId);
      } catch (err) {
        ack({ ok: false, error: errorMessage(err) });
      }
    });

    socket.on('sm:startRound', (ack) => {
      const sessionId = requireSm(ack);
      if (!sessionId) return;
      try {
        rooms.startRound(sessionId);
        ack({ ok: true });
        void broadcast(sessionId);
      } catch (err) {
        ack({ ok: false, error: errorMessage(err) });
      }
    });

    socket.on('sm:reveal', (ack) => {
      const sessionId = requireSm(ack);
      if (!sessionId) return;
      try {
        const round = rooms.reveal(sessionId);
        ack({ ok: true });
        void broadcast(sessionId).then(() => {
          io.to(sessionId).emit('round:revealed', {
            roundId: round.id,
            consensus: round.consensus!,
          });
        });
      } catch (err) {
        ack({ ok: false, error: errorMessage(err) });
      }
    });

    socket.on('sm:revote', (ack) => {
      const sessionId = requireSm(ack);
      if (!sessionId) return;
      try {
        rooms.revote(sessionId);
        ack({ ok: true });
        io.to(sessionId).emit('toast', {
          level: 'info',
          message: 'Nova rodada aberta. Votem de novo.',
        });
        void broadcast(sessionId);
      } catch (err) {
        ack({ ok: false, error: errorMessage(err) });
      }
    });

    socket.on('sm:finalize', (payload, ack) => {
      const sessionId = requireSm(ack);
      if (!sessionId) return;

      void (async () => {
        try {
          const item = rooms.finalizeItem(sessionId, payload.value);
          const session = rooms.getSession(sessionId)!;
          let synced = false;

          if (payload.syncToAzure && item.azureId && session.azureProject) {
            try {
              await writeEffort(session.azureProject, item.azureId, item.type, payload.value);
              rooms.markSynced(item.id, true);
              synced = true;
            } catch (err) {
              // A estimativa nao se perde: fica registrada e pode ser sincronizada depois.
              const message =
                err instanceof AzureError
                  ? `Estimativa salva localmente, mas o Azure recusou a gravacao: ${err.message}`
                  : 'Estimativa salva localmente, mas a gravacao no Azure falhou.';
              logEvent(sessionId, 'azure:write_failed', { itemId: item.id, message });
              io.to(sessionId).emit('toast', { level: 'warn', message });
            }
          }

          ack({ ok: true });
          io.to(sessionId).emit('item:finalized', {
            itemId: item.id,
            value: payload.value,
            syncedToAzure: synced,
          });
          await broadcast(sessionId);
        } catch (err) {
          ack({ ok: false, error: errorMessage(err) });
        }
      })();
    });

    socket.on('sm:skipItem', (ack) => {
      const sessionId = requireSm(ack);
      if (!sessionId) return;
      try {
        rooms.skipItem(sessionId);
        ack({ ok: true });
        void broadcast(sessionId);
      } catch (err) {
        ack({ ok: false, error: errorMessage(err) });
      }
    });

    socket.on('sm:setAutoReveal', (payload, ack) => {
      const sessionId = requireSm(ack);
      if (!sessionId) return;
      rooms.setAutoReveal(sessionId, payload.enabled);
      ack({ ok: true });
      void broadcast(sessionId);
    });

    /** Recarrega um item do Azure - usado ao fechar o modal de edicao. */
    socket.on('sm:refreshItem', (payload, ack) => {
      const { sessionId } = socket.data;
      if (!sessionId) return ack({ ok: false, error: 'Voce nao esta em uma sala.' });

      void (async () => {
        try {
          const item = rooms.getItem(payload.itemId);
          const session = rooms.getSession(sessionId)!;
          if (!item?.azureId || !session.azureProject) {
            return ack({ ok: false, error: 'Item sem vinculo com o Azure DevOps.' });
          }

          const [fresh, comments] = await Promise.all([
            getWorkItem(session.azureProject, item.azureId),
            getComments(session.azureProject, item.azureId).catch(() => []),
          ]);

          rooms.refreshItemFromAzure(item.id, { ...fresh, comments });
          ack({ ok: true });
          await broadcast(sessionId);
        } catch (err) {
          ack({ ok: false, error: errorMessage(err) });
        }
      })();
    });

    socket.on('sm:endSession', (ack) => {
      const sessionId = requireSm(ack);
      if (!sessionId) return;
      try {
        rooms.endSession(sessionId);
        ack({ ok: true });
        io.to(sessionId).emit('session:ended', { sessionId });
        void broadcast(sessionId);
      } catch (err) {
        ack({ ok: false, error: errorMessage(err) });
      }
    });

    socket.on('disconnect', () => {
      const { sessionId, participantId } = socket.data;
      if (!sessionId || !participantId) return;
      rooms.disconnect(sessionId, participantId, socket.id);
      void broadcast(sessionId);
    });
  });
}
