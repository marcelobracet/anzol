# Worker da fila de capturas (modo fila). Contexto de build: tools/captura.
#   docker build -t anzol-captura-worker tools/captura
#   docker run -d --restart=unless-stopped --memory=1.5g --stop-timeout=300 \
#     -e WORKER_NOME=vps1 -e SUPABASE_URL=... -e SUPABASE_SERVICE_ROLE_KEY=... anzol-captura-worker
FROM node:22-bookworm-slim

ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    CAPTURA_SEM_SANDBOX=1 \
    ARMAZENAMENTO_DIR=/dados \
    NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
# tsx é devDependency e roda o worker, então instala tudo.
RUN npm ci --include=dev \
 && npx playwright-core install --with-deps chromium \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /dados && chown node:node /dados

COPY tsconfig.json ./
COPY src ./src

USER node
CMD ["node", "--import", "tsx", "src/fila/cli.ts"]
