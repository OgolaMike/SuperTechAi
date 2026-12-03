#!/usr/bin/env node
/**
 * Idempotently provisions the private Appwrite member network table.
 * It never creates or changes member rows.
 */
const endpoint = (process.env.APPWRITE_ENDPOINT || "https://fra.cloud.appwrite.io/v1").replace(/\/$/, "");
const projectId = process.env.APPWRITE_PROJECT_ID || "6b06de46003dde834eb6";
const databaseId = process.env.APPWRITE_DATABASE_ID || "6b06e4d900325c304d98";
const tableId = process.env.MEMBER_NETWORK_TABLE_ID || "member_network";
const apiKey = process.env.APPWRITE_API_KEY;
if (!apiKey) throw new Error("Missing APPWRITE_API_KEY.");

const root = endpoint + "/tablesdb/" + encodeURIComponent(databaseId) + "/tables";
const headers = {
  "X-Appwrite-Project": projectId,
  "X-Appwrite-Key": apiKey,
  "Content-Type": "application/json",
  "X-Appwrite-Response-Format": "1.9.5",
};

async function request(path, method = "GET", body) {
  const response = await fetch(root + path, {
    method, headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const raw = await response.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch { /* keep response status */ }
  if (!response.ok) {
    const error = new Error("Appwrite " + method + " " + path + " failed (" + response.status + "): " + (data.message || data.type || "request_failed"));
    error.status = response.status;
    throw error;
  }
  return data;
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function list(path, key) {
  const separator = path.includes("?") ? "&" : "?";
  const query = encodeURIComponent(JSON.stringify({ method: "limit", values: [100] }));
  const result = await request(path + separator + "queries[]=" + query);
  return Array.isArray(result[key]) ? result[key] : [];
}
async function waitFor(check, label) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const value = await check();
    if (value) return value;
    await wait(2000);
  }
  throw new Error("Timed out waiting for " + label + ".");
}

let current;
try { current = await request("/" + encodeURIComponent(tableId)); }
catch (error) {
  if (error.status !== 404) throw error;
  try {
    current = await request("", "POST", {
      tableId, name: "Member Network", permissions: [], rowSecurity: true, enabled: true,
    });
  } catch (createError) {
    if (createError.status !== 409) throw createError;
    current = await request("/" + encodeURIComponent(tableId));
  }
}
const tablePath = "/" + encodeURIComponent(tableId);

// Confirm all existing rows are private and contain the fields the Worker relies on.
for (let offset = 0; offset < 10000; offset += 100) {
  const limitQuery = encodeURIComponent(JSON.stringify({ method: "limit", values: [100] }));
  const offsetQuery = encodeURIComponent(JSON.stringify({ method: "offset", values: [offset] }));
  const result = await request(tablePath + "/rows?queries[]=" + limitQuery + "&queries[]=" + offsetQuery);
  const rows = Array.isArray(result.rows) ? result.rows : [];
  const exposed = rows.filter(row => Array.isArray(row.$permissions) && row.$permissions.length > 0);
  if (exposed.length) {
    throw new Error("Existing member_network rows have row-level permissions. Refusing automatic provisioning until those rows are reviewed.");
  }
  const incomplete = rows.filter(row => ["row_type", "user_id", "email", "referral_code", "sponsor_user_id", "team_owner_id", "role", "status", "created_at"]
    .some(key => typeof row[key] !== "string" || !row[key].trim()));
  if (incomplete.length) {
    throw new Error("Existing member_network rows are missing required Worker fields. Refusing automatic provisioning until those rows are reviewed.");
  }
  if (rows.length < 100) break;
  if (offset === 9900) throw new Error("member_network row scan exceeded 10,000 rows; manual security review required.");
}

if ((current.$permissions || []).length || current.rowSecurity !== true) {
  await request(tablePath, "PUT", {
    name: current.name || "Member Network",
    permissions: [],
    rowSecurity: true,
    enabled: true,
  });
  current = await request(tablePath);
}
const sameColumnType = (actual, expected) => actual === expected || (expected === "string" && actual === "varchar");

const definitions = [
  { key: "row_type", type: "string", size: 16 },
  { key: "user_id", type: "string", size: 36 },
  { key: "email", type: "string", size: 320 },
  { key: "referral_code", type: "string", size: 36 },
  { key: "sponsor_user_id", type: "string", size: 36 },
  { key: "team_owner_id", type: "string", size: 36 },
  { key: "role", type: "string", size: 16 },
  { key: "status", type: "string", size: 16 },
  { key: "created_at", type: "datetime" },
];
for (const definition of definitions) {
  let columns = await list(tablePath + "/columns?limit=100", "columns");
  const existing = columns.find(column => column.key === definition.key);
  if (existing) {
    if (!sameColumnType(existing.type, definition.type) || (definition.size && (!Number.isInteger(existing.size) || existing.size < definition.size))) {
      throw new Error("Existing " + definition.key + " column does not match; expected " + JSON.stringify({ type: definition.type, required: true, size: definition.size ?? null }) + "; found " + JSON.stringify({ type: existing.type, required: existing.required, size: existing.size ?? null, status: existing.status }) + ". Refusing to modify it.");
    }
    if (existing.required !== true) console.log("Preserving optional requiredness for existing " + definition.key + "; Worker validates this field before use.");
    if (existing.status !== "available") {
      await waitFor(async () => {
        columns = await list(tablePath + "/columns?limit=100", "columns");
        const column = columns.find(item => item.key === definition.key);
        return column?.status === "available" ? column : null;
      }, "column " + definition.key);
    }
    continue;
  }
  const body = { key: definition.key, required: true, array: false, ...(definition.size ? { size: definition.size } : {}) };
  await request(tablePath + "/columns/" + definition.type, "POST", body);
  await waitFor(async () => {
    columns = await list(tablePath + "/columns?limit=100", "columns");
    const column = columns.find(item => item.key === definition.key);
    return column?.status === "available" ? column : null;
  }, "column " + definition.key);
}

const indexDefinitions = [
  { key: "member_network_user_unique", type: "unique", columns: ["user_id"] },
  { key: "member_network_referral_unique", type: "unique", columns: ["referral_code"] },
  { key: "member_network_team_owner", type: "key", columns: ["team_owner_id"] },
  { key: "member_network_sponsor", type: "key", columns: ["sponsor_user_id"] },
  { key: "member_network_status", type: "key", columns: ["status"] },
];
for (const definition of indexDefinitions) {
  let indexes = await list(tablePath + "/indexes?limit=100", "indexes");
  const existing = indexes.find(index => index.key === definition.key);
  if (existing) {
    if (existing.type !== definition.type || JSON.stringify(existing.attributes || existing.columns || []) !== JSON.stringify(definition.columns)) {
      throw new Error("Existing index " + definition.key + " does not match.");
    }
    if (existing.status !== "available") {
      await waitFor(async () => {
        indexes = await list(tablePath + "/indexes?limit=100", "indexes");
        return indexes.find(index => index.key === definition.key && index.status === "available");
      }, "index " + definition.key);
    }
    continue;
  }
  await request(tablePath + "/indexes", "POST", definition);
  await waitFor(async () => {
    indexes = await list(tablePath + "/indexes?limit=100", "indexes");
    return indexes.find(index => index.key === definition.key && index.status === "available");
  }, "index " + definition.key);
}

const finalTable = await request(tablePath);
const finalColumns = await list(tablePath + "/columns?limit=100", "columns");
const finalIndexes = await list(tablePath + "/indexes?limit=100", "indexes");
const missingColumns = definitions.filter(def => !finalColumns.some(col => col.key === def.key && sameColumnType(col.type, def.type) && (!def.size || (Number.isInteger(col.size) && col.size >= def.size)) && col.status === "available"));
const missingIndexes = indexDefinitions.filter(def => !finalIndexes.some(index => index.key === def.key && index.type === def.type && index.status === "available"));
if (missingColumns.length || missingIndexes.length || (finalTable.$permissions || []).length || finalTable.rowSecurity !== true) {
  throw new Error("Member network schema verification failed. Missing columns: " + missingColumns.map(x => x.key).join(", ") + "; missing indexes: " + missingIndexes.map(x => x.key).join(", "));
}
console.log("SUCCESS: private member_network table, required columns and indexes verified.");
