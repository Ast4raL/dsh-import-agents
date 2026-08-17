# checklist.md — 检验做没做对

> 验收时的勾选清单。分为三层：可观测行为检查、集成检查、端到端场景。每条标注对应任务阶段。当前未勾选项 = 尚未验证（T-2 起逐项验证）。

## 1. 可观测行为检查（单元级）

### 1.1 翻译器（T-2 起）

- [ ] `stdio` server（有 command）→ `transport: 'stdio'`、command/args/cwd 原样保留
- [ ] `http` server（有 url）→ `transport: 'streamable-http'`、url 原样保留
- [ ] `sse` server → `ok:false`，reason 含 "not supported"，**不产出 row**
- [ ] 缺 command 的 stdio、缺 url 的 http、全缺的裸条目 → 各自明确的 `ok:false` reason
- [ ] env 值命中 `/(token|secret|key|auth|password)/i` → 输出 `{__jsExpr:'process.env.X'}`，明文值不出现
- [ ] headers 同理（`X-MCP-Auth` 场景）→ `{__jsExpr}` 引用
- [ ] 非秘密 env/headers → 原样保留
- [ ] serverName 清洗：非法字符替换、长度 ≤32、空串兜底 `'imported'`
- [ ] 同名 server 第二个 → `<key>-claude` 后缀；仍撞 → `ok:false`

### 1.2 托管区段（T-2 起）

- [ ] 目标文件无区段 → 区段**追加**在文件末尾，原内容不动
- [ ] 目标文件已有区段 → 只替换 BEGIN/END 之间，两端之外逐字节不变
- [ ] `renderSection` 输出形如 `- insert:` 块，`!!js process.env.X` 标量写法与 DSH 方言一致
- [ ] 区段内容非法 YAML → `assertParses` 抛错且**文件未被写入**
- [ ] 对不存在路径 `apply` → 按空文件处理，正常创建区段

### 1.3 命令面（T-2 起）

- [ ] `/import-agents preview`：无 `~/.claude.json` 或空 `mcpServers` → "No MCP servers found"，不报错、不写盘
- [ ] `/import-agents preview`：输出含 ✓（可导入）、✗（跳过+原因）、⚠（脱敏提示）三类行
- [ ] `/import-agents apply all`：成功消息含写入行数、server 名列表、跳过清单
- [ ] `/import-agents apply context7 gitnexus`：只写选中项
- [ ] `/import-agents apply 不存在的名字`：`kind:'error'` 且不写盘
- [ ] `/import-agents skills`：返回占位说明（M2 前）；未知子命令 → `kind:'error'` + 提示
- [ ] 源 JSON 损坏（写入坏 `~/.claude.json` 副本测试）→ `kind:'error'`，不写盘

## 2. 集成检查（DSH 内）

- [ ] `dsh plugin add` 后插件加载成功（DSH 日志无插件错误）
- [ ] `/import-agents` 出现在命令发现 UI
- [ ] `apply all` 后 patch 文件被 HMR 热应用：**DSH 进程未重启**
- [ ] 导入的 4 个 server 在 DSH 日志出现连接/工具注册记录（连不上的 server 因 `failOnStartupError:false` 不阻塞启动）
- [ ] 会话工具列表出现 `mcp__gitnexus__*`、`mcp__context7__resolve-library-id`、`mcp__context7__query-docs`、`mcp__acemcp__*`、`mcp__pycharm__*` 对应形状
- [ ] 手动删除托管区段 → HMR 注销对应工具（世代替换，无残留重复工具）
- [ ] 重复 `apply all` 三次 → 区段只存在一份（幂等）
- [ ] patch 文件中 grep 不到 `X-MCP-Auth` 的真实值（database-mcp 场景，NFR-1）

## 3. 端到端场景

### E2E-1 全新环境导入（主路径）

> 前置：干净的 web profile（patch 仅插件自引用行）。执行：`/import-agents preview` → 核对清单 → `/import-agents apply all` → 在会话中用 `mcp__context7__query-docs` 完成一次真实查询（如查 next.js 文档）。

- [ ] 全流程无一次手动编辑配置文件（除安装插件行）
- [ ] context7 查询返回真实文档内容
- [ ] 全程 DSH 无重启

### E2E-2 选择性导入 + 凭证红线

> 执行：`apply context7 pycharm`（不选 acemcp/gitnexus）。

- [ ] patch 区段只含 2 行
- [ ] 后续 `apply all` 补齐为 4 行（区段替换语义，不追加重复）

### E2E-3 源配置演进

> Claude 侧把 context7 的 url 改掉（或删掉一个 server）→ 重新 `preview` → `apply all`。

- [ ] preview 反映新状态
- [ ] apply 后区段内容与源一致（旧行不残留）

### E2E-4 skills 映射（M2）

> 删除一个既有 junction → `/import-agents skills preview` → `apply`。

- [ ] preview 报告缺失项
- [ ] apply 补回 junction；DSH skill 目录热更新；`skill` 工具可加载

### E2E-5 故障隔离

> 导入一个不存在的 URL（造一个假 http server 于测试配置）→ apply。

- [ ] DSH 启动/会话不受影响；日志仅有该 server 的连接失败（`failOnStartupError:false` 生效）
- [ ] 其余 server 工具正常可用

## 4. 交付门槛（每次提交 / 每个阶段结束）

- [ ] `npm run build` 零错误（每次提交前）
- [ ] `git status` 干净（提交后）
- [ ] 涉及行为变更时：spec/plan/task/checklist 四件套已同步更新
- [ ] docs/ 留痕文档与实际操作一致（特别是 06-environment-log 的待办状态）
