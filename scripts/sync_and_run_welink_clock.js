auto.waitFor();

const CONFIG_FILE = "/sdcard/auto-clock-in/config.json";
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

function workerUrl(config, path) {
  return config.workerBaseUrl.replace(/\/+$/, "") + path;
}

function getDeviceHeaders(config) {
  return {
    "x-device-id": config.deviceId,
    "x-report-key": config.reportKey
  };
}

function readWorkerConfig() {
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

  return config;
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

function downloadMainScript(config) {
  let url = workerUrl(config, "/scripts/welink/latest");
  let localPath = joinPath(LOCAL_DIR, MAIN_SCRIPT);

  logStep("Download: " + url);

  let response = http.get(url, { headers: getDeviceHeaders(config) });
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

  let config = readWorkerConfig();
  let localPath = downloadMainScript(config);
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
