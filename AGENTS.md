# dsh-import-agents — repo notes

- TypeScript, NodeNext ESM, `tsc` → `lib/`. Never edit `lib/` by hand.
- **Spec mode（`spec/` 四件套是开发主线）**：
  - `spec/spec.md` — 做什么（需求/边界/验收）。行为变更先改它。
  - `spec/plan.md` — 怎么做（架构/接口/技术决策）。实现分歧先改它。
  - `spec/task.md` — 按什么顺序（有序任务）。一次只做一个任务，做完勾选。
  - `spec/checklist.md` — 检验做没做对（行为/集成/端到端）。验收按它勾。
- `src/managed-section.ts` owns the only write this plugin performs (managed section inside the profile `cordis.patch.yml`). Keep its marker constants in sync with README.
- Credentials policy: generated rows must never inline secret values; use `process.env.*` references (see `src/translate.ts`).
- Milestones: M1 Claude MCP import (this scaffold) · M2 skills junctions · M3 Codex adapter + project `.mcp.json`.
- Engineering record lives in `docs/` (research facts, ADRs, awesome-list constraints, skills mapping, milestones, environment log) — update the relevant doc when a decision changes.
