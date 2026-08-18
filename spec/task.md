# task.md — 按什么顺序做

> 有序任务列表。完成一项勾一项（`- [x]`），新增任务追加到对应阶段末尾，不改动已完成任务的编号。

## 1. 文件清单

### 现有文件

| 文件 | 角色 | 状态 |
|---|---|---|
| `src/index.ts` | 插件入口（name/inject/apply/Config） | ✅ 编译通过 |
| `src/commands.ts` | `/import-agents` 命令编排 | ✅ 编译通过 |
| `src/sources/claude.ts` | Claude 全局配置读取器 | ✅ 编译通过 |
| `src/translate.ts` | 翻译器（脱敏/命名/传输裁决） | ✅ 编译通过 |
| `src/managed-section.ts` | 托管区段写入 + `!!js` 方言 | ✅ 编译通过（yaml v2 API 已修） |
| `package.json` / `tsconfig.json` | 打包与编译配置 | ✅ |
| `spec/*.md` | 本套工作文档 | ✅（本文档） |
| `docs/*.md` | 调研/决策/环境留痕 | ✅ |

### 规划文件（未创建）

| 文件 | 角色 | 归属任务 |
|---|---|---|
| `src/skills.ts` | skills 目录差异 + junction 创建 | T-5 |
| `src/sources/codex.ts` | Codex 配置适配器 | T-7 |
| `src/sources/project-mcp.ts` | 项目级 `.mcp.json` 适配器 | T-7 |
| `cordis.patch.yml`（仓库根） | bundle manifest 指向的 patch（发布用） | T-9 |

## 2. 任务列表

### T-0 脚手架 + M1 代码 + 编译通过 ✅（完成）

- 步骤：仓库初始化；M1 五个源文件编写；peer 范围修正（cordis `^4.0.1`）。
- 验证：`npm install && npm run build` 零错误；`lib/` 产出 8 个文件（4×`.js`+4×`.d.ts`）+ `sources/claude.*`。
- 备注：编译期由用户修复三处——源文件 BOM 剔除（commands.ts、managed-section.ts）、`yaml` 旧 `Type` API → 新 `ScalarTag`/`Schema` API、`config` 索引类型断言。

### T-1 提交当前工作状态 ✅（完成）

- 步骤：
  1. `git add package-lock.json .gitignore src/commands.ts src/managed-section.ts`
  2. `git commit`（信息：`build: compile fixes (BOM, yaml v2 ScalarTag API) + lockfile`）→ 提交 `5a59002`
  3. `git add spec/ AGENTS.md docs/` → 提交 spec 工作文档 → 提交 `5d18f74`
- 验证：`git status` 干净（6 个提交）；`npm run build` 零错误。

### T-2 M1 集成验证 ✅（完成）

- 步骤：
  1. `dsh plugin --profile web add ...` ✅（pnpm link 安装）
  2. patch 文件手工加插件行 ✅
  3. `/import-agents preview` ✅（5 servers，4 可导入，1 sse 跳过）
  4. 对照 spec.md §6.1 输出完全一致 ✅
  5. `/import-agents apply all` ✅（4 行写入，1 跳过）
  6. patch 文件托管区段验证 ✅（区段外不动、零明文凭据、failOnStartupError:false、YAML 合法）
- 附加修复：命令输出注入对话气泡（`agent.followup` 替代纯 CommandResult 小字）；managed-section 空数组 `[]` 替换 bug 修复

### T-3 M1 缺陷修复循环 🔜（当前任务）

- 已预登记两个复核项：
  1. **apply 空选择语义**：当前实现"无参数 = 全量"，与 ADR-004"须显式选择"有出入 → 复核后要么改代码（空选择报错并提示 `apply all`），要么在 ADR-004 注明例外并说明理由。
  2. **preview 的 stdout 是否对中文环境友好**：`✓/✗/⚠` 在 Windows 终端渲染是否正常，必要时换成 `[OK]/[SKIP]/[WARN]`。
- 验证：每修一项跑 `npm run build` 零错误 + 重跑对应命令行为符合预期。

### T-4 M1 回归固化

- 步骤：把 T-2/T-3 的关键检查写进 `spec/checklist.md`（若发现遗漏项）；更新 docs/06-environment-log.md 的"待办"为实际完成记录。
- 验证：checklist.md 与代码行为一致。

### T-5 M2 · skills junction 子命令

- 步骤：
  1. `src/skills.ts`：`listSkillRoots()`（读 `~/.claude/skills`、`~/.dsh/skills` 一级目录，排除 marketplace 元数据）；`diffSkillRoots()`（缺失/多余/同名非 junction）；`createJunction(target, link)`（`fs.symlink(type:'junction')`，已存在则跳过）。
  2. `src/commands.ts` 的 `skills` 子命令从占位改为 `preview|apply` 两段（复用现有子命令解析）。
  3. 手工测试：故意删掉一个 junction → `skills preview` 应报缺失 → `skills apply` 补回。
- 验证：spec.md §6.4；`npm run build` 零错误；`docs/04-skills-mapping.md` 的坑位（PS 5.1 Remove-Item 等）在实现中以注释/防御代码体现。

### T-6 M2 验收与文档更新

- 步骤：跑 checklist.md 中 M2 相关项；更新 spec.md（FR-10 状态）、task.md、docs/04。
- 验证：checklist 全绿。

### T-7 M3 · 多来源适配器

- 步骤：
  1. `src/sources/codex.ts`：解析 `~/.codex/config.toml` 的 MCP 段（`[mcp_servers.xxx]`，TOML 解析器选型：优先零依赖手写最小解析器或 `smol-toml`，由任务执行时定夺并记录到 plan.md）。
  2. `src/sources/project-mcp.ts`：从 cwd 向上找 `.mcp.json`（Claude Code 项目作用域）。
  3. 翻译器接受公共形状；preview 输出加来源标签。
  4. （可选）sse 端点探测（FR-12）。
- 验证：本机 Codex 配置（当前无 MCP 段）至少覆盖"空输入 → 明确空结果"路径；造一个假 `.mcp.json` 验证项目级读取。

### T-8 M3 验收与文档更新

- 同 T-6，对应 M3 项。

### T-9 发布准备（进入市场）

- 步骤：
  1. package.json 加 `"dsh": { "bundle": { "patch": "./cordis.patch.yml" } }`；仓库根建 `cordis.patch.yml`（内容为插件自引用行）。
  2. 描述逐句对照代码核实（C-003）；"可疑行为"自查（C-004）。
  3. 仓库加 `dsh-plugin` topic；确认 ≥10 commits 且创建满 1 天（C-005）。
  4. `npm publish`（或 GitHub Release tarball）。
  5. 按 docs/03 提 awesome-dsh-plugin 条目 PR（`data/plugins/<owner>__<repo>.yml`，category: `tools`）。
- 验证：`dsh plugin add dsh-import-agents` 在新 profile 一键安装且自动生效；awesome 条目 CI 绿。

## 3. 执行规则

- 一次只做一个任务；任务完成才勾选。
- 任何任务中发现 spec 未覆盖的行为 → 先改 spec.md，再改代码。
- 任何"怎么实现"的分歧 → 先改 plan.md 技术决策表，再动代码。
- 每次提交前：`npm run build` 零错误。
