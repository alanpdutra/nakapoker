import express from 'express';
import cors from 'cors';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { DECKS } from '@nalapoker/shared';
import { config } from './config.js';
import { registerRealtime, type IO, type SocketData } from './realtime.js';
import { azureRouter } from './routes/azure.js';
import { sessionsRouter } from './routes/sessions.js';
import { reportsRouter } from './routes/reports.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(
  cors({
    origin: (origin, cb) => {
      // Sem origin = mesma maquina (curl, health check do container).
      if (!origin) return cb(null, true);
      const allowed = config.webOrigin.split(',').map((o) => o.trim());
      cb(null, allowed.includes('*') || allowed.includes(origin));
    },
    credentials: true,
  }),
);
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, uptime: process.uptime() });
});

app.get('/api/config', (_req, res) => {
  res.json({
    azureConfigured: config.azure.configured,
    azureOrgUrl: config.azure.configured ? config.azure.orgUrl : null,
    azureDefaultProject: config.azure.defaultProject,
    requiresScrumMasterPassword: Boolean(config.scrumMasterPassword),
    decks: Object.values(DECKS),
  });
});

app.use('/api/azure', azureRouter);
app.use('/api/sessions', sessionsRouter);
app.use('/api/reports', reportsRouter);

// Em producao o mesmo processo serve o front construido pelo Vite.
const webDist = path.resolve(here, '../../web/dist');
if (fs.existsSync(webDist)) {
  app.use(express.static(webDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(webDist, 'index.html'));
  });
}

app.use((req, res) => {
  res.status(404).json({ error: `Rota nao encontrada: ${req.method} ${req.path}` });
});

const server = http.createServer(app);
const io: IO = new Server<
  import('@nalapoker/shared').ClientToServerEvents,
  import('@nalapoker/shared').ServerToClientEvents,
  Record<string, never>,
  SocketData
>(server, {
  cors: {
    origin: config.webOrigin.split(',').map((o) => o.trim()),
    credentials: true,
  },
});

registerRealtime(io);

server.listen(config.port, () => {
  console.log(`\n  NalaPoker rodando em http://localhost:${config.port}`);
  console.log(`  Banco:  ${config.databasePath}`);
  console.log(
    `  Azure:  ${config.azure.configured ? config.azure.orgUrl : 'NAO CONFIGURADO (preencha o .env)'}`,
  );
  if (fs.existsSync(webDist)) console.log('  Front:  servido de packages/web/dist');
  else console.log(`  Front:  rode "npm run dev:web" (esperado em ${config.webOrigin})`);
  console.log('');
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    console.log('\nEncerrando NalaPoker...');
    server.close(() => process.exit(0));
  });
}
