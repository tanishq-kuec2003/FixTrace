# Stage 1: Build static Vite bundle (Debian glibc for TypeScript 7 & Vite 8 native binaries)
FROM node:20-slim AS builder

WORKDIR /app
ARG VITE_API_URL=/api
ENV VITE_API_URL=$VITE_API_URL

COPY package.json ./
COPY apps/backend/package.json ./apps/backend/
COPY apps/frontend/package.json ./apps/frontend/
COPY packages ./packages

RUN npm install --no-audit --no-fund

COPY apps/frontend ./apps/frontend

RUN npm --prefix apps/frontend run build

# Stage 2: Lightweight Nginx server
FROM nginx:1.27-alpine AS runner

COPY apps/frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/frontend/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1

CMD ["nginx", "-g", "daemon off;"]