auto.waitFor();

const WORKER_BASE_URL = "http://127.0.0.1:8787";
const DEVICE_ID = "phone-main";
const REPORT_KEY = "dev-report-key-2026-05-21";
const LOCAL_DIR = "/sdcard/auto-clock-in/scripts";
const MAIN_SCRIPT = "welink_clock.js";

console.show();

function logStep(message) {
  console.log(new Date().toLocaleString() + " | " + message);
  toast(message);
}

function joinPath(dir, fileName) {
  return dir.replace(/\/+$/, "") + "/" + fileName;
}

function workerUrl(path) {
  return WORKER_BASE_URL.replace(/\/+$/, "") + path;
}

function getDeviceHeaders() {
  return {
    "x-device-id": DEVICE_ID,
    "x-report-key": REPORT_KEY
  };
}

function ensureLocalDir() {
  files.ensureDir(joinPath(LOCAL_DIR, ".keep"));
}

function validateMainScriptContent(content) {
  return (
    content.indexOf('const WELINK_PACKAGE = "com.huawei.welink"') >= 0 &&
    content.indexOf("function main()") >= 0
  );
}

function downloadMainScript() {
  let url = workerUrl("/scripts/welink/latest");
  let localPath = joinPath(LOCAL_DIR, MAIN_SCRIPT);

  logStep("Download: " + url);

  let response = http.get(url, { headers: getDeviceHeaders() });
  if (!response || response.statusCode < 200 || response.statusCode >= 300) {
    throw new Error("Download failed: " + url);
  }

  let payload = response.body.json();
  if (
    !payload ||
    payload.name !== MAIN_SCRIPT ||
    typeof payload.version !== "string" ||
    !payload.content ||
    !validateMainScriptContent(payload.content)
  ) {
    throw new Error("Worker returned invalid clock script");
  }

  files.write(localPath, payload.content);
  logStep("Updated: " + payload.name + " " + payload.version);
  return localPath;
}

function main() {
  ensureLocalDir();

  let localPath = downloadMainScript();
  logStep("Run: " + localPath);
  engines.execScriptFile(localPath);
}

try {
  main();
} catch (error) {
  console.error(error);
  toast("Sync and run failed");
  device.vibrate(800);
}
