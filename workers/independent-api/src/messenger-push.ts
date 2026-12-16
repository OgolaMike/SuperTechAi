import type { Env } from "./index";

type PushRow = { $id: string; user_id?: string; endpoint?: string; p256dh?: string; auth?: string };
const enc = new TextEncoder();
function decode(value: string): Uint8Array {
  const normalized=value.replace(/-/g,"+").replace(/_/g,"/");
  return Uint8Array.from(atob(normalized.padEnd(Math.ceil(normalized.length/4)*4,"=")),c=>c.charCodeAt(0));
}
function encode(value: Uint8Array): string {
  return btoa(String.fromCharCode(...value)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
async function digest(value: string): Promise<string> {
  const bytes=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(value)));
  return [...bytes].slice(0,16).map(v=>v.toString(16).padStart(2,"0")).join("");
}
const rowsUrl=(env:Env)=>env.APPWRITE_ENDPOINT.replace(/\/$/,"")+"/tablesdb/"+env.APPWRITE_DATABASE_ID+"/tables/"+encodeURIComponent(env.CONNECT_PUSH_SUBSCRIPTIONS_TABLE_ID||"connect_push_subscriptions")+"/rows";
const appwriteHeaders=(env:Env)=>({"X-Appwrite-Project":env.APPWRITE_PROJECT_ID,"X-Appwrite-Key":env.APPWRITE_API_KEY!,"Content-Type":"application/json"});
async function listPushRows(env:Env,userId:string):Promise<PushRow[]>{
 const url=new URL(rowsUrl(env));url.searchParams.append("queries[]",JSON.stringify({method:"equal",attribute:"user_id",values:[userId]}));url.searchParams.append("queries[]",JSON.stringify({method:"limit",values:[20]}));
 const response=await fetch(url,{headers:appwriteHeaders(env),cache:"no-store"});if(!response.ok)throw new Error("push_subscription_lookup_failed");
 return ((await response.json()) as {rows?:PushRow[]}).rows||[];
}
async function removePushRow(env:Env,id:string):Promise<void>{
 const response=await fetch(rowsUrl(env)+"/"+encodeURIComponent(id),{method:"DELETE",headers:appwriteHeaders(env)});
 if(!response.ok&&response.status!==404)throw new Error("push_subscription_delete_failed");
}
async function hmac(rawKey:Uint8Array,data:Uint8Array):Promise<Uint8Array>{
 const key=await crypto.subtle.importKey("raw",rawKey,{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 return new Uint8Array(await crypto.subtle.sign("HMAC",key,data));
}
async function hkdfExpand(prk:Uint8Array,info:Uint8Array,length:number):Promise<Uint8Array>{
 let output=new Uint8Array(0),previous=new Uint8Array(0),counter=1;
 while(output.length<length){previous=await hmac(prk,new Uint8Array([...previous,...info,counter++]));output=new Uint8Array([...output,...previous]);}
 return output.slice(0,length);
}
async function encryptPush(payload:unknown,p256dhText:string,authText:string):Promise<Uint8Array>{
 const receiverPublic=decode(p256dhText),auth=decode(authText);
 if(receiverPublic.length!==65||auth.length<16)throw new Error("invalid_push_subscription_keys");
 const receiver=await crypto.subtle.importKey("raw",receiverPublic,{name:"ECDH",namedCurve:"P-256"},false,[]);
 const ephemeral=await crypto.subtle.generateKey({name:"ECDH",namedCurve:"P-256"},true,["deriveBits"]);
 const senderPublic=new Uint8Array(await crypto.subtle.exportKey("raw",ephemeral.publicKey));
 const shared=new Uint8Array(await crypto.subtle.deriveBits({name:"ECDH",public:receiver},ephemeral.privateKey,256));
 const authPrk=await hmac(auth,shared);
 const keyInfo=new Uint8Array([...enc.encode("WebPush: info\0"),...receiverPublic,...senderPublic]);
 const ikm=await hkdfExpand(authPrk,keyInfo,32);
 const salt=crypto.getRandomValues(new Uint8Array(16));
 const prk=await hmac(salt,ikm);
 const cek=await hkdfExpand(prk,enc.encode("Content-Encoding: aes128gcm\0"),16);
 const nonce=await hkdfExpand(prk,enc.encode("Content-Encoding: nonce\0"),12);
 const plain=new Uint8Array([...enc.encode(JSON.stringify(payload)),2]);
 const aes=await crypto.subtle.importKey("raw",cek,{name:"AES-GCM"},false,["encrypt"]);
 const cipher=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv:nonce},aes,plain));
 const header=new Uint8Array(16+4+1+senderPublic.length);
 header.set(salt,0);new DataView(header.buffer).setUint32(16,4096,false);header[20]=senderPublic.length;header.set(senderPublic,21);
 return new Uint8Array([...header,...cipher]);
}
async function vapidAuthorization(env:Env,audience:string):Promise<string>{
 if(!env.VAPID_PRIVATE_KEY||!env.VAPID_PUBLIC_KEY||!env.VAPID_SUBJECT)throw new Error("push_provider_not_configured");
 const now=Math.floor(Date.now()/1000);
 const head=encode(enc.encode(JSON.stringify({typ:"JWT",alg:"ES256"})));
 const body=encode(enc.encode(JSON.stringify({aud:audience,exp:now+3600,sub:env.VAPID_SUBJECT})));
 const keyData=JSON.parse(env.VAPID_PRIVATE_KEY) as JsonWebKey;
 const key=await crypto.subtle.importKey("jwk",keyData,{name:"ECDSA",namedCurve:"P-256"},false,["sign"]);
 const signature=new Uint8Array(await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},key,enc.encode(head+"."+body)));
 return "vapid t="+head+"."+body+"."+encode(signature)+", k="+env.VAPID_PUBLIC_KEY;
}
export async function sendMessengerPushToMembers(env:Env,excludeUserId:string,payload:unknown):Promise<void>{
 if(!env.APPWRITE_API_KEY||!env.CONNECT_PUSH_SUBSCRIPTIONS_TABLE_ID)return;
 const url=new URL(rowsUrl(env));
 url.searchParams.append("queries[]",JSON.stringify({method:"limit",values:[500]}));
 const response=await fetch(url,{headers:appwriteHeaders(env),cache:"no-store"});
 if(!response.ok)throw new Error("push_subscription_lookup_failed");
 const rows=((await response.json()) as {rows?:PushRow[]}).rows||[];
 const recipients=[...new Set(rows.map(row=>row.user_id).filter((id):id is string=>Boolean(id)&&id!==excludeUserId))];
 await Promise.allSettled(recipients.map(userId=>sendMessengerPush(env,userId,payload)));
}
export async function sendMessengerPush(env:Env,userId:string,payload:unknown):Promise<void>{
 if(!env.VAPID_PRIVATE_KEY||!env.VAPID_PUBLIC_KEY||!env.VAPID_SUBJECT||!env.CONNECT_PUSH_SUBSCRIPTIONS_TABLE_ID)return;
 const subscriptions=await listPushRows(env,userId);
 await Promise.allSettled(subscriptions.map(async row=>{
  if(!row.endpoint||!row.p256dh||!row.auth)return;
  const endpoint=new URL(row.endpoint);
  const body=await encryptPush(payload,row.p256dh,row.auth);
  const authorization=await vapidAuthorization(env,endpoint.origin);
  const response=await fetch(endpoint.toString(),{method:"POST",headers:{Authorization:authorization,"Content-Encoding":"aes128gcm","Content-Type":"application/octet-stream","TTL":"90","Urgency":"high"},body});
  if(response.status===404||response.status===410)await removePushRow(env,row.$id);
  else if(!response.ok)throw new Error("push_delivery_failed_"+response.status);
 }));
}
export async function handleMessengerPushRequest(request:Request,env:Env,account:{ $id:string },cors:HeadersInit):Promise<Response|null>{
 const path=new URL(request.url).pathname;
 if(!path.startsWith("/api/connect/messenger/push/"))return null;
 const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...cors}});
 if(!env.APPWRITE_API_KEY||!env.CONNECT_PUSH_SUBSCRIPTIONS_TABLE_ID)return json({error:"push_storage_not_configured"},503);
 if(path==="/api/connect/messenger/push/public-key"&&request.method==="GET"){
  if(!env.VAPID_PUBLIC_KEY||!env.VAPID_PRIVATE_KEY||!env.VAPID_SUBJECT)return json({error:"push_provider_not_configured"},503);
  return json({publicKey:env.VAPID_PUBLIC_KEY});
 }
 if(path==="/api/connect/messenger/push/subscribe"&&request.method==="POST"){
  const body=await request.json().catch(()=>null) as {endpoint?:unknown;keys?:{p256dh?:unknown;auth?:unknown}}|null;
  const endpoint=typeof body?.endpoint==="string"?body.endpoint:"";
  const p256dh=typeof body?.keys?.p256dh==="string"?body.keys.p256dh:"";
  const auth=typeof body?.keys?.auth==="string"?body.keys.auth:"";
  const host=new URL(endpoint.startsWith("https://")?endpoint:"https://invalid").hostname.toLowerCase();
  const trustedPushHost=host==="fcm.googleapis.com"||host.endsWith(".googleapis.com")||host.endsWith(".push.services.mozilla.com")||host.endsWith(".push.apple.com")||host.endsWith(".notify.windows.com");
  if(!endpoint.startsWith("https://")||endpoint.length>2048||!trustedPushHost||!p256dh||!auth)return json({error:"valid_push_subscription_required"},400);
  const id=await digest(endpoint),url=rowsUrl(env)+"/"+encodeURIComponent(id);
  const existing=await fetch(url,{headers:appwriteHeaders(env),cache:"no-store"});
  const data={user_id:account.$id,endpoint,p256dh,auth,updated_at:new Date().toISOString()};
  const response=await fetch(existing.ok?url:rowsUrl(env),{method:existing.ok?"PATCH":"POST",headers:appwriteHeaders(env),body:JSON.stringify(existing.ok?{data,permissions:[]}:{rowId:id,data:{...data,created_at:new Date().toISOString()},permissions:[]})});
  if(!response.ok)return json({error:"push_subscription_save_failed"},502);
  return json({ok:true});
 }
 if(path==="/api/connect/messenger/push/unsubscribe"&&request.method==="POST"){
  const body=await request.json().catch(()=>null) as {endpoint?:unknown}|null;
  const endpoint=typeof body?.endpoint==="string"?body.endpoint:"";
  if(!endpoint.startsWith("https://"))return json({error:"valid_push_endpoint_required"},400);
  const id=await digest(endpoint),url=rowsUrl(env)+"/"+encodeURIComponent(id);
  const existing=await fetch(url,{headers:appwriteHeaders(env),cache:"no-store"});
  if(existing.status===404)return json({ok:true});
  if(!existing.ok)return json({error:"push_subscription_lookup_failed"},502);
  const row=await existing.json() as PushRow;
  if(row.user_id!==account.$id)return json({error:"push_subscription_not_owned"},403);
  await removePushRow(env,id);
  return json({ok:true});
 }
 return json({error:"push_route_not_found"},404);
}
