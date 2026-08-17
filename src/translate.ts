import type { ClaudeMcpServer } from './sources/claude.js'

export const MCP_CLIENT_PACKAGE = '@deepseek-ai/dsh-mcp-client'

/** One row inside a generated `- insert:` patch block. */
export interface McpRow {
  id: string
  name: string
  config: Record<string, unknown>
}

export type TranslateOutcome =
  | { ok: true; row: McpRow; notes: string[] }
  | { ok: false; reason: string }

/** DSH serverName rule: [A-Za-z0-9_-]{1,32}. */
export function sanitizeServerName(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 32) || 'imported'
}

const SECRET_HINT = /(token|secret|key|auth|password)/i

function envForStdio(env: Record<string, string> | undefined, notes: string[]): Record<string, unknown> | undefined {
  if (!env) return undefined
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(env)) {
    if (SECRET_HINT.test(key) || SECRET_HINT.test(value)) {
      out[key] = { __jsExpr: `process.env.${key}` }
      notes.push(`env ${key}: value not copied — generated row references process.env.${key}`)
    } else {
      out[key] = value
    }
  }
  return out
}

function headersForHttp(headers: Record<string, string> | undefined, notes: string[]): Record<string, unknown> | undefined {
  if (!headers) return undefined
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(headers)) {
    if (SECRET_HINT.test(key) || SECRET_HINT.test(value)) {
      const ref = key.replace(/[^A-Za-z0-9_]/g, '_')
      out[key] = { __jsExpr: `process.env.${ref}` }
      notes.push(`header ${key}: value not copied — generated row references process.env.${ref}`)
    } else {
      out[key] = value
    }
  }
  return out
}

/**
 * Translate one Claude Code MCP server into a dsh-mcp-client patch row.
 * Fails for transports dsh-mcp-client cannot speak, missing command/url,
 * and serverName collisions.
 */
export function translateServer(key: string, server: ClaudeMcpServer, takenNames: ReadonlySet<string>): TranslateOutcome {
  const notes: string[] = []
  const type = server.type ?? (server.command !== undefined ? 'stdio' : server.url !== undefined ? 'http' : undefined)
  if (type === undefined) return { ok: false, reason: 'no type, command, or url — cannot infer transport' }

  let serverName = sanitizeServerName(key)
  if (takenNames.has(serverName)) {
    serverName = sanitizeServerName(`${key}-claude`)
    if (takenNames.has(serverName)) {
      return { ok: false, reason: `serverName collision: ${key} is already imported (names must be unique)` }
    }
    notes.push(`serverName adjusted to ${serverName} to avoid a collision`)
  }

  const config: Record<string, unknown> = { serverName, failOnStartupError: false }

  if (type === 'stdio') {
    if (!server.command) return { ok: false, reason: 'stdio server has no command' }
    config.transport = 'stdio'
    config.command = server.command
    if (server.args && server.args.length > 0) config.args = server.args
    if (server.cwd) config.cwd = server.cwd
    const env = envForStdio(server.env, notes)
    if (env) config.env = env
  } else if (type === 'http') {
    if (!server.url) return { ok: false, reason: 'http server has no url' }
    config.transport = 'streamable-http'
    config.url = server.url
    const headers = headersForHttp(server.headers, notes)
    if (headers) config.headers = headers
  } else {
    return { ok: false, reason: `transport ${type} is not supported by dsh-mcp-client (only stdio and streamable-http)` }
  }

  return { ok: true, row: { id: `mcp-import-${serverName}`, name: MCP_CLIENT_PACKAGE, config }, notes }
}

/** Translate a full server map; collects failures per key instead of stopping. */
export function translateAll(servers: Record<string, ClaudeMcpServer>): {
  rows: McpRow[]
  failures: Array<{ key: string; reason: string }>
  notes: Array<{ key: string; text: string }>
} {
  const rows: McpRow[] = []
  const failures: Array<{ key: string; reason: string }> = []
  const notes: Array<{ key: string; text: string }> = []
  const taken = new Set<string>()
  for (const [key, server] of Object.entries(servers)) {
    const outcome = translateServer(key, server, taken)
    if (outcome.ok) {
      rows.push(outcome.row)
      taken.add(outcome.row.config.serverName as string)
      for (const text of outcome.notes) notes.push({ key, text })
    } else {
      failures.push({ key, reason: outcome.reason })
    }
  }
  return { rows, failures, notes }
}
