#!/usr/bin/env node
/**
 * Provisions private Appwrite Academy tables. Safe to re-run.
 * Does not create, modify, or delete lesson/member rows.
 */
const endpoint = (process.env.APPWRITE_ENDPOINT || "https://fra.cloud.appwrite.io/v1").replace(/\/$/, "");
const projectId = process.env.APPWRITE_PROJECT_ID || "6b06de46003dde834eb6";
const databaseId = process.env.APPWRITE_DATABASE_ID || "6b06e4d900325c304d98";
const apiKey = process.env.APPWRITE_API_KEY;
if (!apiKey) throw new Error("Missing APPWRITE_API_KEY.");
const root = endpoint + "/tablesdb/" + encodeURIComponent(databaseId) + "/tables";
const headers = { "X-Appwrite-Project": projectId, "X-Appwrite-Key": apiKey, "Content-Type": "application/json", "X-Appwrite-Response-Format": "1.9.5" };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function request(path, method = "GET", body) {
  const response = await fetch(root + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const raw = await response.text(); let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch {}
  if (!response.ok) { const error = new Error("Appwrite " + method + " " + path + " failed (" + response.status + "): " + (data.message || data.type || "request_failed")); error.status = response.status; throw error; }
  return data;
}
async function waitFor(check, label) {
  for (let i = 0; i < 40; i++) { const value = await check(); if (value) return value; await wait(1500); }
  throw new Error("Timed out waiting for " + label + ".");
}
async function list(path, key) {
  const q = encodeURIComponent(JSON.stringify({ method: "limit", values: [100] }));
  const result = await request(path + (path.includes("?") ? "&" : "?") + "queries[]=" + q);
  return Array.isArray(result[key]) ? result[key] : [];
}
const schemas = [
  { id: process.env.ACADEMY_LESSONS_TABLE_ID || "academy_lessons", name: "Academy Lessons", columns: [
    ["title","string",160],["summary","string",500],["objective","string",700],["steps_json","string",6000],["narration","string",5000],["category","string",80],["status","string",16],["created_by","string",36],["created_at","datetime"],["updated_at","datetime"],["published_by","string",36,false]
  ], indexes: [
    ["academy_lessons_status_updated","key",["status","updated_at"]],
    ["academy_lessons_category","key",["category"]]
  ]},
  { id: process.env.ACADEMY_DISCUSSIONS_TABLE_ID || "academy_discussions", name: "Academy Discussions", columns: [
    ["user_id","string",36],["lesson_id","string",36],["message","string",1200],["created_at","datetime"]
  ], indexes: [
    ["academy_discussions_user_created","key",["user_id","created_at"]],
    ["academy_discussions_lesson_created","key",["lesson_id","created_at"]],
    ["academy_disc_member_lesson","key",["user_id","lesson_id","created_at"]]
  ]},
  { id: process.env.ACADEMY_PROGRESS_TABLE_ID || "academy_progress", name: "Academy Progress", columns: [
    ["user_id","string",36],["completed_json","string",12000],["updated_at","datetime"]
  ], indexes: [
    ["academy_progress_user_updated","key",["user_id","updated_at"]]
  ]},
  { id: process.env.ACADEMY_VIDEOS_TABLE_ID || "academy_videos", name: "Academy Videos", columns: [
    ["lesson_id","string",36],["title","string",180],["description","string",700,false],["category","string",80],["status","string",16],
    ["storage_file_id","string",36],["mime_type","string",80],["size_bytes","integer"],["duration_seconds","integer",false],
    ["created_by","string",36],["created_at","datetime"],["published_at","datetime",false]
  ], indexes: [
    ["academy_videos_status_published","key",["status","published_at"]],
    ["academy_videos_status_created","key",["status","created_at"]],
    ["academy_videos_lesson","key",["lesson_id"]],
    ["academy_videos_created","key",["created_at"]]
  ]}
];
for (const schema of schemas) {
  if (schema.id.length > 36 || schema.columns.some(([key]) => key.length > 36) || schema.indexes.some(([key]) => key.length > 36)) {
    throw new Error("Appwrite table, column, and index IDs must be 36 characters or fewer: " + schema.id);
  }
  let table;
  try { table = await request("/" + encodeURIComponent(schema.id)); }
  catch (error) {
    if (error.status !== 404) throw error;
    try { table = await request("", "POST", { tableId: schema.id, name: schema.name, permissions: [], rowSecurity: true, enabled: true }); }
    catch (createError) { if (createError.status !== 409) throw createError; table = await request("/" + encodeURIComponent(schema.id)); }
  }
  if ((table.$permissions || []).length || table.rowSecurity !== true) {
    await request("/" + encodeURIComponent(schema.id), "PUT", { name: schema.name, permissions: [], rowSecurity: true, enabled: true });
    table = await request("/" + encodeURIComponent(schema.id));
  }
  const tablePath = "/" + encodeURIComponent(schema.id);
  for (const [key,type,size,required = true] of schema.columns) {
    let columns = await list(tablePath + "/columns?limit=100", "columns");
    let existing = columns.find(c => c.key === key);
    if (existing) {
      if (existing.type !== type && !(type === "string" && existing.type === "varchar")) throw new Error(schema.id + "." + key + " has unexpected type " + existing.type);
      if (size && (!Number.isInteger(existing.size) || existing.size < size)) throw new Error(schema.id + "." + key + " is smaller than required size " + size);
      if (existing.status !== "available") await waitFor(async () => { columns = await list(tablePath + "/columns?limit=100", "columns"); return columns.find(c => c.key === key && c.status === "available"); }, key);
      continue;
    }
    await request(tablePath + "/columns/" + type, "POST", { key, required, array: false, ...(size ? { size } : {}) });
    await waitFor(async () => { columns = await list(tablePath + "/columns?limit=100", "columns"); return columns.find(c => c.key === key && c.status === "available"); }, key);
  }
  for (const [key,type,attributes] of schema.indexes) {
    let indexes = await list(tablePath + "/indexes?limit=100", "indexes");
    const existing = indexes.find(i => i.key === key);
    if (existing) {
      if (existing.type !== type || JSON.stringify(existing.attributes || []) !== JSON.stringify(attributes)) throw new Error(schema.id + " index " + key + " differs from expected definition.");
      if (existing.status !== "available") await waitFor(async () => { indexes = await list(tablePath + "/indexes?limit=100", "indexes"); return indexes.find(i => i.key === key && i.status === "available"); }, key);
      continue;
    }
    await request(tablePath + "/indexes", "POST", { key, type, attributes, orders: attributes.map(() => "ASC") });
    await waitFor(async () => { indexes = await list(tablePath + "/indexes?limit=100", "indexes"); return indexes.find(i => i.key === key && i.status === "available"); }, key);
  }
  const verified = await request(tablePath);
  if ((verified.$permissions || []).length || verified.rowSecurity !== true) throw new Error(schema.id + " is not private and row-secured.");
  console.log("Verified private table:", schema.id);
}

// Private Appwrite Storage bucket for MP4 lessons. Never grants public file access.
const bucketId = process.env.ACADEMY_VIDEO_BUCKET_ID || "academy-videos";
const storageRoot = endpoint + "/storage/buckets";
async function storageRequest(path, method = "GET", body) {
  const response = await fetch(storageRoot + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const raw = await response.text(); let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch {}
  if (!response.ok) { const error = new Error("Appwrite Storage " + method + " " + path + " failed (" + response.status + "): " + (data.message || data.type || "request_failed")); error.status = response.status; throw error; }
  return data;
}
let bucket;
try { bucket = await storageRequest("/" + encodeURIComponent(bucketId)); }
catch (error) {
  if (error.status !== 404) throw error;
  try { bucket = await storageRequest("", "POST", { bucketId, name: "SuperTech AI Academy Videos", permissions: [], fileSecurity: true, enabled: true, maximumFileSize: 52428800, allowedFileExtensions: ["mp4"] }); }
  catch (createError) { if (createError.status !== 409) throw createError; bucket = await storageRequest("/" + encodeURIComponent(bucketId)); }
}
if ((bucket.$permissions || []).length || bucket.fileSecurity !== true || bucket.enabled !== true || bucket.maximumFileSize !== 52428800 || JSON.stringify(bucket.allowedFileExtensions || []) !== JSON.stringify(["mp4"])) {
  bucket = await storageRequest("/" + encodeURIComponent(bucketId), "PUT", { name: "SuperTech AI Academy Videos", permissions: [], fileSecurity: true, enabled: true, maximumFileSize: 52428800, allowedFileExtensions: ["mp4"] });
}
console.log("Verified private Academy video bucket:", bucketId);

console.log("SUCCESS: Appwrite Academy tables and private video bucket provisioned. No production lesson/member rows were changed.");
