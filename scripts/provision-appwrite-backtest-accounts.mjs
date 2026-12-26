/**
 * Provisions the private Appwrite table used for persistent member practice accounts.
 * Requires APPWRITE_API_KEY in the local shell. Never put the key in source control.
 */
const endpoint = (process.env.APPWRITE_ENDPOINT || "https://fra.cloud.appwrite.io/v1").replace(/\/$/, "");
const projectId = process.env.APPWRITE_PROJECT_ID || "6b06de46003dde834eb6";
const databaseId = process.env.APPWRITE_DATABASE_ID || "6b06e4d900325c304d98";
const apiKey = process.env.APPWRITE_API_KEY;
if (!apiKey) {
  console.error("Missing APPWRITE_API_KEY. Set it locally; never paste it into chat.");
  process.exit(1);
}
const headers = { "Content-Type": "application/json", "X-Appwrite-Project": projectId, "X-Appwrite-Key": apiKey };
const root = "/tablesdb/" + databaseId;
async function request(path, method = "GET", body) {
  const response = await fetch(endpoint + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const raw = await response.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = { message: raw }; }
  if (!response.ok) { const error = new Error(method + " " + path + " failed (" + response.status + "): " + (data.message || raw)); error.status = response.status; throw error; }
  return data;
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const spec = {
  id: "backtest_accounts",
  name: "Backtest Practice Accounts",
  columns: [
    { key: "user_id", type: "varchar", size: 36, required: true },
    { key: "replay_key", type: "varchar", size: 240, required: true },
    { key: "account_json", type: "mediumtext", required: true },
    { key: "updated_at", type: "varchar", size: 40, required: true },
  ],
  indexes: [{ key: "backtest_account_user_unique", type: "unique", columns: ["user_id"] }],
};
async function list(path, key) {
  const result = await request(path);
  return Array.isArray(result[key]) ? result[key] : [];
}
async function provision() {
  const tables = await list(root + "/tables?limit=100", "tables");
  if (!tables.some(item => item.$id === spec.id)) {
    try { await request(root + "/tables", "POST", { tableId: spec.id, name: spec.name, permissions: [], rowSecurity: true }); }
    catch (error) { if (error.status !== 409) throw error; }
  }
  const table = await request(root + "/tables/" + spec.id);
  if (table.rowSecurity !== true || (table.permissions || []).length !== 0) {
    throw new Error("SECURITY CHECK FAILED: backtest_accounts must have row security enabled and no table-level client permissions.");
  }
  let columns = await list(root + "/tables/" + spec.id + "/columns?limit=100", "columns");
  for (const column of spec.columns) {
    const existing = columns.find(item => item.key === column.key);
    if (existing) {
      const expectedType = column.type === "double" || column.type === "float" ? "float" : column.type;
      const actualType = existing.type === "double" || existing.type === "float" ? "float" : existing.type;
      if (actualType !== expectedType) throw new Error("Column type mismatch for " + column.key + ".");
      continue;
    }
    try {
      await request(root + "/tables/" + spec.id + "/columns/" + column.type, "POST", {
        columnId: column.key, key: column.key, required: column.required, ...(column.size ? { size: column.size } : {}),
      });
    } catch (error) { if (error.status !== 409) throw error; }
  }
  for (let attempt = 0; attempt < 90; attempt++) {
    columns = await list(root + "/tables/" + spec.id + "/columns?limit=100", "columns");
    const pending = spec.columns.filter(expected => !columns.some(actual => actual.key === expected.key && actual.status === "available"));
    if (!pending.length) break;
    if (attempt === 89) throw new Error("Appwrite columns are still processing: " + pending.map(item => item.key).join(", "));
    await sleep(1000);
  }
  let indexes = await list(root + "/tables/" + spec.id + "/indexes?limit=100", "indexes");
  for (const index of spec.indexes) if (!indexes.some(item => item.key === index.key)) {
    try { await request(root + "/tables/" + spec.id + "/indexes", "POST", { indexId: index.key, key: index.key, type: index.type, columns: index.columns }); }
    catch (error) { if (error.status !== 409) throw error; }
  }
  for (let attempt = 0; attempt < 90; attempt++) {
    indexes = await list(root + "/tables/" + spec.id + "/indexes?limit=100", "indexes");
    const pending = spec.indexes.filter(expected => !indexes.some(actual => actual.key === expected.key && actual.status === "available"));
    if (!pending.length) break;
    if (attempt === 89) throw new Error("Appwrite index is still processing: " + pending.map(item => item.key).join(", "));
    await sleep(1000);
  }
  console.log("SUCCESS: backtest_accounts is ready; row security ON, table permissions empty, unique member index available.");
}
provision().catch(error => { console.error("Provisioning stopped safely:", error.message); process.exit(1); });
