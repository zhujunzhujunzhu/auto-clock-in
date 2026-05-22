# 节假日接口调研

## 1. 调研目标

为 WeLink 自动打卡脚本选择一个可公开访问、相对稳定、适合 AutoJs6 调用的节假日 / 工作日判断接口。

目标使用场景：

```text
每天 08:55 前后 4 分钟随机执行前判断当天是否需要打卡
每天 19:30 前后 10 分钟随机执行前判断当天是否需要打卡
```

脚本期望逻辑：

```text
接口判断今天是工作日 -> 继续打卡
接口判断今天不是工作日 -> 跳过打卡
接口失败或返回异常 -> 跳过当天处理
```

默认跳过当天处理的原因：

```text
这一版以“不在无法确认工作日时运行”为优先策略。
```

## 2. 推荐结论

首选：

```text
APIsBO 中国节假日查询 API
```

文档地址：

```text
https://apisbo.com/docs/holidays/
```

单日查询接口：

```text
GET https://api.apisbo.com/holidays/date/{date}
```

示例：

```text
GET https://api.apisbo.com/holidays/date/2026-05-10
```

推荐原因：

```text
1. 免费。
2. 无需 API Key。
3. 支持单日查询。
4. 返回字段包含 isWorkday。
5. 支持调休工作日判断。
6. 支持 2010-2026 年中国节假日数据。
7. 返回 JSON 结构简单，适合 AutoJs6 直接 http.get 调用。
```

## 3. APIsBO 接口说明

### 3.1 基础信息

基础地址：

```text
https://api.apisbo.com/holidays
```

单日查询：

```text
GET /date/:date
```

完整示例：

```text
https://api.apisbo.com/holidays/date/2026-05-10
```

日期格式推荐：

```text
YYYY-MM-DD
```

### 3.2 示例响应

工作日响应：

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

节假日响应：

```json
{
  "code": 0,
  "msg": "success",
  "data": {
    "date": "2025-01-01",
    "isHoliday": true,
    "isWorkday": false,
    "holiday": {
      "date": "2025-01-01",
      "name": "元旦",
      "type": "holiday"
    },
    "dayOfWeek": 3
  }
}
```

周末响应：

```json
{
  "code": 0,
  "msg": "success",
  "data": {
    "date": "2025-01-11",
    "isHoliday": true,
    "isWorkday": false,
    "holiday": null,
    "dayOfWeek": 6
  }
}
```

### 3.3 关键字段

脚本主要依赖：

```text
data.isWorkday
```

字段说明：

```text
code：状态码，0 表示成功
msg：响应消息
data.date：查询日期
data.isHoliday：是否为节假日或周末
data.isWorkday：是否为工作日
data.holiday：节假日信息，无特殊节假日时为 null
data.dayOfWeek：星期几，0 表示周日，1-6 表示周一到周六
```

推荐判断：

```js
response.code === 0 && response.data && response.data.isWorkday === true
```

## 4. 备选接口：JiejiariAPI

文档地址：

```text
https://doc.jiejiariapi.com/
```

接口地址：

```text
https://api.jiejiariapi.com
```

指定日期判断：

```text
GET /v1/is_holiday?date=YYYY-MM-DD
```

示例：

```text
https://api.jiejiariapi.com/v1/is_holiday?date=2026-05-10
```

特点：

```text
1. 支持中国节假日查询。
2. 支持指定日期是否为节假日判断。
3. 支持年度节假日详情。
4. 免费版支持匿名调用。
```

免费额度：

```text
匿名 200 次/天
API Key 1000 次/天
```

注意：

```text
is_holiday 更偏“是否节假日”，如果用于打卡场景，还需要额外注意周末和调休工作日。
```

年度接口：

```text
GET /v1/holidays/{year}
```

年度接口返回字段中包含：

```text
isOffDay
```

其中：

```text
true：休息日
false：调休工作日
```

## 5. 不优先推荐：Nager.Date

文档地址：

```text
https://date.nager.at/api
```

示例：

```text
https://date.nager.at/api/v3/PublicHolidays/2026/CN
```

优点：

```text
1. 免费。
2. 无需认证。
3. 国际化。
4. 支持 100+ 国家。
5. 开源项目。
```

不优先推荐原因：

```text
它主要提供 public holidays，不适合精确处理中国“周末调休上班”的打卡逻辑。
```

因此它适合做国际节假日参考，不适合作为本项目的主判断源。

## 6. 推荐接入策略

本项目推荐使用 APIsBO。

判断逻辑：

```text
接口成功且 data.isWorkday === true：继续打卡
接口成功且 data.isWorkday === false：跳过打卡
接口失败 / 超时 / 返回异常：跳过当天处理
```

AutoJs6 伪代码：

```js
function isWorkdayByCalendarApi() {
  let date = formatDate(new Date());
  let url = "https://api.apisbo.com/holidays/date/" + date;

  try {
    let res = http.get(url);
    if (!res || res.statusCode !== 200) {
      return false;
    }

    let body = JSON.parse(res.body.string());
    if (!body || body.code !== 0 || !body.data) {
      return false;
    }

    return body.data.isWorkday === true;
  } catch (error) {
    console.error(error);
    return false;
  }
}
```

## 7. 后续开发任务

需要新增：

```text
1. 在 welink_clock.js 开始执行前调用 APIsBO。
2. 增加日期格式化函数。
3. 增加日历接口请求函数。
4. 增加接口失败跳过逻辑。
5. 增加跳过打卡日志。
6. 将接口地址作为配置项。
```
