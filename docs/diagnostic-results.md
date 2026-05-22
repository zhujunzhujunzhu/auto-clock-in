# 诊断结果记录

## 2026-05-09：WeLink 应用信息

通过 `scripts/scan_welink_text.js` 确认：

```text
Package: com.huawei.welink
Activity: huawei.w3.MainActivity
Text node count: 5
```

后续脚本中的 WeLink 包名使用：

```js
const WELINK_PACKAGE = "com.huawei.welink";
```

## 2026-05-09：首页扫描结果

扫描到的底部导航和页面文字：

```text
0 | 应用中心 | 190,157,486,257
1 | 消息 | 122,2690,190,2736
2 | 办公 | 436,2690,504,2736
3 | 通讯录 | 734,2690,836,2736
4 | 邮件 | 1064,2690,1132,2736
```

结论：

```text
1. WeLink 包名已确认。
2. WeLink 主 Activity 已确认。
3. 无障碍文字识别正常。
4. 底部“办公”tab 可识别。
```

## 2026-05-09：考勤入口确认

用户确认实际路径：

```text
办公 -> 我的考勤 -> 等待约 10 秒 -> 考勤打卡页面
```

关键文案：

```text
办公
我的考勤
打卡
更新打卡时间
```

当前逻辑：

```text
未打卡状态：页面显示“打卡”，点击后可完成打卡。
已打卡状态：页面显示“更新打卡时间”，脚本应跳过，避免误点。
```

## 需要继续补充

后续实测时继续记录：

```text
1. 未打卡状态点击“打卡”后是否有二次确认弹窗。
2. 打卡成功后是否一定出现“更新打卡时间”。
3. 网络慢时“我的考勤”页面实际加载耗时。
4. 定时任务在亮屏 / 息屏 / 锁屏状态下的表现。
5. WeLink 更新后关键文字是否变化。
```

## 2026-05-21：端到端手工验收

本次验收覆盖 Worker 后台、AutoJs6 脚本分发与上报、以及 uni-app 手机端页面。

本地流程：

```text
1. 运行 worker/scripts/seed-local-user.mjs 生成本地测试账号。
2. 启动 Cloudflare Worker 本地服务。
3. 运行 npm run test:all。
4. 运行 npm --prefix worker test。
5. 运行 npm --prefix mobile run build:h5。
6. 检查 scripts/welink_clock.js 与脚本同步入口可正常加载。
7. 在手机端导入并执行 AutoJs6 脚本。
8. 用手机端页面完成登录、查看记录、查看详情、手工修正。
```

结果：

```text
1. Worker 认证、记录、报表、脚本分发接口可用。
2. AutoJs6 拉取最新脚本、上报记录、重试队列流程可用。
3. uni-app 手机端可完成登录、记录列表、详情查看、手工修正。
4. 本地种子账号与开发环境可重复初始化。
5. 当前没有阻塞收尾的问题。
```
