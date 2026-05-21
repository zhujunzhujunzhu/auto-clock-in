# WeLink 自动打卡助手需求文档

## 1. 背景

用户希望实现一个自用型 Android 自动化工具，在指定时间自动打开 WeLink 并完成考勤打卡。

最初考虑开发原生 Android 应用，但普通 Android App 无法直接稳定操控其他 App 页面。最终确定使用开源 Auto.js 生态工具，通过无障碍服务完成自动化操作。

当前选型：

```text
运行工具：AutoJs6
目标应用：WeLink
自动化方式：无障碍服务 + 控件文字识别 + 点击操作
```

## 2. 项目目标

项目目标是实现一个基于 AutoJs6 的 WeLink 自动打卡助手，支持：

```text
1. 自动打开 WeLink。
2. 自动进入“办公 -> 我的考勤”页面。
3. 未打卡时点击“打卡”按钮。
4. 已打卡时识别“更新打卡时间”，避免误点。
5. 每天早上 08:55 前后 4 分钟、晚上 19:30 前后 10 分钟随机自动执行。
6. 支持从服务器拉取最新版脚本，避免通过微信手动传输。
7. 支持后续接入外部日历接口，节假日或非工作日跳过打卡。
```

## 3. 非目标

本项目不实现以下能力：

```text
1. 不绕过 WeLink 的定位校验。
2. 不绕过公司 Wi-Fi、蓝牙、人脸、指纹等打卡规则。
3. 不伪造 GPS 或其他环境条件。
4. 不保证 WeLink 页面改版后仍然 100% 可用。
5. 不优先制作上架应用商店的正式 Android App。
```

## 4. 运行环境

手机端推荐使用：

```text
AutoJs6
```

备选：

```text
AutoX.js / OpenAutojs
```

AutoJs6 需要开启：

```text
1. 无障碍服务
2. 悬浮窗权限
3. 通知权限
4. 后台运行权限
5. 自启动权限
6. 忽略电池优化
```

WeLink 需要保持：

```text
1. 定位权限正常
2. 通知权限正常
3. 如公司规则需要，蓝牙 / Wi-Fi / 附近设备权限正常
```

## 5. 锁屏与息屏要求

脚本可尝试唤醒屏幕：

```js
device.wakeUpIfNeeded();
```

但如果手机处于密码、图案、指纹、人脸锁屏状态，脚本通常无法稳定解锁并操作 WeLink。

建议：

```text
1. 优先测试亮屏未锁屏状态。
2. 如需息屏执行，手机应避免进入深度休眠。
3. 如锁屏阻碍自动化，可采用“定时提醒 + 手动解锁后自动执行”的半自动方案。
4. 如短期测试需要，可临时关闭锁屏密码；长期关闭锁屏存在安全风险。
```

## 6. 已确认 WeLink 信息

通过诊断脚本确认：

```text
WeLink 包名：com.huawei.welink
WeLink Activity：huawei.w3.MainActivity
```

当前主流程：

```text
打开 WeLink
  -> 点击底部“办公”tab
  -> 点击“我的考勤”
  -> 等待约 10 秒进入考勤打卡页面
  -> 如果未打卡，页面存在“打卡”按钮
  -> 点击“打卡”完成打卡
```

已打卡状态：

```text
页面显示“更新打卡时间”
```

脚本应避免点击“更新打卡时间”，防止误触更新打卡。

## 7. 功能需求

### 7.1 打开 WeLink

脚本通过包名打开 WeLink：

```js
app.launchPackage("com.huawei.welink");
```

如果系统弹出：

```text
“AutoJs6”想要打开“WeLink”
```

脚本应尝试自动点击“允许”。用户首次使用时也可以手动允许，如系统提供“不再询问 / 记住选择”，建议勾选。

### 7.2 进入考勤页面

脚本应依次点击：

```text
办公
我的考勤
```

进入“我的考勤”后等待约 10 秒，用于等待页面加载。

### 7.3 打卡判断

进入考勤页面后：

```text
1. 如果发现“更新打卡时间”，认为当前已经打过卡，直接结束。
2. 如果发现精确文字“打卡”，点击该按钮。
3. 如果未发现“打卡”，震动提醒用户手动检查。
```

脚本只应点击精确文字“打卡”，不应点击“更新打卡时间”。

### 7.4 定时执行

目标执行时间：

```text
每天 08:55 前后 4 分钟随机
每天 19:30 前后 10 分钟随机
```

推荐方式：

```text
AutoJs6 内置定时任务
```

推荐配置：

```text
每天 08:55 前后 4 分钟随机运行 sync_and_run_welink_clock.js
每天 19:30 前后 10 分钟随机运行 sync_and_run_welink_clock.js
```

备选方式：

```text
scheduled_sync_and_run_welink_clock.js 常驻运行
```

注意：脚本内定时依赖 AutoJs6 常驻后台，如果系统杀后台，定时会失效。

### 7.5 服务器同步

目标流程：

```text
电脑修改脚本
  -> 上传到服务器
  -> 手机脚本从服务器拉取最新版
  -> 保存到本地
  -> 执行最新版脚本
```

服务器目录建议：

```text
/auto-clock-in/scripts/
  welink_clock.js
  check_current_app.js
  scan_welink_text.js
```

手机本地目录：

```text
/sdcard/auto-clock-in/scripts/
```

同步脚本：

```text
update_from_server.js：只拉取脚本，不执行。
sync_and_run_welink_clock.js：拉取最新版 welink_clock.js 后立即执行。
scheduled_sync_and_run_welink_clock.js：常驻定时，按时间拉取并执行。
```

### 7.6 外部日历接口

后续需要支持调用外部日历接口判断当天是否需要打卡。当前推荐接口见 [calendar-api-research.md](./calendar-api-research.md)。

目标逻辑：

```text
执行脚本
  -> 调用外部日历接口
  -> 判断今天是否工作日
  -> 如果是节假日 / 周末 / 非工作日，跳过打卡
  -> 如果是工作日，继续执行 WeLink 打卡流程
```

推荐使用 APIsBO：

```text
GET https://api.apisbo.com/holidays/date/{date}
```

示例返回：

```json
{
  "code": 0,
  "msg": "success",
  "data": {
    "date": "2025-01-06",
    "isHoliday": false,
    "isWorkday": true,
    "holiday": null,
    "dayOfWeek": 1
  }
}
```

推荐容错策略：

```text
接口成功且明确 isWorkday=false：跳过打卡。
接口失败 / 超时 / 返回异常：跳过当天处理。
```

原因：漏打卡风险高于节假日多执行一次脚本。

## 8. 已产出脚本

```text
scripts/check_current_app.js
scripts/scan_welink_text.js
scripts/welink_clock.js
scripts/update_from_server.js
scripts/sync_and_run_welink_clock.js
scripts/scheduled_sync_and_run_welink_clock.js
```

## 9. 验收标准

基础脚本验收：

```text
1. AutoJs6 可以正常运行脚本。
2. 脚本可以打开 WeLink。
3. 脚本可以点击“办公”。
4. 脚本可以点击“我的考勤”。
5. 脚本可以进入考勤打卡页面。
6. 已打卡状态下识别“更新打卡时间”并停止。
7. 未打卡状态下识别“打卡”并点击。
8. 找不到按钮时震动提醒。
```

定时验收：

```text
1. 08:55 前后 4 分钟随机窗口能自动触发。
2. 19:30 前后 10 分钟随机窗口能自动触发。
3. 手机亮屏未锁屏状态下能完整执行。
4. 息屏状态下能尝试唤醒屏幕。
5. 如果锁屏阻碍操作，应有半自动替代方案。
```

服务器同步验收：

```text
1. 手机浏览器可以访问服务器上的 welink_clock.js。
2. update_from_server.js 可以下载脚本到手机本地目录。
3. sync_and_run_welink_clock.js 可以先下载再执行。
4. AutoJs6 定时任务可以运行 sync_and_run_welink_clock.js。
```

日历接口验收：

```text
1. 工作日返回 isWorkday=true 时继续打卡。
2. 节假日或周末返回 isWorkday=false 时跳过打卡。
3. 接口失败时跳过当天处理。
4. 跳过或继续执行时有日志输出。
```

## 10. 风险与限制

```text
1. WeLink 页面改版可能导致文字匹配失效。
2. 手机系统可能关闭 AutoJs6 的无障碍服务。
3. 后台运行可能被手机管家或省电策略杀掉。
4. 锁屏密码可能阻止脚本操作 WeLink。
5. 网络慢时可能导致页面加载超时。
6. 未打卡页面如果出现二次确认弹窗，需要补充弹窗处理。
7. 服务器同步属于远程代码更新，应保证服务器可信。
```

## 11. 后续迭代

推荐后续开发顺序：

```text
1. 实测 welink_clock.js 的已打卡状态。
2. 实测 welink_clock.js 的未打卡状态。
3. 配置服务器真实地址。
4. 实测 sync_and_run_welink_clock.js。
5. 配置早晚随机窗口定时任务。
6. 接入外部日历接口。
7. 增加执行日志文件。
8. 增加失败通知或响铃提醒。
9. 增加常见弹窗处理。
```
