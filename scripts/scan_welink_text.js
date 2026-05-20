auto.waitFor();

console.show();
toast("Switch to target WeLink page in 5 seconds");

sleep(5000);

let pkg = currentPackage();
let activity = currentActivity();
let nodes = textMatches(/.+/).find();

console.log("=== WeLink Text Scan ===");
console.log("Package: " + pkg);
console.log("Activity: " + activity);
console.log("Text node count: " + nodes.length);
console.log("========================");

for (let i = 0; i < nodes.length; i++) {
  let node = nodes[i];
  let text = node.text();
  let bounds = node.bounds();

  console.log(
    i +
      " | " +
      text +
      " | " +
      bounds.left +
      "," +
      bounds.top +
      "," +
      bounds.right +
      "," +
      bounds.bottom
  );
}

toast("Text scan completed");
