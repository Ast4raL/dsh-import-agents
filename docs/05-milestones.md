# 05 · 里程碑与验收标准

## M1 · Claude 全局 MCP 导入（当前里程碑）

**目标**：`/import-agents preview|apply` 把 `~/.claude.json` 的 `mcpServers` 翻译进 DSH。

**已完成**
- 仓库脚手架 + 全部 M1 代码（`b333819`）：`sources/claude.ts`、`translate.ts`、`managed-section.ts`、`commands.ts`、`index.ts`。
- peer 范围修正（`3a21805`）、`.gitignore` 清理（`bbe7ca6`）。
- 工程文档（本目录）。

**待办（阻塞项：本机断网、无 typescript）**
- [ ] `pnpm install && pnpm build` 过编译（API 形状已逐行对照本机 dsh 包 .d.ts 编写，但未经 tsc 验证）。
- [ ] `dsh plugin --profile web add .` 安装进 profile。
- [ ] `~/.dsh/profiles/web/cordis.patch.yml` 手工加插件行（README 有示例）。
- [ ] 实测 `/import-agents preview`。

**验收标准**
- `preview` 输出本机 5 个 server 的预期清单：
  - `✓ gitnexus → stdio`（`gitnexus.cmd mcp`）
  - `✓ context7 → streamable-http https://mcp.context7.com/mcp`
  - `✓ acemcp → stdio cmd /c npx acemcp-node`
  - `✓ pycharm → streamable-http http://127.0.0.1:64462/stream`
  - `✗ database-mcp: transport sse is not supported`（警告跳过，header 含 token 不内联）
- `apply all` 后：patch 文件仅新增托管区段；区段外内容（用户已有行/注释）逐字节不变；文件 YAML 可解析；HMR 热重连，无需重启 DSH。
- 工具以 `mcp__<serverName>__<tool>` 形式出现在会话（如 `mcp__context7__resolve-library-id`）。
- 凭证行为：生成文件中无任何明文 token；秘密值全部为 `!!js process.env.*` 引用。

## M2 · skills junction 子命令

**目标**：`/import-agents skills` 自动化 [04-skills-mapping.md](04-skills-mapping.md) 的 junction 映射。

**验收标准**
- `skills preview` 列出差异清单（缺失/多余/非 junction 同名）。
- `skills apply` 建 junction、跳过已存在、逐条报告失败；执行后 DSH 会话 skill 目录热更新。
- 对 `context7-mcp`、`gitnexus-*` 等重复来源给出明确"忽略"说明（已在 `~/.agents/skills` 可用）。

## M3 · 多来源扩展

**目标**：来源适配器扩展。

- Codex `~/.codex/config.toml` 的 MCP 段（如有）→ 同一 translate 管线。
- 项目级 `.mcp.json`（Claude Code 项目作用域）→ 按 cwd 发现项目根后读取。
- 可选：sse server 的 streamable-http 端点探测（对 `http://host/sse` 尝试 `http://host/mcp`）。

**验收标准**：每新增一个来源，`preview` 输出中标注来源标签；翻译失败原因可区分"传输不支持"与"配置缺失"。

## 发布前清单（对齐 03 文档）

- [ ] `dsh.bundle` manifest + 根目录 cordis.patch.yml（C-001）
- [ ] 描述逐句对照代码核实（C-003）
- [ ] "可疑行为"自查：零外联、零持证、唯一写操作=托管区段（C-004）
- [ ] 仓库 ≥10 commits、满 1 天、`dsh-plugin` topic（C-005）
- [ ] npm 发布或 GitHub Release tarball
- [ ] 分类 `tools`，`data/plugins/<owner>__<repo>.yml` 提 PR
