#!/usr/bin/env node
/**
 * Idempotently provisions the private Appwrite Marketing campaigns table.
 * Creates schema only; no campaign/member data is created or changed.
 */
const endpoint=(process.env.APPWRITE_ENDPOINT||"https://fra.cloud.appwrite.io/v1").replace(/\/$/,"");
const projectId=process.env.APPWRITE_PROJECT_ID||"6b06de46003dde834eb6";
const databaseId=process.env.APPWRITE_DATABASE_ID||"6b06e4d900325c304d98";
const apiKey=process.env.APPWRITE_API_KEY;
if(!apiKey) throw new Error("Set APPWRITE_API_KEY before provisioning.");
const base=endpoint+"/tablesdb/"+encodeURIComponent(databaseId)+"/tables";
const headers={"X-Appwrite-Project":projectId,"X-Appwrite-Key":apiKey,"Content-Type":"application/json","X-Appwrite-Response-Format":"1.9.5"};
async function req(path,method="GET",body){const r=await fetch(base+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});const raw=await r.text();let data={};try{data=raw?JSON.parse(raw):{}}catch{}if(!r.ok){const e=new Error("Appwrite "+method+" "+path+" ("+r.status+"): "+(data.message||data.type||"request_failed"));e.status=r.status;throw e;}return data;}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(fn,label){for(let i=0;i<45;i++){const x=await fn();if(x)return x;await sleep(2000);}throw new Error("Timed out waiting for "+label);}
const id="marketing_campaigns",path="/"+id;
let table;
try{table=await req(path);}catch(e){if(e.status!==404)throw e;try{await req("","POST",{tableId:id,name:"Marketing Campaigns",permissions:[],rowSecurity:true,enabled:true});}catch(x){if(x.status!==409)throw x;}table=await wait(async()=>{try{return await req(path)}catch(e){if(e.status===404)return null;throw e;}},"marketing table");}
if((table.$permissions||[]).length||table.rowSecurity!==true)throw new Error("Marketing table must have private permissions and row security enabled.");
const columns=[
 ["owner_user_id","string",36,true],["title","string",120,true],["campaign_type","string",32,true],
 ["headline","string",180,true],["details","string",4000,true],["event_date","string",16,false],
 ["event_time","string",16,false],["venue","string",160,false],["call_to_action","string",120,false],
 ["caption","string",5000,false],["creative_url","string",2000,false],["status","string",16,true],
 ["created_at","datetime",null,true],["updated_at","datetime",null,true]
];
async function list(path,key){const x=await req(path+"?limit=100");return x[key]||[];}
for(const [key,type,size,required] of columns){let found=(await list(path+"/columns","columns")).find(c=>c.key===key);if(found){if(found.type!==type&&!(type==="string"&&found.type==="varchar")||found.required!==required||found.array!==false||(size&&found.size<size))throw new Error("Schema mismatch: "+key);if(found.status!=="available")await wait(async()=>{const c=(await list(path+"/columns","columns")).find(v=>v.key===key);return c?.status==="available"?c:null;},"column "+key);continue;}await req(path+"/columns/"+type,"POST",{key,required,array:false,...(size?{size}:{})});await wait(async()=>{const c=(await list(path+"/columns","columns")).find(v=>v.key===key);return c?.status==="available"?c:null;},"column "+key);}
for(const ix of [{key:"marketing_owner_created",type:"key",columns:["owner_user_id","created_at"]},{key:"marketing_status",type:"key",columns:["status"]}]){const old=(await list(path+"/indexes","indexes")).find(x=>x.key===ix.key);if(old){if(old.type!==ix.type||JSON.stringify(old.columns||old.attributes||[])!==JSON.stringify(ix.columns))throw new Error("Index mismatch: "+ix.key);if(old.status!=="available")await wait(async()=>{const v=(await list(path+"/indexes","indexes")).find(x=>x.key===ix.key);return v?.status==="available"?v:null;},"index "+ix.key);continue;}await req(path+"/indexes","POST",ix);await wait(async()=>{const v=(await list(path+"/indexes","indexes")).find(x=>x.key===ix.key);return v?.status==="available"?v:null;},"index "+ix.key);}
const verify=await req(path);if((verify.$permissions||[]).length||verify.rowSecurity!==true)throw new Error("Marketing privacy verification failed.");
console.log("SUCCESS: private marketing_campaigns schema provisioned and verified. No campaign data was created or modified.");
