# dsh-import-agents — repo notes

- TypeScript, NodeNext ESM, `tsc` → `lib/`. Never edit `lib/` by hand.
- `src/managed-section.ts` owns the only write this plugin performs (managed section inside the profile `cordis.patch.yml`). Keep its marker constants in sync with README.
- Credentials policy: generated rows must never inline secret values; use `process.env.*` references (see `src/translate.ts`).
- Milestones: M1 Claude MCP import (this scaffold) · M2 skills junctions · M3 Codex adapter + project `.mcp.json`.
- Engineering record lives in `docs/` (research facts, ADRs, awesome-list constraints, skills mapping, milestones, environment log) — update the relevant doc when a decision changes.
