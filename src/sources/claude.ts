import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, parse, resolve } from 'node:path'

/** One entry under `mcpServers` in Claude Code global settings (~/.claude.json). */
export interface ClaudeMcpServer {
  type?: 'stdio' | 'sse' | 'http'
  command?: string
  args?: string[]
  cwd?: string
  env?: Record<string, string>
  url?: string
  headers?: Record<string, string>
}

export interface ClaudeGlobalSettings {
  mcpServers?: Record<string, ClaudeMcpServer>
}

/** Default location of Claude Code global settings. */
export function defaultClaudeSettingsPath(): string {
  return join(homedir(), '.claude.json')
}

/**
 * Read and parse Claude Code global settings.
 * Returns undefined when the file does not exist; throws on malformed JSON.
 */
export async function readClaudeGlobalSettings(path: string = defaultClaudeSettingsPath()): Promise<ClaudeGlobalSettings | undefined> {
  let raw: string
  try {
    raw = await readFile(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1)
  return JSON.parse(raw) as ClaudeGlobalSettings
}

/**
 * Walk up from `cwd` looking for a `.mcp.json` file.
 * Returns the absolute path, or undefined when none is found.
 */
export function findProjectMcpJson(cwd: string = process.cwd()): string | undefined {
  let dir = resolve(cwd)
  const root = parse(dir).root
  while (true) {
    const candidate = join(dir, '.mcp.json')
    if (existsSync(candidate)) return candidate
    if (dir === root) return undefined
    dir = dirname(dir)
  }
}

export interface ProjectMcpSettings {
  mcpServers?: Record<string, ClaudeMcpServer>
}

/**
 * Read and parse a project-level `.mcp.json` file.
 * Returns undefined when no `.mcp.json` is found or it has no mcpServers.
 */
export async function readProjectMcpSettings(cwd: string = process.cwd()): Promise<ProjectMcpSettings | undefined> {
  const path = findProjectMcpJson(cwd)
  if (!path) return undefined
  let raw: string
  try {
    raw = await readFile(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1)
  return JSON.parse(raw) as ProjectMcpSettings
}