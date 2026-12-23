/**
 * Idempotently provisions private Appwrite automation opportunity and event tables.
 * This script creates schema only; it does not enable execution or touch broker credentials.
 * Run with APPWRITE_API_KEY in a local shell. Never paste secrets into chat or commit them.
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
const root = `/tablesdb/${databaseId}`;
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
async function request(path, method = "GET", body) {
  const response = await fetch(endpoint + path, { method, headers, signal: AbortSignal.timeout(20000), ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const raw = await response.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = { message: raw }; }
  if (!response.ok) { const error = new Error(`${method} ${path} failed (${response.status}): ${data.message || raw}`); error.status = response.status; throw error; }
  return data;
}
async function list(path, key) {
  const result = await request(path);
  return Array.isArray(result[key]) ? result[key] : [];
}
const specs = [
  {
    id: "automation_opportunities", name: "Automation Opportunities",
    columns: [
      ["user_id","varchar",36,true],["opportunity_key","varchar",32,true],["signal_key","varchar",160,true],
      ["symbol","varchar",64,true],["asset_name","varchar",120,true],["timeframe","varchar",8,true],
      ["granularity","integer",null,true],["direction","varchar",4,true],["signal_epoch","integer",null,true],
      ["entry","float",null,true],["stop_loss","float",null,true],["tp1","float",null,true],["tp2","float",null,true],["tp3","float",null,true],
      ["bollinger_grade","varchar",2,false],["bollinger_score","integer",null,false],["bollinger_bandwidth_percent","float",null,false],
      ["eligibility_status","varchar",24,true],["execution_status","varchar",24,true],["execution_attempts","integer",null,true],
      ["outcome_status","varchar",24,true],["index_eligible","boolean",null,true],
      ["broker_id","varchar",40,false],["broker_order_id","varchar",100,false],["actual_entry","float",null,false],
      ["slippage","float",null,false],["stop_protected","boolean",null,false],["risk_compliant","boolean",null,false],["tp2_hit","boolean",null,false],
      ["gross_pnl","float",null,false],["fees","float",null,false],["funding","float",null,false],["net_pnl","float",null,false],
      ["closed_at","varchar",40,false],["created_at","varchar",40,true],["updated_at","varchar",40,true],["last_seen_at","varchar",40,true],
    ].map(([key,type,size,required]) => ({ key,type,size,required })),
    indexes: [
      { key:"automation_opportunity_key_unique", type:"unique", columns:["opportunity_key"] },
      { key:"automation_user_created", type:"key", columns:["user_id","created_at"] },
      { key:"automation_user_status", type:"key", columns:["user_id","execution_status"] },
    ],
  },
  {
    id:"automation_order_events", name:"Automation Order Events",
    columns:[
      {key:"user_id",type:"varchar",size:36,required:true},
      {key:"opportunity_id",type:"varchar",size:32,required:true},
      {key:"event_type",type:"varchar",size:48,required:true},
      {key:"event_source",type:"varchar",size:48,required:true},
      {key:"occurred_at",type:"varchar",size:40,required:true},
      {key:"details_json",type:"mediumtext",required:false},
    ],
    indexes:[
      {key:"automation_event_opportunity_time",type:"key",columns:["opportunity_id","occurred_at"]},
      {key:"automation_event_user_time",type:"key",columns:["user_id","occurred_at"]},
    ],
  },
];
async function ensureTable(spec) {
  console.log(`Ensuring private automation table: ${spec.id}`);
  const tables = await list(`${root}/tables?limit=100`, "tables");
  if (!tables.some(item => item.$id === spec.id)) {
    try { await request(`${root}/tables`, "POST", { tableId:spec.id, name:spec.name, permissions:[], rowSecurity:true }); }
    catch (error) { if (error.status !== 409) throw error; }
  }
  const table = await request(`${root}/tables/${spec.id}`);
  if (table.rowSecurity !== true || (table.permissions || []).length !== 0) throw new Error(`SECURITY CHECK FAILED: ${spec.id} must have row security enabled and no table-level client permissions.`);
  let columns = await list(`${root}/tables/${spec.id}/columns?limit=100`, "columns");
  for (const column of spec.columns) {
    const existing = columns.find(item => item.key === column.key);
    if (existing) {
      const normalizeType = (value) => value === "double" || value === "float" ? "float" : value;
      if (normalizeType(existing.type) !== normalizeType(column.type)) throw new Error(`Column type mismatch: ${spec.id}.${column.key} is ${existing.type}, expected ${column.type}.`);
      continue;
    }
    const {key,type,size,required} = column;
    const apiType = type === "float" ? "float" : type;
    console.log(`  Creating column ${key} (${apiType})`);
    try {
      await request(`${root}/tables/${spec.id}/columns/${apiType}`, "POST", { columnId:key, key, required, ...(size ? {size} : {}) });
    } catch (error) {
      if (error.status !== 409) throw error;
      // Appwrite can report a duplicate before the collection list reflects it.
      // Read the exact column resource, retrying briefly for schema consistency.
      const normalizeType = (value) => value === "double" || value === "float" ? "float" : value;
      let raced = null;
      let lookupError = null;
      for (let attempt = 0; attempt < 10 && !raced; attempt++) {
        try {
          raced = await request(`${root}/tables/${spec.id}/columns/${key}`);
        } catch (readError) {
          lookupError = readError;
          if (readError.status !== 404) throw readError;
          columns = await list(`${root}/tables/${spec.id}/columns?limit=100`, "columns");
          raced = columns.find(item => item.key === key || item.$id === key) || null;
          if (!raced && attempt < 9) await sleep(500);
        }
      }
      if (!raced) {
        throw new Error(`Column create conflict for ${spec.id}.${key}; Appwrite reports the key exists, but direct lookup and list lookup could not resolve it. Last lookup: ${lookupError?.message || "not found"}.`);
      }
      const existingType = normalizeType(raced.type);
      const expectedType = normalizeType(type);
      if (existingType !== expectedType) {
        throw new Error(`Column create conflict for ${spec.id}.${key}; existing type is ${raced.type || "unknown"}, expected ${type}. No schema change was made.`);
      }
      console.log(`  Verified pre-existing column ${key} (${raced.type}) after duplicate response.`);
    }
  }
  for (let attempt=0; attempt<120; attempt++) {
    // Appwrite may return a duplicate-column conflict while its collection
    // listing omits the same columns. Resolve each schema entry by its exact
    // resource first, then fall back to the collection list only on 404.
    columns = await list(`${root}/tables/${spec.id}/columns?limit=100`, "columns");
    const resolved = await Promise.all(spec.columns.map(async expected => {
      try {
        return await request(`${root}/tables/${spec.id}/columns/${expected.key}`);
      } catch (error) {
        if (error.status !== 404) throw error;
        return columns.find(actual => actual.key === expected.key || actual.$id === expected.key) || null;
      }
    }));
    const pending = resolved.filter(actual => !actual || actual.status !== "available");
    if (!pending.length) break;
    if (pending.some(actual => actual && ["failed","stuck"].includes(String(actual.status)))) {
      throw new Error(`Column provisioning failed for ${spec.id}: ${pending.map(actual => actual ? (actual.key || actual.$id) + "=" + actual.status : "missing").join(", ")}`);
    }
    if (attempt % 10 === 0) console.log(`  Still waiting for ${spec.id} columns: ${pending.map(actual => actual ? (actual.key || actual.$id) + "=" + actual.status : "missing").join(", ")}`);
    if (attempt===119) throw new Error(`Columns for ${spec.id} are still processing: ${pending.map(actual => actual ? (actual.key || actual.$id) + "=" + actual.status : "missing").join(", ")}`);
    await sleep(2000);
  }
  console.log(`  Columns available in ${spec.id}; ensuring indexes`);
  let indexes = await list(`${root}/tables/${spec.id}/indexes?limit=100`, "indexes");
  for (const index of spec.indexes) if (!indexes.some(item=>item.key===index.key)) {
    console.log(`  Creating index ${index.key}`);
    await request(`${root}/tables/${spec.id}/indexes`, "POST", { indexId:index.key, key:index.key, type:index.type, columns:index.columns });
  }
  console.log(`  Waiting for indexes in ${spec.id}`);
  for (let attempt=0; attempt<120; attempt++) {
    indexes = await list(`${root}/tables/${spec.id}/indexes?limit=100`, "indexes");
    const pending = spec.indexes.map(expected => indexes.find(actual => actual.key===expected.key)).filter(actual => !actual || actual.status!=="available");
    if (!pending.length) break;
    if (pending.some(actual => actual && ["failed","stuck"].includes(String(actual.status)))) {
      throw new Error(`Index provisioning failed for ${spec.id}: ${pending.map(actual => actual ? actual.key + "=" + actual.status : "missing").join(", ")}`);
    }
    if (attempt % 10 === 0) console.log(`  Still waiting for ${spec.id} indexes: ${pending.map(actual => actual ? actual.key + "=" + actual.status : "missing").join(", ")}`);
    if (attempt===119) throw new Error(`Indexes for ${spec.id} are still processing: ${pending.map(actual => actual ? actual.key + "=" + actual.status : "missing").join(", ")}`);
    await sleep(2000);
  }
  console.log(`Verified ${spec.id}: row security ON, no client table permissions.`);
}
try {
  await request(root);
  for (const spec of specs) await ensureTable(spec);
  console.log("SUCCESS — private Appwrite automation ledger schema is ready.");
  console.log("Set Worker vars: AUTOMATION_OPPORTUNITIES_TABLE_ID=automation_opportunities");
  console.log("Set Worker vars: AUTOMATION_ORDER_EVENTS_TABLE_ID=automation_order_events");
} catch (error) {
  console.error("Provisioning stopped safely:", error.message);
  process.exit(1);
}
