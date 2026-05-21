auto.waitFor();

const WELINK_PACKAGE = "com.huawei.welink";
const WAIT_SHORT_MS = 3000;
const WAIT_PAGE_MS = 10000;
const SCROLL_RETRY_COUNT = 6;
const CLOCK_RETRY_COUNT = 2;
const HOLIDAY_API_BASE_URL = "https://api.apisbo.com/holidays/date/";

let welinkOpened = false;

console.show();

function logStep(message) {
  console.log(new Date().toLocaleString() + " | " + message);
  toast(message);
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
      logStep("Non-workday, skip clock in");
      return true;
    }

    logStep("Workday confirmed");
    return false;
  } catch (error) {
    console.error(error);
    logStep("Workday check failed, skip today");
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
    logStep("Already clocked in, skip");
    return;
  }

  let clockNode = findClockButton(WAIT_SHORT_MS);
  if (clockNode) {
    clickNode(clockNode, "打卡");
    logStep("Clock button clicked");
    waitClockResult();
    return;
  }

  logStep("Clock button not found");
  device.vibrate(800);
}

function waitClockResult() {
  sleep(3000);

  if (text("更新打卡时间").exists()) {
    logStep("Clock result detected");
  }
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
  for (let attempt = 0; attempt <= CLOCK_RETRY_COUNT; attempt++) {
    try {
      main();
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
  toast("Clock in failed");
  device.vibrate(800);
}
