import { readdir, symlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

const SKIP_NAMES = new Set(['marketplaces', 'installed_plugins.json', 'known_marketplaces.json'])

/** Default paths for the two skill roots. */
export function defaultClaudeSkillsPath(): string {
  return join(homedir(), '.claude', 'skills')
}
export function defaultDshSkillsPath(): string {
  return join(homedir(), '.dsh', 'skills')
}

/**
 * List first-level skill directory names under a root, excluding
 * marketplace metadata files and non-directory entries.
 * Returns [] when the root does not exist.
 */
export async function listSkills(root: string): Promise<string[]> {
  try {
    const entries = await readdir(root, { withFileTypes: true })
    return entries
      .filter((e) => (e.isDirectory() || e.isSymbolicLink()) && !SKIP_NAMES.has(e.name))
      .map((e) => e.name)
      .sort()
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}

export interface SkillDiff {
  /** In the source (Claude) but not in the target (DSH). */
  missing: string[]
  /** In the target but not in the source. */
  extra: string[]
}

/** Compare two skill name lists and return the diff. */
export function diffSkills(source: string[], target: string[]): SkillDiff {
  const sourceSet = new Set(source)
  const targetSet = new Set(target)
  return {
    missing: source.filter((s) => !targetSet.has(s)),
    extra: target.filter((t) => !sourceSet.has(t)),
  }
}

/**
 * Create a directory junction at `link` pointing to `target`.
 * Skips when the link already exists (EEXIST).
 */
export async function createJunction(target: string, link: string): Promise<void> {
  try {
    await symlink(target, link, 'junction')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return
    throw error
  }
}