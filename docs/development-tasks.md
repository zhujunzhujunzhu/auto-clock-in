# 开发任务列表

## 阶段 1：环境准备（已完成）

- [x] 选择开源运行环境：优先使用 AutoJs6，AutoX.js / OpenAutojs 作为备选。
- [x] 在 Android 手机上安装 AutoJs6。
- [x] 开启 AutoJs6 无障碍服务权限。
- [x] 开启悬浮窗权限。
- [x] 开启通知权限。
- [x] 开启后台运行权限。
- [x] 开启自启动权限。
- [x] 设置忽略电池优化。
- [x] 确认 WeLink 定位权限正常。

## 阶段 2：诊断脚本（已完成）

- [x] 创建 `scripts/check_current_app.js`。
- [x] 实现当前应用包名输出。
- [x] 实现当前 Activity 输出。
- [x] 创建 `scripts/scan_welink_text.js`。
- [x] 实现当前页面可识别文字扫描。
- [x] 实现文字节点坐标输出。
- [x] 确认 WeLink 包名：`com.huawei.welink`。
- [x] 确认 WeLink Activity：`huawei.w3.MainActivity`。
- [x] 记录打卡流程关键词：`办公`、`我的考勤`、`打卡`、`更新打卡时间`。

## 阶段 3：基础打卡脚本（进行中）

- [x] 创建 `scripts/welink_clock.js`。
- [x] 配置 WeLink 包名常量。
- [x] 实现打开 WeLink。
- [x] 增加系统“允许打开 WeLink”弹窗处理。
- [x] 实现息屏时尝试亮屏。
- [x] 实现步骤日志输出。
- [x] 实现通用控件点击函数。
- [x] 实现进入“办公”的逻辑。
- [x] 实现进入“我的考勤”的逻辑。
- [x] 实现等待考勤页面加载。
- [x] 实现识别“更新打卡时间”并跳过。
- [x] 实现精确查找“打卡”并点击。
- [x] 实现未找到按钮时震动提醒。
- [ ] 实测已打卡状态下跳过“更新打卡时间”。
- [ ] 实测未打卡状态下点击“打卡”。
- [ ] 如出现二次确认弹窗，补充弹窗处理。

## 阶段 4：服务器同步（待验证）

- [x] 创建 `scripts/update_from_server.js`。
- [x] 创建 `scripts/sync_and_run_welink_clock.js`。
- [x] 创建 `scripts/scheduled_sync_and_run_welink_clock.js`。
- [x] 配置临时 HTTP 服务地址 `REMOTE_BASE_URL`：`http://10.8.0.55:8080/scripts`。
- [ ] 后续替换为真实服务器地址。
- [ ] 手机浏览器验证可访问服务器上的 `welink_clock.js`。
- [ ] 手机端运行 `update_from_server.js` 验证可拉取。
- [ ] 手机端运行 `sync_and_run_welink_clock.js` 验证可拉取并执行。
- [ ] 如需脚本内定时，运行 `scheduled_sync_and_run_welink_clock.js` 验证常驻调度。

## 阶段 5：定时运行（待验证）

- [x] 确定定时时间：每天 08:55 前后 4 分钟随机、19:30 前后 10 分钟随机。
- [x] 确定推荐方式：AutoJs6 内置定时任务运行 `sync_and_run_welink_clock.js`。
- [ ] 配置早上随机窗口定时任务。
- [ ] 配置晚上随机窗口定时任务。
- [ ] 测试亮屏未锁屏状态下自动触发。
- [ ] 测试息屏状态下能否唤醒并执行。
- [ ] 测试后台清理后是否还能触发。
- [ ] 根据手机系统限制调整后台权限。

## 阶段 6：节假日接口（待验证）

- [x] 确认外部日历接口地址：`https://api.apisbo.com/holidays/date/{date}`。
- [x] 确认接口返回结构，优先使用 `data.isWorkday` 字段。
- [x] 在 `welink_clock.js` 开始执行前调用日历接口。
- [x] 工作日继续打卡。
- [x] 节假日 / 周末 / 非工作日跳过打卡。
- [x] 接口失败时跳过当天处理。
- [x] 增加接口调用日志。

## 阶段 7：稳定性增强（待开发）

- [ ] 增加页面加载重试。
- [ ] 增加常见弹窗关闭逻辑。
- [ ] 增加执行超时保护。
- [ ] 增加失败后通知提醒。
- [ ] 增加执行结果日志文件。
- [ ] 增加打卡成功后截图保存。
- [ ] 增加重复打卡保护。
- [ ] 增加异常重试次数配置。

## 阶段 8：Worker 与 App 本地联调（进行中）

- [x] 在 `worker/scripts/seed-local-user.mjs` 中固化本地开发账号、设备 ID 和报文密钥。
- [x] 在 `worker/scripts/seed-local-user.mjs` 中使用与 Worker 一致的 SHA-256 哈希方式写入 `users` 和 `devices`。
- [x] 在 `docs/user-guide.md` 中补充 Worker 本地迁移、seed 和启动顺序。
- [x] 在 `docs/user-guide.md` 中说明 AutoJs6 配置文件 `/sdcard/auto-clock-in/config.json` 需要匹配 Worker URL、deviceId 和 reportKey。
- [x] 在 `docs/user-guide.md` 中说明 uni-app 真机构建需要使用 Worker 基础地址。
- [ ] 用本地 D1 跑通 App 登录、记录查询、设备上报和手动补录的整条链路。

## 当前最小可交付版本

最小可交付版本需要满足：

- [x] 安装 AutoJs6。
- [x] 开启必要权限。
- [x] 创建诊断脚本。
- [x] 创建基础打卡脚本。
- [x] 确认 WeLink 包名。
- [x] 确认关键页面文字。
- [ ] 手动运行 `welink_clock.js` 完成已打卡状态测试。
- [ ] 手动运行 `welink_clock.js` 完成未打卡状态测试。
