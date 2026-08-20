import type { Context } from '@deepseek-ai/cordis'
import { registerCommands } from './commands.js'

export const name = 'dsh-import-from-agents'

export const inject = ['commands'] as const

export interface Config {
  /** Absolute path to Claude Code global settings; defaults to ~/.claude.json. */
  claudeConfigPath?: string
  /** Profile cordis.patch.yml to manage; defaults to $DSH_HOME/profiles/web/cordis.patch.yml. */
  patchPath?: string
}

export function apply(ctx: Context, config: Config = {}): void {
  registerCommands(ctx, config)
}
