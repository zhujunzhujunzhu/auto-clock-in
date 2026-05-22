auto.waitFor();

const WELINK_PACKAGE = "com.huawei.welink";
const WAIT_SHORT_MS = 3000;
const WAIT_PAGE_MS = 10000;
const SCROLL_RETRY_COUNT = 6;
const CLOCK_RETRY_COUNT = 2;
const HOLIDAY_API_BASE_URL = "https://api.apisbo.com/holidays/date/";
const CONFIG_FILE = "/sdcard/auto-clock-in/config.json";
const REPORT_QUEUE_FILE = "/sdcard/auto-clock-in/report-queue.json";
const CORRUPT_REPORT_QUEUE_FILE = REPORT_QUEUE_FILE + ".corrupt";
const SCRIPT_VERSION = "local-dev";
const MAX_REPORT_LOGS = 100;
const MAX_RETRY_BATCH_SIZE = 50;

let welinkOpened = false;
let executionLogs = [];
let runStatus = "failed";
let runReason = "";
let reportingConfig = null;
let reportingConfigLoaded = false;
let reportingDisabledLogged = false;

console.show();

function logStep(message) {
  console.log(new Date().toLocaleString() + " | " + message);
  addExecutionLog("info", "autojs", message);
  toast(message);
}

function addExecutionLog(level, step, message) {
  executionLogs.push({
    level: level,
    step: step,
    message: message,
    createdAt: formatLocalTimestamp(new Date())
  });

  while (executionLogs.length > MAX_REPORT_LOGS) {
    executionLogs.shift();
  }
}

function workerUrl(config, path) {
  return config.workerBaseUrl.replace(/\/+$/, "") + path;
}

function getDeviceHeaders(config) {
  return {
    "x-device-id": config.deviceId,
    "x-report-key": config.reportKey,
    "content-type": "application/json"
  };
}

function readWorkerConfig() {
  if (reportingConfigLoaded) {
    return reportingConfig;
  }

  reportingConfigLoaded = true;
  try {
    if (!files.exists(CONFIG_FILE)) {
      throw new Error("Missing config file: " + CONFIG_FILE);
    }

    let config = JSON.parse(files.read(CONFIG_FILE));
    if (
      !config ||
      typeof config.workerBaseUrl !== "string" ||
      typeof config.deviceId !== "string" ||
      typeof config.reportKey !== "string" ||
      config.workerBaseUrl.length === 0 ||
      config.deviceId.length === 0 ||
      config.reportKey.length === 0
    ) {
      throw new Error("Invalid config file: " + CONFIG_FILE);
    }

    reportingConfig = config;
  } catch (error) {
    console.error(error);
    reportingConfig = null;
  }

  return reportingConfig;
}

function getReportingConfig() {
  let config = readWorkerConfig();
  if (!config && !reportingDisabledLogged) {
    reportingDisabledLogged = true;
    logStep("Reporting disabled: missing or invalid config");
  }

  return config;
}

function inferClockSlot(date) {
  return date.getHours() < 12 ? "morning" : "evening";
}

function buildReportId(config, date, status) {
  return config.deviceId + "-" + SCRIPT_VERSION + "-" + formatDate(date) + "-" + inferClockSlot(date) + "-" + status;
}

function buildReportPayload(config, status, reason) {
  let now = new Date();
  return {
    reportId: buildReportId(config, now, status),
    deviceId: config.deviceId,
    date: formatDate(now),
    slot: inferClockSlot(now),
    status: status,
    occurredAt: formatLocalTimestamp(now),
    reason: reason || "",
    scriptVersion: SCRIPT_VERSION,
    logs: executionLogs
  };
}

function readReportQueue() {
  if (!files.exists(REPORT_QUEUE_FILE)) {
    return [];
  }

  try {
    let queue = JSON.parse(files.read(REPORT_QUEUE_FILE));
    if (Object.prototype.toString.call(queue) === "[object Array]") {
      return queue;
    }

    logStep("Malformed report queue, ignore");
    preserveCorruptReportQueue();
  } catch (error) {
    console.error(error);
    logStep("Malformed report queue, ignore");
    preserveCorruptReportQueue();
  }

  return [];
}

function preserveCorruptReportQueue() {
  try {
    if (!files.exists(REPORT_QUEUE_FILE)) {
      return;
    }

    if (typeof files.copy === "function") {
      files.copy(REPORT_QUEUE_FILE, CORRUPT_REPORT_QUEUE_FILE);
      return;
    }

    files.write(CORRUPT_REPORT_QUEUE_FILE, files.read(REPORT_QUEUE_FILE));
  } catch (error) {
    console.error(error);
  }
}

function writeReportQueue(queue) {
  files.ensureDir(REPORT_QUEUE_FILE);
  replaceReportQueue(queue);
}

function replaceReportQueue(queue) {
  let tempFile = REPORT_QUEUE_FILE + ".tmp";
  files.write(tempFile, JSON.stringify(queue));

  try {
    if (typeof files.move === "function") {
      let moved = files.move(tempFile, REPORT_QUEUE_FILE);
      if (moved) {
        return;
      }
    }
  } catch (error) {
    console.error(error);
  }

  // Fallback final queue write: keep replacement explicit if files.move is unavailable or reports failure.
  files.write(REPORT_QUEUE_FILE, files.read(tempFile));
  removeTempFile(tempFile);
}

function removeTempFile(tempFile) {
  try {
    if (typeof files.remove === "function" && files.exists(tempFile)) {
      files.remove(tempFile);
    }
  } catch (error) {
    console.error(error);
  }
}

function takeQueueChunk(queue) {
  return queue.slice(0, MAX_RETRY_BATCH_SIZE);
}

function enqueueFailedReport(payload) {
  try {
    let queue = readReportQueue();
    queue.push(payload);
    writeReportQueue(queue);
  } catch (error) {
    console.error(error);
  }
}

function flushReportQueue() {
  try {
    let config = getReportingConfig();
    if (!config) {
      return;
    }

    let queue = readReportQueue();
    while (queue.length > 0) {
      let chunk = takeQueueChunk(queue);
      let response = http.postJson(
        workerUrl(config, "/devices/retry-batch"),
        { reports: chunk },
        { headers: getDeviceHeaders(config) }
      );

      if (!response || response.statusCode < 200 || response.statusCode >= 300) {
        writeReportQueue(queue);
        return;
      }

      queue = queue.slice(chunk.length);
      writeReportQueue(queue);
    }

    logStep("Retry queue flushed");
  } catch (error) {
    console.error(error);
    logStep("Retry queue flush failed");
  }
}

function reportClockResult(status, reason) {
  let payload = null;
  try {
    let config = getReportingConfig();
    if (!config) {
      return;
    }

    payload = buildReportPayload(config, status, reason);
    let response = http.postJson(workerUrl(config, "/devices/report"), payload, { headers: getDeviceHeaders(config) });
    if (!response || response.statusCode < 200 || response.statusCode >= 300) {
      throw new Error("Report failed");
    }
  } catch (error) {
    console.error(error);
    if (payload) {
      enqueueFailedReport(payload);
    }
  }
}

function clickNode(node, label) {
  if (!isUsableNode(node)) {
    return false;
  }

  let bounds = node.bounds();
  click(bounds.centerX(), bounds.centerY());
  logStep("Clicked: " + label);
  return true;
}

function isUsableNode(node) {
  if (!node) {
    return false;
  }

  let bounds = node.bounds();
  if (!bounds) {
    return false;
  }

  return !(
    getBoundValue(bounds, "right") <= getBoundValue(bounds, "left") ||
    getBoundValue(bounds, "bottom") <= getBoundValue(bounds, "top")
  );
}

function getBoundValue(bounds, name) {
  let value = bounds[name];
  if (typeof value === "function") {
    return value.call(bounds);
  }

  return value;
}

function findUsableText(label, timeout) {
  let deadline = Date.now() + (timeout || WAIT_SHORT_MS);

  while (Date.now() <= deadline) {
    let nodes = text(label).find();
    for (let i = 0; i < nodes.length; i++) {
      if (isUsableNode(nodes[i])) {
        return nodes[i];
      }
    }

    sleep(300);
  }

  return null;
}

function clickText(label, timeout) {
  let node = findUsableText(label, timeout || WAIT_SHORT_MS);
  return clickNode(node, label);
}

function clickFirstText(labels, timeout) {
  for (let i = 0; i < labels.length; i++) {
    if (clickText(labels[i], timeout || WAIT_SHORT_MS)) {
      return labels[i];
    }
  }

  return null;
}

function clickTextWithScroll(label, timeout) {
  if (clickText(label, timeout || WAIT_SHORT_MS)) {
    return true;
  }

  for (let i = 0; i < SCROLL_RETRY_COUNT; i++) {
    logStep("Scroll to find: " + label);
    if (!scrollDown()) {
      swipe(device.width / 2, device.height * 0.78, device.width / 2, device.height * 0.35, 600);
    }

    sleep(1200);

    if (clickText(label, WAIT_SHORT_MS)) {
      return true;
    }
  }

  return false;
}

function isCenterClockButton(node) {
  if (!isUsableNode(node)) {
    return false;
  }

  let bounds = node.bounds();
  let centerX = bounds.centerX();
  let centerY = bounds.centerY();

  return (
    centerX >= device.width * 0.25 &&
    centerX <= device.width * 0.75 &&
    centerY >= device.height * 0.35 &&
    centerY <= device.height * 0.75
  );
}

function findClockButton(timeout) {
  let deadline = Date.now() + (timeout || WAIT_SHORT_MS);

  while (Date.now() <= deadline) {
    let nodes = text("打卡").find();
    for (let i = 0; i < nodes.length; i++) {
      if (isCenterClockButton(nodes[i])) {
        return nodes[i];
      }
    }

    sleep(300);
  }

  return null;
}

function isAttendancePage() {
  return text("更新打卡时间").exists() || text("打卡时间").exists() || findClockButton(800) !== null;
}

function handleLocationPermissionDialog() {
  let label = clickFirstText(["本次运行允许", "仅在使用中允许"], 2500);
  if (label) {
    sleep(1500);
    return true;
  }

  return false;
}

function handleOpenPermissionDialog() {
  let label = clickFirstText(["允许打开", "始终允许", "仅本次允许", "允许"], 1500);
  if (label) {
    sleep(1000);
  }
}

function pad2(value) {
  return value < 10 ? "0" + value : String(value);
}

function formatDate(date) {
  return date.getFullYear() + "-" + pad2(date.getMonth() + 1) + "-" + pad2(date.getDate());
}

function formatLocalTimestamp(date) {
  let offsetMinutes = -date.getTimezoneOffset();
  let sign = offsetMinutes >= 0 ? "+" : "-";
  let absOffsetMinutes = Math.abs(offsetMinutes);
  return (
    formatDate(date) +
    "T" +
    pad2(date.getHours()) +
    ":" +
    pad2(date.getMinutes()) +
    ":" +
    pad2(date.getSeconds()) +
    sign +
    pad2(Math.floor(absOffsetMinutes / 60)) +
    ":" +
    pad2(absOffsetMinutes % 60)
  );
}

function fetchHolidayStatus(date) {
  let dateText = formatDate(date);
  let url = HOLIDAY_API_BASE_URL + dateText;

  logStep("Check workday: " + dateText);

  let response = http.get(url);
  if (!response || response.statusCode !== 200) {
    throw new Error("Holiday API failed: " + url);
  }

  let payload = JSON.parse(response.body.string());
  if (
    !payload ||
    payload.code !== 0 ||
    !payload.data ||
    typeof payload.data.isWorkday !== "boolean" ||
    typeof payload.data.isHoliday !== "boolean"
  ) {
    throw new Error("Holiday API returned invalid data");
  }

  return payload.data;
}

function shouldSkipToday() {
  try {
    let status = fetchHolidayStatus(new Date());
    if (status.isWorkday !== true || status.isHoliday === true) {
      runStatus = "skipped_non_workday";
      runReason = "Non-workday";
      logStep("Non-workday, skip clock in");
      return true;
    }

    logStep("Workday confirmed");
    return false;
  } catch (error) {
    console.error(error);
    runStatus = "failed";
    runReason = "Workday check failed; skipped clock flow";
    logStep("Workday check failed; skipped clock flow");
    return true;
  }
}

function launchWelink() {
  logStep("Wake screen");
  device.wakeUpIfNeeded();
  sleep(1000);

  logStep("Open WeLink");
  if (!app.launchPackage(WELINK_PACKAGE)) {
    throw new Error("Cannot launch WeLink");
  }

  welinkOpened = true;
  sleep(2000);
  handleOpenPermissionDialog();

  if (currentPackage() !== WELINK_PACKAGE) {
    throw new Error("WeLink is not in foreground: " + currentPackage());
  }
}

function openAttendancePage() {
  if (isAttendancePage()) {
    logStep("Attendance page already open");
    return;
  }

  if (!clickText("办公", WAIT_PAGE_MS)) {
    if (isAttendancePage()) {
      logStep("Attendance page already open");
      return;
    }

    throw new Error("Cannot find 办公");
  }

  sleep(2000);

  if (!clickTextWithScroll("我的考勤", WAIT_PAGE_MS)) {
    throw new Error("Cannot find 我的考勤");
  }

  handleLocationPermissionDialog();

  logStep("Wait attendance page");
  sleep(WAIT_PAGE_MS);
}

function clockInIfNeeded() {
  if (text("更新打卡时间").exists()) {
    runStatus = "already_done";
    runReason = "Already clocked in";
    logStep("Already clocked in, skip");
    return;
  }

  let clockNode = findClockButton(WAIT_SHORT_MS);
  if (clockNode) {
    clickNode(clockNode, "打卡");
    logStep("Clock button clicked");
    if (waitClockResult()) {
      runStatus = "success";
      runReason = "Clock result observed";
      return;
    }

    runStatus = "failed";
    runReason = "Clock result not observed";
    logStep("Clock result not observed");
    return;
  }

  runStatus = "failed";
  runReason = "Clock button not found";
  logStep("Clock button not found");
  device.vibrate(800);
}

function waitClockResult() {
  sleep(3000);

  if (text("更新打卡时间").exists()) {
    logStep("Clock result detected");
    return true;
  }

  return false;
}

function isAccessibilityError(error) {
  let message = String((error && error.message) || error || "");
  return message.indexOf("无障碍服务未启用") >= 0 || message.indexOf("Accessibility") >= 0;
}

function recoverAccessibility() {
  logStep("Wait accessibility service");
  for (let i = 0; i < 10; i++) {
    sleep(1000);
    try {
      auto.waitFor();
      return;
    } catch (error) {
      if (i === 9) {
        throw error;
      }
    }
  }
}

function closeWelink() {
  if (!welinkOpened) {
    return;
  }

  logStep("Close WeLink");
  home();
  sleep(1000);
  forceStopWelinkIfPossible();
  welinkOpened = false;
}

function forceStopWelinkIfPossible() {
  try {
    if (typeof shell !== "function") {
      return false;
    }

    let result = shell("am force-stop " + WELINK_PACKAGE, false);
    if (result && result.code === 0) {
      logStep("WeLink force-stopped");
      return true;
    }
  } catch (error) {
    console.error(error);
  }

  return false;
}

function main() {
  if (shouldSkipToday()) {
    return;
  }

  try {
    launchWelink();
    openAttendancePage();
    clockInIfNeeded();
  } finally {
    closeWelink();
  }
}

try {
  flushReportQueue();
  for (let attempt = 0; attempt <= CLOCK_RETRY_COUNT; attempt++) {
    try {
      main();
      reportClockResult(runStatus, runReason);
      break;
    } catch (error) {
      if (!isAccessibilityError(error) || attempt === CLOCK_RETRY_COUNT) {
        throw error;
      }

      console.error(error);
      recoverAccessibility();
    }
  }
} catch (error) {
  console.error(error);
  runStatus = "failed";
  runReason = String((error && error.message) || error || "Clock in failed");
  addExecutionLog("error", "autojs", runReason);
  reportClockResult(runStatus, runReason);
  toast("Clock in failed");
  device.vibrate(800);
}
