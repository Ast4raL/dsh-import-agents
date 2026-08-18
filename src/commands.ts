import { homedir } from 'node:os'
import { join } from 'node:path'
import { readFile, writeFile } from 'node:fs/promises'
import type { Context } from '@deepseek-ai/cordis'
import type { CommandResult } from '@deepseek-ai/dsh-commands'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { Config } from './index.js'
import { findProjectMcpJson, readClaudeGlobalSettings, readProjectMcpSettings } from './sources/claude.js'
import type { ClaudeMcpServer } from './sources/claude.js'
import { readCodexMcpServers } from './sources/codex.js'
import { translateAll } from './translate.js'
import { applyManagedSection, assertParses, renderSection } from './managed-section.js'
import { countJunctions, createJunction, copySkill, defaultClaudeSkillsPath, defaultDshSkillsPath, diffSkills, importSkill, listSkills, skillsTargetPath } from './skills.js'
import type { SkillMethod, SkillScope } from './skills.js'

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
    input: { hint: 'preview | apply all | apply <name…> | skills [--scope project] [--method copy] [--skip <name>…]' },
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

type McpSource = 'global' | 'project' | 'codex'

/** Merge global, project, and Codex MCP servers. Later sources override earlier ones for same name. */
function mergeMcpServers(
  global: Record<string, ClaudeMcpServer> | undefined,
  project: Record<string, ClaudeMcpServer> | undefined,
  codex: Record<string, ClaudeMcpServer> | undefined,
): { servers: Record<string, ClaudeMcpServer>; sources: Map<string, McpSource> } {
  const servers: Record<string, ClaudeMcpServer> = {}
  const sources = new Map<string, McpSource>()
  if (global) for (const [key, val] of Object.entries(global)) { servers[key] = val; sources.set(key, 'global') }
  if (project) for (const [key, val] of Object.entries(project)) { servers[key] = val; sources.set(key, 'project') }
  if (codex) for (const [key, val] of Object.entries(codex)) { servers[key] = val; sources.set(key, 'codex') }
  return { servers, sources }
}

async function preview(claudePath: string, patchPath: string): Promise<CommandResult> {
  const global = await readClaudeGlobalSettings(claudePath)
  const project = await readProjectMcpSettings()
  const codex = await readCodexMcpServers()
  const { servers, sources } = mergeMcpServers(global?.mcpServers, project?.mcpServers, codex)
  const total = Object.keys(servers).length
  if (total === 0) {
    return { kind: 'success', text: `No MCP servers found in ${claudePath} or project .mcp.json` }
  }
  const { rows, failures, notes } = translateAll(servers)
  const lines: string[] = [`Found ${total} MCP server(s) (${claudePath}${project ? ' + ' + findProjectMcpJson() : ''})`, '']
  for (const row of rows) {
    const cfg = row.config as Record<string, string | undefined>
    const src = sources.get(cfg.serverName ?? '') ?? 'global'
    const target = cfg.url ?? cfg.command ?? ''
    lines.push(`[${src === 'project' ? 'PROJ' : 'OK'}] ${cfg.serverName} → ${cfg.transport} ${target}  [${src}]`)
  }
  for (const failure of failures) lines.push(`[SKIP] ${failure.key}: ${failure.reason}`)
  for (const note of notes) lines.push(`  [WARN] ${note.key}: ${note.text}`)
  lines.push('', 'Apply with: /import-agents apply all — or name individual servers.')
  lines.push(`Rows are written to ${patchPath} inside a managed section; DSH hot-reloads it.`)
  return { kind: 'success', text: lines.join('\n') }
}

async function apply(claudePath: string, patchPath: string, selection: string[]): Promise<CommandResult> {
  const global = await readClaudeGlobalSettings(claudePath)
  const project = await readProjectMcpSettings()
  const codex = await readCodexMcpServers()
  const { servers } = mergeMcpServers(global?.mcpServers, project?.mcpServers, codex)
  if (Object.keys(servers).length === 0) {
    return { kind: 'error', text: `No MCP servers found in ${claudePath} or project .mcp.json` }
  }
  const { rows, failures } = translateAll(servers)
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

// ── skills subcommand ────────────────────────────────────────────────

interface SkillsFlags {
  scope: SkillScope
  method: SkillMethod
  skip: string[]
  only: string[]
}

function parseSkillsFlags(rest: string[]): SkillsFlags {
  const flags: SkillsFlags = { scope: 'global', method: 'junction', skip: [], only: [] }
  let i = 0
  while (i < rest.length) {
    const cur = rest[i]
    if (cur === '--scope' && rest[i + 1] === 'project') { flags.scope = 'project'; i += 2 }
    else if (cur === '--method' && rest[i + 1] === 'copy') { flags.method = 'copy'; i += 2 }
    else if (cur === '--skip') { i++; while (i < rest.length && !rest[i].startsWith('--')) flags.skip.push(rest[i++]) }
    else if (cur === '--only') { i++; while (i < rest.length && !rest[i].startsWith('--')) flags.only.push(rest[i++]) }
    else { i++ }
  }
  return flags
}

function methodLabel(m: SkillMethod): string {
  return m === 'junction' ? 'junction (link)' : 'copy (independent)'
}

async function skillsSubcommand(source: string, target: string, rest: string[]): Promise<CommandResult> {
  const sub = rest[0]
  if (sub === 'apply') return skillsApply(source, rest.slice(1))
  return skillsPreview(source, target, rest) // default (empty or 'preview')
}

async function skillsPreview(source: string, target: string, rest: string[]): Promise<CommandResult> {
  const flags = parseSkillsFlags(rest)
  const actualTarget = skillsTargetPath(flags.scope)
  const sourceSkills = await listSkills(source)
  const targetSkills = await listSkills(actualTarget)
  const diff = diffSkills(sourceSkills, targetSkills)
  const junctionCount = await countJunctions(actualTarget, targetSkills)
  const copyCount = targetSkills.length - junctionCount

  const lines: string[] = [
    `Source: ${source} (${sourceSkills.length} skill(s))`,
    `Target: ${actualTarget} (${targetSkills.length} skill(s) — ${junctionCount} junctions, ${copyCount} copies)`,
    `Scope: ${flags.scope}  |  Method: ${methodLabel(flags.method)}`,
    '',
  ]
  if (diff.missing.length === 0 && diff.extra.length === 0) {
    lines.push('Skills are in sync — nothing to do.')
  } else {
    for (const name of diff.missing) lines.push(`[MISS] ${name}`)
    for (const name of diff.extra) lines.push(`[EXTRA] ${name}  (only in target, not in source)`)
    lines.push('', `Apply with: /import-agents skills apply --scope ${flags.scope} --method ${flags.method}${diff.missing.length > 0 ? ` --only ${diff.missing.join(' ')}` : ''}`)
    lines.push('', 'Reply with your choices:')
    lines.push('  scope:  global | project')
    lines.push('  method: junction | copy')
    lines.push('  skip:   <name> <name> ...')
    lines.push('Example: "global, junction, skip context7-mcp"')
  }
  return { kind: 'success', text: lines.join('\n') }
}

async function skillsApply(source: string, rest: string[]): Promise<CommandResult> {
  const flags = parseSkillsFlags(rest)
  const actualTarget = skillsTargetPath(flags.scope)
  const sourceSkills = await listSkills(source)
  const targetSkills = await listSkills(actualTarget)
  const diff = diffSkills(sourceSkills, targetSkills)

  // Determine which missing skills to import
  let candidates = diff.missing
  if (flags.only.length > 0) {
    candidates = candidates.filter((n) => flags.only.includes(n))
  }
  candidates = candidates.filter((n) => !flags.skip.includes(n))

  if (candidates.length === 0) {
    return { kind: 'success', text: 'No skills to import — all candidates were excluded by --skip or --only.' }
  }

  const created: string[] = []
  const failed: Array<{ name: string; reason: string }> = []
  for (const name of candidates) {
    try {
      await importSkill(name, source, actualTarget, flags.method)
      created.push(name)
    } catch (error) {
      failed.push({ name, reason: (error as Error).message })
    }
  }

  const lines: string[] = [`Created ${created.length} skill(s) via ${methodLabel(flags.method)} into ${actualTarget}: ${created.join(', ')}`]
  if (failed.length > 0) {
    lines.push(`Failed: ${failed.map((f) => `${f.name} (${f.reason})`).join(', ')}`)
  }
  if (diff.extra.length > 0) {
    lines.push(`Skipped (extra in target, not in source): ${diff.extra.join(', ')}`)
  }
  return { kind: 'success', text: lines.join('\n') }
}
