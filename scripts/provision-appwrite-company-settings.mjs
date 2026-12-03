#!/usr/bin/env node
/**
 * Idempotently provisions the private company settings table.
 * Verifies schema and privacy; does not create or modify settings rows.
 */
const endpoint = (process.env.APPWRITE_ENDPOINT || "https://fra.cloud.appwrite.io/v1").replace(/\/$/, "");
const projectId = process.env.APPWRITE_PROJECT_ID || "6b06de46003dde834eb6";
const databaseId = process.env.APPWRITE_DATABASE_ID || "6b06e4d900325c304d98";
const tableId = process.env.COMPANY_SETTINGS_TABLE_ID || "company_settings";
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
  try { data = raw ? JSON.parse(raw) : {}; } catch {}
  if (!response.ok) {
    const error = new Error("Appwrite " + method + " " + path + " failed (" + response.status + "): " + (data.message || data.type || "request_failed"));
    error.status = response.status;
    throw error;
  }
  return data;
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(check, label) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const value = await check();
    if (value) return value;
    await sleep(2000);
  }
  throw new Error("Timed out waiting for " + label + ".");
}
async function list(path, key) {
  const query = encodeURIComponent(JSON.stringify({ method: "limit", values: [100] }));
  const result = await request(path + (path.includes("?") ? "&" : "?") + "queries[]=" + query);
  return Array.isArray(result[key]) ? result[key] : [];
}

const tablePath = "/" + encodeURIComponent(tableId);
let table;
try { table = await request(tablePath); }
catch (error) {
  if (error.status !== 404) throw error;
  try {
    await request("", "POST", { tableId, name: "Company Settings", permissions: [], rowSecurity: true, enabled: true });
  } catch (createError) {
    if (createError.status !== 409) throw createError;
  }
  table = await waitFor(async () => {
    try { return await request(tablePath); }
    catch (readError) { if (readError.status === 404) return null; throw readError; }
  }, "company settings table");
}
if ((table.$permissions || []).length !== 0 || table.rowSecurity !== true) {
  throw new Error("company_settings must be private with row security enabled; refusing automatic changes.");
}

const definitions = [
  { key: "setting_key", type: "string", size: 80 },
  { key: "receiving_address", type: "string", size: 64 },
  { key: "updated_at", type: "string", size: 40 },
  { key: "updated_by", type: "string", size: 36 },
];
for (const definition of definitions) {
  let columns = await list(tablePath + "/columns?limit=100", "columns");
  const existing = columns.find(column => column.key === definition.key);
  if (existing) {
    if (existing.type !== definition.type || existing.required !== true || existing.size !== definition.size || existing.array !== false) {
      throw new Error("Existing " + definition.key + " column does not match; refusing to modify it.");
    }
    if (existing.status !== "available") {
      await waitFor(async () => {
        columns = await list(tablePath + "/columns?limit=100", "columns");
        return columns.find(column => column.key === definition.key && column.status === "available");
      }, "column " + definition.key);
    }
    continue;
  }
  await request(tablePath + "/columns/string", "POST", {
    key: definition.key, size: definition.size, required: true, array: false,
  });
  await waitFor(async () => {
    columns = await list(tablePath + "/columns?limit=100", "columns");
    return columns.find(column => column.key === definition.key && column.status === "available");
  }, "column " + definition.key);
}

const indexKey = "company_settings_key_unique";
let indexes = await list(tablePath + "/indexes?limit=100", "indexes");
const existingIndex = indexes.find(index => index.key === indexKey);
if (existingIndex) {
  if (existingIndex.type !== "unique" || JSON.stringify(existingIndex.attributes || existingIndex.columns || []) !== JSON.stringify(["setting_key"])) {
    throw new Error("Existing " + indexKey + " index does not match.");
  }
  if (existingIndex.status !== "available") {
    await waitFor(async () => {
      indexes = await list(tablePath + "/indexes?limit=100", "indexes");
      return indexes.find(index => index.key === indexKey && index.status === "available");
    }, "unique setting key index");
  }
} else {
  await request(tablePath + "/indexes", "POST", { key: indexKey, type: "unique", columns: ["setting_key"] });
  await waitFor(async () => {
    indexes = await list(tablePath + "/indexes?limit=100", "indexes");
    return indexes.find(index => index.key === indexKey && index.status === "available");
  }, "unique setting key index");
}

table = await request(tablePath);
const columns = await list(tablePath + "/columns?limit=100", "columns");
indexes = await list(tablePath + "/indexes?limit=100", "indexes");
const missingColumns = definitions.filter(def => !columns.some(column =>
  column.key === def.key && column.type === def.type && column.size === def.size &&
  column.required === true && column.array === false && column.status === "available"));
const verifiedIndex = indexes.some(index => index.key === indexKey && index.type === "unique" &&
  (index.attributes || index.columns || []).join(",") === "setting_key" && index.status === "available");
if (missingColumns.length || !verifiedIndex || (table.$permissions || []).length !== 0 || table.rowSecurity !== true) {
  throw new Error("Company settings verification failed. Missing columns: " + missingColumns.map(item => item.key).join(", ") + "; unique setting key index: " + verifiedIndex);
}
console.log("SUCCESS: private company_settings table, columns and unique setting_key index verified. No settings rows changed.");
