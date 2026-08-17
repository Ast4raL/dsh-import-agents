# 02 · 架构决策记录（ADR）

> 决策方式：立项时通过 grilling 流程逐轮提出，全部选项均由用户确认（"全按推荐"）。格式：背景 → 决策 → 理由 → 影响。状态 `accepted`（部分标注"待编译验证"）。

## ADR-001 资产范围：skills + MCP 两层

- **背景**：其他 agent 的资产分三层——skills（文本指令包）、MCP servers（协议端点）、Codex runtime 插件（绑定 openai-primary-runtime 的代码包，可移植性存疑）。
- **决策**：v1 映射 skills + MCP 两层；Codex runtime 插件只盘点不导入；"反向导出"（DSH 的 skill 写回 `~/.agents`）不做。
- **理由**：skills 格式跨 agent 兼容（已被 DSH 原生扫描）；MCP 是真实痛点（配置格式互不读取）；Codex runtime 插件不是独立资产。
- **影响**：插件含 sources（MCP）与 skills 子命令（M2）两条线。

## ADR-002 来源范围：v1 只做 Claude Code

- **背景**：本机实际存在的来源是 Claude Code（`~/.claude.json` + `~/.claude/skills` + 项目级 `.mcp.json`）与 Codex（`~/.codex/config.toml`）；Cursor/Windsurf 未安装。
- **决策**：v1 读 Claude Code 全局 `mcpServers`；Codex 适配器与项目级 `.mcp.json` 进 M3。
- **理由**：本机 5 个 MCP server 全部在 Claude 配置里，Codex 那边只有 runtime 插件（ADR-001 已排除）。
- **影响**：`src/sources/claude.ts` 先行；来源读取器做成可插拔形状（见 ADR-008）。

## ADR-003 同步语义：junction 活映射 + 生成配置手动触发

- **背景**：一次性导入 vs 常驻监听 vs 混合。
- **决策**：skills 用 NTFS junction 活映射（天然双向同步）；MCP 走"生成→写 patch→HMR 热重连"，手动触发。
- **理由**：skills 的同步已被 junction 免费解决（事实：DSH watcher `watchFollowSymlinks: true`）；MCP 配置变更频率低，常驻 watcher 是过度设计；写文件即热生效（调研事实 3）。
- **影响**：`src/managed-section.ts` 负责 MCP 落盘；skills 的 junction 逻辑进 M2。

## ADR-004 信任模型：预览清单、逐项选择、默认关闭

- **背景**：MCP server 可执行任意代码、携带用户凭证，绝不可静默全量导入。
- **决策**：`/import-agents preview` 只读清单（名称/来源/传输/命令或 URL 四要素）；`apply` 须显式选择；生成行带 `failOnStartupError: false`（连不上不炸启动）。
- **理由**：与 awesome 评审"源码无可疑行为"的常识线一致；failOnStartupError:false 保证一个坏 server 不拖垮整个 profile。
- **影响**：`src/commands.ts` 的 preview/apply 两步命令；`src/translate.ts` 每行默认 `failOnStartupError: false`。

## ADR-005 凭证红线：绝不内联明文

- **背景**：源配置里存在明文 token（本机 database-mcp 的 header 即是一例）。
- **决策**：秘密值一律改写为环境变量引用；插件自身零持证、零外联。
- **理由**：配置敢随便给人看；插件天生处理别家凭证，嫌疑面最大，必须把"无凭据外传"做成结构性保证。
- **影响**：`src/translate.ts` 的 `SECRET_HINT` 启发式 + `!!js process.env.X` 引用（见 ADR-012）。

## ADR-006 命名冲突：原名优先、冲突人工裁决

- **背景**：DSH 要求存活实例内 `serverName` 唯一，工具名 = `mcp__<serverName>__<tool>`。
- **决策**：默认用 Claude 的 server key 原名（工具名干净可预测）；撞名时在预览里标出，用户改名或跳过。
- **理由**：自动加前缀会破坏工具名可预测性，违背 DSH 确定性命名原则；冲突场景低频，不值得自动化。
- **影响**：`src/translate.ts` 冲突时先试 `<key>-claude` 后缀，仍撞则报错进 failures。

## ADR-007 传输兼容：sse 警告跳过

- **背景**：dsh-mcp-client 只支持 `stdio` 与 `streamable-http`；Claude 配置里存在 `sse`（本机 database-mcp）。
- **决策**：v1 对 sse 标红警告 + 跳过，不做 SSE 桥接；后续可探测同 URL 的 streamable-http 端点。
- **理由**：sse 是 MCP 规范已弃用传输，为个别内部 server 实现桥接不值得；静默跳过违背 ADR-004。
- **影响**：`src/translate.ts` 对非 stdio/http 传输返回 `ok:false` + 明确 reason。

## ADR-008 定位：个人工具先行，适配器可插拔

- **背景**：个人工具 vs 直接按可分发插件做 vs 进 marketplace。
- **决策**：先做个人工具，但**来源读取器做成可插拔适配器接口**（Claude/Codex/Cursor 各一个）。
- **理由**：先解决自己的痒点；架构上预留多 agent，将来开源只是加适配器与文档的活。
- **影响**：`src/sources/` 目录即适配器层；README 描述只写实际功能（对齐 C-003）。

## ADR-009 写入位置：profile 的 cordis.patch.yml + 托管区段

- **背景**：生成行必须进 patch 文件本体（调研：patch 方言无 include）；profile 层 vs home 层。
- **决策**：写 `~/.dsh/profiles/web/cordis.patch.yml`；文件内用 BEGIN/END 注释标记的**托管区段**，插件只重写自己的区段，区段外一字不动；写前做 YAML 全量校验。
- **理由**：profile 文件位置可见可审计；home 层留给用户全局配置；文本级区段替换（不整文件重写）保住用户手写内容与注释；写前校验兜底。
- **影响**：`src/managed-section.ts` 的 `applyManagedSection` + `assertParses`；`config.patchPath` 可覆盖。

## ADR-010 UX 形态：两步斜杠命令

- **背景**：设置页对第三方被 api-proxy 白名单挡住（调研事实 4）；命令零门槛。
- **决策**：`/import-agents preview`（只读清单）+ `/import-agents apply all|<name…>`（落盘）；`skills` 子命令 M2 上线。
- **理由**：命令宿主侧零门槛、有会话历史；preview/apply 两段天然对应 ADR-004 的信任模型。
- **影响**：`src/commands.ts` 实现（`inject: ['commands']`）。

## ADR-011 skills 映射纳入插件（M2 落地）

- **背景**：手工 junction 已验证可行（见 04 文档）。
- **决策**：`/import-agents skills` 子命令扫描 `~/.claude/skills` 与 `~/.dsh/skills` 差异，一键补 junction。
- **理由**：让"映射"从手工动作变成插件能力，正是本插件存在的意义；宿主侧插件有完整 OS 权限，junction 无需管理员。
- **影响**：M2 里程碑；复用 04 文档验证过的技术路径。

## ADR-012 凭证落地语法：`!!js process.env.X` 引用、插件零持证

- **背景**：ADR-005 已定方向，此处落语法。
- **决策**：生成的 `env`/`headers` 中秘密值改写为 `{ __jsExpr: "process.env.X" }`（序列化为 `!!js process.env.X`）；插件不调用 `ctx.credentials.set` 持久化任何 token。
- **理由**：与 mcp-client 官方惯例一致；`ctx.credentials` 的持久化对 MCP 子进程存在断点（子进程不读 credentials 服务，启动仍需 export），是伪便利。
- **影响**：`src/translate.ts` 的 `envForStdio`/`headersForHttp`；README"deliberately does not do"章节。

## ADR-013 技术栈与打包：TypeScript + 普通插件单包

- **背景**：语言与打包形态的选择。
- **决策**：TypeScript（strict）→ NodeNext ESM → `tsc` 编译到 `lib/`；单包 `dsh-import-agents`；普通插件（**不**声明 `dsh.bundle`），命名导出 `{name, inject, apply}`；Node ≥ 22；pnpm。
- **理由**：DSH 插件机制强制 Node/ESM 模块（调研事实 5）；生态惯例即 TS（所有 dsh 包 src→lib）；普通插件最省事（调研事实 1）；`dsh.bundle` 等正式发布要"add 即生效"时再加，不返工。
- **影响**：`package.json` 形态；peer 范围按官方惯例 `cordis ^4.0.1`、dsh-* `^0.1.0-rc.6`（提交 `3a21805` 修正）。
- **状态**：accepted（待编译验证——本机无 typescript 且沙箱断网）。

---

## 发布约束（源自 awesome-dsh-plugin 收录规范）

| 编号 | 约束 | 本项目落地 |
|---|---|---|
| C-001 | package.json 必须声明 `dsh.bundle` manifest 才可 `dsh plugin add` | 普通插件阶段不需要；**发布前**补 `"dsh": {"bundle": {"patch": "./cordis.patch.yml"}}` + 根目录 cordis.patch.yml |
| C-002 | `@deepseek-ai/*` 用 peerDependencies，且范围须带显式预发布分支，否则匹配不到 `0.1.0-rc.6` | 已按官方惯例写 `^0.1.0-rc.6`（0.1.0 元组带 rc 比较符，可匹配 rc 系列） |
| C-003 | 描述必须属实，评审会对照代码核对数字与 API 名 | README 只写 preview/apply 实际行为；禁止"一键导入所有 agent"式表述 |
| C-004 | 源码不得有混淆、凭据外传、异常安装行为（常识检查） | ADR-005/ADR-012 的结构性保证：零持证、零外联、唯一写操作是托管区段 |
| C-005 | 仓库 ≥1 天、≥10 commits、加 `dsh-plugin` topic、npm 发布或 Release tarball | 开发过程小步多次提交；发布时按 [03-awesome-submission.md](03-awesome-submission.md) 清单执行 |
