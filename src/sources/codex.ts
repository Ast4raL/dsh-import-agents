import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { ClaudeMcpServer } from './claude.js'

/** Default location of Codex global config. */
export function defaultCodexConfigPath(): string {
  return join(homedir(), '.codex', 'config.toml')
}

/**
 * Minimal TOML parser for `[mcp_servers.<name>]` sections only.
 * Returns a flat map of server name → server config.
 * Returns undefined when the file does not exist.
 */
export async function readCodexMcpServers(path: string = defaultCodexConfigPath()): Promise<Record<string, ClaudeMcpServer> | undefined> {
  let raw: string
  try {
    raw = await readFile(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1)

  const servers: Record<string, ClaudeMcpServer> = {}
  const lines = raw.split(/\r?\n/)
  let currentServer: string | null = null
  let currentConfig: Record<string, unknown> = {}

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (line === '' || line.startsWith('#')) continue

    // Section header: [mcp_servers.<name>]
    const sectionMatch = line.match(/^\[mcp_servers\.([^\]]+)\]$/)
    if (sectionMatch) {
      if (currentServer) {
        servers[currentServer] = coerceMcpServer(currentConfig)
      }
      currentServer = sectionMatch[1]
      currentConfig = {}
      continue
    }

    // Another section — stop collecting
    if (line.startsWith('[')) {
      if (currentServer) {
        servers[currentServer] = coerceMcpServer(currentConfig)
      }
      currentServer = null
      currentConfig = {}
      continue
    }

    // Key-value pair within the current section
    if (currentServer) {
      const kvMatch = line.match(/^(\w+)\s*=\s*(.+)$/)
      if (kvMatch) {
        currentConfig[kvMatch[1]] = parseTomlValue(kvMatch[2])
      }
    }
  }

  if (currentServer) {
    servers[currentServer] = coerceMcpServer(currentConfig)
  }

  return Object.keys(servers).length > 0 ? servers : undefined
}

function parseTomlValue(raw: string): unknown {
  raw = raw.trim()
  // String: "..." or '...'
  if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
    return raw.slice(1, -1)
  }
  // Boolean
  if (raw === 'true') return true
  if (raw === 'false') return false
  // Array: ["a", "b"]
  if (raw.startsWith('[') && raw.endsWith(']')) {
    const inner = raw.slice(1, -1).trim()
    if (inner === '') return []
    return inner.split(',').map((s) => {
      const t = s.trim()
      if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) return t.slice(1, -1)
      return t
    })
  }
  // Inline table: { key = "value" }
  if (raw.startsWith('{') && raw.endsWith('}')) {
    const inner = raw.slice(1, -1).trim()
    if (inner === '') return {}
    const obj: Record<string, string> = {}
    for (const pair of inner.split(',')) {
      const eq = pair.indexOf('=')
      if (eq === -1) continue
      const k = pair.slice(0, eq).trim()
      const v = pair.slice(eq + 1).trim()
      obj[k] = String(parseTomlValue(v))
    }
    return obj
  }
  // Number
  if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw)
  // Fallback: bare string
  return raw
}

/** Coerce a raw config object to a ClaudeMcpServer shape. */
function coerceMcpServer(raw: Record<string, unknown>): ClaudeMcpServer {
  const server: ClaudeMcpServer = {}
  if (typeof raw.type === 'string') server.type = raw.type as ClaudeMcpServer['type']
  if (typeof raw.command === 'string') server.command = raw.command
  if (Array.isArray(raw.args)) server.args = raw.args.map(String)
  if (typeof raw.cwd === 'string') server.cwd = raw.cwd
  if (typeof raw.url === 'string') server.url = raw.url
  if (raw.env && typeof raw.env === 'object') server.env = raw.env as Record<string, string>
  if (raw.headers && typeof raw.headers === 'object') server.headers = raw.headers as Record<string, string>
  return server
}