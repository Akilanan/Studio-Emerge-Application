# Build context = repo root (so the @detailer/scoring workspace is available).
FROM node:22-alpine AS build
WORKDIR /app

# Install deps (root + the two workspaces the API needs).
COPY package.json package-lock.json ./
COPY packages/scoring/package.json packages/scoring/
COPY apps/api/package.json apps/api/
RUN npm install

# Build the scoring engine, generate Prisma client, build the API.
COPY packages/scoring packages/scoring
COPY apps/api apps/api
RUN npm run build -w @detailer/scoring \
  && npm run prisma:generate -w @detailer/api \
  && npm run build -w @detailer/api

# ---- Runtime ----
FROM node:22-alpine AS runtime
WORKDIR /app/apps/api
ENV NODE_ENV=production
# Bring the whole tree (node_modules incl. prisma engine, tsx for db seed, built dist).
COPY --from=build /app /app
EXPOSE 3000
CMD ["sh", "-c", "npx prisma migrate deploy && npx prisma db seed && node dist/main.js"]
