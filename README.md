# RapidDispatch

Ambulance booking and dispatch app for one city (Hyderabad). Backend API (Node.js + Express + TypeScript + PostgreSQL) and a dispatcher web page (Next.js + TypeScript).

> Work in progress. This README gets filled in as features land.

## Project layout

```
backend/    Express API, TypeScript (strict), Postgres via `pg`
frontend/   Next.js dispatcher board, TypeScript (strict)
docker-compose.yml
```

## Run (current state)

```bash
docker compose up -d db          # start Postgres
cd backend && npm install && npm run migrate && npm run seed && npm run dev   # API on http://localhost:4000/health
cd frontend && npm install && npm run dev  # UI on http://localhost:3000
```

API docs (Swagger UI, try requests from the browser): http://localhost:4000/docs. Raw OpenAPI spec: http://localhost:4000/openapi.json

## Design choices

_TBD_

## Known gaps / what I'd do next

_TBD_

## How I used AI tools

_TBD_
