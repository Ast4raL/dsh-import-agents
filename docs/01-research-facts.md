# 01 · DSH 插件机制硬事实调研

> 调研方式：只读检查本机 DSH 安装（`@deepseek-ai/dsh@0.1.0-rc.6`，位于 `C:\Users\lenovo\AppData\Local\npm-cache\_npx\1e7f6d9597241db0\node_modules\@deepseek-ai`）与用户主目录 `C:\Users\lenovo\.dsh`。每条结论附源码证据。部分结论由后台调研 agent 产出，部分由主会话亲自复核。

## 0. 问题起源

会话中发现：`context7-mcp` skill 出现在 DSH 的可用技能目录里，但其依赖的 MCP 工具（`resolve-library-id`、`query-docs`）在 DSH 中报 `unknown tool`。根因链：

1. DSH 通过 `~/.agents/skills`（user-agents 根）扫描到了 skill 的 SKILL.md——这只注入"说明书"。
2. skill 依赖的 MCP server 只注册在 Claude Code 的 `~/.claude.json`（`mcpServers`），DSH 不读该文件。
3. DSH 自己的 MCP 接入方式是 `@deepseek-ai/dsh-mcp-client` 插件行，本机 web profile 的 `cordis.patch.yml` 为空数组，一个 server 都没注册。

→ 结论：**skill 文件跨 agent 共享（格式兼容），MCP 配置不共享（各家记账格式不同、互不读取）。** 这正是本插件要填的缺口。

## 1. 第三方插件如何注册进 profile

- `dsh plugin` 命令 = **转发 pnpm + 事后对账**（`dsh\lib\plugin-*.js:101-127`：`spawnSync("pnpm", args, {cwd: profileDir})`，exit 0 后 `reconcilePlugins()`）。
- 两条注册路线（`dsh\lib\plugin-*.js:46-78`）：
  - **bundle 层**：包声明 `dsh.bundle.patch` → `dsh plugin add` 后自动进 `dsh.profile.bundles`；
  - **普通插件**：只作为依赖装进 profile 的 `node_modules`，用户须在 `cordis.patch.yml` 里 `- insert:` 一行 `{id, name, config}`。
- 解析：profile 自身 `node_modules` 优先，Node 父目录向上查找（`profiles\web\pnpm-workspace.yaml`：`packages: [.]` + `nodeLinker: hoisted`；`dsh-app-boot\lib\index.js:409-438` 维护 `$DSH_HOME/profiles/node_modules` 的内置包符号链接兜底）。
- 对插件设计的影响：**走普通插件路线最省事**（见 ADR-013）。

## 2. dsh-mcp-client 不支持运行时编程式注册

- MCP server **只能通过 cordis 配置行静态实例化**，每个 server 一个插件实例（`dsh-mcp-client\README.md:9`）。
- 该插件消费的服务只有 `ctx.tools`（`README.md:73-77`），**不存在** `ctx.registerMcpServer(...)` 之类的运行时 API。
- 插件入口 `apply(ctx, config)` 是命名导出（`lib\index.js:527-610`），理论可被 `import { apply }` 动态挂载，但这是未文档化的私有路径（`serverName` 记账按 `ctx.root` WeakMap），不采用。
- 对插件设计的影响：**定调"生成配置"而非"运行时挂载"**——我们插件把翻译好的 `dsh-mcp-client` 行写进 patch 文件，交给 HMR 生效。

## 3. 运行中写 cordis.patch.yml 会热生效（web 下也成立）

- launcher 启动后若 `hmr` 服务不存在，就**现场补建一个 `root: []` 的 hmr**（只做精确路径 config 监听，不做模块源码监听），再 `watchUserPatches` 注册 profile patch 与 home patch（`dsh\lib\profile-boot-*.js:256-273`）。
- 文件变化 → 重读 → 事务性重新应用整个 patch 列表 → 受影响插件行 dispose 再重建，即 mcp-client 文档所说"编辑配置项触发断开+重连"（`cordis-plugin-hmr\lib\index.js:118-166,240-266`；`cordis-plugin-loader\src\config\entry.ts:142-246`）。
- web profile 禁用了**模块源码级** HMR（`dsh-web-app\cordis.patch.yml:21-23`，`- id: hmr / disabled: true`），但 launcher 补建的 `root:[]` hmr 保住了 **config 监听**。
- 无 `ctx.reload()` 之类的单一程序化重载 API；最接近的可编程表面是 `ctx.loader.create/update/remove` 与 `entry.update()/refresh()`。
- 对插件设计的影响：**写文件即应用，无需也不应自调 reload**。落盘为准，不做"内存态即时预览"。

## 4. 插件 UI 挂载点：设置页被白名单挡住，/命令完全开放

- **设置页**：第三方插件要暴露设置卡片需要浏览器半边（`dsh.client` 包 + `exports["./client"]`），且 **api-proxy Host allowlist 限制**——`dsh-client-ui-settings-plugins\README.md:38` 明说不在白名单的 namespace 返回 `settings-not-exposed`，仓库外分发的插件不修改 host 源码无法自助暴露。
- **`/命令`**：`ctx.commands.register(definition)` 宿主侧零门槛，web 的 command surface（ui-commands）直接走它（`dsh-commands\README.md:9`）。
- `dsh-host-plugin-inventory` 是只读的，不能增删改插件（`README.md:22`）。
- 对插件设计的影响：**v1 UX 只能走命令 + 会话交互**（见 ADR-010）。

## 5. 插件打包规范

- 可被 profile 引用的包只需标准 npm 字段：`name`/`version`/`type: "module"`/`main`（或 `exports` 含 `./package.json`）。
- cordis 插件导出三种合法形态：函数 `(ctx, config)`、类（Service 子类）、对象 `{apply(ctx, config)}`；可带 `name`/`inject`/`Config`/`provide`（`cordis\src\registry.ts:91-133,316-336`）。loader 的 `unwrapExports` 兼容 default 与命名导出（`cordis-plugin-loader\src\index.ts:191-199`）。
- patch 行的 `name` 字段 = **模块 specifier**（npm 包名 / 子路径 / 相对路径），从 profile baseUrl 经 Node 解析，profile `node_modules` 优先（`cordis-plugin-loader\src\config\tree.ts:145-162`）。
- 参考形态：`dsh-mcp-client\package.json`（`type:module` + `main:lib/index.js` + 命名导出 `{Config, apply, inject, name}`）。`dsh` 字段（bundle manifest）只有 bundle 需要，普通插件不需要。
- 对插件设计的影响：我们按 mcp-client 同款打包（见 ADR-013）。

## 6. 凭证处理惯例

- DSH 凭证统一走 `ctx.credentials` 服务（`dsh-credentials`），落盘实现 `dsh-credentials-local`，存储位置 `$DSH_HOME/.credentials.yaml`（文件权限 0600/0700）。四层优先级：`env` > `.credentials.yaml` > 项目 `.env` > 用户 `.env`。
- patch 文件里 `!!js process.env.X` **合法且被官方大量使用**（`dsh-base\cordis.patch.yml` 多处；`dsh-mcp-client\README.md:20,29` 正是 `GITHUB_TOKEN: !!js process.env.GITHUB_TOKEN` 惯例）。
- 对插件设计的影响：**生成行一律用 env 引用，绝不内联明文 token**（见 ADR-005、ADR-012）。

## 7. 主会话亲自复核的补充事实

| 事实 | 证据 | 影响 |
|---|---|---|
| patch 方言只有 `insert` 与 override 两种指令，**没有 include 引用** | `dsh-app-boot\lib\index.js:57-106`（`applyEntryPatches`） | 生成内容必须写进 patch 文件本体 → 托管区段方案（ADR-009） |
| 命令定义形状 | `dsh-commands\lib\types\index.d.ts:13-40`（`CommandDefinition`/`CommandInvocation`/`CommandResult`）；`ctx.commands` 由模块增强注入（`lib\types\index.d.ts:48-52`） | 命令 handler 的代码按此形状编写 |
| `!!js` YAML 方言实现 | `dsh-app-boot\lib\index.js:15-28`（`JsExpr` = `tag:yaml.org,2002:js`） | `src/managed-section.ts` 照搬该实现，保证生成文件与 DSH 解析器完全兼容 |
| 官方 peer 版本惯例 | `dsh-mcp-client\package.json`：`@deepseek-ai/cordis: ^4.0.1`（**不是 rc 系列**）、dsh-* 包 `^0.1.0-rc.6`；本机实际版本 cordis@4.0.1、dsh-*@0.1.0-rc.6 | 修正脚手架 peer 范围（提交 `3a21805`） |

## 8. 三个定调结论

1. **生成配置，不运行时挂载**（事实 2）。
2. **写文件即生效，落盘为准**（事实 3）。
3. **命令通道，不做设置页**（事实 4；第三方设置页受 api-proxy 白名单限制）。
