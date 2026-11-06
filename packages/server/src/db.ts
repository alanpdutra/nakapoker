import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';

const here = path.dirname(fileURLToPath(import.meta.url));

fs.mkdirSync(path.dirname(config.databasePath), { recursive: true });

export const db = new Database(config.databasePath);
db.exec(fs.readFileSync(path.join(here, 'schema.sql'), 'utf8'));

/**
 * Fecha intervalos de presenca que ficaram abertos.
 *
 * Se o processo cai no meio de uma sessao, ninguem emite o disconnect e o
 * intervalo fica sem fim. Como o tempo de participacao e calculado com
 * `disconnected_at ?? agora`, esses intervalos passariam a contar todo o
 * periodo em que o servidor esteve fora do ar - e, na reconexao, um segundo
 * intervalo abriria por cima do primeiro.
 *
 * Nao da para saber a hora exata da queda, entao usamos o ultimo sinal de vida
 * registrado para aquela sessao (evento, voto ou o proprio inicio do
 * intervalo). E uma estimativa conservadora: nunca credita tempo de servidor
 * parado.
 */
function closeOrphanPresenceIntervals(): void {
  const result = db
    .prepare(
      `UPDATE presence_intervals
          SET disconnected_at = MAX(
                connected_at,
                COALESCE((SELECT s.ended_at FROM sessions s WHERE s.id = session_id), 0),
                COALESCE((SELECT MAX(e.created_at) FROM events e WHERE e.session_id = presence_intervals.session_id), 0),
                COALESCE((SELECT MAX(v.voted_at) FROM votes v WHERE v.session_id = presence_intervals.session_id), 0)
              )
        WHERE disconnected_at IS NULL`,
    )
    .run();

  if (result.changes > 0) {
    console.log(
      `  Presenca: ${result.changes} intervalo(s) em aberto de uma execucao anterior foram fechados.`,
    );
  }
}

closeOrphanPresenceIntervals();

export function logEvent(sessionId: string, type: string, payload?: unknown): void {
  db.prepare('INSERT INTO events (session_id, type, payload, created_at) VALUES (?, ?, ?, ?)').run(
    sessionId,
    type,
    payload === undefined ? null : JSON.stringify(payload),
    Date.now(),
  );
}
