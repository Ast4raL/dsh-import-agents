import { cp, lstat, readdir, symlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

const SKIP_NAMES = new Set(['marketplaces', 'installed_plugins.json', 'known_marketplaces.json'])

/** Scope for skill import: global (~/.dsh/skills) or project (<cwd>/.dsh/skills). */
export type SkillScope = 'global' | 'project'
/** Method for skill import: junction (link) or copy (independent copy). */
export type SkillMethod = 'junction' | 'copy'

/** Default paths for the two skill sources. */
export function defaultClaudeSkillsPath(): string {
  return join(homedir(), '.claude', 'skills')
}
export function defaultDshSkillsPath(): string {
  return join(homedir(), '.dsh', 'skills')
}

/** Resolve the target skill root for a given scope. */
export function skillsTargetPath(scope: SkillScope, cwd: string = process.cwd()): string {
  return scope === 'project' ? join(cwd, '.dsh', 'skills') : defaultDshSkillsPath()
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
 * Count how many existing entries in a skill root are junctions (symlinks).
 * Returns 0 when the root does not exist.
 */
export async function countJunctions(root: string, names: string[]): Promise<number> {
  let count = 0
  for (const name of names) {
    try {
      const s = await lstat(join(root, name))
      if (s.isSymbolicLink()) count++
    } catch {
      // entry disappeared — skip
    }
  }
  return count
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

/**
 * Recursively copy a skill directory from source to destination.
 * Skips when the destination already exists (EEXIST).
 */
export async function copySkill(source: string, dest: string): Promise<void> {
  try {
    await cp(source, dest, { recursive: true, errorOnExist: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return
    throw error
  }
}

/**
 * Import one skill by name using the chosen method.
 * @returns true on success, false if skipped (already exists).
 */
export async function importSkill(name: string, sourceRoot: string, targetRoot: string, method: SkillMethod): Promise<boolean> {
  const source = join(sourceRoot, name)
  const dest = join(targetRoot, name)
  if (method === 'junction') {
    await createJunction(source, dest)
  } else {
    await copySkill(source, dest)
  }
  return true
}