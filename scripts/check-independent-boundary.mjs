import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const entries = [
  path.join(root, 'src/main.tsx'),
  path.join(root, 'workers/independent-api/src/index.ts'),
];
const visited = new Set();
const violations = [];
const importPattern = /(?:import|export)\s+(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const forbidden = [
  { needle: '@supabase/supabase-js', label: 'Supabase SDK import' },
  { needle: 'supabase.co', label: 'Supabase endpoint reference' },
  { needle: 'VITE_SUPABASE_', label: 'Supabase environment variable' },
  { needle: 'supabase.from(', label: 'Supabase client API usage' },
  { needle: 'supabase.rpc(', label: 'Supabase client API usage' },
  { needle: 'supabase.channel(', label: 'Supabase client API usage' },
  { needle: 'supabase.auth.', label: 'Supabase client API usage' },
  { needle: 'supabase.storage.', label: 'Supabase client API usage' },
];

function resolveImport(fromFile, specifier) {
  if (!specifier.startsWith('.') && !specifier.startsWith('@/')) return null;
  const base = specifier.startsWith('@/') 
    ? path.join(root, 'src', specifier.slice(2))
    : path.resolve(path.dirname(fromFile), specifier);
  const candidates = [base, ...['.ts', '.tsx', '.js', '.jsx'].map((ext) => base + ext),
    ...['index.ts', 'index.tsx', 'index.js', 'index.jsx'].map((name) => path.join(base, name))];
  return candidates.find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile()) ?? null;
}

function visit(file) {
  const absolute = path.resolve(file);
  if (visited.has(absolute)) return;
  visited.add(absolute);
  const source = fs.readFileSync(absolute, 'utf8');
  for (const rule of forbidden) {
    if (source.toLowerCase().includes(rule.needle.toLowerCase())) violations.push({ file: path.relative(root, absolute), rule: rule.label });
  }
  importPattern.lastIndex = 0;
  for (const match of source.matchAll(importPattern)) {
    const dependency = resolveImport(absolute, match[1] ?? match[2]);
    if (dependency) visit(dependency);
  }
}

for (const entry of entries) visit(entry);
if (violations.length) {
  console.error('Independent-platform boundary check failed:');
  for (const item of violations) console.error(`- ${item.file}: ${item.rule}`);
  process.exit(1);
}
const frontendFiles = [...visited].filter(file => file.startsWith(path.join(root, 'src') + path.sep)).length;
const workerFiles = [...visited].filter(file => file.startsWith(path.join(root, 'workers/independent-api/src') + path.sep)).length;
console.log(`Independent-platform boundary check passed (${frontendFiles} frontend and ${workerFiles} Worker source files; no Supabase references).`);
