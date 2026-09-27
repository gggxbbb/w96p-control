# Issue 跟踪约定

本项目使用 `gggxbbb/w96p-control` 的 GitHub Issues 保存问题、需求文档和调查任务，统一通过 `gh` CLI 操作。在仓库内运行时，`gh` 可根据 Git 远程地址识别目标仓库；操作前可用 `git remote -v` 核对。

## 常用操作

| 操作 | 命令 |
| --- | --- |
| 创建 Issue | `gh issue create --title "标题" --body-file issue.md` |
| 阅读正文和评论 | `gh issue view <number> --comments` |
| 列出开放的 Issue | `gh issue list --state open` |
| 添加评论 | `gh issue comment <number> --body-file comment.md` |
| 添加标签 | `gh issue edit <number> --add-label "标签"` |
| 移除标签 | `gh issue edit <number> --remove-label "标签"` |
| 关闭 Issue | `gh issue close <number> --comment "处理结果"` |

多行正文先写入 UTF-8 文件，再用 `--body-file` 传入，保留换行和代码格式。占位参数需要替换为实际值。

需要结构化数据时，可执行：

```bash
gh issue list --state open --json number,title,body,labels,comments
```

按任务需要添加 `--label` 或调整 `--state`，再使用 `--jq` 筛选。标签含义见 [分诊标签](triage-labels.md)。

技能要求“发布到 Issue 跟踪器”时，创建 GitHub Issue；要求“获取相关工单”时，读取对应 Issue 及评论。执行写操作仍须遵守当前任务授权。

## Pull Request 的处理范围

**PRs as a request surface: no.**

当前不把外部 Pull Request（PR）作为需求分诊入口。保留上面的标志供技能识别。若项目以后启用该流程，再使用 `gh pr` 对应命令读取正文、差异、评论和标签。

GitHub 的 Issue 与 PR 共用编号空间。仅有 `#42` 这类编号时，可先尝试 `gh pr view 42`，再尝试 `gh issue view 42` 确认类型。

启用外部 PR 分诊后，使用 `gh pr list` 获取 `authorAssociation`，仅保留 `CONTRIBUTOR`、`FIRST_TIME_CONTRIBUTOR` 和 `NONE`，排除 `OWNER`、`MEMBER` 和 `COLLABORATOR`。差异使用 `gh pr diff <number>` 查看。

## Wayfinder 调查任务

`wayfinder` 用一个地图 Issue 管理多个子任务。

| 对象或动作 | 约定 |
| --- | --- |
| 地图 | 使用 `wayfinder:map` 标签，正文保存笔记、已有决策和待调查问题 |
| 子任务 | 关联为地图的 GitHub 子 Issue，使用 `wayfinder:research`、`wayfinder:prototype`、`wayfinder:grilling` 或 `wayfinder:task` 标签 |
| 领取 | 使用 `gh issue edit <number> --add-assignee @me`，作为领取任务时的首次写操作 |
| 完成 | 添加调查结论评论，关闭子任务，并在地图的决策部分补充摘要与链接 |

未启用子 Issue 功能时，在地图正文中用任务列表链接子任务，并在子任务开头写入 `Part of #<map>`。

阻塞关系优先使用 GitHub 原生 Issue 依赖。添加依赖的命令模板如下：

```bash
gh api --method POST repos/<owner>/<repo>/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>
```

`issue_id` 使用阻塞 Issue 的数据库 ID，不是页面编号或 `node_id`。可通过以下命令获取：

```bash
gh api repos/<owner>/<repo>/issues/<number> --jq .id
```

依赖功能不可用时，在子任务正文写入 `Blocked by: #<number>`。选择下一个任务时，仅检查地图下仍开放的子任务，排除已分配或仍被开放 Issue 阻塞的任务，再按地图顺序领取第一项。原生依赖可通过 `issue_dependencies_summary.blocked_by` 判断；文本依赖需要逐项确认阻塞 Issue 已关闭。
