# 03 · awesome-dsh-plugin 收录规范笔记

> 来源：`awesome-dsh-plugin/awesome-dsh-plugin` 仓库 `contributing.md`（用户本地副本 `D:\MyCode\personal\sandbox\dshpg\contributing.md` 通读整理）。用途：校准本项目"将来进列表"的约束，避免发布时返工。

## 一、收录要求（Requirements）

1. **可安装性（硬门槛）**：仓库 `package.json` 必须声明 `dsh.bundle` manifest——这是 `dsh plugin add` 能装的前提。**最常见被拒原因：只声明了 `dsh.client`。** 完整示例：
   ```jsonc
   { "dsh": { "bundle": { "patch": "./cordis.patch.yml" } } }
   ```
   monorepo 根包或子包声明均可。
2. **真实代码**：占位、抢注名、纯 README 仓库不收。
3. **仓库年龄**：创建满 1 天、提交 ≥ 10（CI 自动检查，硬性门槛）。
4. **活跃维护**：定期扫描移除消失/归档/长期停更的条目。
5. **`dsh-plugin` topic** 加到仓库。
6. **描述规范**：只说功能、无营销词；**必须属实**（评审对照代码核对数字与 API 名，夸大是主要打回原因）。
7. **分类**：从 `ui usage theme model session memory tools vision skill workflow notify dev market fun` 中选最贴合的；选不准维护者直接改，不会打回。

## 二、评审流程

- **CI 是前置条件，不是结论**：CI 检查 `dsh.bundle`、仓库年龄/提交数、`awesome-lint` + 站点构建（双语一致性等）。
- **维护者实际阅读目标仓库**，看五点：
  1. 代码是否与条目声明一致（含描述里的数字与 API 名）；
  2. 分类是否合理（不因分类打回）；
  3. 是否真实可用的代码；
  4. 是否与已有条目重复——规则不是先来后到，**是谁更好**（停更/恶意/有缺陷的条目会被移除）；
  5. 源码是否有可疑之处（混淆、凭据外传、异常安装行为）——**只是常识检查，不是安全审计**。
- 被打回会以 PR 评论明确指出改什么；**改好那一行即可收录**。

## 三、安装体验（推荐项）

- 发布 npm 包：预构建安装免 `allowBuilds` 构建授权。
- 不发 npm：给 GitHub Release 附预构建 tarball，条目用可选 `tarball:` 字段指向（**必须**是 GitHub 自家托管的 https `.tgz`）。
- `@deepseek-ai/*` 官方包用 `peerDependencies`，且 **peer 范围必须带显式预发布分支**：
  ```jsonc
  // ❌ 看起来很宽，但静默排除所有 0.1.0-* 预发布（ERESOLVE）
  "peerDependencies": { "@deepseek-ai/dsh-tools": ">=0.0.1-rc.1 <0.2.0" }
  // ✅ 在 0.1.0 元组上带预发布标签的显式分支
  "peerDependencies": { "@deepseek-ai/dsh-tools": ">=0.0.1-rc.1 <0.1.0 || >=0.1.0-rc.1 <0.2.0-0" }
  ```
  （本项目的落地写法见 ADR-013：官方惯例 `^0.1.0-rc.6` 即满足此规则。）

## 四、条目提交格式

```yaml
url: https://github.com/owner/repo        # 必须与仓库完全一致
name: owner/repo
category: tools                           # 本项目拟用 tools（dev 备选）
description:
  en: One-line description ending with a period.
  zh: 一句话描述，以句号结尾。            # 可选，维护者会补
```

- 只有 `description.en` 必填；描述含 `: ` 必须加引号。
- 一个插件一个 YAML 文件（`data/plugins/<owner>__<repo>.yml`），README 由脚本生成、禁止手改。
- 截图（可选）：1-8 张，必须是 GitHub 托管的 https 图片，放在自己仓库 `assets/`。

## 五、对本项目的映射

| 规范项 | 当前状态 | 发布前动作 |
|---|---|---|
| C-001 `dsh.bundle` manifest | 未声明（普通插件阶段不需要） | 发布前补 manifest + 根目录 cordis.patch.yml |
| C-002 peer 预发布分支 | ✅ 已按官方惯例（提交 `3a21805`） | — |
| C-003 描述属实 | ✅ README 只写实际功能 | 提条目前逐句对照代码核一遍 |
| C-004 无凭据外传 | ✅ 结构性保证（零持证、零外联） | 提条目前做一次"可疑行为"自查 |
| C-005 仓库门槛 | 仓库今日创建，当前 3 commits | 保持小步提交 ≥10；满 1 天再提 PR；加 `dsh-plugin` topic |
| 分类 | — | 拟 `tools`（导入/导出工具属性最贴切），不纠结（维护者会改） |
| 安装体验 | 未发布 | 优先 npm 发布；备选 GitHub Release tarball |
| 截图 | 无 | 可选：`/import-agents preview` 输出截图放 `assets/` |
