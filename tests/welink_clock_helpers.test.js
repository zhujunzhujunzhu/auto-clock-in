const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const scriptPath = path.join(__dirname, "..", "scripts", "welink_clock.js");
const syncRunnerPath = path.join(__dirname, "..", "scripts", "sync_and_run_welink_clock.js");

test("main clock script filters hidden text nodes before clicking", () => {
  const source = fs.readFileSync(scriptPath, "utf8");

  assert.match(source, /function getBoundValue\(/);
  assert.match(source, /function isUsableNode\(/);
  assert.match(source, /getBoundValue\(bounds, "right"\) <= getBoundValue\(bounds, "left"\)/);
  assert.match(source, /getBoundValue\(bounds, "bottom"\) <= getBoundValue\(bounds, "top"\)/);
});

test("attendance navigation scrolls when 我的考勤 is not visible", () => {
  const source = fs.readFileSync(scriptPath, "utf8");

  assert.match(source, /function clickTextWithScroll\(/);
  assert.match(source, /scrollDown\(\)/);
  assert.match(source, /clickTextWithScroll\("我的考勤"/);
});

test("main flow retries after transient accessibility service disconnects", () => {
  const source = fs.readFileSync(scriptPath, "utf8");

  assert.match(source, /function isAccessibilityError\(/);
  assert.match(source, /function recoverAccessibility\(/);
  assert.match(source, /CLOCK_RETRY_COUNT/);
  assert.match(source, /isAccessibilityError\(error\)/);
});

test("location permission dialog is handled explicitly", () => {
  const source = fs.readFileSync(scriptPath, "utf8");

  assert.match(source, /function handleLocationPermissionDialog\(/);
  assert.match(source, /仅在使用中允许/);
  assert.match(source, /本次运行允许/);
  assert.match(source, /handleLocationPermissionDialog\(\)/);
});

test("clock button click targets the visible center attendance button", () => {
  const source = fs.readFileSync(scriptPath, "utf8");

  assert.match(source, /function findClockButton\(/);
  assert.match(source, /function isCenterClockButton\(/);
  assert.match(source, /device\.width \* 0\.25/);
  assert.match(source, /device\.height \* 0\.35/);
  assert.match(source, /waitClockResult\(\)/);
});

test("main flow reuses the attendance page when WeLink restores it", () => {
  const source = fs.readFileSync(scriptPath, "utf8");

  assert.match(source, /function isAttendancePage\(/);
  assert.match(source, /更新打卡时间/);
  assert.match(source, /Attendance page already open/);
  assert.match(source, /if \(isAttendancePage\(\)\) \{/);
});

test("main script skips non-workdays before opening WeLink", () => {
  const source = fs.readFileSync(scriptPath, "utf8");

  assert.match(source, /api\.apisbo\.com\/holidays\/date\//);
  assert.match(source, /function shouldSkipToday\(/);
  assert.match(source, /isWorkday/);
  assert.match(source, /isHoliday/);
});

test("sync runner downloads latest script from Worker API", () => {
  const source = fs.readFileSync(syncRunnerPath, "utf8");

  assert.match(source, /CONFIG_FILE = "\/sdcard\/auto-clock-in\/config\.json"/);
  assert.match(source, /function readWorkerConfig\(/);
  assert.doesNotMatch(source, /dev-report-key-2026-05-21/);
  assert.match(source, /\/scripts\/welink\/latest/);
  assert.match(source, /x-device-id/);
  assert.match(source, /x-report-key/);
  assert.match(source, /response\.body\.json\(\)/);
  assert.match(source, /name/);
  assert.match(source, /version/);
  assert.match(source, /content/);
});

test("main script records logs and reports clock result to Worker", () => {
  const source = fs.readFileSync(scriptPath, "utf8");

  assert.match(source, /CONFIG_FILE = "\/sdcard\/auto-clock-in\/config\.json"/);
  assert.match(source, /function readWorkerConfig\(/);
  assert.match(source, /Reporting disabled/);
  assert.doesNotMatch(source, /dev-report-key-2026-05-21/);
  assert.match(source, /SCRIPT_VERSION/);
  assert.match(source, /MAX_REPORT_LOGS = 100/);
  assert.match(source, /function addExecutionLog\(/);
  assert.match(source, /function formatLocalTimestamp\(/);
  assert.match(source, /function buildReportPayload\(/);
  assert.match(source, /function reportClockResult\(/);
  assert.match(source, /\/devices\/report/);
  assert.match(source, /success/);
  assert.match(source, /already_done/);
  assert.match(source, /skipped_non_workday/);
  assert.match(source, /failed/);
  assert.match(source, /scriptVersion/);
  assert.match(source, /reason/);
  assert.match(source, /logs/);
  assert.match(source, /reportId/);
});

test("main script reports success only after observing clock result", () => {
  const source = fs.readFileSync(scriptPath, "utf8");

  assert.match(source, /function waitClockResult\(\)[\s\S]*return true/);
  assert.match(source, /function waitClockResult\(\)[\s\S]*return false/);
  assert.match(source, /if \(waitClockResult\(\)\)/);
  assert.match(source, /Clock result not observed/);
});

test("workday check failures skip clock flow but report failed", () => {
  const source = fs.readFileSync(scriptPath, "utf8");

  assert.match(source, /runStatus = "failed"[\s\S]*runReason = "Workday check failed; skipped clock flow"/);
  assert.match(source, /Workday check failed; skipped clock flow/);
});

test("main script queues failed reports for retry", () => {
  const source = fs.readFileSync(scriptPath, "utf8");

  assert.match(source, /REPORT_QUEUE_FILE = "\/sdcard\/auto-clock-in\/report-queue\.json"/);
  assert.match(source, /CORRUPT_REPORT_QUEUE_FILE/);
  assert.match(source, /MAX_RETRY_BATCH_SIZE = 50/);
  assert.match(source, /function readReportQueue\(/);
  assert.match(source, /function writeReportQueue\(/);
  assert.match(source, /function enqueueFailedReport\(/);
  assert.match(source, /function flushReportQueue\(/);
  assert.match(source, /function preserveCorruptReportQueue\(/);
  assert.match(source, /function takeQueueChunk\(/);
  assert.match(source, /function replaceReportQueue\(/);
  assert.match(source, /files\.move\(/);
  assert.match(source, /if \(moved\)/);
  assert.match(source, /Fallback final queue write/);
  assert.match(source, /\/devices\/retry-batch/);
  assert.match(source, /REPORT_QUEUE_FILE/);
  assert.match(source, /Malformed report queue/);
  assert.match(source, /\.corrupt/);
});

test("main script closes WeLink after the run", () => {
  const source = fs.readFileSync(scriptPath, "utf8");

  assert.match(source, /function closeWelink\(/);
  assert.match(source, /function forceStopWelinkIfPossible\(/);
  assert.match(source, /am force-stop/);
  assert.match(source, /closeWelink\(\)/);
  assert.match(source, /home\(\)/);
});

test("scheduled runner uses randomized morning and evening windows", () => {
  const scheduledPath = path.join(__dirname, "..", "scripts", "scheduled_sync_and_run_welink_clock.js");
  const source = fs.readFileSync(scheduledPath, "utf8");

  assert.match(source, /function randomIntInclusive\(/);
  assert.match(source, /function buildRandomRunDate\(/);
  assert.match(source, /8:55/);
  assert.match(source, /19:30/);
  assert.match(source, /4/);
  assert.match(source, /10/);
});
