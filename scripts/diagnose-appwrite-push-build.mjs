const endpoint = (process.env.APPWRITE_ENDPOINT || "https://fra.cloud.appwrite.io/v1").replace(/\/$/, "");
const project = process.env.APPWRITE_PROJECT_ID;
const key = process.env.APPWRITE_API_KEY;
const functionId = process.env.APPWRITE_PUSH_FUNCTION_ID || "6b09235f0025023f8390";

if (!project || !key) {
  console.log("Skipping Appwrite Push diagnostics: APPWRITE_API_KEY or project ID is unavailable.");
  process.exit(0);
}

const headers = { "X-Appwrite-Project": project, "X-Appwrite-Key": key };
async function get(path) {
  const response = await fetch(`${endpoint}${path}`, { headers, cache: "no-store" });
  const text = await response.text();
  let body;
  try { body = JSON.parse(text); } catch { body = { raw: text.slice(0, 1500) }; }
  if (!response.ok) throw new Error(`Appwrite API ${response.status} for ${path}: ${JSON.stringify(body).slice(0, 2000)}`);
  return body;
}

const fn = await get(`/functions/${encodeURIComponent(functionId)}`);
const deploymentId = fn.latestDeploymentId || fn.deploymentId;
const [projectVariables, functionVariables] = await Promise.all([
  get("/project/variables?limit=100"),
  get(`/functions/${encodeURIComponent(functionId)}/variables?limit=100`),
]);
console.log("Appwrite Push environment variable names:", JSON.stringify({
  project: (projectVariables.variables || []).map((item) => item.key).filter(Boolean),
  function: (functionVariables.variables || []).map((item) => item.key).filter(Boolean),
}));
console.log("Appwrite Push function configuration:", JSON.stringify({
  id: fn.$id, name: fn.name, runtime: fn.runtime, enabled: fn.enabled, live: fn.live,
  entrypoint: fn.entrypoint, commands: fn.commands,
  providerRepositoryId: fn.providerRepositoryId, providerBranch: fn.providerBranch,
  providerRootDirectory: fn.providerRootDirectory, providerPaths: fn.providerPaths,
  providerDeployments: fn.providerDeployments, latestDeploymentId: fn.latestDeploymentId,
  latestDeploymentStatus: fn.latestDeploymentStatus, activeDeploymentId: fn.deploymentId,
  events: fn.events, schedule: fn.schedule, interval: fn.interval,
  variableKeys: (fn.vars || []).map((item) => item.key).filter(Boolean),
}));
if (!deploymentId) throw new Error("Appwrite Push function has no deployment ID.");
const deployment = await get(`/functions/${encodeURIComponent(functionId)}/deployments/${encodeURIComponent(deploymentId)}`);
let logs = String(deployment.buildLogs || "");
logs = logs
  .replace(/(Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, "$1[REDACTED]")
  .replace(/(key|secret|token|password)(\s*[:=]\s*)[^\s,;]+/gi, "$1$2[REDACTED]");
console.log("Latest Appwrite Push deployment:", JSON.stringify({
  id: deployment.$id, status: deployment.status, type: deployment.type,
  entrypoint: deployment.entrypoint, buildId: deployment.buildId,
  sourceSize: deployment.sourceSize, buildSize: deployment.buildSize,
  providerBranch: deployment.providerBranch,
  providerCommitHash: deployment.providerCommitHash,
}));
console.log("Appwrite Push build logs (redacted):\n" + (logs || "[No build logs returned by Appwrite.]"));
if (deployment.status === "failed") process.exitCode = 0;
