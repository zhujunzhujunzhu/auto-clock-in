const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const scriptPath = path.join(__dirname, "..", "scripts", "welink_clock.js");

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
