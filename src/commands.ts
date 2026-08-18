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
import { createJunction, defaultClaudeSkillsPath, defaultDshSkillsPath, diffSkills, listSkills } from './skills.js'

function defaultPatchPath(): string {
  const home = process.env.DSH_HOME || join(homedir(), '.dsh')
  return join(home, 'profiles', 'web', 'cordis.patch.yml')
}

export function registerCommands(ctx: Context, config: Config): void {
  const patchPath = config.patchPath || defaultPatchPath()
  const claudePath = config.claudeConfigPath || join(homedir(), '.claude.json')
  const claudeSkills = defaultClaudeSkillsPath()
  const dshSkills = defaultDshSkillsPath()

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
          result = await skillsSubcommand(claudeSkills, dshSkills, rest)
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

async function skillsSubcommand(source: string, target: string, rest: string[]): Promise<CommandResult> {
  const sub = rest[0]
  if (sub === 'apply') return skillsApply(source, target)
  return skillsPreview(source, target) // default (empty or 'preview')
}

async function skillsPreview(source: string, target: string): Promise<CommandResult> {
  const sourceSkills = await listSkills(source)
  const targetSkills = await listSkills(target)
  const diff = diffSkills(sourceSkills, targetSkills)
  const lines: string[] = [`Source: ${source} (${sourceSkills.length} skill(s))`, `Target: ${target} (${targetSkills.length} skill(s))`, '']
  if (diff.missing.length === 0 && diff.extra.length === 0) {
    lines.push('Skills are in sync — nothing to do.')
  } else {
    for (const name of diff.missing) lines.push(`[MISS] ${name}  (will create junction)`)
    for (const name of diff.extra) lines.push(`[EXTRA] ${name}  (only in target, not in source)`)
    lines.push('', `Apply with: /import-agents skills apply — creates ${diff.missing.length} junction(s).`)
  }
  return { kind: 'success', text: lines.join('\n') }
}

async function skillsApply(source: string, target: string): Promise<CommandResult> {
  const sourceSkills = await listSkills(source)
  const targetSkills = await listSkills(target)
  const diff = diffSkills(sourceSkills, targetSkills)
  if (diff.missing.length === 0) {
    return { kind: 'success', text: 'Skills are already in sync — nothing to do.' }
  }
  const created: string[] = []
  const failed: Array<{ name: string; reason: string }> = []
  for (const name of diff.missing) {
    try {
      await createJunction(join(source, name), join(target, name))
      created.push(name)
    } catch (error) {
      failed.push({ name, reason: (error as Error).message })
    }
  }
  const lines: string[] = [`Created ${created.length} junction(s): ${created.join(', ')}`]
  if (failed.length > 0) {
    lines.push(`Failed: ${failed.map((f) => `${f.name} (${f.reason})`).join(', ')}`)
  }
  if (diff.extra.length > 0) {
    lines.push(`Skipped (extra in target, not in source): ${diff.extra.join(', ')}`)
  }
  return { kind: 'success', text: lines.join('\n') }
}
