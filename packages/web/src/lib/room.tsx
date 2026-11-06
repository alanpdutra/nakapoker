import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react';
import { io, type Socket } from 'socket.io-client';
import type {
  CardValue, ConsensusResult, Role, RoomState,
} from '@nalapoker/shared';

const SOCKET_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? undefined;

export interface Toast {
  id: number;
  level: 'info' | 'success' | 'warn' | 'error';
  message: string;
}

export interface Identity {
  code: string;
  name: string;
  role: Role;
  scrumMasterPassword?: string;
}

interface RoomContextValue {
  connected: boolean;
  state: RoomState | null;
  joinError: string | null;
  joining: boolean;
  /** Ultima revelacao recebida - dispara as animacoes. */
  reveal: { roundId: string; consensus: ConsensusResult; at: number } | null;
  clearReveal: () => void;
  toasts: Toast[];
  pushToast: (level: Toast['level'], message: string) => void;
  dismissToast: (id: number) => void;
  join: (identity: Identity) => Promise<void>;
  leave: () => void;
  vote: (value: CardValue) => Promise<void>;
  retractVote: () => Promise<void>;
  sm: {
    selectItem: (itemId: string) => Promise<void>;
    startRound: () => Promise<void>;
    reveal: () => Promise<void>;
    revote: () => Promise<void>;
    finalize: (value: number, syncToAzure: boolean) => Promise<void>;
    skipItem: () => Promise<void>;
    setAutoReveal: (enabled: boolean) => Promise<void>;
    refreshItem: (itemId: string) => Promise<void>;
    endSession: () => Promise<void>;
  };
}

const RoomContext = createContext<RoomContextValue | null>(null);

const IDENTITY_KEY = 'nalapoker.identity';

export function loadIdentity(): Identity | null {
  try {
    const raw = sessionStorage.getItem(IDENTITY_KEY);
    return raw ? (JSON.parse(raw) as Identity) : null;
  } catch {
    return null;
  }
}

export function saveIdentity(identity: Identity | null): void {
  try {
    if (identity) sessionStorage.setItem(IDENTITY_KEY, JSON.stringify(identity));
    else sessionStorage.removeItem(IDENTITY_KEY);
  } catch {
    /* modo privativo: seguimos sem persistir */
  }
}

export function RoomProvider({ children }: { children: ReactNode }) {
  const socketRef = useRef<Socket | null>(null);
  const identityRef = useRef<Identity | null>(null);

  const [connected, setConnected] = useState(false);
  const [state, setState] = useState<RoomState | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [reveal, setReveal] = useState<RoomContextValue['reveal']>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const toastId = useRef(0);
  const pushToast = useCallback((level: Toast['level'], message: string) => {
    const id = ++toastId.current;
    setToasts((prev) => [...prev, { id, level, message }]);
    // Erros ficam mais tempo na tela: costumam exigir uma acao.
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)),
      level === 'error' || level === 'warn' ? 8000 : 4000);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  function ensureSocket(): Socket {
    if (socketRef.current) return socketRef.current;

    const socket = io(SOCKET_URL ?? '/', {
      transports: ['websocket', 'polling'],
      reconnectionDelay: 500,
      reconnectionDelayMax: 3000,
    });

    socket.on('connect', () => {
      setConnected(true);
      // Reconexao automatica: reentra na sala sem intervencao do usuario.
      const identity = identityRef.current;
      if (identity) {
        socket.emit('session:join', identity, (res: { ok: boolean; state?: RoomState }) => {
          if (res.ok && res.state) setState(res.state);
        });
      }
    });

    socket.on('disconnect', () => setConnected(false));
    socket.on('room:state', (next: RoomState) => setState(next));
    socket.on('round:revealed', (payload: { roundId: string; consensus: ConsensusResult }) => {
      setReveal({ ...payload, at: Date.now() });
    });
    socket.on('toast', (payload: { level: Toast['level']; message: string }) => {
      pushToast(payload.level, payload.message);
    });
    socket.on('session:ended', () => {
      pushToast('info', 'A sessao foi encerrada pelo Scrum Master.');
    });

    socketRef.current = socket;
    return socket;
  }

  const join = useCallback(async (identity: Identity) => {
    setJoining(true);
    setJoinError(null);
    const socket = ensureSocket();

    return new Promise<void>((resolve, reject) => {
      socket.emit(
        'session:join',
        identity,
        (res: { ok: true; state: RoomState } | { ok: false; error: string }) => {
          setJoining(false);
          if (res.ok) {
            identityRef.current = identity;
            saveIdentity(identity);
            setState(res.state);
            resolve();
          } else {
            setJoinError(res.error);
            reject(new Error(res.error));
          }
        },
      );
    });
  }, []);

  const leave = useCallback(() => {
    identityRef.current = null;
    saveIdentity(null);
    setState(null);
    socketRef.current?.disconnect();
    socketRef.current = null;
    setConnected(false);
  }, []);

  /** Envia um evento e transforma a recusa do servidor em toast de erro. */
  const send = useCallback(
    (event: string, payload?: unknown) =>
      new Promise<void>((resolve) => {
        const socket = socketRef.current;
        if (!socket) {
          pushToast('error', 'Sem conexao com o servidor.');
          return resolve();
        }
        const handler = (res: { ok: boolean; error?: string }) => {
          if (!res?.ok && res?.error) pushToast('error', res.error);
          resolve();
        };
        if (payload === undefined) socket.emit(event, handler);
        else socket.emit(event, payload, handler);
      }),
    [pushToast],
  );

  useEffect(() => () => {
    socketRef.current?.disconnect();
  }, []);

  const value = useMemo<RoomContextValue>(
    () => ({
      connected,
      state,
      joinError,
      joining,
      reveal,
      clearReveal: () => setReveal(null),
      toasts,
      pushToast,
      dismissToast,
      join,
      leave,
      vote: (value) => send('vote:cast', { value }),
      retractVote: () => send('vote:retract'),
      sm: {
        selectItem: (itemId) => send('sm:selectItem', { itemId }),
        startRound: () => send('sm:startRound'),
        reveal: () => send('sm:reveal'),
        revote: () => send('sm:revote'),
        finalize: (value, syncToAzure) => send('sm:finalize', { value, syncToAzure }),
        skipItem: () => send('sm:skipItem'),
        setAutoReveal: (enabled) => send('sm:setAutoReveal', { enabled }),
        refreshItem: (itemId) => send('sm:refreshItem', { itemId }),
        endSession: () => send('sm:endSession'),
      },
    }),
    [connected, state, joinError, joining, reveal, toasts, pushToast, dismissToast, join, leave, send],
  );

  return <RoomContext.Provider value={value}>{children}</RoomContext.Provider>;
}

export function useRoom(): RoomContextValue {
  const ctx = useContext(RoomContext);
  if (!ctx) throw new Error('useRoom precisa estar dentro de <RoomProvider>.');
  return ctx;
}
