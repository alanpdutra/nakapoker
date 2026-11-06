# ---------------------------------------------------------------------------
# NalaPoker - imagem unica: backend + front ja construido
# ---------------------------------------------------------------------------
FROM node:22-bookworm-slim AS base
WORKDIR /app

# --- dependencias ----------------------------------------------------------
# better-sqlite3 compila binding nativo quando nao ha prebuild para a
# plataforma. As ferramentas de compilacao ficam so nesta etapa: a imagem
# final herda o binario compilado, nao o compilador.
FROM base AS deps
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY packages/shared/package.json  packages/shared/package.json
COPY packages/server/package.json  packages/server/package.json
COPY packages/web/package.json     packages/web/package.json
RUN npm ci

# --- build do front --------------------------------------------------------
FROM deps AS build
COPY . .
RUN npm run build --workspace=@nalapoker/web

# --- imagem final ----------------------------------------------------------
FROM base AS runtime
ENV NODE_ENV=production
ENV PORT=4000
ENV DATABASE_PATH=/data/nalapoker.db

# node_modules vem pronto da etapa deps, com o binding nativo ja compilado
# e os symlinks dos workspaces resolvendo para packages/ copiado abaixo.
COPY --from=deps  /app/node_modules      ./node_modules
COPY --from=build /app/packages/web/dist ./packages/web/dist
COPY package.json ./
COPY packages/shared ./packages/shared
COPY packages/server ./packages/server
COPY scripts ./scripts

# O banco fica em volume: derrubar o container nao apaga o historico.
RUN mkdir -p /data && chown -R node:node /data /app
VOLUME ["/data"]
USER node

EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["npx", "tsx", "packages/server/src/index.ts"]
