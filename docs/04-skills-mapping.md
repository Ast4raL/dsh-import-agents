# 04 · skills 跨 agent 映射方案（junction）

> 本方案已在本机实操验证：Matt Pocock 的 25 个 skills 从 `~/.claude/skills` 映射进 DSH（`~/.dsh/skills`），会话内热生效。

## 一、为什么 skills 需要"映射"而不需要"安装"

DSH 的 skill 发现（`dsh-skill-filesystem`）扫描固定的根目录：

| 优先级 | source | 路径 |
|---|---|---|
| 100 | project-dsh | `<项目根>/.dsh/skills` |
| 200 | project-agents | `<项目根>/.agents/skills` |
| 300 | custom | `customSkillDirs` 配置 |
| 400 | user-dsh | `~/.dsh/skills` |
| 500 | user-agents | `~/.agents/skills`（`agentsHome` 默认 `~/.agents`，可用 `DSH_AGENTS_HOME` 覆盖） |

Claude Code 的 skills 在 `~/.claude/skills`，**不在**上述根里——所以要"映射"。skill 文件格式本身完全兼容（`<name>/SKILL.md` + kebab-case 名字 + `name`/`description` frontmatter；未知字段如 `argument-hint` 被 DSH 忽略；`disable-model-invocation` 被 DSH 尊重）。

## 二、技术：NTFS 目录联接（junction）

- 本质：NTFS **重解析点**（`Reparse Tag 0xa0000003, Mount Point`），目录里只存一个目标路径字符串，内核在路径解析时透明重定向——**数据只有一份，两个路径是同一目录的两个名字**。
- 特点：
  - **双向即时可见**：任一入口的改动，另一边立即可见（不是同步，是同一份存储）。
  - 创建**无需管理员权限**（区别于符号链接 `mklink /D`）。
  - 只存绝对路径、只限本地；目标是"路径"而非"对象"——目标目录被删后原路径重建，链接自动复活；目标被移走则悬空。
  - DSH 侧零配置：watcher 默认 `watchFollowSymlinks: true`，Node I/O 由内核透明解析。
- 创建方式：`New-Item -ItemType Junction -Path <链接> -Target <目标>`（即 `mklink /J` 的封装）。

## 三、已执行操作（本机留痕）

- 目标：`~/.dsh/skills/`（user-dsh 根，rank 400）。
- 范围：Matt Pocock 套件 25 个 skill 各建一个 junction 指向 `~/.claude/skills/<同名>`：
  `ask-matt, code-review, codebase-design, diagnosing-bugs, domain-modeling, grill-me, grill-with-docs, grilling, handoff, implement, improve-codebase-architecture, prototype, research, resolving-merge-conflicts, setup-matt-pocock-skills, tdd, teach, to-questionnaire, to-spec, to-tickets, triage, wait-what, wayfinder, wizard, writing-for-agents`
- **排除**：`context7-mcp` 与 `gitnexus-*`（8 个目录，非 Matt 套件，且已通过 `~/.agents/skills` 被 DSH 发现，无需重复映射）。
- 验证：`skill` 工具实际加载 `grilling` 成功，基目录解析为 `C:\Users\lenovo\.dsh\skills\grilling`；会话 skill 目录热更新，11 个 model 可调用 skill 立即可用。
- 预期行为：14 个带 `disable-model-invocation: true` 的 skill（ask-matt、implement、grill-*、to-*、triage、wayfinder 等）不出现在模型自动目录，但仍可被点名调用——这是 Matt 的原设计（Claude 斜杠命令式入口），不是故障。

## 四、坑位记录

1. **Windows PowerShell 5.1 的 `Remove-Item -Recurse` 对 junction 会钻进目标删真文件**；pwsh 7 已修复。清理链接用 `rmdir`（不带 `/s`）或 pwsh 7 的 `Remove-Item`。
2. 删链接 ≠ 删数据：删 junction 条目只删指针，目标无损；但**通过**链接路径删文件是真删。
3. 目标目录被移走（如卸载重装 Claude 插件换了目录名）→ 链接悬空，DSH 侧访问报错；原路径重建则自动恢复。
4. junction 是单向指针：若某天把 `~/.dsh/skills/<name>` 换成真实目录，两边即分裂为两份独立拷贝。
5. skill 正文里互相引用 `/grill-with-docs`、`/handoff` 是 Claude 斜杠命令语法，DSH 无对应物；流程本身可用，跨 skill 引用按名字理解即可。

## 五、M2 自动化

`/import-agents skills` 子命令将把第三节的手工流程程序化：

1. 读 `~/.claude/skills` 与 `~/.dsh/skills` 各自的一级目录清单（排除 marketplace 元数据、非 skill 条目）。
2. 计算差异（缺失 / 多余 / 同名但非 junction）。
3. 预览：列出将创建的 junction 与将忽略的条目（`disable-model-invocation` 标注）。
4. 应用：`New-Item -ItemType Junction`（宿主侧 Node 有完整 OS 权限），已存在则跳过。
5. 失败（权限、路径占用）逐条报告，不中断整体。
