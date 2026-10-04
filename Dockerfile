# syntax=docker/dockerfile:1
# Imagem única: a API (Node.js) serve também o front-end compilado.

# 1) Dependências completas + build
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN npm ci
COPY . .
RUN npm run build

# 2) Imagem final, só com as dependências de produção da API
FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    PORT=3333 \
    WEB_DIST_DIR=/app/apps/web/dist
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN npm ci --omit=dev --workspace apps/api --include-workspace-root=false && npm cache clean --force
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/api/drizzle apps/api/drizzle
COPY --from=build /app/apps/web/dist apps/web/dist
USER node
EXPOSE 3333
# Verificação leve (não consulta o banco); PORT pode ser trocada pela hospedagem (ex.: Render usa 10000).
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- "http://127.0.0.1:${PORT}/api/health/live" || exit 1
# As migrações do banco são aplicadas automaticamente na inicialização.
CMD ["node", "apps/api/dist/index.js"]
