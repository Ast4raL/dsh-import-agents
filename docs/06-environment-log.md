# 06 · 本机环境操作留痕

> 记录本项目涉及的本机文件系统与仓库变更，便于回溯与回滚。

## 一、DSH skill 映射（已执行）

**操作**：在 `C:\Users\lenovo\.dsh\skills\` 下创建 25 个目录联接（junction），指向 `C:\Users\lenovo\.claude\skills\` 中的 Matt Pocock 套件。

**清单**（25 个，全部成功）：
`ask-matt, code-review, codebase-design, diagnosing-bugs, domain-modeling, grill-me, grill-with-docs, grilling, handoff, implement, improve-codebase-architecture, prototype, research, resolving-merge-conflicts, setup-matt-pocock-skills, tdd, teach, to-questionnaire, to-spec, to-tickets, triage, wait-what, wayfinder, wizard, writing-for-agents`

**排除**（8 个，非 Matt 套件且已通过 `~/.agents/skills` 被 DSH 发现）：`context7-mcp, gitnexus-cli, gitnexus-debugging, gitnexus-exploring, gitnexus-guide, gitnexus-impact-analysis, gitnexus-pr-review, gitnexus-refactoring`

**回滚方式**：`rmdir C:\Users\lenovo\.dsh\skills\<name>`（只删链接，不动目标）。

## 二、本机资产盘点（插件输入源）

- **Claude Code 全局 MCP**（`~/.claude.json` `mcpServers`）：
  | key | type | 预期翻译结果 |
  |---|---|---|
  | gitnexus | stdio（`gitnexus.cmd mcp`） | ✓ stdio |
  | database-mcp | sse（`http://10.241.245.8:8081/sse`，header 含 token） | ✗ 警告跳过（sse） |
  | context7 | http（`https://mcp.context7.com/mcp`） | ✓ streamable-http |
  | acemcp | stdio（`cmd /c npx acemcp-node`） | ✓ stdio |
  | pycharm | http（`http://127.0.0.1:64462/stream`） | ✓ streamable-http |
- **Codex**：`~/.codex/config.toml` 存在，无 MCP server 段（只有 openai-primary-runtime 插件）→ M3 适配器暂时无输入。
- **项目级 `.mcp.json`**：当前 workspace 无 → M3 待验证。
- **其他 agent**：Cursor / Windsurf / Gemini / Continue 未安装。

## 三、仓库状态

- 路径：`D:\MyCode\personal\side_projects\dsh-import-agents`（本地仓库，**无 remote、从未 push**）。
- 提交历史（最近 6 个）：
  - `28c7790` docs: mark T-3 defect fixes complete
  - `7ac5c7c` fix: reject empty apply selection + ASCII symbols
  - `ff4026e` docs: mark T-2 complete
  - `a0fd3f9` feat: inject command output into conversation via agent.followup
  - `04a3207` fix: managed section empty array bug + core YAML schema
  - `8733dbf` docs: sync environment log and task status
- 分支：`main`；工作区干净。
- 提交作者：`Ast4raL <huaijin413@gmail.com>`。

## 四、环境事实（会话内确认）

- DSH：`@deepseek-ai/dsh@0.1.0-rc.6`（npx 安装，checkout 于 `C:\Users\lenovo\AppData\Local\npm-cache\_npx\1e7f6d9597241db0`）。
- 关键版本：`@deepseek-ai/cordis@4.0.1`、`dsh-*@0.1.0-rc.6`、本机 DSH checkout 内 `yaml@2.9.0`、`@types/node@26.2.0`。
- 本机 Node v24.15.0，npm 11.12.1，pnpm v11.22.0。
- 编译与 npm 安装需在沙箱外执行（沙箱出站网络不可用）；用户已在本地终端完成 `npm install && npm run build`，编译通过。
- 本机系统代理：WinINET `http://127.0.0.1:12334`（存活）。
- DSH 启动方式：`npx @deepseek-ai/dsh web`（dsh 命令不在 PATH，需用完整路径 `node "C:\...\bin.js"` 调用）。

## 五、开发进度

| 任务 | 状态 | 备注 |
|---|---|---|
| T-0 脚手架 + M1 代码 + 编译通过 | ✅ 完成 | 用户修复 BOM/yaml v2 API/类型断言 |
| T-1 提交当前工作状态 | ✅ 完成 | 提交 spec 四件套 |
| T-2 M1 集成验证 | ✅ 完成 | preview 5→4 可导入/1 sse 跳过；apply 4 行落盘；HMR 生效 |
| T-3 缺陷修复 | ✅ 完成 | apply 空参数→报错（对齐 ADR-004）；符号 ASCII 化 |
| T-4 回归固化 | 🔜 当前 | 更新本文档 |
| T-5 M2 skills | ⏳ 后续 | junction 子命令 |
| T-6~T-9 | ⏳ 后续 | 见 spec/task.md |

## 六、M1 实测结果（已归档）

- `/import-agents preview`：Found 5 MCP server(s)，4 可导入（gitnexus/context7/acemcp/pycharm），1 跳过（database-mcp: sse）。
- `/import-agents apply all`：4 行写入 `cordis.patch.yml` 托管区段，区段外插件行不受影响，HMR 热重连。
- 凭证红线：patch 文件中 0 明文 token。
- 命令输出：`agent.followup` 注入对话气泡，用户可见。

## 七、待办

1. ~~`npm install && npm run build`~~ ✅
2. ~~`dsh plugin add` + patch 手工加行~~ ✅
3. ~~`/import-agents preview`~~ ✅
4. ~~`/import-agents apply all`~~ ✅
5. 需要远端时：GitHub 建仓 + `git remote add origin … && git push -u origin main`。
