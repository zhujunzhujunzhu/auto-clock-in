auto.waitFor(); // 等待 Auto.js 无障碍服务就绪后再继续执行

const REMOTE_BASE_URL = "http://10.8.0.55:8080/scripts"; // 定义远程脚本文件所在的基础地址
const LOCAL_DIR = "/sdcard/auto-clock-in/scripts"; // 定义脚本下载后保存到手机本地的目录
const FILES = [ // 定义需要从远程服务器更新到本地的脚本文件列表
  "welink_clock.js", // 需要更新的主打卡脚本文件名
  // "check_current_app.js", // 需要更新的当前应用检测脚本文件名
  // "scan_welink_text.js" // 需要更新的 WeLink 文本扫描脚本文件名
]; // 结束待更新文件列表定义
const RUN_AFTER_UPDATE = false; // 控制更新完成后是否自动运行主脚本
const MAIN_SCRIPT = "welink_clock.js"; // 定义更新后可选自动运行的主脚本文件名

console.show(); // 显示 Auto.js 控制台，便于查看更新日志

function logStep(message) { // 定义统一的日志和提示输出函数
  console.log(new Date().toLocaleString() + " | " + message); // 在控制台输出带本地时间的日志信息
  toast(message); // 通过系统 Toast 弹出当前步骤提示
} // 结束 logStep 函数定义

function joinPath(dir, fileName) { // 定义本地目录和文件名拼接函数
  return dir.replace(/\/+$/, "") + "/" + fileName; // 去掉目录末尾多余斜杠后拼接文件名
} // 结束 joinPath 函数定义

function joinUrl(baseUrl, fileName) { // 定义远程基础地址和文件名拼接函数
  return baseUrl.replace(/\/+$/, "") + "/" + fileName; // 去掉地址末尾多余斜杠后拼接文件名
} // 结束 joinUrl 函数定义

function ensureLocalDir() { // 定义确保本地脚本目录存在的函数
  files.ensureDir(joinPath(LOCAL_DIR, ".keep")); // 借助占位文件路径创建父目录
} // 结束 ensureLocalDir 函数定义

function downloadText(url) { // 定义下载远程文本内容的函数
  logStep("Download: " + url); // 记录并提示当前正在下载的远程地址

  let response = http.get(url); // 使用 HTTP GET 请求获取远程文件响应
  if (!response) { // 判断请求是否没有返回有效响应对象
    throw new Error("No response: " + url); // 无响应时抛出错误并带上请求地址
  } // 结束无响应检查

  if (response.statusCode < 200 || response.statusCode >= 300) { // 判断 HTTP 状态码是否不在成功范围内
    throw new Error("HTTP " + response.statusCode + ": " + url); // 状态码异常时抛出包含状态码和地址的错误
  } // 结束状态码检查

  return response.body.string(); // 将响应体转换为字符串并返回
} // 结束 downloadText 函数定义

function validateScriptContent(fileName, content) { // 定义远程脚本内容基础校验函数
  if (!content || content.length < 20) { // 检查下载内容是否为空或长度异常偏短
    return false; // 内容过短时视为无效脚本
  } // 结束长度检查

  if (fileName === MAIN_SCRIPT) { // 主脚本需要更严格校验，避免错误页被写入后执行
    return (
      content.indexOf('const WELINK_PACKAGE = "com.huawei.welink"') >= 0 &&
      content.indexOf("function main()") >= 0
    ); // 返回主脚本关键特征是否存在
  } // 结束主脚本校验

  return true; // 其他脚本目前仅做基础长度校验
} // 结束 validateScriptContent 函数定义

function updateFile(fileName) { // 定义更新单个脚本文件的函数
  let url = joinUrl(REMOTE_BASE_URL, fileName); // 根据远程基础地址和文件名生成下载地址
  let localPath = joinPath(LOCAL_DIR, fileName); // 根据本地目录和文件名生成保存路径
  let content = downloadText(url); // 下载远程脚本内容

  if (!validateScriptContent(fileName, content)) { // 检查下载内容是否符合脚本基础特征
    throw new Error("Downloaded content is not a valid script: " + fileName); // 内容异常时抛出错误，避免写入无效脚本
  } // 结束下载内容有效性检查

  files.write(localPath, content); // 将下载到的脚本内容写入本地文件
  logStep("Updated: " + localPath); // 记录并提示该文件已更新完成
} // 结束 updateFile 函数定义

function runMainScript() { // 定义运行主脚本的函数
  let mainPath = joinPath(LOCAL_DIR, MAIN_SCRIPT); // 拼接主脚本在本地存储中的完整路径

  if (!files.exists(mainPath)) { // 检查主脚本文件是否存在
    throw new Error("Main script not found: " + mainPath); // 主脚本不存在时抛出错误
  } // 结束主脚本存在性检查

  logStep("Run: " + mainPath); // 记录并提示即将运行主脚本
  engines.execScriptFile(mainPath); // 使用 Auto.js 引擎执行本地主脚本文件
} // 结束 runMainScript 函数定义

function main() { // 定义脚本主流程函数
  ensureLocalDir(); // 确保本地脚本保存目录已经存在

  for (let i = 0; i < FILES.length; i++) { // 遍历所有需要更新的文件
    updateFile(FILES[i]); // 按文件列表顺序更新当前文件
  } // 结束文件更新循环

  logStep("Update completed"); // 记录并提示所有文件已更新完成

  if (RUN_AFTER_UPDATE) { // 判断是否配置为更新完成后自动运行主脚本
    runMainScript(); // 配置开启时执行主脚本
  } // 结束自动运行判断
} // 结束 main 函数定义

try { // 开始捕获主流程执行中的异常
  main(); // 执行脚本更新主流程
} catch (error) { // 捕获更新流程中抛出的错误
  console.error(error); // 将错误详情输出到控制台
  toast("Update failed"); // 通过 Toast 提示更新失败
  device.vibrate(800); // 让设备振动 800 毫秒提醒用户失败
} // 结束异常捕获处理
