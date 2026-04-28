# AI Code Summary

<!-- 
This file tracks all AI-generated or AI-assisted code in this project.
Fill in entries as you use AI tools during development.

Format per entry:
## [Date] - [Feature/Fix Description]
- **Tool used:** (e.g., GitHub Copilot, ChatGPT-4, Claude)
- **What was generated:** (brief description)
- **Modifications made:** (what you changed from the AI output)
- **Files affected:** (list of files)
-->

28.04.2026 - Initial project exploration
- **Tool used:** Claude Code
- **What was generated:** `intro.md` — full codebase onboarding document covering architecture, data flow, MongoDB schema, service deep-dives, known bug analysis, and assessment task breakdown
- **Modifications made:** None
- **Files affected:**
  - `intro.md` (created)

28.04.2026 - Task 1: Concurrency bug fix
- **Tool used:** Claude Code
- **What was generated:** Buffer snapshot fix in `BufferService.flush()` — replaced live array reference with `[...buffer.items]` snapshot cleared before any `await`; MongoDB aggregation pipeline update (`$cond` on `ts`) in `MongoWriterService` to make concurrent batch writes idempotent for `devices.latest`
- **Modifications made:** None
- **Files affected:**
  - `apps/worker/src/buffer.service.ts`
  - `apps/worker/src/mongo-writer.service.ts`

28.04.2026 - Task 2: Device history endpoint
- **Tool used:** Claude Code
- **What was generated:** I defined the approach and wrote the initial structure for all new files; Claude Code completed the implementation following those templates — offset-based pagination, MongoDB `find` + `countDocuments`, unit tests for happy path and all validation branches
- **Modifications made:** None
- **Files affected:**
  - `apps/api/src/mongo.service.ts` (created)
  - `apps/api/src/devices.service.ts` (created)
  - `apps/api/src/devices.controller.ts` (created)
  - `apps/api/src/api.module.ts`
  - `apps/api/src/__tests__/devices.controller.spec.ts` (created)

28.04.2026 - Task 3: Sensor aggregation endpoint
- **Tool used:** Claude Code
- **What was generated:** I defined the approach and wrote the initial structure; Claude Code completed the implementation — MongoDB `$group` aggregation pipeline with `floor(ts/intervalMs)*intervalMs` bucketing, `{ $type: 'number' }` filter for non-numeric exclusion, integration tests covering correct bucketing, empty range, non-numeric exclusion, and boundary filtering
- **Modifications made:** None
- **Files affected:**
  - `apps/api/src/devices.service.ts`
  - `apps/api/src/devices.controller.ts`
  - `apps/api/src/__tests__/devices.service.integration.test.ts` (created)

28.04.2026 - Seed script
- **Tool used:** Claude Code
- **What was generated:** `scripts/seed-data.ts` — CLI script that generates realistic sensor events via random walk and publishes them to Kafka in batches; supports `--devices`, `--hours`, `--interval`, `--topic` flags
- **Modifications made:** None
- **Files affected:**
  - `scripts/seed-data.ts` (created)

28.04.2026 - Postman collection with dynamic timestamps
- **Tool used:** Claude Code
- **What was generated:** Full Postman collection covering all endpoints (health, history, aggregation, validation errors); collection-level pre-request script that sets `fromTs`/`toTs` to the last 2 hours on every request so timestamps always match seeded data
- **Modifications made:** None
- **Files affected:**
  - `enocean.postman_collection.json` (created)

28.04.2026 - Zod validation for API query params
- **Tool used:** Claude Code
- **What was generated:** I designed the approach and wrote the initial template for all new type files, wired the schema parse into the controller, and left `TODO` comments marking what needed to be completed; Claude Code followed those templates to fill in the full Zod schemas (coercion, defaults, `.refine()`) and applied the same pattern across all endpoints; extracted shared `parseOrThrow` helper
- **Modifications made:** Renamed exports (`addHistorySchema` → `getHistorySchema`, `AddHistoryType` → `GetHistoryType`) to match project naming conventions
- **Files affected:**
  - `apps/api/src/types/get-history.type.ts` (created)
  - `apps/api/src/types/get-aggregate.type.ts` (created)
  - `apps/api/src/devices.controller.ts`
  - `apps/api/src/__tests__/devices.controller.spec.ts`
