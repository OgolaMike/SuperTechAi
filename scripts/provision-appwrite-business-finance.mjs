#!/usr/bin/env node
/**
 * Provision private business-payment tables for the Appwrite edition.
 * Idempotent: verifies existing schema and refuses mismatches. Creates no rows.
 */
const endpoint = (process.env.APPWRITE_ENDPOINT || "https://fra.cloud.appwrite.io/v1").replace(/\/$/, "");
const projectId = process.env.APPWRITE_PROJECT_ID || "6b06de46003dde834eb6";
const databaseId = process.env.APPWRITE_DATABASE_ID || "6b06e4d900325c304d98";
const apiKey = process.env.APPWRITE_API_KEY;
if (!apiKey) throw new Error("Set APPWRITE_API_KEY before provisioning.");
const root = endpoint + "/tablesdb/" + encodeURIComponent(databaseId) + "/tables";
const headers = { "X-Appwrite-Project": projectId, "X-Appwrite-Key": apiKey, "Content-Type": "application/json", "X-Appwrite-Response-Format": "1.9.5" };

async function req(path, method = "GET", body) {
  const response = await fetch(root + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const raw = await response.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch {}
  if (!response.ok) { const error = new Error("Appwrite " + method + " " + path + " (" + response.status + "): " + (data.message || data.type || "request_failed")); error.status = response.status; throw error; }
  return data;
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(fn, label) {
  for (let i = 0; i < 45; i++) { const result = await fn(); if (result) return result; await sleep(2000); }
  throw new Error("Timed out waiting for " + label);
}
async function list(path, key) {
  const q = encodeURIComponent(JSON.stringify({ method: "limit", values: [100] }));
  const result = await req(path + (path.includes("?") ? "&" : "?") + "queries[]=" + q);
  return Array.isArray(result[key]) ? result[key] : [];
}
const tables = [
 { id:"membership_payment_orders", name:"Membership Payment Orders",
   columns:[
    ["user_id","string",36,true],["sponsor_user_id","string",36,false],["team_owner_id","string",36,false],
    ["package_code","string",32,true],["amount_usdt_micros","integer",null,true],["currency","string",8,true],
    ["network","string",16,true],["token_standard","string",16,true],["receiving_address_snapshot","string",64,true],
    ["transaction_hash","string",128,false],["status","string",24,true],["created_at","datetime",null,true],
    ["submitted_at","datetime",null,false],["reviewed_at","datetime",null,false],["reviewed_by","string",36,false],
    ["review_reason","string",500,false],["verified_from_address","string",64,false],["verified_to_address","string",64,false],
    ["verified_amount_usdt_micros","integer",null,false],["verified_token_contract","string",64,false],
    ["verified_block_number","integer",null,false],["verified_at","datetime",null,false]
   ],
   indexes:[
    {key:"payment_orders_user",type:"key",columns:["user_id"]},
    {key:"payment_orders_status",type:"key",columns:["status"]},
    {key:"payment_orders_tx_unique",type:"unique",columns:["transaction_hash"]}
   ]
 },
 { id:"membership_payment_audit", name:"Membership Payment Audit",
   columns:[
    ["payment_order_id","string",36,true],["actor_user_id","string",36,true],["action","string",32,true],
    ["prior_status","string",24,false],["new_status","string",24,true],["reason","string",500,false],
    ["verified_facts_json","string",4000,false],["created_at","datetime",null,true]
   ],
   indexes:[{key:"payment_audit_order",type:"key",columns:["payment_order_id"]}]
 },
 { id:"commission_events", name:"Commission Events",
   columns:[
    ["source_order_id","string",36,true],["beneficiary_user_id","string",36,true],["commission_type","string",24,true],
    ["level","integer",null,false],["rate_basis_points","integer",null,true],
    ["commissionable_amount_usdt_micros","integer",null,true],["amount_usdt_micros","integer",null,true],
    ["status","string",16,true],["created_at","datetime",null,true]
   ],
   indexes:[
    {key:"commission_source_order",type:"key",columns:["source_order_id"]},
    {key:"commission_beneficiary",type:"key",columns:["beneficiary_user_id"]},
    {key:"commission_status",type:"key",columns:["status"]}
   ]
 },
 { id:"financial_ledger", name:"Financial Ledger",
   columns:[
    ["owner_user_id","string",36,true],["source_type","string",32,true],["source_id","string",64,true],
    ["direction","string",8,true],["amount_usdt_micros","integer",null,true],
    ["currency","string",8,true],["created_at","datetime",null,true]
   ],
   indexes:[
    {key:"ledger_owner",type:"key",columns:["owner_user_id"]},
    {key:"ledger_source",type:"key",columns:["source_id"]},
    {key:"ledger_created",type:"key",columns:["created_at"]}
   ]
 }
];

const sameColumnType = (actual, expected) => actual === expected || (expected === "string" && actual === "varchar");
const compatibleSize = (actual, expected) => !expected || (Number.isInteger(actual) && actual >= expected);

async function ensure(table) {
 const path = "/" + encodeURIComponent(table.id);
 let current;
 try { current = await req(path); }
 catch (error) {
  if (error.status !== 404) throw error;
  try { await req("", "POST", {tableId:table.id,name:table.name,permissions:[],rowSecurity:true,enabled:true}); }
  catch (createError) { if (createError.status !== 409) throw createError; }
  current = await waitFor(async()=>{try{return await req(path)}catch(e){if(e.status===404)return null;throw e}}, "table "+table.id);
 }
 if ((current.$permissions||[]).length !== 0 || current.rowSecurity !== true) {
  // Existing rows must not have client permissions before row security is enabled.
  for (let offset = 0; offset < 10000; offset += 100) {
   const limitQuery = encodeURIComponent(JSON.stringify({ method: "limit", values: [100] }));
   const offsetQuery = encodeURIComponent(JSON.stringify({ method: "offset", values: [offset] }));
   const result = await req(path+"/rows?queries[]="+limitQuery+"&queries[]="+offsetQuery);
   const rows = Array.isArray(result.rows) ? result.rows : [];
   if (rows.some(row => Array.isArray(row.$permissions) && row.$permissions.length > 0)) {
    throw new Error(table.id+" has row-level client permissions; refusing to enable row security until those rows are reviewed.");
   }
   if (rows.length < 100) break;
   if (offset === 9900) throw new Error(table.id+" row scan exceeded 10,000 rows; manual security review required.");
  }
  await req(path, "PUT", { name: current.name || table.name, permissions: [], rowSecurity: true, enabled: true });
  current = await req(path);
 }
 if ((current.$permissions||[]).length !== 0 || current.rowSecurity !== true) throw new Error(table.id+" privacy verification failed.");
 for (const [key,type,size,required] of table.columns) {
  let columns = await list(path+"/columns?limit=100","columns");
  const old = columns.find(x=>x.key===key);
  if (old) {
   if(!sameColumnType(old.type,type)||old.required!==required||!compatibleSize(old.size,size)||old.array!==false) throw new Error("Schema mismatch: "+table.id+"."+key);
   if(old.status!=="available") await waitFor(async()=>{columns=await list(path+"/columns?limit=100","columns");return columns.find(x=>x.key===key&&x.status==="available")}, "column "+key);
   continue;
  }
  await req(path+"/columns/"+type,"POST",{key,required,array:false,...(size?{size}:{})});
  await waitFor(async()=>{columns=await list(path+"/columns?limit=100","columns");return columns.find(x=>x.key===key&&x.status==="available")}, "column "+key);
 }
 for(const index of table.indexes) {
  let indexes=await list(path+"/indexes?limit=100","indexes");
  const old=indexes.find(x=>x.key===index.key);
  if(old) {
   if(old.type!==index.type||JSON.stringify(old.attributes||old.columns||[])!==JSON.stringify(index.columns)) throw new Error("Index mismatch: "+table.id+"."+index.key);
   if(old.status!=="available") await waitFor(async()=>{indexes=await list(path+"/indexes?limit=100","indexes");return indexes.find(x=>x.key===index.key&&x.status==="available")}, "index "+index.key);
   continue;
  }
  await req(path+"/indexes","POST",index);
  await waitFor(async()=>{indexes=await list(path+"/indexes?limit=100","indexes");return indexes.find(x=>x.key===index.key&&x.status==="available")}, "index "+index.key);
 }
 const verified=await req(path);
 const columns=await list(path+"/columns?limit=100","columns");
 const indexes=await list(path+"/indexes?limit=100","indexes");
 if((verified.$permissions||[]).length||verified.rowSecurity!==true) throw new Error("Privacy verification failed: "+table.id);
 for(const [key,type,size,required] of table.columns) if(!columns.some(x=>x.key===key&&sameColumnType(x.type,type)&&x.required===required&&compatibleSize(x.size,size)&&x.status==="available")) throw new Error("Column verification failed: "+table.id+"."+key);
 for(const index of table.indexes) if(!indexes.some(x=>x.key===index.key&&x.type===index.type&&x.status==="available")) throw new Error("Index verification failed: "+table.id+"."+index.key);
 console.log("Verified private table: "+table.id);
}
for(const table of tables) await ensure(table);
console.log("SUCCESS: all four private business tables provisioned and verified. No financial or member rows were created or modified.");
