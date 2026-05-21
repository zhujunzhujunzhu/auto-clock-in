# 打卡记录后台与 uni-app Android 设计

## 1. 背景

现有项目已经具备 AutoJs6 自动执行 WeLink 打卡、定时运行、节假日判断和脚本同步雏形。下一阶段目标是让打卡变得“有记录、可查看、可补录、可追踪”，并将后台统一迁移到 Cloudflare Worker。

第一版采用“先自己用，保留多用户扩展”的设计：功能保持轻量，但用户、设备、记录等数据结构不写死为单用户。

## 2. 目标

第一版需要完成以下闭环：

1. AutoJs6 定时执行打卡前，从 Cloudflare Worker 拉取最新版脚本。
2. AutoJs6 执行后，把打卡状态、执行时间、失败原因和步骤日志上报到 Worker。
3. 上报失败时，AutoJs6 将 payload 写入手机本地队列，下次执行前补传。
4. Cloudflare Worker 提供登录、记录查询、日志查询、手动补录、脚本分发 API。
5. D1 保存用户、设备、打卡记录、执行日志和补录审计。
6. KV 保存脚本版本、脚本文本、轻量配置和功能开关。
7. uni-app 直接打包为 Android App，支持登录、今日状态、历史记录、执行日志、手动补录和备注。
8. 异常第一版只在 App 内显示，不做主动邮件提醒。

## 3. 非目标

第一版不做以下能力：

1. 不做邮件提醒、短信提醒或第三方推送。
2. 不上传成功或失败截图。
3. 不做复杂配置管理页面。
4. 不做 App 远程启动或控制 AutoJs6。
5. 不做多用户后台管理界面。
6. 不做脚本版本回滚界面。
7. 不改变现有“不绕过 WeLink 定位、Wi-Fi、蓝牙、人脸等规则”的边界。

## 4. 总体架构

系统分为三端：

1. **AutoJs6 手机脚本**
   - 由 AutoJs6 内置定时任务触发。
   - 执行前补传本地失败上报队列。
   - 从 Worker 拉取最新版脚本。
   - 执行 WeLink 打卡流程。
   - 将执行结果和步骤日志上报 Worker。

2. **Cloudflare Worker 后台**
   - 统一承载登录鉴权、记录上报、记录查询、手动补录和脚本分发。
   - 使用 D1 保存结构化业务数据。
   - 使用 KV 保存脚本和轻量配置。

3. **uni-app Android App**
   - 用户通过账号密码登录。
   - 查看今日早卡和晚卡状态。
   - 查看历史打卡记录和执行日志。
   - 手动补录或修正异常记录，并填写备注。

## 5. 鉴权设计

第一版采用两类凭证：

1. **App 登录凭证**
   - 用户使用账号密码登录。
   - Worker 校验密码后返回会话 token。
   - App 后续请求携带 token。

2. **设备上报凭证**
   - 每台 AutoJs6 设备拥有独立上报密钥。
   - Worker 只保存密钥哈希。
   - AutoJs6 上报和拉取脚本时携带设备密钥。

这种设计让 App 用户登录和脚本设备上报彼此隔离，后续支持多用户和多设备时不需要重写核心模型。

## 6. D1 数据模型

### users

保存 App 登录用户。

核心字段：

- `id`
- `username`
- `password_hash`
- `created_at`
- `updated_at`

### devices

保存 AutoJs6 设备。

核心字段：

- `id`
- `user_id`
- `name`
- `report_key_hash`
- `last_seen_at`
- `enabled`
- `created_at`
- `updated_at`

### clock_records

保存早卡、晚卡和补录后的最终业务记录。

核心字段：

- `id`
- `user_id`
- `device_id`
- `date`
- `slot`：`morning` 或 `evening`
- `source`：`autojs` 或 `manual`
- `status`
- `occurred_at`
- `reason`
- `note`
- `script_version`
- `created_at`
- `updated_at`

建议唯一约束：

- `user_id + date + slot`

同一天同一用户同一时段只保留一条当前记录，修正历史写入 `manual_adjustments`。

### execution_logs

保存一次执行过程中的步骤日志。

核心字段：

- `id`
- `record_id`
- `device_id`
- `level`：`info`、`warn`、`error`
- `step`
- `message`
- `created_at`

### manual_adjustments

保存手动补录或修正审计。

核心字段：

- `id`
- `record_id`
- `user_id`
- `old_status`
- `new_status`
- `note`
- `created_at`

## 7. KV 数据设计

KV 用于保存脚本与轻量配置：

- `script:welink_clock:latest`：当前最新版脚本版本号。
- `script:welink_clock:{version}`：指定版本的脚本文本。
- `config:user:{user_id}`：早晚卡时间窗口等轻量配置。
- `feature-flags`：邮件提醒、截图上传等二期能力开关。

第一版 App 不提供完整配置管理页面，配置可以先通过后台脚本或 Worker 管理。

## 8. 状态模型

第一版统一使用以下状态：

- `success`：自动打卡成功。
- `already_done`：页面显示已经打过卡，脚本跳过。
- `skipped_non_workday`：非工作日跳过。
- `failed`：执行失败、找不到按钮或页面异常。
- `pending`：计划时间还没到，App 用于展示待执行状态。

`manual` 不作为状态值使用。手动补录或修正通过 `clock_records.source = manual` 表示，实际结果仍使用 `success`、`failed` 等状态。这样状态表示结果，来源表示记录来自 AutoJs6 还是用户手动处理。

AutoJs6 只上报执行事实；Worker 负责落库和聚合；App 只展示 Worker 返回的状态。

## 9. Worker API 边界

### Auth

- `POST /auth/login`：账号密码登录。
- `GET /auth/me`：获取当前用户信息。

### App Records

- `GET /records/today`：查询今日早卡和晚卡状态。
- `GET /records`：按日期范围查询历史记录。
- `GET /records/{id}`：查询单条记录详情和步骤日志。
- `POST /records/manual`：手动补录或修正记录。

### Device Report

- `POST /devices/report`：AutoJs6 上报单次执行结果。
- `POST /devices/retry-batch`：AutoJs6 批量补传本地队列。

### Script Distribution

- `GET /scripts/welink/latest`：获取最新版脚本版本和内容。
- `GET /scripts/welink/{version}`：获取指定版本脚本。

## 10. uni-app Android 页面

第一版页面包括：

1. **登录页**
   - 账号密码登录。
   - 保存会话 token。

2. **首页**
   - 今日早卡状态。
   - 今日晚卡状态。
   - 下一次计划执行时间。
   - 最近一次执行结果。
   - App 内异常提示。

3. **记录页**
   - 按日期查看历史记录。
   - 支持本周、本月或日期范围筛选。
   - 点击记录进入详情。

4. **详情 / 日志页**
   - 展示状态、时间、设备、脚本版本、失败原因。
   - 展示步骤日志。

5. **手动补录页**
   - 选择日期。
   - 选择早卡或晚卡。
   - 选择状态。
   - 填写备注。
   - 保存后写入 `manual_adjustments`。

第一版不做复杂设置页，只保留账号退出和版本信息。

## 11. AutoJs6 执行流程

一次定时任务流程：

1. AutoJs6 内置定时任务触发早卡或晚卡窗口。
2. 读取本地补传队列。
3. 调用 `POST /devices/retry-batch` 补传历史失败上报。
4. 调用 `GET /scripts/welink/latest` 拉取最新版脚本。
5. 如版本变化，保存最新版脚本到手机本地目录。
6. 执行 WeLink 打卡流程。
7. 生成执行结果和步骤日志。
8. 调用 `POST /devices/report` 上报。
9. 如果上报失败，将 payload 写入本地队列。
10. App 端可通过手动补录处理极端缺记录场景。

## 12. 第一版验收标准

第一版完成时，需要满足：

1. Worker 可以部署并连接 D1、KV。
2. App 可以账号密码登录。
3. App 首页可以看到今日早卡和晚卡状态。
4. App 可以查看历史记录。
5. App 可以查看单次执行的步骤日志。
6. App 可以手动补录或修正记录，并保存备注。
7. AutoJs6 可以从 Worker 拉取最新版脚本。
8. AutoJs6 执行后可以上报状态和步骤日志。
9. AutoJs6 网络上报失败时可以写入本地队列。
10. 下次执行前可以补传本地队列。
11. App 内可以看到失败或缺记录等异常状态。

## 13. 第二版候选能力

第二版再考虑：

1. 邮件提醒缺卡或失败。
2. 配置管理页面。
3. 失败截图上传与查看。
4. 月历统计和成功率。
5. 多用户管理增强。
6. 脚本版本回滚。
7. 设备管理页面。

## 14. 风险与约束

1. WeLink 页面改版仍可能导致 AutoJs6 识别失败。
2. Android 后台限制可能导致 AutoJs6 定时失效。
3. 锁屏状态可能阻止脚本操作 WeLink。
4. Worker 与 D1 可用性会影响记录查询和上报。
5. 网络异常时记录可能延迟上报，但本地队列和手动补录可以兜底。
6. 设备上报密钥需要妥善保存，泄露后应能禁用并重新生成。
