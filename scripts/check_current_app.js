auto.waitFor();

console.show();
toast("Switch to WeLink in 5 seconds");

sleep(5000);

let pkg = currentPackage();
let activity = currentActivity();

console.log("=== Current App ===");
console.log("Package: " + pkg);
console.log("Activity: " + activity);
console.log("===================");

toast("App info printed");
