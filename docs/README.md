# Auto Clock-In Docs

这是 WeLink 自动打卡助手项目的文档目录。

## 文档结构

建议优先阅读顺序：

1. [requirements.md](./requirements.md)：需求文档，说明项目要做什么、不做什么、验收标准和风险边界。
2. [user-guide.md](./user-guide.md)：使用与部署指南，说明 AutoJs6 安装、权限、脚本导入、定时、服务器同步。
3. [development-tasks.md](./development-tasks.md)：开发任务列表，跟踪当前完成情况和后续迭代。
4. [calendar-api-research.md](./calendar-api-research.md)：节假日接口调研，记录接口选型和接入建议。
5. [diagnostic-results.md](./diagnostic-results.md)：诊断结果记录，保存 WeLink 包名、Activity、页面文字等实测信息。

## 当前推荐运行方式

推荐手机端定时运行：

```text
sync_and_run_welink_clock.js
```

它会先从服务器拉取最新版：

```text
welink_clock.js
```

然后立即执行打卡流程。

推荐定时配置：

```text
每天 08:55 前后 4 分钟随机运行 sync_and_run_welink_clock.js
每天 19:30 前后 10 分钟随机运行 sync_and_run_welink_clock.js
```

## 当前核心流程

```text
判断今天是否工作日
  -> 非工作日或接口失败则跳过
  -> 打开 WeLink
  -> 点击“办公”
  -> 点击“我的考勤”
  -> 等待约 10 秒
  -> 如果看到“更新打卡时间”，认为已打卡，直接结束
  -> 如果看到精确文字“打卡”，点击打卡
  -> 完成后回到桌面，关闭 WeLink 前台页面
```

## 已确认信息

```text
WeLink 包名：com.huawei.welink
WeLink Activity：huawei.w3.MainActivity
```

## 文档整理说明

早期阶段文档已经合并到：

```text
requirements.md
user-guide.md
development-tasks.md
calendar-api-research.md
diagnostic-results.md
```

后续新增内容优先维护这几份文档，避免阶段文档继续散落。
