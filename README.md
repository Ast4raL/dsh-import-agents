# dsh-import-agents

Import MCP servers and skills configured in other agent CLIs (starting with Claude Code) into a DeepSeek Harness (DSH) profile.

## What it does (v0.1)

- `/import-agents preview` — scans `~/.claude.json` (global) and `<project>/.mcp.json` (project-level, if present), merges them (project overrides global), and lists every MCP server with source annotation.
- `/import-agents apply all|<name…>` — writes the selected rows into the profile's `cordis.patch.yml` inside a managed section. Everything outside that section is never touched. DSH hot-reloads the patch.
- `/import-agents skills` — previews the diff between `~/.claude/skills` and `~/.dsh/skills`. Supports `--scope global|project` and `--method junction|copy` for flexible import.
- `/import-agents skills apply` — creates junctions (or copies) for missing skills, with `--skip` and `--only` for fine-grained control.

## What it deliberately does not do

- Does not import SSE MCP servers (dsh-mcp-client speaks stdio and streamable-http only).
- Does not copy credential values into config files — secret-looking env values and headers become `process.env.*` references.
- Does not scan your whole disk — it reads the documented per-agent config paths only.
- Project-level `.mcp.json` servers are written to the global profile patch (DSH has project-level skill directories via `<project>/.dsh/skills`, but cordis patch files are profile-level only).

## Install

```sh
dsh plugin --profile web add dsh-import-agents
```

No manual patch editing needed — the bundle manifest auto-registers the plugin.

## Development

Node >= 22, pnpm. `pnpm install && pnpm build` compiles `src/` to `lib/` with `tsc`. The first install needs network access.

## Notes

- `@deepseek-ai/*` packages are peerDependencies with explicit prerelease ranges so `0.1.0-rc.*` harness builds resolve (node-semver prerelease rule).
- Security: this plugin never phones home; the only file it writes is the managed section of your profile patch.
