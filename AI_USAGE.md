# AI_USAGE.md

## AI Tool Usage Disclosure

AI tools are allowed in this assessment.

We care about engineering judgment, verification, and ownership of the result — not whether you used AI.

If you used any AI assistant (ChatGPT, Copilot, Claude, etc.), document it here.

If you did not use AI tools, state that explicitly.

---

## Tools Used

- **Claude Code** (claude-sonnet-4-6), medium/heavy usage

---

## What AI Was Used For

### Task 1 — Concurrency bug fix
- Identified the root cause in `BufferService.flush()`: live array reference held across `await` causing event loss and double-writes under concurrent flushes
- Generated the buffer snapshot fix (`[...buffer.items]` + clear before `await`)
- Suggested the MongoDB aggregation pipeline update (`$cond` on `ts`) for `devices.latest` to make concurrent batch writes idempotent

### Task 2 — Device history endpoint
- I defined the approach and wrote the initial structure for all new files (controller, service, mongo service) — Claude Code completed the implementation following those templates
- Generated offset-based pagination logic and MongoDB `find` + `countDocuments` query
- Generated unit tests for the controller (happy path + all validation branches)

### Task 3 — Sensor aggregation endpoint
- I defined the approach and wrote the initial structure — Claude Code completed the implementation following my template
- Generated the MongoDB `$group` aggregation pipeline with `floor(ts/intervalMs)*intervalMs` bucketing
- Generated integration tests covering correct bucketing, empty range, non-numeric value exclusion, and boundary filtering

### Zod validation
- I designed the approach and wrote the initial template for all new type files, wired the schema parse into the controller, and left `TODO` comments marking what needed to be completed
- Claude Code followed those templates to fill in the full schemas (coercion, defaults, `.refine()`) and applied the same pattern across all endpoints
- Claude Code extracted the shared `parseOrThrow` helper

### Tooling and documentation
- Generated `intro.md` codebase onboarding document
- Generated `scripts/seed-data.ts` for local test data
- Generated Postman collection with collection-level pre-request script for dynamic timestamps

---

## Verification Process

- Ran `yarn test` after every change — all unit tests pass
- Ran `yarn test:integration` to verify Task 1 fix — both concurrency tests pass
- Manually tested all API endpoints via Postman (history pagination, sensor filter, timestamp range, all aggregation intervals)
- Reviewed concurrency fix logic manually — confirmed snapshot-before-await is the correct pattern
- Reviewed MongoDB `$cond` update logic manually — confirmed older batches cannot overwrite newer sensor values
- Re-seeded data and re-ran Postman requests to confirm end-to-end flow (worker → Kafka → MongoDB → API)

---

## Corrections Made to AI Output
- **Schema export naming**: Claude Code initially exported `addHistorySchema` / `AddHistoryType`; renamed to `getHistorySchema` / `GetHistoryType` to match the GET context and project conventions
