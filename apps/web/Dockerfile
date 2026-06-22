# Build context = repo root.
FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/scoring/package.json packages/scoring/
COPY apps/web/package.json apps/web/
RUN npm install

COPY packages/scoring packages/scoring
COPY apps/web apps/web
# Bake the API base URL into the bundle at build time (Vite inlines import.meta.env). For the
# docker-compose path leave it unset → falls back to relative /api/v1 (nginx proxies to the api service).
# For a standalone image, pass --build-arg VITE_API_BASE_URL=https://api.dhanvanth.dpdns.org/api/v1.
ARG VITE_API_BASE_URL
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN npm run build -w @detailer/scoring && npm run build -w @detailer/web

# ---- Serve static build with nginx, proxying /api to the api service ----
FROM nginx:alpine AS runtime
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
