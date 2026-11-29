import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const proxyPath = path.join(root, "functions/appwrite/[[path]].ts");
const clientPath = path.join(root, "src/lib/appwrite.ts");
const proxy = fs.readFileSync(proxyPath, "utf8");
const client = fs.readFileSync(clientPath, "utf8");
const checks = [
  ["Pages Appwrite function exists", fs.existsSync(proxyPath)],
  ["proxy targets only the configured Appwrite endpoint", proxy.includes("https://fra.cloud.appwrite.io")],
  ["proxy pins the Appwrite project ID", proxy.includes("6b06de46003dde834eb6")],
  ["proxy strips the /appwrite prefix and forwards to /v1", proxy.includes("'/v1' + incoming.pathname.replace(/^\\/appwrite(?=\\/|$)/, '')")],
  ["proxy forwards browser session cookies", proxy.includes("new Headers(request.headers)")],
  ["proxy rewrites Appwrite cookies to host-only cookies", proxy.includes("getSetCookie") && proxy.includes("domain=[^;]+")],
  ["production browser client uses same-origin /appwrite", client.includes(": '/appwrite'")],
  ["browser requests include credentials", client.includes("credentials: 'include'")],
];
const failed = checks.filter(([, passed]) => !passed);
for (const [label, passed] of checks) console.log(`${passed ? "PASS" : "FAIL"} ${label}`);
if (failed.length) process.exit(1);
