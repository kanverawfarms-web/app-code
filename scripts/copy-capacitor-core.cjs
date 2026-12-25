// Copies Capacitor's core script into src/ so the app page can reach the Android plugins.
// Runs after every `npm install`, so it always matches the installed @capacitor/core.
const fs = require("fs");
const path = require("path");
const from = path.join(__dirname, "..", "node_modules", "@capacitor", "core", "dist", "capacitor.js");
const to = path.join(__dirname, "..", "src", "assets", "vendor", "capacitor.js");
const js = fs.readFileSync(from, "utf8").replace(/\n\/\/# sourceMappingURL=.*\s*$/, "\n");
fs.writeFileSync(to, js);
console.log("capacitor.js copied to src/assets/vendor");
