auto.waitFor();

const REMOTE_BASE_URL = "http://10.8.0.55:8080/scripts";
const LOCAL_DIR = "/sdcard/auto-clock-in/scripts";
const MAIN_SCRIPT = "welink_clock.js";
const RUN_TIMES = [
  { hour: 8, minute: 30 },
  { hour: 19, minute: 0 }
];
const MAX_SLEEP_MS = 60 * 1000;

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

function validateMainScriptContent(content) {
  return (
    content.indexOf('const WELINK_PACKAGE = "com.huawei.welink"') >= 0 &&
    content.indexOf("function main()") >= 0
  );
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
  if (!content || content.length < 20 || !validateMainScriptContent(content)) {
    throw new Error("Downloaded content is not a valid clock script");
  }

  files.write(localPath, content);
  logStep("Updated: " + localPath);
  return localPath;
}

function runClockScript() {
  ensureLocalDir();

  let localPath = downloadMainScript();
  logStep("Run: " + localPath);
  engines.execScriptFile(localPath);
}

function getNextRunDate(now) {
  let candidates = [];

  for (let i = 0; i < RUN_TIMES.length; i++) {
    let runTime = RUN_TIMES[i];
    let candidate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      runTime.hour,
      runTime.minute,
      0,
      0
    );

    if (candidate <= now) {
      candidate.setDate(candidate.getDate() + 1);
    }

    candidates.push(candidate);
  }

  candidates.sort(function (a, b) {
    return a.getTime() - b.getTime();
  });

  return candidates[0];
}

function sleepUntil(targetDate) {
  while (true) {
    let now = new Date();
    let remaining = targetDate.getTime() - now.getTime();

    if (remaining <= 0) {
      return;
    }

    sleep(Math.min(remaining, MAX_SLEEP_MS));
  }
}

function main() {
  logStep("Scheduled runner started");

  while (true) {
    let now = new Date();
    let nextRunDate = getNextRunDate(now);

    logStep("Next run: " + nextRunDate.toLocaleString());
    sleepUntil(nextRunDate);

    try {
      runClockScript();
    } catch (error) {
      console.error(error);
      toast("Scheduled run failed");
      device.vibrate(800);
    }

    sleep(70 * 1000);
  }
}

main();
