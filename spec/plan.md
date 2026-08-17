# plan.md — 怎么做

> 方案层文档。需求变更改 spec.md；方案变更改这里。当前内容 = M1 已落地架构 + M2/M3 预留扩展点。

## 1. 架构概览

```
用户输入 /import-agents <subcommand>
        │
        ▼
┌─────────────────────────────────────────────────────────┐
│  commands.ts（命令面：解析子命令 → 编排）                  │
│                                                         │
│  preview:  claude.ts → translate.ts → 格式化文本          │
│  apply:    claude.ts → translate.ts → managed-section.ts │
│            → 写 patch 文件 ──► DSH HMR ──► dsh-mcp-client │
│                                                         │
└────────────┬──────────────────────┬─────────────────────┘
             │                      │
             ▼                      ▼
┌─────────────────────┐  ┌──────────────────────────────┐
│ sources/claude.ts   │  │ translate.ts                  │
│ 适配器：读别家配置    │  │ 翻译器：Claude server →        │
│ （M3 加 codex.ts、   │  │ dsh-mcp-client 行             │
│   project-mcp.ts）  │  │ + 凭证脱敏 + 冲突处理           │
└─────────────────────┘  └──────────────────────────────┘
                                    │
                                    ▼
                         ┌──────────────────────────────┐
                         │ managed-section.ts            │
                         │ 托管区段安全写 + !!js 方言      │
                         │ + 写前 YAML 校验               │
                         └──────────────────────────────┘
```

数据流单向：**读源配置 → 翻译 → 落盘 → 让 DSH 自己热应用**。插件不直接操纵 MCP 连接（dsh-mcp-client 无运行时注册 API，见调研事实 2）。

## 2. 组件划分

| 组件 | 文件 | 职责 | 依赖 |
|---|---|---|---|
| 插件入口 | `src/index.ts` | 导出 `{name, inject, apply}`；`inject: ['commands']`；声明 `Config` | commands.ts |
| 命令编排 | `src/commands.ts` | 注册 `/import-agents`；解析子命令；preview/apply 流程编排；默认路径推导（`$DSH_HOME/profiles/web/cordis.patch.yml`） | claude.ts、translate.ts、managed-section.ts |
| Claude 适配器 | `src/sources/claude.ts` | 读 `~/.claude.json`；`ENOENT → undefined`；BOM 剥离；JSON 解析 | 仅 node 内置 |
| 翻译器 | `src/translate.ts` | `ClaudeMcpServer → McpRow`；serverName 清洗与冲突；凭证脱敏；传输裁决 | claude.ts（type-only） |
| 托管区段写入 | `src/managed-section.ts` | BEGIN/END 标记；文本级替换/追加；`!!js` 标量方言（yaml v2 `ScalarTag`）；写前解析校验 | yaml 包 |
| （M2）skills 映射 | `src/skills.ts`（规划） | 目录差异计算 + junction 创建 | node:fs |
| （M3）更多适配器 | `src/sources/codex.ts`、`src/sources/project-mcp.ts`（规划） | 与 claude.ts 同接口 | — |

## 3. 核心接口与数据结构

### 3.1 插件配置（`src/index.ts`）

```typescript
export interface Config {
  claudeConfigPath?: string   // 默认 ~/.claude.json
  patchPath?: string          // 默认 $DSH_HOME/profiles/web/cordis.patch.yml
}
```

### 3.2 源数据形状（`src/sources/claude.ts`）

```typescript
export interface ClaudeMcpServer {
  type?: 'stdio' | 'sse' | 'http'
  command?: string; args?: string[]; cwd?: string
  env?: Record<string, string>
  url?: string; headers?: Record<string, string>
}
export interface ClaudeGlobalSettings { mcpServers?: Record<string, ClaudeMcpServer> }
```

### 3.3 翻译产物（`src/translate.ts`）

```typescript
export interface McpRow {
  id: string                    // 'mcp-import-<serverName>'
  name: string                  // '@deepseek-ai/dsh-mcp-client'
  config: Record<string, unknown> // serverName/transport/... 见下
}
type TranslateOutcome =
  | { ok: true; row: McpRow; notes: string[] }
  | { ok: false; reason: string }
```

生成的 `config` 字段（与 dsh-mcp-client 的 Config 一一对应）：

| 字段 | stdio | streamable-http | 说明 |
|---|---|---|---|
| `serverName` | ✓ | ✓ | 清洗后的唯一名 |
| `transport` | `'stdio'` | `'streamable-http'` | |
| `command` / `args` / `cwd` / `env` | ✓ | — | env 秘密值 → `{__jsExpr}` |
| `url` / `headers` | — | ✓ | headers 秘密值 → `{__jsExpr}` |
| `failOnStartupError` | ✓ | ✓ | 恒 `false` |

`{__jsExpr: 'process.env.X'}` 是内部标记对象，序列化时由 `!!js` 标量输出为 `!!js process.env.X`。

### 3.4 托管区段 API（`src/managed-section.ts`）

```typescript
const BEGIN = '# ── managed by dsh-import-agents — DO NOT EDIT BETWEEN MARKERS ──'
const END   = '# ── end dsh-import-agents ──'
renderSection(rows: McpRow[]): string            // rows → 一个 `- insert:` patch 块
applyManagedSection(content: string, section: string): string  // 替换或追加
assertParses(content: string): void              // 写前 YAML 全量校验，失败抛错
```

### 3.5 命令契约（消费 `@deepseek-ai/dsh-commands`）

```typescript
ctx.commands.register({
  name: 'import-agents',
  description: '...',
  input: { hint: 'preview | apply all | apply <name…> | skills' },
  handler: async (invocation) => CommandResult   // {kind:'success'|'error', text}
})
```

## 4. 模块交互

### 4.1 preview 时序

```
handler('preview')
 → readClaudeGlobalSettings(claudePath)      // undefined → "No MCP servers found"
 → translateAll(mcpServers)                  // rows / failures / notes
 → 格式化文本（✓ row / ✗ failure / ⚠ note + 使用指引）
 → { kind:'success', text }
```

### 4.2 apply 时序

```
handler('apply', rest)
 → readClaudeGlobalSettings(claudePath)
 → translateAll(mcpServers)
 → 选择：selection 为空或含 'all' → 全部 rows；否则按 serverName 过滤
 → 选中为空 → { kind:'error' }
 → readFile(patchPath)（ENOENT → ''）
 → next = applyManagedSection(content, renderSection(chosen))
 → assertParses(next)                        // 解析失败 → 抛错，不落盘
 → writeFile(patchPath, next)
 → { kind:'success', text: 写入行数/名称/跳过清单 }
```

### 4.3 失败边界

- 读取失败（源配置 JSON 损坏）→ 命令以 `kind:'error'` 报告，不写盘；
- 翻译失败是**逐条**的（进 failures），不中断其他 server；
- 落盘前校验失败 → 抛错，**原文件保持原样**（先内存拼装、校验通过才 writeFile）。

## 5. 技术决策（决策→理由，详见 docs/02-adr.md）

| 决策 | 选择 | 关键理由 |
|---|---|---|
| 语言/模块 | TypeScript strict + NodeNext ESM + `tsc → lib/` | DSH 插件机制强制 Node/ESM；生态惯例 |
| 插件形态 | 普通插件（无 `dsh.bundle`）；**发布前**加 bundle manifest（C-001） | 开发期省事；进市场一键安装才需要 bundle |
| YAML 写入策略 | **文本级**区段替换（不整文件解析-重写） | 保住用户手写内容与注释；写前校验兜底 |
| `!!js` 方言 | yaml v2 新式 `ScalarTag`（tag `tag:yaml.org,2002:js`） | 与 harness 解析器（`JsExpr`）完全兼容；旧 `yaml.Type` API 已在 yaml@2.9 移除（编译期已修复） |
| 凭证策略 | 秘密值 → `!!js process.env.X`；零持久化、零外联 | ADR-005/012；awesome C-004 |
| 信任模型 | preview 只读 + apply 显式执行 + `failOnStartupError:false` | ADR-004 |
| 命名冲突 | 原名优先 → `<key>-claude` 兜底 → 明确报错 | ADR-006 |
| UX 通道 | 斜杠命令（不做设置页） | 第三方设置页被 api-proxy 白名单限制（调研事实 4） |
| 默认目标 | `$DSH_HOME/profiles/web/cordis.patch.yml` | 本机唯一在用 profile；`Config.patchPath` 可覆盖 |
| 包管理 | 本地 npm（等价 pnpm） | 本机无 pnpm；发布物与锁文件选择无关（见下文 5.1） |

### 5.1 npm vs pnpm 的结论（归档）

- 发布的是 `lib/`（`files` 白名单），锁文件不进发布物 → 本地用哪个包管理器对市场不可见；
- `dsh plugin add` 内部用 pnpm 安装 npm 仓库上的包，对最终用户透明；
- 结论：本项目继续用 npm；DSH 官方插件开发才需要 pnpm。

## 6. 扩展点（M2/M3 预留）

- **适配器接口**：`readXxxServers(path): Promise<Record<string, XxxServer>>` 统一形状，翻译器只认 `{type, command, args, env, url, headers, cwd}` 的公共子集 → 新增来源零改翻译器。
- **skills 模块**：独立 `src/skills.ts`，与 commands.ts 的 `skills` 子命令对接，不触碰 MCP 管线。
- **sse 探测**：在 translate 的 `sse` 分支加探测钩子（M3），v1 保持"警告跳过"。
