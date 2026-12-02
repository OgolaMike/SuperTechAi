const endpoint = (process.env.APPWRITE_ENDPOINT || "https://fra.cloud.appwrite.io/v1").replace(/\\/$/, "");
const projectId = process.env.APPWRITE_PROJECT_ID || "6b06de46003dde834eb6";
const databaseId = process.env.APPWRITE_DATABASE_ID || "6b06e4d900325c304d98";
const apiKey = process.env.APPWRITE_API_KEY;
const tableId = "company_settings";

if (!apiKey) {
  console.error("Set APPWRITE_API_KEY before provisioning the Company settings table.");
  process.exit(1);
}

const headers = {
  "X-Appwrite-Project": projectId,
  "X-Appwrite-Key": apiKey,
  "Content-Type": "application/json",
};

async function request(path, method, body) {
  const result = await fetch(`${endpoint}${path}`, {
    method,
    headers,
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (result.ok) return result.status === 204 ? null : result.json();
  const details = await result.text();
  if (result.status === 409) return null;
  throw new Error(`Appwrite ${method} ${path} failed (${result.status}): ${details}`);
}

await request(`/tablesdb/${databaseId}/tables`, "POST", {
  tableId,
  name: "Company Settings",
  permissions: [],
  rowSecurity: true,
});

const columns = [
  ["setting_key", 80, true],
  ["receiving_address", 64, true],
  ["updated_at", 40, true],
  ["updated_by", 36, true],
];
for (const [key, size, required] of columns) {
  await request(`/tablesdb/${databaseId}/tables/${tableId}/columns/string`, "POST", {
    key, size, required, default: null,
  });
}

console.log(`Company settings table "${tableId}" is ready. Worker variable COMPANY_SETTINGS_TABLE_ID=${tableId}.`);
