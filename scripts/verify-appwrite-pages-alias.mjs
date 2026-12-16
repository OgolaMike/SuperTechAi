const deploymentUrl = process.env.DEPLOYMENT_URL;
const aliasUrl = process.env.ALIAS_URL;
if (!deploymentUrl || !aliasUrl) throw new Error('DEPLOYMENT_URL and ALIAS_URL are required');

async function readShell(base) {
  const response = await fetch(new URL('/', base), { cache: 'no-store' });
  if (!response.ok) throw new Error(`Shell request failed for ${base}: HTTP ${response.status}`);
  const html = await response.text();
  const scripts = [...html.matchAll(/<script[^>]+src=["']([^"']+\.js)["']/g)].map((match) => match[1]);
  if (!scripts.length) throw new Error(`No JavaScript entry bundle found at ${base}`);
  return scripts;
}

const [publishedEntries, aliasEntries] = await Promise.all([readShell(deploymentUrl), readShell(aliasUrl)]);
const normalize = (paths) => [...new Set(paths)].sort().join('\n');
if (normalize(publishedEntries) !== normalize(aliasEntries)) {
  throw new Error([
    'Appwrite production alias is not serving the exact entry bundle uploaded by this workflow.',
    `Published bundles: ${publishedEntries.join(', ')}`,
    `Alias bundles: ${aliasEntries.join(', ')}`,
  ].join('\n'));
}

const requiredMarkers = [
  'terminal-challenge-centre',
  'CHALLENGE CENTRE',
  'trade-challenge',
  'higher-timeframe-context-candle',
  'data-context-candle',
];
const visited = new Set();
let combinedCode = '';
async function verifyBundleTree(path) {
  const normalizedPath = new URL(path, deploymentUrl).pathname;
  if (visited.has(normalizedPath)) return;
  visited.add(normalizedPath);
  const [publishedResponse, aliasResponse] = await Promise.all([
    fetch(new URL(normalizedPath, deploymentUrl), { cache: 'no-store' }),
    fetch(new URL(normalizedPath, aliasUrl), { cache: 'no-store' }),
  ]);
  if (!publishedResponse.ok || !aliasResponse.ok) {
    throw new Error(`Could not retrieve the published/alias bundle ${normalizedPath}`);
  }
  const [publishedCode, aliasCode] = await Promise.all([publishedResponse.text(), aliasResponse.text()]);
  if (publishedCode !== aliasCode) throw new Error(`Production alias bundle differs from deployment: ${normalizedPath}`);
  combinedCode += '\n' + publishedCode;
  const imports = [...publishedCode.matchAll(/(?:from\\s*|import\\s*\\()(["'])([^"']+\\.js)\\1/g)].map((match) => match[2]);
  for (const imported of imports) {
    if (imported.startsWith('http:') || imported.startsWith('https:')) continue;
    await verifyBundleTree(new URL(imported, new URL(normalizedPath, deploymentUrl)).pathname);
  }
}

for (const entry of publishedEntries) await verifyBundleTree(entry);
for (const marker of requiredMarkers) {
  if (!combinedCode.includes(marker)) throw new Error(`Published JavaScript bundle tree is missing feature marker: ${marker}`);
}
console.log('PASS: main.supertechai.pages.dev serves the exact JavaScript bundle tree uploaded by this Appwrite deployment.');
console.log('PASS: deployed bundle contains Challenge Centre and live context-candle runtime markers.');
