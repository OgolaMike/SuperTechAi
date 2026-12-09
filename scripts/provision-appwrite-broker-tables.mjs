/**
 * SuperTech AI — idempotent Appwrite broker connection table provisioner.
 *
 * Creates cTrader OAuth state/grant, Binance Spot/Futures, and OKX read-only
 * credential tables. It never reads or migrates member credentials, never
 * deletes data, and stops on unsafe table permissions or column type drift.
 *
 * Run from the repository root:
 *   APPWRITE_API_KEY="..." node scripts/provision-appwrite-broker-tables.mjs
 *
 * Use a temporary server-side key with database/table/column/index management
 * scopes. Never put the key in the browser, source control, or chat.
 */

const endpoint = (process.env.APPWRITE_ENDPOINT || "https://fra.cloud.appwrite.io/v1").replace(/\/$/, "");
const projectId = process.env.APPWRITE_PROJECT_ID || "6b06de46003dde834eb6";
const databaseId = process.env.APPWRITE_DATABASE_ID || "6b06e4d900325c304d98";
const apiKey = process.env.APPWRITE_API_KEY;

if (!apiKey) {
  console.error("Missing APPWRITE_API_KEY. Set it in your local shell; never paste it into chat.");
  process.exit(1);
}

const headers = {
  "Content-Type": "application/json",
  "X-Appwrite-Project": projectId,
  "X-Appwrite-Key": apiKey,
};
const root = `/tablesdb/${databaseId}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function request(path, method = "GET", body) {
  const response = await fetch(`${endpoint}${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const raw = await response.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = { message: raw }; }
  if (!response.ok) {
    const error = new Error(`${method} ${path} failed (${response.status}): ${data.message || raw}`);
    error.status = response.status;
    throw error;
  }
  return data;
}

async function list(path, property) {
  const result = await request(path);
  return Array.isArray(result[property]) ? result[property] : [];
}

const specs = [
  {
    id: "ctrader_oauth_states",
    name: "cTrader OAuth States",
    columns: [
      { key: "state_hash", type: "varchar", size: 64, required: true },
      { key: "user_id", type: "varchar", size: 36, required: true },
      { key: "redirect_path", type: "varchar", size: 512, required: true },
      { key: "redirect_origin", type: "varchar", size: 256, required: false },
      { key: "expires_at", type: "varchar", size: 40, required: true },
      { key: "consumed_at", type: "varchar", size: 40, required: false },
    ],
    indexes: [{ key: "ctrader_oauth_state_hash_unique", type: "unique", columns: ["state_hash"] }],
  },
  {
    id: "ctrader_account_grants",
    name: "cTrader Account Grants",
    columns: [
      { key: "user_id", type: "varchar", size: 36, required: true },
      { key: "encrypted_access_token", type: "varchar", size: 4096, required: true },
      { key: "encrypted_refresh_token", type: "varchar", size: 4096, required: true },
      { key: "token_expires_at", type: "varchar", size: 40, required: true },
      { key: "granted_scopes", type: "varchar", size: 64, required: false },
      { key: "status", type: "varchar", size: 32, required: true },
      { key: "accounts_json", type: "mediumtext", required: false },
      { key: "selected_account_id", type: "varchar", size: 64, required: false },
      { key: "selected_account_is_live", type: "boolean", required: false },
      { key: "accounts_discovered_at", type: "varchar", size: 40, required: false },
      { key: "permission_scope", type: "varchar", size: 64, required: false },
    ],
    indexes: [{ key: "ctrader_account_user_unique", type: "unique", columns: ["user_id"] }],
  },
  {
    id: "binance_spot_credentials",
    name: "Binance Spot Credentials",
    columns: [
      { key: "user_id", type: "varchar", size: 36, required: true },
      { key: "encrypted_api_key", type: "varchar", size: 4096, required: true },
      { key: "encrypted_api_secret", type: "varchar", size: 4096, required: true },
      { key: "api_key_last4", type: "varchar", size: 4, required: true },
      { key: "status", type: "varchar", size: 32, required: true },
      { key: "verified_at", type: "varchar", size: 40, required: true },
      { key: "can_trade", type: "boolean", required: true },
      { key: "can_withdraw", type: "boolean", required: true },
    ],
    indexes: [{ key: "binance_spot_user_unique", type: "unique", columns: ["user_id"] }],
  },
  {
    id: "binance_futures_credentials",
    name: "Binance Futures Credentials",
    columns: [
      { key: "user_id", type: "varchar", size: 36, required: true },
      { key: "encrypted_api_key", type: "varchar", size: 4096, required: true },
      { key: "encrypted_api_secret", type: "varchar", size: 4096, required: true },
      { key: "api_key_last4", type: "varchar", size: 4, required: true },
      { key: "status", type: "varchar", size: 32, required: true },
      { key: "verified_at", type: "varchar", size: 40, required: true },
      { key: "can_trade", type: "boolean", required: true },
      { key: "can_withdraw", type: "boolean", required: true },
    ],
    indexes: [{ key: "binance_futures_user_unique", type: "unique", columns: ["user_id"] }],
  },
  {
    id: "okx_futures_credentials",
    name: "OKX Futures Read-only Credentials",
    columns: [
      { key: "user_id", type: "varchar", size: 36, required: true },
      { key: "encrypted_api_key", type: "varchar", size: 4096, required: true },
      { key: "encrypted_api_secret", type: "varchar", size: 4096, required: true },
      { key: "encrypted_passphrase", type: "varchar", size: 4096, required: true },
      { key: "api_key_last4", type: "varchar", size: 4, required: true },
      { key: "status", type: "varchar", size: 32, required: true },
      { key: "verified_at", type: "varchar", size: 40, required: true },
      { key: "account_uid", type: "varchar", size: 64, required: true },
      { key: "account_level", type: "varchar", size: 16, required: false },
      { key: "permissions", type: "varchar", size: 64, required: true },
    ],
    indexes: [{ key: "okx_futures_user_unique", type: "unique", columns: ["user_id"] }],
  },
];

async function ensureTable(spec) {
  const tables = await list(`${root}/tables?limit=100`, "tables");
  if (!tables.some((table) => table.$id === spec.id)) {
    try {
      await request(`${root}/tables`, "POST", {
        tableId: spec.id,
        name: spec.name,
        permissions: [],
        rowSecurity: true,
      });
      console.log(`Created table: ${spec.id}`);
    } catch (error) {
      if (error.status !== 409) throw error;
      console.log(`Table already exists: ${spec.id}`);
    }
  } else {
    console.log(`Preserving existing table: ${spec.id}`);
  }

  const table = await request(`${root}/tables/${spec.id}`);
  if (table.rowSecurity !== true || (table.permissions || []).length !== 0) {
    throw new Error(`SECURITY CHECK FAILED for ${spec.id}. Enable row security and remove all table-level client permissions, then rerun.`);
  }

  let columns = await list(`${root}/tables/${spec.id}/columns?limit=100`, "columns");
  for (const column of spec.columns) {
    const existing = columns.find((item) => item.key === column.key);
    if (existing) {
      if (existing.type !== column.type) {
        throw new Error(`Column type mismatch: ${spec.id}.${column.key} is ${existing.type}, expected ${column.type}. No changes made to that column.`);
      }
      continue;
    }
    const { key, type, size, required } = column;
    await request(`${root}/tables/${spec.id}/columns/${type}`, "POST", {
      columnId: key,
      key,
      required,
      ...(size ? { size } : {}),
    });
    console.log(`  Added column: ${key}`);
  }

  for (let attempt = 0; attempt < 45; attempt++) {
    columns = await list(`${root}/tables/${spec.id}/columns?limit=100`, "columns");
    const ready = spec.columns.every((expected) => {
      const actual = columns.find((item) => item.key === expected.key);
      return actual && actual.status === "available";
    });
    if (ready) break;
    if (attempt === 44) throw new Error(`Columns for ${spec.id} are still processing. Wait for Appwrite, then rerun.`);
    await sleep(2000);
  }

  let indexes = await list(`${root}/tables/${spec.id}/indexes?limit=100`, "indexes");
  for (const index of spec.indexes) {
    if (indexes.some((item) => item.key === index.key)) continue;
    await request(`${root}/tables/${spec.id}/indexes`, "POST", {
      indexId: index.key,
      key: index.key,
      type: index.type,
      columns: index.columns,
    });
    console.log(`  Added ${index.type} index: ${index.key}`);
  }

  for (let attempt = 0; attempt < 45; attempt++) {
    indexes = await list(`${root}/tables/${spec.id}/indexes?limit=100`, "indexes");
    const ready = spec.indexes.every((expected) => {
      const actual = indexes.find((item) => item.key === expected.key);
      return actual && actual.status === "available";
    });
    if (ready) break;
    if (attempt === 44) throw new Error(`Indexes for ${spec.id} are still processing. Wait for Appwrite, then rerun.`);
    await sleep(2000);
  }

  console.log(`Verified: ${spec.id} (row security ON; no client table permissions)`);
}

try {
  await request(root);
  for (const spec of specs) await ensureTable(spec);
  console.log("\nSUCCESS — cTrader, Binance and OKX read-only credential tables are ready.");
  console.log("Set these Cloudflare Worker variables:");
  console.log("CTRADER_OAUTH_STATES_TABLE_ID=ctrader_oauth_states");
  console.log("CTRADER_GRANTS_TABLE_ID=ctrader_account_grants");
  console.log("BINANCE_SPOT_CREDENTIALS_TABLE_ID=binance_spot_credentials");
  console.log("BINANCE_FUTURES_CREDENTIALS_TABLE_ID=binance_futures_credentials");
  console.log("OKX_CREDENTIALS_TABLE_ID=okx_futures_credentials");
} catch (error) {
  console.error("\nProvisioning stopped safely:", error.message);
  process.exit(1);
}
