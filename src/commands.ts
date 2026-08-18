import { homedir } from 'node:os'
import { join } from 'node:path'
import { readFile, writeFile } from 'node:fs/promises'
import type { Context } from '@deepseek-ai/cordis'
import type { CommandResult } from '@deepseek-ai/dsh-commands'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { Config } from './index.js'
import { readClaudeGlobalSettings } from './sources/claude.js'
import { translateAll } from './translate.js'
import { applyManagedSection, assertParses, renderSection } from './managed-section.js'

function defaultPatchPath(): string {
  const home = process.env.DSH_HOME || join(homedir(), '.dsh')
  return join(home, 'profiles', 'web', 'cordis.patch.yml')
}

export function registerCommands(ctx: Context, config: Config): void {
  const patchPath = config.patchPath || defaultPatchPath()
  const claudePath = config.claudeConfigPath || join(homedir(), '.claude.json')

  ctx.commands.register({
    name: 'import-agents',
    description: 'Preview or import MCP servers and skills from other agent CLIs into this DSH profile.',
    input: { hint: 'preview | apply all | apply <name…> | skills' },
    handler: async (invocation) => {
      const [sub, ...rest] = invocation.rawInput.trim().split(/\s+/).filter(Boolean)
      let result: CommandResult
      switch (sub) {
        case undefined:
        case 'preview':
          result = await preview(claudePath, patchPath)
          break
        case 'apply':
          result = await apply(claudePath, patchPath, rest)
          break
        case 'skills':
          result = { kind: 'success', text: 'skills import ships in M2 (junction sync between ~/.claude/skills and ~/.dsh/skills).' }
          break
        default:
          result = { kind: 'error', text: `unknown subcommand "${sub}" — try /import-agents preview` }
      }
      // Inject the result into the conversation so the user sees it as a visible message
      invocation.agent.followup(createUserMessage({
        content: [{ type: 'text', text: result.text ?? '' }],
        source: { kind: 'plugin', plugin: 'dsh-import-agents' },
      }))
      return { kind: result.kind, text: result.kind === 'success' ? 'Done.' : 'Error.' }
    },
  })
}

async function preview(claudePath: string, patchPath: string): Promise<CommandResult> {
  const settings = await readClaudeGlobalSettings(claudePath)
  if (!settings?.mcpServers || Object.keys(settings.mcpServers).length === 0) {
    return { kind: 'success', text: `No MCP servers found in ${claudePath}` }
  }
  const { rows, failures, notes } = translateAll(settings.mcpServers)
  const lines: string[] = [`Found ${Object.keys(settings.mcpServers).length} MCP server(s) in ${claudePath}`, '']
  for (const row of rows) {
    const cfg = row.config as Record<string, string | undefined>
    const target = cfg.url ?? cfg.command ?? ''
    lines.push(`[OK] ${cfg.serverName} → ${cfg.transport} ${target}`)
  }
  for (const failure of failures) lines.push(`[SKIP] ${failure.key}: ${failure.reason}`)
  for (const note of notes) lines.push(`  [WARN] ${note.key}: ${note.text}`)
  lines.push('', 'Apply with: /import-agents apply all — or name individual servers.')
  lines.push(`Rows are written to ${patchPath} inside a managed section; DSH hot-reloads it.`)
  return { kind: 'success', text: lines.join('\n') }
}

async function apply(claudePath: string, patchPath: string, selection: string[]): Promise<CommandResult> {
  const settings = await readClaudeGlobalSettings(claudePath)
  if (!settings?.mcpServers || Object.keys(settings.mcpServers).length === 0) {
    return { kind: 'error', text: `No MCP servers found in ${claudePath}` }
  }
  const { rows, failures } = translateAll(settings.mcpServers)
  if (selection.length === 0) {
    return { kind: 'error', text: 'Specify "all" or one or more server names — use /import-agents preview first to see what is available.' }
  }
  const selectAll = selection[0] === 'all'
  const wanted = new Set(selection.filter((item) => item !== 'all'))
  const chosen = selectAll ? rows : rows.filter((row) => wanted.has(row.config.serverName as string))
  if (chosen.length === 0) {
    return { kind: 'error', text: 'No servers matched the selection — run /import-agents preview first.' }
  }
  let content = ''
  try {
    content = await readFile(patchPath, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  const next = applyManagedSection(content, renderSection(chosen))
  assertParses(next)
  await writeFile(patchPath, next, 'utf8')
  const names = chosen.map((row) => row.config.serverName as string).join(', ')
  const skipped = failures.length > 0 ? `\nSkipped (unsupported): ${failures.map((f) => f.key).join(', ')}` : ''
  return { kind: 'success', text: `Wrote ${chosen.length} row(s) — ${names} — into ${patchPath}. HMR hot-reloads the profile without a restart.${skipped}` }
}
