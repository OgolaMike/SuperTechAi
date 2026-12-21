#!/usr/bin/env node
/**
 * Idempotently provisions private Appwrite TablesDB storage for SuperTech Connect.
 * It creates schema only; it does not create, alter, or delete member content.
 */
const endpoint=(process.env.APPWRITE_ENDPOINT||"https://fra.cloud.appwrite.io/v1").replace(/\/$/,"");
const projectId=process.env.APPWRITE_PROJECT_ID||"6b06de46003dde834eb6";
const databaseId=process.env.APPWRITE_DATABASE_ID||"6b06e4d900325c304d98";
const apiKey=process.env.APPWRITE_API_KEY;
if(!apiKey)throw new Error("Missing APPWRITE_API_KEY.");
const root=endpoint+"/tablesdb/"+encodeURIComponent(databaseId)+"/tables";
const headers={"X-Appwrite-Project":projectId,"X-Appwrite-Key":apiKey,"Content-Type":"application/json","X-Appwrite-Response-Format":"1.9.5"};
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function request(path,method="GET",body){
 const response=await fetch(root+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
 const raw=await response.text();let data={};try{data=raw?JSON.parse(raw):{}}catch{}
 if(!response.ok){const error=new Error("Appwrite "+method+" "+path+" failed ("+response.status+"): "+(data.message||data.type||"request_failed"));error.status=response.status;throw error;}return data;
}
async function list(path,key){const q=encodeURIComponent(JSON.stringify({method:"limit",values:[100]}));const data=await request(path+(path.includes("?")?"&":"?")+"queries[]="+q);return Array.isArray(data[key])?data[key]:[];}
async function waitFor(check,label){for(let i=0;i<40;i++){const v=await check();if(v)return v;await wait(1500);}throw new Error("Timed out waiting for "+label);}
const schemas=[
 {id:"connect_posts",name:"Connect Community Posts",columns:[["author_id","string",36],["author_name","string",80],["body","string",2400],["category","string",32],["created_at","datetime"],["comments_count","integer"],["status","string",16],["attachment_id","string",36],["attachment_name","string",180],["attachment_mime","string",120],["attachment_size","integer"]],indexes:[["connect_posts_created","key",["created_at"]],["connect_posts_status_created","key",["status","created_at"]],["connect_posts_author","key",["author_id","created_at"]]]},
 {id:"connect_comments",name:"Connect Post Comments",columns:[["post_id","string",36],["author_id","string",36],["author_name","string",80],["body","string",900],["created_at","datetime"]],indexes:[["connect_comments_post","key",["post_id","created_at"]],["connect_comments_author","key",["author_id","created_at"]]]},
 {id:"connect_events",name:"Connect Classes and Meetings",columns:[["title","string",120],["description","string",700],["event_type","string",16],["starts_at","datetime"],["duration_minutes","integer"],["host_id","string",36],["host_name","string",80],["room_name","string",36],["status","string",16],["created_at","datetime"]],indexes:[["connect_events_type_starts","key",["event_type","starts_at"]],["connect_events_status","key",["status","starts_at"]],["connect_events_host","key",["host_id","starts_at"]]]},
 {id:"connect_attendance",name:"Connect Attendance",columns:[["event_id","string",36],["user_id","string",36],["joined_at","datetime"]],indexes:[["connect_attendance_event","key",["event_id","joined_at"]],["connect_attendance_user","key",["user_id","joined_at"]]]}
,
 {id:"connect_conversations",name:"Connect Private Conversations",columns:[["member_one_id","string",36],["member_two_id","string",36],["member_one_name","string",80],["member_two_name","string",80],["last_message","string",180],["created_at","datetime"],["updated_at","datetime"]],indexes:[["connect_conversations_one","key",["member_one_id","updated_at"]],["connect_conversations_two","key",["member_two_id","updated_at"]]]},
 {id:"connect_messages",name:"Connect Private Messages",columns:[["conversation_id","string",36],["sender_id","string",36],["body","string",4000],["created_at","datetime"],["read_at","string",40],["attachment_id","string",36],["attachment_name","string",180],["attachment_mime","string",120],["attachment_size","integer"],["message_type","string",16]],indexes:[["connect_messages_conversation","key",["conversation_id","created_at"]],["connect_messages_sender","key",["sender_id","created_at"]],["connect_messages_attachment","key",["conversation_id","attachment_id"]]]},
 {id:"connect_calls",name:"Connect One-to-One Calls",columns:[["conversation_id","string",36],["caller_id","string",36],["callee_id","string",36],["caller_name","string",80],["call_type","string",12],["room_name","string",36],["status","string",16],["created_at","datetime"],["expires_at","datetime"],["accepted_at","string",40],["ended_at","string",40]],indexes:[["connect_calls_callee_status","key",["callee_id","status"]],["connect_calls_caller_created","key",["caller_id","created_at"]]]}
,
 {id:"member_usernames",name:"Member Usernames",columns:[["username","string",20],["user_id","string",36],["created_at","datetime"]],indexes:[["member_usernames_user","key",["user_id"]]]},
 {id:"connect_push_subscriptions",name:"Connect Push Subscriptions",columns:[["user_id","string",36],["endpoint","string",2048],["p256dh","string",256],["auth","string",128],["created_at","datetime"],["updated_at","datetime"]],indexes:[["connect_push_user","key",["user_id"]]]}
];
for(const schema of schemas){
 let table;try{table=await request("/"+encodeURIComponent(schema.id));}
 catch(error){if(error.status!==404)throw error;try{table=await request("","POST",{tableId:schema.id,name:schema.name,permissions:[],rowSecurity:true,enabled:true});}catch(e){if(e.status!==409)throw e;table=await request("/"+encodeURIComponent(schema.id));}}
 if((table.$permissions||[]).length||table.rowSecurity!==true){await request("/"+encodeURIComponent(schema.id),"PUT",{name:schema.name,permissions:[],rowSecurity:true,enabled:true});}
 const path="/"+encodeURIComponent(schema.id);
 for(const [key,type,size] of schema.columns){
  let columns=await list(path+"/columns?limit=100","columns");let col=columns.find(x=>x.key===key);
  if(col){if(col.type!==type&&!(type==="string"&&col.type==="varchar"))throw new Error(schema.id+"."+key+" has unexpected type "+col.type);if(size&&col.size<size)throw new Error(schema.id+"."+key+" is undersized.");if(col.status!=="available")await waitFor(async()=>{columns=await list(path+"/columns?limit=100","columns");return columns.find(x=>x.key===key&&x.status==="available");},key);continue;}
  await request(path+"/columns/"+type,"POST",{key,required:!["attachment_id","attachment_name","attachment_mime","attachment_size","message_type"].includes(key),array:false,...(size?{size}:{})});
  await waitFor(async()=>{columns=await list(path+"/columns?limit=100","columns");return columns.find(x=>x.key===key&&x.status==="available");},key);
 }
 for(const [key,type,columns] of schema.indexes){
  let indexes=await list(path+"/indexes?limit=100","indexes");const existing=indexes.find(x=>x.key===key);
  if(existing){if(existing.type!==type||JSON.stringify(existing.columns||[])!==JSON.stringify(columns))throw new Error(schema.id+" index "+key+" differs from expected.");if(existing.status!=="available")await waitFor(async()=>{indexes=await list(path+"/indexes?limit=100","indexes");return indexes.find(x=>x.key===key&&x.status==="available");},key);continue;}
  await request(path+"/indexes","POST",{key,type,columns,orders:columns.map(()=>"ASC")});
  await waitFor(async()=>{indexes=await list(path+"/indexes?limit=100","indexes");return indexes.find(x=>x.key===key&&x.status==="available");},key);
 }
 const verified=await request(path);if((verified.$permissions||[]).length||verified.rowSecurity!==true)throw new Error(schema.id+" is not private and row-secured.");
 console.log("Verified private Connect table:",schema.id);
}
const mediaBucketId = "connect-media";
const mediaBucketUrl = endpoint + "/storage/buckets/" + encodeURIComponent(mediaBucketId);
async function storageRequest(url, method="GET", body) {
 const response=await fetch(url,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
 const raw=await response.text();let data={};try{data=raw?JSON.parse(raw):{}}catch{}
 if(!response.ok){const error=new Error("Appwrite Storage "+method+" failed ("+response.status+"): "+(data.message||data.type||"request_failed"));error.status=response.status;throw error;}return data;
}
let bucket;
try { bucket=await storageRequest(mediaBucketUrl); }
catch(error) {
 if(error.status!==404)throw error;
 try { bucket=await storageRequest(endpoint+"/storage/buckets","POST",{
  bucketId:mediaBucketId,name:"SuperTech Private Messenger Media",permissions:['create("users")'],fileSecurity:true,enabled:true,encryption:true,
  maximumFileSize:20971520,
  allowedFileExtensions:["jpg","jpeg","jfif","pjpeg","pjp","png","webp","gif","avif","heic","heif","bmp","tif","tiff","mp4","webm","mov","mp3","wav","m4a","ogg","pdf","txt","doc","docx","xls","xlsx","ppt","pptx","zip"]
 }); } catch(createError) { if(createError.status!==409)throw createError;bucket=await storageRequest(mediaBucketUrl); }
}
if(JSON.stringify(bucket.$permissions||[])!==JSON.stringify(['create("users")'])||bucket.fileSecurity!==true||bucket.encryption!==true||JSON.stringify(bucket.allowedFileExtensions||[])!==JSON.stringify(["jpg","jpeg","jfif","pjpeg","pjp","png","webp","gif","avif","heic","heif","bmp","tif","tiff","mp4","webm","mov","mp3","wav","m4a","ogg","pdf","txt","doc","docx","xls","xlsx","ppt","pptx","zip"])) {
 await storageRequest(mediaBucketUrl,"PUT",{name:"SuperTech Private Messenger Media",permissions:['create("users")'],fileSecurity:true,enabled:true,encryption:true,maximumFileSize:20971520,allowedFileExtensions:["jpg","jpeg","jfif","pjpeg","pjp","png","webp","gif","avif","heic","heif","bmp","tif","tiff","mp4","webm","mov","mp3","wav","m4a","ogg","pdf","txt","doc","docx","xls","xlsx","ppt","pptx","zip"]});
 bucket=await storageRequest(mediaBucketUrl);
}
if(JSON.stringify(bucket.$permissions||[])!==JSON.stringify(['create("users")'])||bucket.fileSecurity!==true||bucket.encryption!==true)throw new Error("Messenger media bucket must allow authenticated uploads while keeping every file permission-secured and encrypted at rest.");
console.log("Verified private media bucket:",mediaBucketId);
console.log("SUCCESS: Connect schema provisioned. No member content was created or modified.");
