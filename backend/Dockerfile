# syntax=docker/dockerfile:1
# RapidDispatch API. One image runs three jobs (see docker-compose.yml):
#   node dist/db/migrate.js   apply SQL migrations
#   node dist/db/seed.js      insert the 12 ambulances (idempotent)
#   node dist/index.js        the API (default)

# ---- build: compile TypeScript with the dev dependencies ----
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
# Test files compile too (they live next to the code); they are not needed at runtime.
RUN npx tsc && find dist -name '*.test.js' -delete

# ---- runtime: production dependencies + compiled JS only ----
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
# migrations.js finds these relative to itself: dist/db/../../migrations
COPY migrations ./migrations
USER node
EXPOSE 4000
CMD ["node", "dist/index.js"]
