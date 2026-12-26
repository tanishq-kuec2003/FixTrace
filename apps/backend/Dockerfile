# Stage 1: Build TypeScript & generate Prisma Client (also used for one-shot migrations)
FROM node:20-alpine AS builder

WORKDIR /app
RUN apk add --no-cache openssl

COPY package*.json ./
COPY apps/backend/package.json ./apps/backend/
COPY apps/frontend/package.json ./apps/frontend/
COPY packages ./packages

RUN npm ci

COPY apps/backend ./apps/backend

RUN npx prisma generate --schema=apps/backend/prisma/schema.prisma
RUN npm --prefix apps/backend run build

# Stage 2: Minimal production runtime for API & BullMQ Worker
FROM node:20-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production
RUN apk add --no-cache openssl

COPY package*.json ./
COPY apps/backend/package.json ./apps/backend/
COPY apps/frontend/package.json ./apps/frontend/
COPY packages ./packages

RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/backend/prisma ./apps/backend/prisma
COPY --from=builder /app/apps/backend/dist ./apps/backend/dist

RUN chown -R node:node /app
USER node

EXPOSE 5000

CMD ["node", "apps/backend/dist/index.js"]