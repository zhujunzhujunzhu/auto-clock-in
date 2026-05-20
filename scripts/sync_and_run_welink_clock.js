auto.waitFor();

const REMOTE_BASE_URL = "https://example.com/auto-clock-in/scripts";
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

function joinUrl(baseUrl, fileName) {
  return baseUrl.replace(/\/+$/, "") + "/" + fileName;
}

function ensureLocalDir() {
  files.ensureDir(joinPath(LOCAL_DIR, ".keep"));
}

function downloadMainScript() {
  let url = joinUrl(REMOTE_BASE_URL, MAIN_SCRIPT);
  let localPath = joinPath(LOCAL_DIR, MAIN_SCRIPT);

  logStep("Download: " + url);

  let response = http.get(url);
  if (!response || response.statusCode < 200 || response.statusCode >= 300) {
    throw new Error("Download failed: " + url);
  }

  let content = response.body.string();
  if (!content || content.length < 20) {
    throw new Error("Downloaded content is too short");
  }

  files.write(localPath, content);
  logStep("Updated: " + localPath);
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
