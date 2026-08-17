# dsh-import-agents 工程文档

本目录是项目从立项到实现的全过程留痕：调研证据、架构决策、发布约束、本机操作记录。

| 文档 | 内容 |
|---|---|
| [01-research-facts.md](01-research-facts.md) | DSH 插件机制的硬事实调研（附源码证据行号）与问题起源 |
| [02-adr.md](02-adr.md) | 架构决策记录：13 项 grill 决策 + 5 项发布约束，含理由与影响 |
| [03-awesome-submission.md](03-awesome-submission.md) | awesome-dsh-plugin 收录评审规范笔记及其对本项目的约束映射 |
| [04-skills-mapping.md](04-skills-mapping.md) | skills 跨 agent 映射方案：junction 原理、已执行操作、坑位、M2 自动化 |
| [05-milestones.md](05-milestones.md) | M1/M2/M3 里程碑、验收标准、当前状态 |
| [06-environment-log.md](06-environment-log.md) | 本机操作留痕：junction 清单、仓库提交历史、待办事项 |

**开发主线的四件套在 [`../spec/`](../spec/)（spec.md / plan.md / task.md / checklist.md）**——日常开发以 spec/ 为准，本目录是调研与决策的完整留痕。

阅读顺序即上表顺序：先看事实（01），再看决策（02、03），最后看落地（04、05、06）。
