import yaml from 'yaml'
import type { ScalarTag } from 'yaml'
import type { McpRow } from './translate.js'

const BEGIN = '# ── managed by dsh-import-agents — DO NOT EDIT BETWEEN MARKERS ──'
const END = '# ── end dsh-import-agents ──'

function isJsExpr(data: unknown): data is { __jsExpr: string } {
  return typeof data === 'object' && data !== null && '__jsExpr' in data && typeof (data as { __jsExpr?: unknown }).__jsExpr === 'string'
}

/** The `!!js` scalar dialect shared with the harness patch format. */
const JsExpr: ScalarTag = {
  tag: 'tag:yaml.org,2002:js',
  resolve(value: string): unknown {
    return { __jsExpr: value }
  },
  identify: isJsExpr,
  stringify(item): string {
    return (item.value as { __jsExpr: string }).__jsExpr
  },
}

const schema = new yaml.Schema({ customTags: [JsExpr] })

/** Serialize rows as one `- insert:` patch entry in the harness YAML dialect. */
export function renderSection(rows: McpRow[]): string {
  return yaml.stringify([{ insert: rows }], { schema })
}

/** Replace (or append) the managed section inside a patch file raw text. */
export function applyManagedSection(content: string, section: string): string {
  const beginIndex = content.indexOf(BEGIN)
  const endIndex = content.indexOf(END)
  if (beginIndex !== -1 && endIndex !== -1 && endIndex > beginIndex) {
    const before = content.slice(0, beginIndex)
    const after = content.slice(endIndex + END.length).replace(/^\r?\n/, '')
    return `${before}${BEGIN}\n${section.trimEnd()}\n${END}\n${after}`.trimEnd() + '\n'
  }
  // The patch file is a top-level YAML sequence. Its empty state is `[]`;
  // replace that with our block so the block becomes the sequence element
  // instead of being appended *after* the array (which would be two top-level
  // documents and fail to parse).
  const emptyArray = /\[\]\s*$/
  if (emptyArray.test(content)) {
    return `${content.replace(emptyArray, '')}${BEGIN}\n${section.trimEnd()}\n${END}\n`
  }
  // Otherwise append the managed block after existing entries.
  return `${content.trimEnd()}\n\n${BEGIN}\n${section.trimEnd()}\n${END}\n`
}

/** Validate that the full file still parses after the edit. */
export function assertParses(content: string): void {
  yaml.parse(content, { schema })
}