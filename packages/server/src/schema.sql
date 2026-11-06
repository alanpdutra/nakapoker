PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS sessions (
  id             TEXT PRIMARY KEY,
  code           TEXT NOT NULL UNIQUE,
  name           TEXT NOT NULL,
  team_name      TEXT NOT NULL,
  azure_project  TEXT,
  azure_team     TEXT,
  sprint_name    TEXT,
  sprint_path    TEXT,
  deck_id        TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'lobby',
  auto_reveal    INTEGER NOT NULL DEFAULT 0,
  active_item_id TEXT,
  created_at     INTEGER NOT NULL,
  started_at     INTEGER,
  ended_at       INTEGER
);

CREATE TABLE IF NOT EXISTS participants (
  id           TEXT PRIMARY KEY,
  session_id   TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  role         TEXT NOT NULL,
  avatar_color TEXT NOT NULL,
  joined_at    INTEGER NOT NULL,
  UNIQUE (session_id, name)
);

-- Um intervalo por conexao. A soma dos intervalos e o tempo real de
-- participacao, resistente a quedas de rede e reconexoes.
CREATE TABLE IF NOT EXISTS presence_intervals (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  session_id     TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  connected_at   INTEGER NOT NULL,
  disconnected_at INTEGER
);

CREATE TABLE IF NOT EXISTS items (
  id                  TEXT PRIMARY KEY,
  session_id          TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  azure_id            INTEGER,
  type                TEXT NOT NULL,
  title               TEXT NOT NULL,
  state               TEXT,
  description         TEXT,
  acceptance_criteria TEXT,
  repro_steps         TEXT,
  assigned_to         TEXT,
  area_path           TEXT,
  iteration_path      TEXT,
  priority            INTEGER,
  severity            TEXT,
  tags                TEXT,
  effort              REAL,
  url                 TEXT,
  order_index         INTEGER NOT NULL,
  status              TEXT NOT NULL DEFAULT 'pending',
  final_effort        REAL,
  synced_to_azure     INTEGER NOT NULL DEFAULT 0,
  comments_json       TEXT,
  discussion_ms       INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS rounds (
  id            TEXT PRIMARY KEY,
  session_id    TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  item_id       TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  round_number  INTEGER NOT NULL,
  status        TEXT NOT NULL DEFAULT 'voting',
  started_at    INTEGER NOT NULL,
  revealed_at   INTEGER,
  closed_at     INTEGER,
  -- Metricas congeladas no momento da revelacao, para indicadores historicos.
  outcome       TEXT,
  spread        INTEGER,
  agreement     REAL,
  vote_min      REAL,
  vote_max      REAL,
  vote_mean     REAL,
  vote_median   REAL,
  final_value   REAL
);

CREATE TABLE IF NOT EXISTS votes (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  round_id       TEXT NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  session_id     TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  -- Guardamos numero e rotulo: '?' e 'cafe' nao tem valor numerico.
  value_numeric  REAL,
  value_label    TEXT NOT NULL,
  ms_to_vote     INTEGER NOT NULL,
  voted_at       INTEGER NOT NULL,
  UNIQUE (round_id, participant_id)
);

-- Trilha de auditoria: alimenta o relatorio e os indicadores.
CREATE TABLE IF NOT EXISTS events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  type       TEXT NOT NULL,
  payload    TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_items_session   ON items(session_id, order_index);
CREATE INDEX IF NOT EXISTS idx_rounds_item     ON rounds(item_id, round_number);
CREATE INDEX IF NOT EXISTS idx_votes_round     ON votes(round_id);
CREATE INDEX IF NOT EXISTS idx_votes_part      ON votes(participant_id);
CREATE INDEX IF NOT EXISTS idx_presence_part   ON presence_intervals(participant_id);
CREATE INDEX IF NOT EXISTS idx_events_session  ON events(session_id, created_at);
