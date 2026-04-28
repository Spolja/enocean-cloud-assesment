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
- **What was generated:** intro.md
- **Modifications made:** None
- **Files affected:** intro.md

28.04.2026 - Zod validation for API query params
- **Tool used:** Claude Code
- **What was generated:** Zod schemas for `GET /devices/:deviceId/history` and `GET /devices/:deviceId/sensors/:sensor/aggregate` query parameters; a shared `parseOrThrow` helper in the controller that converts `ZodError` to `BadRequestException`
- **Modifications made:** Renamed exports (`addHistorySchema` → `getHistorySchema`, `AddHistoryType` → `GetHistoryType`) to match project naming conventions
- **Files affected:**
  - `apps/api/src/types/get-history.type.ts` (created)
  - `apps/api/src/types/get-aggregate.type.ts` (created)
  - `apps/api/src/devices.controller.ts`
  - `apps/api/src/__tests__/devices.controller.spec.ts`