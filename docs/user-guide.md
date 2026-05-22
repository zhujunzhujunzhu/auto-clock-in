# 使用与部署指南

## 1. 安装 AutoJs6

推荐使用 AutoJs6。

下载地址：

```text
https://github.com/SuperMonster003/AutoJs6/releases
```

优先选择：

```text
autojs6-*-universal-*.apk
```

如果想下载更小的包，大多数现代 Android 手机可选：

```text
autojs6-*-arm64-v8a-*.apk
```

不建议普通手机选择：

```text
x86
x86_64
```

这些通常用于模拟器或特殊设备。

## 2. 开启权限

AutoJs6 需要开启：

```text
1. 无障碍服务
2. 悬浮窗权限
3. 通知权限
4. 后台运行权限
5. 自启动权限
6. 忽略电池优化
```

常见入口：

```text
无障碍服务：设置 -> 辅助功能 / 无障碍 -> 已安装的服务 -> AutoJs6
悬浮窗权限：设置 -> 应用 -> AutoJs6 -> 显示在其他应用上层
通知权限：设置 -> 应用 -> AutoJs6 -> 通知
后台运行：设置 -> 电池 -> 应用后台管理 -> AutoJs6 -> 允许后台运行
自启动：手机管家 / 应用启动管理 -> AutoJs6 -> 允许自启动
忽略电池优化：设置 -> 电池 -> 电池优化 -> AutoJs6 -> 不优化
```

WeLink 需要确认：

```text
定位权限正常
通知权限正常
如公司规则需要，蓝牙 / Wi-Fi / 附近设备权限正常
```

## 3. 脚本说明

当前脚本：

```text
scripts/check_current_app.js
scripts/scan_welink_text.js
scripts/welink_clock.js
scripts/update_from_server.js
scripts/sync_and_run_welink_clock.js
scripts/scheduled_sync_and_run_welink_clock.js
```

用途：

```text
check_current_app.js：确认当前应用包名和 Activity。
scan_welink_text.js：扫描当前页面可识别文字和坐标。
welink_clock.js：执行一次 WeLink 打卡流程。
update_from_server.js：从服务器拉取脚本，但不执行。
sync_and_run_welink_clock.js：从服务器拉取最新版 welink_clock.js，然后立即执行。
scheduled_sync_and_run_welink_clock.js：常驻运行，到早晚随机窗口自动拉取并执行。
```

## 4. 基础打卡脚本使用

在 AutoJs6 中导入或新建：

```text
welink_clock.js
```

运行后流程：

```text
打开 WeLink
  -> 处理“允许打开 WeLink”弹窗
  -> 点击“办公”
  -> 点击“我的考勤”
  -> 等待约 10 秒
  -> 已打卡则识别“更新打卡时间”并结束
  -> 未打卡则点击精确文字“打卡”
```

建议先在已打卡状态测试，确认脚本不会误点“更新打卡时间”。

## 5. 定时运行

推荐使用 AutoJs6 内置定时任务。

推荐配置：

```text
每天 08:55 前后 4 分钟随机运行 sync_and_run_welink_clock.js
每天 19:30 前后 10 分钟随机运行 sync_and_run_welink_clock.js
```

如果不使用服务器同步，也可以直接定时运行：

```text
welink_clock.js
```

但后续每次修改脚本都需要重新同步到手机。

## 6. 脚本内定时

如果希望“脚本自己定时”，可以运行：

```text
scheduled_sync_and_run_welink_clock.js
```

它会常驻运行，并在每天：

```text
08:55 前后 4 分钟随机
19:30 前后 10 分钟随机
```

拉取最新版 `welink_clock.js` 后执行。

注意：脚本内定时依赖 AutoJs6 常驻后台。如果手机系统杀后台，定时会失效。稳定性优先时，仍推荐 AutoJs6 内置定时任务。

## 7. 服务器同步

服务器上放静态文件即可。

推荐目录：

```text
/auto-clock-in/scripts/
  welink_clock.js
  check_current_app.js
  scan_welink_text.js
```

手机端脚本需要修改：

```js
const REMOTE_BASE_URL = "https://example.com/auto-clock-in/scripts";
```

改成你的真实地址，例如：

```js
const REMOTE_BASE_URL = "http://your-server-ip:8080/scripts";
```

验证方式：

```text
手机浏览器能打开 http://your-server-ip:8080/scripts/welink_clock.js
```

即可说明手机可以拉取脚本。

## 8. Cloudflare Worker 本地初始化

Worker 后台位于 `worker/`。本地开发建议按下面顺序执行：

```powershell
cd worker
npm install
npm run d1:migrate:local
node scripts/seed-local-user.mjs
npm run dev
```

`seed-local-user.mjs` 会写入一组固定的本地开发数据，并在结束时输出可直接复制的配置值：

```json
{
  "workerBaseUrl": "http://127.0.0.1:8787",
  "username": "admin",
  "password": "dev-admin-password-2026-05-21",
  "deviceId": "phone-main",
  "reportKey": "dev-report-key-2026-05-21"
}
```

AutoJs6 的配置文件是：

```text
/sdcard/auto-clock-in/config.json
```

内容需要与 Worker 保持一致，至少包括：

```json
{
  "workerBaseUrl": "http://127.0.0.1:8787",
  "deviceId": "phone-main",
  "reportKey": "dev-report-key-2026-05-21"
}
```

`mobile/utils/api.ts` 会读取 `VITE_API_BASE_URL`。本地调试时可以保持默认的 `http://127.0.0.1:8787`；打包到真实设备时，请把它改成实际部署的 Worker 基础地址。

App 登录时使用同一组本地账号密码：

```text
admin / dev-admin-password-2026-05-21
```

## 9. 临时服务器测试

如果服务器已有 Python，可在项目目录运行：

```bash
python3 -m http.server 8080
```

如果项目目录中有：

```text
scripts/welink_clock.js
```

手机访问：

```text
http://your-server-ip:8080/scripts/welink_clock.js
```

能看到 JS 文本即可。

## 10. 锁屏与息屏

脚本会尝试：

```js
device.wakeUpIfNeeded();
```

如果手机只是息屏但未深度休眠，成功率较高。

如果手机有密码、图案、指纹或人脸锁屏，脚本通常无法稳定解锁并操作 WeLink。

建议测试步骤：

```text
1. 设置一个 2 分钟后的 AutoJs6 定时任务。
2. 熄灭屏幕。
3. 不手动解锁。
4. 等脚本触发。
5. 观察是否能亮屏、打开 WeLink、进入考勤页。
```

如果停在锁屏页，建议改为半自动：

```text
定时提醒 -> 手动解锁 -> 自动执行脚本
```

## 11. 安全建议

服务器同步属于远程代码更新，应注意：

```text
1. 尽量使用 HTTPS。
2. 只从自己的服务器拉取脚本。
3. 不要使用陌生人的脚本地址。
4. 服务器脚本目录不要开放写权限给别人。
5. 如果使用公网 IP，建议加访问控制或使用复杂路径。
```
