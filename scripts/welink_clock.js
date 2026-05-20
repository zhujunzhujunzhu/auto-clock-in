auto.waitFor();

const WELINK_PACKAGE = "com.huawei.welink";
const WAIT_SHORT_MS = 3000;
const WAIT_PAGE_MS = 10000;

console.show();

function logStep(message) {
  console.log(new Date().toLocaleString() + " | " + message);
  toast(message);
}

function clickNode(node, label) {
  if (!node) {
    return false;
  }

  let bounds = node.bounds();
  click(bounds.centerX(), bounds.centerY());
  logStep("Clicked: " + label);
  return true;
}

function clickText(label, timeout) {
  let node = text(label).findOne(timeout || WAIT_SHORT_MS);
  return clickNode(node, label);
}

function handleOpenPermissionDialog() {
  let allowNode = textMatches(/^(允许|始终允许|仅本次允许|允许打开)$/).findOne(1500);
  if (allowNode) {
    clickNode(allowNode, allowNode.text());
    sleep(1000);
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

  sleep(2000);
  handleOpenPermissionDialog();

  if (currentPackage() !== WELINK_PACKAGE) {
    throw new Error("WeLink is not in foreground: " + currentPackage());
  }
}

function openAttendancePage() {
  if (!clickText("办公", WAIT_PAGE_MS)) {
    throw new Error("Cannot find 办公");
  }

  sleep(2000);

  if (!clickText("我的考勤", WAIT_PAGE_MS)) {
    throw new Error("Cannot find 我的考勤");
  }

  logStep("Wait attendance page");
  sleep(WAIT_PAGE_MS);
}

function clockInIfNeeded() {
  if (text("更新打卡时间").exists()) {
    logStep("Already clocked in, skip");
    return;
  }

  let clockNode = text("打卡").findOne(WAIT_SHORT_MS);
  if (clockNode) {
    clickNode(clockNode, "打卡");
    logStep("Clock button clicked");
    return;
  }

  logStep("Clock button not found");
  device.vibrate(800);
}

function main() {
  launchWelink();
  openAttendancePage();
  clockInIfNeeded();
}

try {
  main();
} catch (error) {
  console.error(error);
  toast("Clock in failed");
  device.vibrate(800);
}
