# spec.md — 做什么

> 状态：M1 已实现并编译通过；M2/M3 见"边界"节。本文档是需求的唯一事实来源，需求变更先改这里。

## 1. 背景

- 本机同时使用多个 AI agent（Claude Code、Codex、DSH）。各 agent 的 skills 与 MCP server 配置**互不读取**：skills 因共享目录约定（`~/.agents/skills`）部分互通，MCP 配置则完全隔离（各家记账格式不同）。
- 实测触发点：Claude Code 配了 5 个 MCP server，DSH 里一个都没有；skill 出现在 DSH 目录但其 MCP 工具报 `unknown tool`。
- skills 映射已用手工 NTFS junction 验证可行（详见 `docs/04-skills-mapping.md`）。
- 本插件把"手工映射"变成 DSH 内的命令化能力。

## 2. 目标

在 DSH 内用两条斜杠命令，把其他 agent（v1：Claude Code）已配置的资产安全地引入 DSH：

- **MCP**：读取 `~/.claude.json` 的 `mcpServers`，翻译为 `@deepseek-ai/dsh-mcp-client` 插件行，写入 profile 的 `cordis.patch.yml` 托管区段，由 HMR 热生效。
- **Skills**（M2）：把 `~/.claude/skills` 与 `~/.dsh/skills` 的差异一键补齐为 junction。

## 3. 功能需求

### M1（已实现）

| 编号 | 需求 | 实现位置 |
|---|---|---|
| FR-1 | 读取 `~/.claude.json`（路径可经 `Config.claudeConfigPath` 覆盖；BOM 容错；文件不存在返回空） | `src/sources/claude.ts` |
| FR-2 | 将 `stdio` 与 `http` 类型 server 翻译为 dsh-mcp-client 行（`serverName`/`transport`/`command`/`args`/`cwd`/`env`/`url`/`headers`） | `src/translate.ts` |
| FR-3 | 不支持传输（`sse`）与缺 command/url 的 server：**警告并跳过**，不静默丢弃 | `src/translate.ts` |
| FR-4 | 凭证脱敏：env/headers 中疑似秘密的值改写为 `!!js process.env.X` 引用，**绝不内联明文** | `src/translate.ts` |
| FR-5 | `serverName` 按 DSH 规则清洗（`[A-Za-z0-9_-]{1,32}`）；重名时先试 `<key>-claude` 后缀，仍撞则报失败 | `src/translate.ts` |
| FR-6 | `/import-agents preview`：只读清单（✓ 可导入 / ✗ 跳过及原因 / ⚠ 脱敏提示），**不写任何文件** | `src/commands.ts` |
| FR-7 | `/import-agents apply all` 或 `apply <name…>`：把选中行写入 patch 文件托管区段；空选择=全量（**待复核**，见 task.md T-3） | `src/commands.ts` |
| FR-8 | 托管区段（BEGIN/END 标记之间）为插件唯一写区域；区段外内容逐字节不动；无区段则追加；写前 YAML 全量校验 | `src/managed-section.ts` |
| FR-9 | `/import-agents skills`：占位（M2 上线） | `src/commands.ts` |

### M2 / M3（边界内规划，未实现）

| 编号 | 需求 | 阶段 |
|---|---|---|
| FR-10 | `/import-agents skills preview|apply`：扫描两个 skill 根、计算差异、建 junction、失败逐条报告 | M2 |
| FR-11 | 来源适配器接口：Claude/Codex/项目级 `.mcp.json` 各一个读取器 | M3 |
| FR-12 | sse server 的 streamable-http 端点探测（`/sse` → `/mcp` 试探） | M3 |

## 4. 非功能需求

| 编号 | 需求 | 理由 |
|---|---|---|
| NFR-1 | **零持证、零外联**：插件不发起任何网络请求，不持久化任何 token | awesome 评审常识线（C-004） |
| NFR-2 | 写操作最小化：运行期唯一允许的写 = 托管区段重写 | 可审计、可回滚 |
| NFR-3 | 无需重启：写文件后由 DSH HMR 热应用 | 调研事实 3 |
| NFR-4 | 可观测：preview 输出含 server 四要素 + 跳过原因 + 脱敏提示 | ADR-004 |
| NFR-5 | 打包规范：Node ≥ 22、ESM、`@deepseek-ai/*` peer 范围 `^4.0.1`/`^0.1.0-rc.6`、npm 可装 | C-001/C-002 |
| NFR-6 | 描述诚实：README/条目只写已实现行为 | C-003 |
| NFR-7 | 故障隔离：生成行默认 `failOnStartupError: false`，坏 server 不拖垮 profile | ADR-004 |

## 5. 边界（明确不做 / 留给后续）

| 事项 | 处置 |
|---|---|
| SSE 桥接（自实现 sse 传输） | 不做；FR-12 仅做端点探测（M3） |
| Codex runtime 插件（documents/pdf 等） | 只盘点不导入（依赖 openai-primary-runtime，非独立资产） |
| 反向导出（DSH skill 写回 `~/.agents`） | 不做 |
| `ctx.credentials.set` 持久化 token | 不做（对 MCP 子进程存在断点，见 ADR-012） |
| 设置页 UI | 不做（第三方被 api-proxy 白名单挡住，调研事实 4）；命令 + 会话交互替代 |
| 多 profile 自动发现 | 不做；默认 web profile，`Config.patchPath` 可手动覆盖 |
| 常驻监听其他 agent 配置变更 | 不做；手动触发（ADR-003） |
| skills 反向映射（DSH → Claude） | 不做 |

## 6. 验收标准

### 6.1 M1 · preview（对本机真实 5 个 server 的预期输出）

```
Found 5 MCP server(s) in C:\Users\lenovo\.claude.json
✓ gitnexus → stdio <gitnexus.cmd mcp 路径>
✓ context7 → streamable-http https://mcp.context7.com/mcp
✓ acemcp → stdio cmd
✓ pycharm → streamable-http http://127.0.0.1:64462/stream
✗ database-mcp: transport sse is not supported ...
```

### 6.2 M1 · apply

- 执行 `apply all` 后，`~/.dsh/profiles/web/cordis.patch.yml` 出现托管区段，内含 4 行 `dsh-mcp-client`（database-mcp 不在内）；
- 区段外的既有内容（含注释、插件行）逐字节不变；
- 文件可被 YAML 解析；DSH 不重启即热重连；
- 生成文件中 **0 个明文 token**（database-mcp 的 `X-MCP-Auth` 不出现）；
- 重复执行 `apply`（配置未变）幂等：区段被替换而非重复追加。

### 6.3 M1 · 工具可见性

- 导入后会话中出现 `mcp__gitnexus__*`、`mcp__context7__resolve-library-id`、`mcp__context7__query-docs` 等工具；
- 停止/删除区段后工具随 HMR 注销。

### 6.4 M2（占位，M2 阶段细化）

- `skills preview` 输出差异清单；`skills apply` 建 junction 且幂等；执行后 DSH skill 目录热更新。

### 6.5 交付门槛

- `npm run build` 零错误；`lib/` 产物齐全（.js + .d.ts）。
