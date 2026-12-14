# RapidDispatch

Ambulance booking and dispatch app for one city (Hyderabad). Backend API (Node.js + Express + TypeScript + PostgreSQL) and a dispatcher web page (Next.js + TypeScript).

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

### Tests and checks

```bash
docker compose up -d db                       # the API tests run against a real Postgres
cd backend && npm run typecheck && npm test   # Vitest: domain rules, routes, locking, queue, SMS
cd frontend && npx tsc --noEmit && npm run lint && npm run build
```

The backend tests apply the migrations themselves and clean up the rows they create. The frontend has no unit tests yet (see Known gaps).

## Design choices

### Data model and booking states

Three tables: `ambulances`, `bookings`, and `booking_status_history` (one row per status change, with an optional note, e.g. the cancel reason or "Auto-assigned HYD-ALS-02, nearest free ALS (2.1 km, ETA 9 min)"). Status, priority and ambulance type are Postgres enums, so a bad value can't be stored.

A booking moves `requested → assigned → en_route → at_pickup → to_hospital → completed`, one step at a time. It can be `cancelled` from any status before `to_hospital` (`requested`, `assigned`, `en_route`, `at_pickup`, e.g. when the patient refuses transport at pickup); once the patient is on the way to hospital the trip must be completed instead. Any other move is a `409`. The rules live in one pure module (`backend/src/domain/bookingStatus.ts`), and its unit test checks all 49 (from, to) pairs against an independently written list of the 9 legal moves.

Every booking has a **destination hospital** (required free text; the form suggests common Hyderabad hospitals) and a **priority** of `critical`, `urgent` or `normal`.

An ambulance's **status** (`available` or `busy`) is not stored on the ambulance row. It is derived from bookings: an ambulance is `busy` while it has a booking in an active status (`assigned`, `en_route`, `at_pickup`, `to_hospital`), so it can never disagree with them, and it becomes `available` in the same transaction that completes or cancels its booking. An off-duty ambulance is also reported as `busy`, with `isOnDuty: false` to tell the two apart. The active statuses are one constant (`ACTIVE_STATUSES`) passed to SQL as a parameter, and a schema test checks it against the unique index.

**Migrations 007 and 008** renamed the first version's values (`pending`, `arrived`, `high`) to the assignment's names with `ALTER TYPE … RENAME VALUE`, which keeps existing rows, defaults, constraints and indexes valid. They also added `to_hospital` and the destination column (older rows get "Not recorded"). `to_hospital` is added in 007 but first used in 008, because Postgres can't use a new enum value in the same transaction that adds it.

### Assigning an ambulance safely

Two dispatchers can click "Assign" at the same moment, so assignment runs in one transaction:

1. lock the booking row (`SELECT … FOR UPDATE`) and check it is still `requested`;
2. lock the ambulances: the chosen one for a manual pick, or every on-duty unit **in id order** for an automatic pick, so concurrent requests queue instead of deadlocking;
3. pick, write the booking and its history row, commit, then publish the event.

As a last line of defence, a **partial unique index** (`bookings_one_active_per_ambulance`, on `ambulance_id` where the status is active) makes it impossible for one ambulance to hold two active bookings, whatever the code does. The loser of a race gets a `409`, and the UI offers "Retry with next nearest".

**Which ambulance:** only free units with a known location count. A critical booking (or one asking for ALS) gets the nearest free ALS, even if a BLS is closer; otherwise the nearest free unit. If no ALS is free, a critical patient gets a BLS rather than waiting. Distance is straight-line (haversine), which is enough to rank a dozen units in one city. This is a pure function (`backend/src/domain/dispatch.ts`) with its own tests.

### API shape

- **Validation** with zod on every body and query. Strict objects, so an unknown field (e.g. a client sending `status` on create) is a `400`, not silently ignored. Pickups must be inside a box around Hyderabad, which catches swapped lat/lng.
- **One error format** from a central handler: `{ "error": { "code", "message", "details"? } }`, with field-level `details` for `400`s, which the UI shows under each input.
- **List order:** critical first, then oldest first, so the most urgent and longest-waiting caller is always at the top.
- **Daily summary** (`GET /summary/daily?date=`): bookings per status, average time from requested to at pickup (overall and per priority), ALS share of critical trips, and bookings per hour, all computed in the Asia/Kolkata day.
- **Swagger UI** at `/docs` from a hand-written OpenAPI spec.
- **Dependency injection:** `createApp({ pool, queue })`, so tests can pass a real database and an in-memory queue.

### Frontend

- **Polling, not WebSockets:** the board refreshes every 3 s (other screens every 5–30 s) with a `setTimeout` chain, so a slow API never gets overlapping requests. A failed poll keeps the last data and shows a "Live updates paused" banner instead of a blank page.
- **The API stays the source of truth:** the UI doesn't repeat validation rules. It shows the API's `400`/`409` answers inline and in a toast.
- **Responsive from one set of components:** the design was made for desktop and a 390 px phone. Below 760 px the menu slides in, the board columns stack and fold, side panels go full screen, and wide tables scroll sideways with the ID column pinned.
- **No UI library:** plain CSS modules and a few small components (themed dropdown, drawer, drawn city map). The only added package is SweetAlert2, for toasts.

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

## Known gaps

- **No sign-in or roles.** Anyone who can reach the API can dispatch. The UI shows a fixed "Dispatcher" badge.
- **Destination hospital is free text.** There is no hospitals table yet, so the same hospital can be spelled two ways.
- **No human booking numbers.** The UI shows `RD-` plus the first 6 characters of the UUID.
- **Search is in the browser.** `GET /bookings` has no text search or date filter, so the Bookings screen loads up to 100 matching bookings and searches those.
- **The New booking preview copies backend rules.** The "nearest free ambulances" list and its ETA mirror the dispatch and ETA rules in the frontend; the API still decides at assignment.
- **Sent SMS aren't stored.** The booking panel rebuilds the message from the same template the backend uses.
- **ETA is a straight-line estimate**, quoted once at assignment (see above).
- **Notifications can be lost** if publishing fails after commit (no outbox yet), and a redelivered SQS message can send a second SMS.
- **Ambulance locations are seed data.** There is no endpoint for crews to report GPS.
- **No frontend unit tests.** Pure helpers such as `pageItems` and `previewDispatch` would be the first to cover.
- **Polling** costs a request every few seconds per open screen; fine for one control room, wasteful at scale.

## Next steps

1. **Sign-in and roles** (dispatcher, admin), and record who created and moved each booking.
2. **A hospitals table** (name, location, ER capacity) to replace the free-text destination, plus readable booking numbers.
3. **Server-side search and date filter** on `GET /bookings` (`?q=`, `?date=`).
4. **Transactional outbox and a dead-letter queue** for notifications, plus storing processed event ids so SMS are sent exactly once; expose sent messages per booking.
5. **Live locations:** an endpoint for crew devices to post GPS, then a routing API for real ETAs that update while en route.
6. **A dispatch preview endpoint**, so the New booking panel uses the API's rules instead of a copy.
7. **Push updates** (Server-Sent Events or WebSockets) instead of polling.
8. **Frontend tests** (Vitest for pure helpers, Playwright for the main dispatch flow) and CI running all checks.

## How I used AI tools

As the assignment allows, I first gave the task to OpenAI to get a detailed understanding of the flow. I used it to check my own view of the problem and to find the points I had missed and still needed to cover. Together we arrived at a summary of the task that answered all my questions and listed everything that had to be built.

I then asked it to turn that into a task list I could build one at a time, so that I could review the code for each task separately and know exactly what was built and why. That gave 12–13 small tasks. I gave each task to Claude (Claude Code) as its own prompt, reviewed the code as it was written, and left comments on each task.

For the UI, I used Claude Design to create a responsive design for the whole application, so it works on every device. I attached the exported design to Claude Code to build the UI from it, and I tested the result on desktop, laptop and mobile. After that I updated the Docker setup so everything runs with a single command.

Finally, I used AI to produce a summary of the whole project, to prepare for the review and the interview round.
