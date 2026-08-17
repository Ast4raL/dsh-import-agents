import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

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
