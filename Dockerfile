# syntax=docker/dockerfile:1
FROM node:20-alpine AS base
WORKDIR /app
ENV NODE_ENV=production

# Dépendances de production uniquement
FROM base AS deps
RUN apk add --no-cache libc6-compat
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

# Build de l'application frontend
FROM base AS build
RUN apk add --no-cache libc6-compat
COPY package.json package-lock.json* ./
RUN npm ci --include=dev
COPY . .
RUN npm run build

# Image finale
FROM base AS runner
WORKDIR /app

# Utilisateur non-root pour la sécurité
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 congeuser

COPY --from=build /app/dist ./dist
COPY --from=build /app/server.ts ./server.ts
COPY --from=build /app/src ./src
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/tsconfig.json ./tsconfig.json
COPY --from=build /app/vite.config.ts ./vite.config.ts

# Dossiers pour uploads et backups
RUN mkdir -p uploads/leave-attachments data/backups && \
    chown -R congeuser:nodejs /app

USER congeuser

EXPOSE 3000

ENV PORT=3000
ENV HOST="0.0.0.0"

CMD ["npm", "start"]
