auto.waitFor();

const REMOTE_BASE_URL = "http://10.8.0.55:8080/scripts";
const LOCAL_DIR = "/sdcard/auto-clock-in/scripts";
const MAIN_SCRIPT = "welink_clock.js";
const RUN_WINDOWS = [
  { label: "morning 8:55 +/- 4", hour: 8, minute: 55, spreadMinutes: 4 },
  { label: "evening 19:30 +/- 10", hour: 19, minute: 30, spreadMinutes: 10 }
];
const MAX_SLEEP_MS = 60 * 1000;

console.show();

let scheduledRunDates = {};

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

function pad2(value) {
  return value < 10 ? "0" + value : String(value);
}

function formatDate(date) {
  return date.getFullYear() + "-" + pad2(date.getMonth() + 1) + "-" + pad2(date.getDate());
}

function randomIntInclusive(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function buildRandomRunDate(baseDate, runWindow) {
  let candidate = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate(),
    runWindow.hour,
    runWindow.minute,
    0,
    0
  );

  candidate.setMinutes(candidate.getMinutes() + randomIntInclusive(-runWindow.spreadMinutes, runWindow.spreadMinutes));
  return candidate;
}

function getScheduledRunDate(baseDate, runWindow) {
  let key = formatDate(baseDate) + " " + runWindow.label;
  if (!scheduledRunDates[key]) {
    scheduledRunDates[key] = buildRandomRunDate(baseDate, runWindow);
  }

  return scheduledRunDates[key];
}

function pruneScheduledRunDates(now) {
  let today = formatDate(now);

  for (let key in scheduledRunDates) {
    if (Object.prototype.hasOwnProperty.call(scheduledRunDates, key) && key.indexOf(today) !== 0) {
      delete scheduledRunDates[key];
    }
  }
}

function getNextRunDate(now) {
  let candidates = [];
  pruneScheduledRunDates(now);

  for (let i = 0; i < RUN_WINDOWS.length; i++) {
    let runWindow = RUN_WINDOWS[i];
    let today = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    );
    let candidate = getScheduledRunDate(today, runWindow);

    if (candidate <= now) {
      let tomorrow = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1
      );
      candidate = getScheduledRunDate(tomorrow, runWindow);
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
