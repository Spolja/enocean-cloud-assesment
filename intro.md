# EnOcean Assessment — Developer / Architect Onboarding

> Audience: you, taking ownership of this brownfield codebase. This covers structure, patterns, known bugs, and everything you need to move fast.

---

## What This Is

A **NestJS monorepo** that forms a device-event ingestion pipeline for IoT sensors. Device gateways publish JSON events to a Kafka topic; a worker process consumes them, batches them in memory per-device, and flushes to MongoDB. A second NestJS app exposes HTTP read endpoints over the same MongoDB data.

This is an **assessment repository** — it has one intentional, well-hidden concurrency bug in the flush pipeline, three tasks to complete, and a full integration test suite that proves the bug exists.

---

## Repository Layout

```
assessment-1/
├── apps/
│   ├── api/                        # NestJS HTTP server (REST)
│   │   └── src/
│   │       ├── main.ts             # Bootstrap, listens on PORT
│   │       ├── api.module.ts       # NestJS @Module — registers controllers
│   │       ├── health.controller.ts
│   │       └── __tests__/
│   └── worker/                     # NestJS ApplicationContext (no HTTP)
│       └── src/
│           ├── main.ts             # Bootstrap + graceful shutdown
│           ├── worker.module.ts    # Wires up all services, starts Kafka
│           ├── kafka-consumer.service.ts
│           ├── buffer.service.ts   # ← THE BUG LIVES HERE
│           ├── mongo-writer.service.ts
│           └── __tests__/
│               └── worker.integration.test.ts
├── libs/
│   ├── common/                     # Shared types, config, logger — zero NestJS deps
│   │   └── src/
│   │       ├── types.ts            # SensorEvent, DeviceHistoryDoc, DeviceLatestDoc, BufferEntry
│   │       ├── config.ts           # AppConfig interface + loadConfig() from env vars
│   │       ├── logger.ts           # Lightweight custom logger (console + optional file)
│   │       └── index.ts            # Barrel re-export
│   └── testing/                    # Integration test helpers — not imported by production code
│       └── src/
│           ├── docker-helpers.ts   # startDeps() / stopDeps() via docker compose
│           ├── kafka-helpers.ts    # TestKafkaProducer + generateEvents()
│           ├── mongo-helpers.ts    # getTestMongoClient, cleanCollections, waitForHistoryCount
│           └── index.ts
├── scripts/
│   ├── deps-up.ts                  # docker compose up -d
│   ├── deps-down.ts                # docker compose down -v
│   └── wait-ready.ts               # Polls Mongo + Kafka until healthy
├── docker-compose.yml              # MongoDB 7 + Apache Kafka 3.7 (KRaft mode)
├── jest.config.ts                  # Unit tests — matches *.spec.ts
├── jest.integration.config.ts      # Integration tests — matches *.integration.test.ts
├── tsconfig.json                   # Root: path aliases, strict mode, ES2021
├── tsconfig.build.json             # Project references for tsc -b
├── .eslintrc.js
├── .prettierrc
├── .nvmrc                          # Node 20
├── package.json                    # Yarn 4 workspaces root
├── TASKS.md                        # The three assessment tasks
├── AGENTS.md                       # LLM coding-assistant guidelines
├── AI_USAGE.md                     # Required: document AI tool usage
└── AI_CODE_SUMMARY.md              # Required: log AI-generated code per change
```

---

## Tech Stack

| Layer | Choice | Version |
|---|---|---|
| Runtime | Node.js | 20 (see `.nvmrc`) |
| Language | TypeScript — strict | 5.3 |
| Framework | NestJS | 10 |
| Messaging | KafkaJS | 2.2 |
| Database | MongoDB official driver (no Mongoose) | 6.3 |
| Package manager | Yarn | 4 (Berry) workspaces |
| Test runner | Jest + ts-jest | 29 |
| Linter | ESLint + `@typescript-eslint` | 8 / 6 |
| Formatter | Prettier | 3 |
| Infrastructure | Docker Compose | Kafka 3.7 KRaft, MongoDB 7 |

TypeScript `strict` is fully enabled: `noImplicitAny`, `strictNullChecks`, `noImplicitReturns`, `noFallthroughCasesInSwitch`.

---

## Architecture

```
                                    ┌─────────────────────────────────────────┐
                                    │               WORKER APP                │
                                    │                                         │
Kafka topic: device.events ────────►│ KafkaConsumerService                    │
(partitions: 3)                     │   partitionsConsumedConcurrently: 3     │
                                    │   └─► addEvent(SensorEvent)             │
                                    │         │                               │
                                    │   BufferService                         │
                                    │   ├─ buffers: Map<deviceId, BufferEntry>│
                                    │   ├─ timer flush (intervalMs=500)       │
                                    │   └─ size flush (maxBufferSize=10)      │
                                    │         │                               │
                                    │   MongoWriterService                    │
                                    │   ├─ devices.history → insertMany       │
                                    │   └─ devices.latest  → updateOne/upsert │
                                    └─────────────────────────────────────────┘
                                                         │
                                                    MongoDB
                                                         │
                                    ┌─────────────────────────────────────────┐
                                    │               API APP                   │
                                    │  GET /health (implemented)              │
                                    │  GET /devices/:id/history (Task 2)      │
                                    │  GET /devices/:id/sensors/:s/aggregate  │
                                    │                         (Task 3)        │
                                    └─────────────────────────────────────────┘
```

### Data Flow (Step-by-Step)

1. A device gateway publishes a `SensorEvent` JSON message to the Kafka topic `device.events` with `deviceId` as the message key.
2. `KafkaConsumerService` (consumer group `enocean-worker`, 3 concurrent partition handlers) calls `JSON.parse` and routes to `BufferService.addEvent()`.
3. `BufferService` maintains one `BufferEntry` per `deviceId`: an `items: SensorEvent[]` array and a `timer` handle.
   - If there is no timer running, one is started for `FLUSH_INTERVAL_MS` (default 500 ms).
   - If `items.length >= FLUSH_MAX_BUFFER_SIZE` (default 10), `flush()` is called immediately.
4. `flush()` sends the buffered events to `MongoWriterService.writeEvents()`.
5. `MongoWriterService` performs two operations atomically per flush:
   - `insertMany` into `devices.history` (append-only event log).
   - `updateOne` with `{ $set: { sensors.<name>: { value, ts } } }` and `upsert: true` on `devices.latest` (materialised latest-value view per sensor).
6. On graceful shutdown (`SIGINT`/`SIGTERM`), `KafkaConsumerService.stop()` calls `bufferService.flushAll()` before disconnecting.

---

## MongoDB Collections

### `devices.history`

Append-only event log. One document per ingested sensor reading.

```ts
interface DeviceHistoryDoc {
  deviceId: string;   // e.g. "device-001"
  ts:       number;   // Unix ms timestamp from the device
  sensor:   string;   // e.g. "temperature"
  value:    any;      // number | string | boolean | null
  ingestedAt: Date;   // server time at write
}
```

Index: `{ deviceId: 1, ts: 1 }` (created on startup).

### `devices.latest`

One document per device — materialised view of the newest sensor values.

```ts
interface DeviceLatestDoc {
  _id:    string;   // = deviceId
  sensors: Record<string, { value: any; ts: number }>;
  updatedAt: Date;
}
```

Written via `updateOne({ _id: deviceId }, { $set: {...} }, { upsert: true })`.

### Kafka Message Format

```json
{ "deviceId": "device-001", "ts": 1700000000000, "sensor": "temperature", "value": 23.5 }
```

---

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `KAFKA_BROKERS` | `localhost:9092` | Comma-separated broker list |
| `KAFKA_GROUP_ID` | `enocean-worker` | Consumer group |
| `KAFKA_TOPIC` | `device.events` | Topic to consume |
| `MONGO_URI` | `mongodb://localhost:27017` | MongoDB connection string |
| `MONGO_DB` | `enocean` | Database name |
| `FLUSH_INTERVAL_MS` | `500` | Max time between flushes |
| `FLUSH_MAX_BUFFER_SIZE` | `10` | Max events before forced flush |
| `FLUSH_DEBUG_DELAY_MS` | `0` | Artificial sleep injected before the MongoDB write — used by integration tests to **widen the race window** and reliably reproduce the concurrency bug |
| `PORT` | `3000` | API HTTP port |
| `LOG_DIR` | _(unset)_ | If set, logs each context to a file in this directory |
| `LOG_LEVEL` | _(unset)_ | Set to `debug` for verbose output |

`FLUSH_DEBUG_DELAY_MS` is important: integration tests run with `FLUSH_DEBUG_DELAY_MS=200` to make the race condition deterministically reproducible. This value must **not** be used in production (keep it 0).

---

## Services — Deep Dive

### `BufferService` (`apps/worker/src/buffer.service.ts`)

The most complex and bug-bearing service. Maintains an in-memory per-device buffer and coordinates two flush triggers.

**State:**
```ts
private readonly buffers: Map<string, BufferEntry> = new Map();
// BufferEntry = { items: SensorEvent[]; timer: NodeJS.Timeout | null }
```

**`addEvent(event)`:**
- Creates a `BufferEntry` for `deviceId` on first sight.
- Pushes event to `buffer.items`.
- Starts a `setTimeout` (if none running) for timer-based flush.
- If `buffer.items.length >= maxBufferSize`, calls `flush(deviceId)` synchronously (but `flush` is `async` — it returns a `Promise` that is **not awaited** here).

**`flush(deviceId)`:**
- Gets `buffer.items`, takes a reference (`toFlush = items`), optionally sleeps `debugDelayMs`, writes to Mongo, then clears via `items.length = 0`.

**THE BUG:** `toFlush = items` is an alias to the live array, not a snapshot. During any `await` in `flush` (including the debug sleep and the Mongo write itself), the event loop can resume and `addEvent` can push new events onto `items`. Those new events are then cleared by `items.length = 0` after the write completes — they were never written to Mongo. Additionally, two concurrent calls to `flush` (one from the timer, one from size-trigger) both operate on the same `items` reference, causing duplicate writes and/or lost events.

**The Fix (your Task 1):** Take an immutable snapshot before any `await`, and clear the buffer immediately:
```ts
const toFlush = [...buffer.items];   // snapshot
buffer.items = [];                    // clear BEFORE awaiting
```
This ensures: (a) events added after the snapshot go into a fresh array and are picked up by the next flush; (b) no concurrent flush can double-write the same events; (c) `FLUSH_DEBUG_DELAY_MS` continues to work as a test tool.

### `KafkaConsumerService` (`apps/worker/src/kafka-consumer.service.ts`)

Thin wrapper around KafkaJS. Key detail: `partitionsConsumedConcurrently: 3` means up to 3 partition handlers run simultaneously, which is what makes the concurrency bug reachable in production (and what the integration test simulates by rapid sequential `addEvent` calls under `FLUSH_DEBUG_DELAY_MS`).

Shutdown sequence: `stop()` → `bufferService.flushAll()` → `consumer.disconnect()`.

### `MongoWriterService` (`apps/worker/src/mongo-writer.service.ts`)

Implements `OnModuleInit` (connects, ensures index) and `OnModuleDestroy` (closes connection). Exposes a single public method:

```ts
writeEvents(deviceId: string, events: SensorEvent[]): Promise<void>
```

Inside:
1. `insertMany` all events as `DeviceHistoryDoc` (with `ingestedAt = new Date()`).
2. Builds a `sensorUpdates` map picking the max-`ts` value per sensor in the batch.
3. `$set`s those values onto `devices.latest` with `upsert: true`.

Note: The "latest wins" logic in step 2 is only correct within a single batch. If two concurrent flushes race, the final MongoDB state depends on write order — another reason to fix the buffer snapshot bug first.

### `HealthController` (`apps/api/src/health.controller.ts`)

```
GET /health → { status: 'ok' }
```

That is the entire API surface today. Tasks 2 and 3 add endpoints to this app.

---

## Shared Libraries

### `@enocean/common` (`libs/common/src/`)

Zero production framework dependency (no NestJS decorators). Exports three things:

- **`types.ts`** — `SensorEvent`, `DeviceHistoryDoc`, `DeviceLatestDoc`, `BufferEntry` interfaces.
- **`config.ts`** — `AppConfig` interface + `loadConfig()` (reads env vars, returns typed config object). Called at module construction time in both apps.
- **`logger.ts`** — `Logger` class. Constructor argument is the context name (shown in log lines). Writes to `console.log` always; additionally writes to `${LOG_DIR}/${context}.log` if `LOG_DIR` is set. Debug lines are suppressed unless `LOG_LEVEL=debug`.

Path alias in tsconfig: `@enocean/common` → `libs/common/src`.

### `@enocean/testing` (`libs/testing/src/`)

Only used in test files, never imported by production code. Exports:

- **`startDeps()` / `stopDeps()`** — `docker compose up/down` via `execSync`.
- **`TestKafkaProducer`** — connects a Kafka producer, `sendEvents(events[])`, static `generateEvents(deviceCount, eventsPerDevice)` for test data.
- **`getTestMongoClient(uri, dbName)`** — returns `{ client, db, history, latest }`.
- **`cleanCollections(db)`** — `deleteMany({})` on both collections.
- **`waitForHistoryCount(history, expectedCount, timeoutMs)`** — polling helper that returns as soon as the count is met (avoids arbitrary sleeps in tests).
- **`waitForLatestDevices(latest, deviceIds, timeoutMs)`** — same pattern for the latest collection.

Path alias: `@enocean/testing` → `libs/testing/src`.

---

## Test Suite

### Unit Tests (`yarn test`)

Config: `jest.config.ts`, matches `**/*.spec.ts`.

Existing tests:
- `libs/common/src/__tests__/config.spec.ts` — `loadConfig()` defaults and env-var overrides.
- `apps/api/src/__tests__/health.controller.spec.ts` — Controller unit test (no NestJS bootstrap).

### Integration Tests (`yarn test:integration`)

Config: `jest.integration.config.ts`, matches `**/*.integration.test.ts`. Always runs `--runInBand` (serial) and `--forceExit`. **Requires Docker services running.** Runs with `FLUSH_DEBUG_DELAY_MS=200`.

Existing test: `apps/worker/src/__tests__/worker.integration.test.ts`
- **`history must contain all events under concurrent ingestion`** — Generates 200 events (20 devices × 10), fires them all via `addEvent` rapidly, waits up to 30 s for 200 docs in MongoDB, asserts no duplicates and no loss. **This fails on the buggy code.**
- **`latest must match newest sensor values`** — Sends 20 events with increasing `ts` for one device, waits for all to flush, asserts `devices.latest` holds the highest-`ts` value. **This also fails on the buggy code.**

The test intentionally does **not** go through Kafka — it calls `bufferService.addEvent()` directly and uses real MongoDB. This isolates the buffer/writer pipeline from Kafka transport concerns.

---

## NestJS Module Wiring

### Worker

```
WorkerModule
  providers:
    APP_CONFIG (value)     ← loadConfig()
    BufferService          ← injects APP_CONFIG, MongoWriterService
    MongoWriterService     ← injects APP_CONFIG; OnModuleInit connects Mongo
    KafkaConsumerService   ← injects APP_CONFIG, BufferService; start/stop wired via WorkerModule lifecycle
  
  WorkerModule.onModuleInit  → kafkaConsumer.start()
  WorkerModule.onModuleDestroy → kafkaConsumer.stop()
```

The worker bootstraps as `NestFactory.createApplicationContext(WorkerModule)` — no HTTP server, just the DI container and lifecycle hooks.

### API

```
ApiModule
  controllers: [HealthController]
```

Bootstraps as `NestFactory.create(ApiModule)` — a full Express-backed HTTP server.

---

## Development Workflow

### First-Time Setup

```bash
nvm use                          # Node 20 (reads .nvmrc)
yarn install                     # Installs all workspace deps
yarn deps:up                     # docker compose up -d (Mongo + Kafka)
yarn deps:wait                   # polls until both services are ready
```

### Running

```bash
# Worker (Kafka consumer pipeline)
npx ts-node apps/worker/src/main.ts

# API server
npx ts-node apps/api/src/main.ts
```

### Testing

```bash
yarn test                        # Unit tests (no Docker required)
yarn test:integration            # Integration tests (Docker must be running)
yarn test:all                    # Both
```

### Lint / Format

```bash
yarn lint                        # ESLint --fix across apps/ and libs/
```

### Build

```bash
yarn build                       # tsc -b tsconfig.build.json (project references)
# Output: dist/
```

### Infrastructure

```bash
yarn deps:up                     # Start MongoDB + Kafka
yarn deps:down                   # Stop and remove volumes
yarn deps:wait                   # Wait for readiness (useful in CI)
```

---

## Code Style & Conventions

| Concern | Rule |
|---|---|
| Imports | Sorted by `eslint-plugin-simple-import-sort` (`simple-import-sort/imports` = error) |
| Unused imports | `unused-imports/no-unused-imports` = error |
| Quotes | Single (`singleQuote: true` in Prettier) |
| Trailing commas | All (`trailingComma: 'all'`) |
| Line width | 100 characters |
| Arrow functions | No braces when single expression (`arrow-body-style: as-needed`) |
| Template literals | Required over string concatenation (`prefer-template`) |
| `any` | Allowed (`no-explicit-any: off`) — but prefer typed alternatives |
| Explicit return types | Not required on functions/module boundaries |
| NestJS decorators | `emitDecoratorMetadata` + `experimentalDecorators` enabled |

ESLint is configured at the root (`.eslintrc.js`, `root: true`) and targets `{apps,libs}/**/*.ts`.

---

## Assessment Tasks (What You Need to Build)

### Task 1 — Fix the Concurrency Bug (HIGH)

**Failing tests:** both integration tests in `worker.integration.test.ts`.

**Root cause:** `BufferService.flush()` holds a live reference to `buffer.items` across an `await`. New events pushed during the async write are silently discarded when the reference is cleared after the write. Concurrent flush invocations (timer + size trigger racing) compound this.

**Constraints:** do not remove buffering architecture, do not change test expectations, keep `FLUSH_DEBUG_DELAY_MS` functional.

**Acceptance:** `yarn test:integration` passes, no events lost, no duplicates, `devices.latest` always reflects the true newest value.

### Task 2 — Device History Endpoint (MEDIUM)

Add to the API app:
```
GET /devices/:deviceId/history
  ?sensor=temperature        (optional filter)
  ?from=1700000000000        (optional ms timestamp)
  ?to=1700001000000          (optional ms timestamp)
  ?page=1                    (default 1)
  ?limit=50                  (default 50, max 200)
→ { data: DeviceHistoryDoc[], total: number, page: number, limit: number }
```

Sorted by `ts` descending. Use the existing MongoDB connection from `MongoWriterService` (or extract a shared connection — your call). Add input validation for `limit`, `page`, and timestamp range. Write at least one test.

### Task 3 — Sensor Aggregation Endpoint (MEDIUM)

Add to the API app:
```
GET /devices/:deviceId/sensors/:sensor/aggregate
  ?from=1700000000000        (required)
  ?to=1700001000000          (required)
  ?interval=5m               (required: 1m | 5m | 1h | 1d)
→ [{ ts: number, min: number, max: number, avg: number, count: number }, ...]
```

Use a MongoDB aggregation pipeline (`$match` → `$group` with `$dateToString` or `$mod` on `ts` for bucketing → `$project`). Handle edge cases: no data in range, non-numeric `value` fields. Write at least one integration test.

---

## Required Documentation (Assessment Requirement)

Two files must be kept up to date as you work:

**`AI_USAGE.md`** — List every AI tool used, how often, what for, how you verified the output, and any corrections you had to make.

**`AI_CODE_SUMMARY.md`** — For every AI-assisted change: date/time, files changed, what was generated, why, and how it was verified. See the existing template at the top of that file.

---

## Known Gotchas

- `addEvent` calls `flush` without `await`. This means a rejected flush promise is silently swallowed at the call site. The error is logged inside `flush`, but Kafka offset commits are not blocked by flush failures.
- `KafkaConsumerService` runs `partitionsConsumedConcurrently: 3`. Even if you fix the buffer snapshot bug, be aware that three partition handlers can call `addEvent` truly in parallel (separate microtask queues per partition handler). JavaScript's event loop is single-threaded, but `async` functions that `await` release the thread, so overlapping async flushes are still possible.
- `MongoWriterService` creates its MongoDB connection in `onModuleInit`. In integration tests, it is instantiated and `onModuleInit` is called manually (not via NestJS bootstrap) — see `beforeEach` in `worker.integration.test.ts`.
- `devices.latest` uses `_id = deviceId` (a string `_id`). The `updateOne` filter is `{ _id: deviceId }`. No additional unique index is needed.
- The `devices.latest` "newest wins" logic in `writeEvents` compares `ts` within a single flush batch only. It does **not** prevent an older flush batch (written later due to network jitter) from overwriting a newer value. Fix Task 1 first; Task 3's aggregation endpoint only reads, so this doesn't affect Tasks 2–3.
- The API has no MongoDB connection today — you will need to wire one up for Tasks 2 and 3. Consider extracting a shared `MongoConnectionService` or simply instantiating the driver directly in a new service.
- `FLUSH_DEBUG_DELAY_MS=200` is baked into the `test:integration` npm script. Do not rely on it being set when the worker runs normally.
