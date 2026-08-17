# dsh-import-agents

Import MCP servers and skills configured in other agent CLIs (starting with Claude Code) into a DeepSeek Harness (DSH) profile.

## What it does (v0.1)

- `/import-agents preview` — scans `~/.claude.json` and lists every MCP server as a ready-to-apply `dsh-mcp-client` row, with warnings for unsupported transports (sse) and name collisions.
- `/import-agents apply all|<name…>` — writes the selected rows into the profile's `cordis.patch.yml` inside a managed section (`# ── managed by dsh-import-agents ──`). Everything outside that section is never touched. DSH hot-reloads the patch; each imported server connects through `@deepseek-ai/dsh-mcp-client`.

## What it deliberately does not do

- Does not import SSE MCP servers (dsh-mcp-client speaks stdio and streamable-http only).
- Does not copy credential values into config files — secret-looking env values and headers become `process.env.*` references; set those variables yourself.
- Does not scan your whole disk — it reads the documented per-agent config paths only.
- Skills import is planned (M2): junctions between `~/.claude/skills` and `~/.dsh/skills`.

## Install

```sh
dsh plugin --profile web add <this repo or tarball>
```

then add one row to `~/.dsh/profiles/web/cordis.patch.yml`:

```yaml
- insert:
    - id: import-agents
      name: dsh-import-agents
```

## Development

Node >= 22, pnpm. `pnpm install && pnpm build` compiles `src/` to `lib/` with `tsc`. The first install needs network access.

## Notes

- `@deepseek-ai/*` packages are peerDependencies with explicit prerelease ranges so `0.1.0-rc.*` harness builds resolve (node-semver prerelease rule).
- Security: this plugin never phones home; the only file it writes is the managed section of your profile patch.
