# RapidDispatch

Ambulance booking and dispatch app for one city (Hyderabad). Backend API (Node.js + Express + TypeScript + PostgreSQL) and a dispatcher web page (Next.js + TypeScript).

> Work in progress. This README gets filled in as features land.

## Project layout

```
backend/    Express API, TypeScript (strict), Postgres via `pg`
frontend/   Next.js dispatcher board, TypeScript (strict)
docker-compose.yml
```

## Run

### Everything in Docker (one command)

```bash
docker compose up --build
```

This starts, in order: Postgres → migrations → seed (12 ambulances) → API → UI. Migrations and seed are one-off jobs that exit when done, and both are safe to re-run on every start.

- UI: http://localhost:3000 (Board, Bookings, Fleet, Summary)
- API: http://localhost:4000, with Swagger UI at http://localhost:4000/docs and the raw spec at http://localhost:4000/openapi.json
- Postgres: `localhost:5433` (user `rapid`, password `rapid`, database `rapid_dispatch`)

If ports 3000 or 4000 are taken: `API_PORT=4100 WEB_PORT=3100 docker compose up --build`. The UI is rebuilt so the browser calls the moved API.

Stop with `docker compose down`. Add `-v` to delete the database too.

### Local development (hot reload)

```bash
docker compose up -d db          # only Postgres in Docker
cd backend && npm install && npm run migrate && npm run seed && npm run dev   # API on http://localhost:4000
cd frontend && npm install && npm run dev  # UI on http://localhost:3000
```

### SQS mode

By default notifications use an in-memory queue, and the SMS consumer runs inside the API, so SMS lines appear in the API's log. To use SQS (LocalStack) with a separate consumer:

```bash
QUEUE_DRIVER=sqs docker compose --profile sqs up --build   # adds LocalStack + the consumer service
docker compose logs -f consumer                            # one line per SMS
```

Without Docker for the app: `docker compose up -d localstack`, then `QUEUE_DRIVER=sqs npm run dev` and `QUEUE_DRIVER=sqs npm run consumer` in `backend/`.

## Design choices

### Notifications queue

Assigning an ambulance and completing a trip each publish an event (`booking.assigned`, `booking.completed`). A consumer turns each event into an SMS for the caller. There is no SMS provider here, so the SMS is logged, with the phone number masked. The app depends only on a small `Queue` interface (`publish`, `subscribe`), with two implementations chosen by `QUEUE_DRIVER`:

| | In-memory (default) | SQS (LocalStack locally) |
|---|---|---|
| Setup | None | LocalStack container, AWS SDK |
| Consumer runs | Inside the API process | As a separate process (`npm run consumer`) |
| API restarts or crashes | Undelivered events are lost | Events wait in the queue |
| Consumer fails | Error logged, no retry | Message not deleted, so SQS redelivers it |
| Scaling | One process only | Several API instances and consumers can share the queue |
| Delivery | At most once | At least once, so the consumer must cope with duplicates |

**Why a queue at all:** sending an SMS is slow and can fail. It shouldn't delay the dispatcher's request, and an SMS outage must never block or roll back an assignment.

**Why both implementations:** the in-memory queue keeps development and tests free of extra services and fast. SQS is what production needs. Because both follow one interface, switching is a config change, and the booking code doesn't know which one is running.

**Publish after commit:** events are published only after the database transaction commits, so nobody gets an SMS for an assignment that was rolled back. If publishing then fails (for example SQS is unreachable), the assignment is kept and the request still succeeds, because the dispatch matters more than the SMS. The error is logged and that SMS is lost. The proper fix is a **transactional outbox**: write the event to an `outbox` table in the same transaction as the booking change, and have a background worker publish and mark rows. That gives no lost events and no events for rolled-back changes, at the cost of one more table and a worker.

### ETA on assignment

When an ambulance is assigned, the booking stores `pickupDistanceKm`, `etaMinutes` and `etaAt`, and the caller's SMS says "Expected in about N min". The estimate uses no maps API, only stated assumptions (`backend/src/domain/eta.ts`):

- road distance = straight-line distance × **1.4**, a common detour factor for city roads;
- average speed **25 km/h**, a cautious figure for Hyderabad traffic even with a siren;
- plus **1 min** for the crew to leave;
- rounded **up**, because telling a caller "6 min" when the real time is 7 is worse than the reverse.

`etaAt` is the assignment time (`now()` in the same transaction) plus `etaMinutes`. If the chosen ambulance has never reported a location (possible only with a manual pick), the booking is still assigned, the three fields stay `null`, and the history note says "location unknown, no ETA".

## Known gaps / what I'd do next
- **ETA:** use a routing API with live traffic, and re-estimate from the ambulance's GPS while it is en route instead of quoting once.

- **Notifications:** add a transactional outbox (see above), and a dead-letter queue so a message that keeps failing stops being retried forever. Also store each processed event id in the consumer, so a redelivered SQS message doesn't send a second SMS.

## How I used AI tools

_TBD_
