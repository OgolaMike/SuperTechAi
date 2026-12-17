const deploymentUrl = process.env.DEPLOYMENT_URL;
const aliasUrl = process.env.ALIAS_URL;
if (!deploymentUrl || !aliasUrl) throw new Error('DEPLOYMENT_URL and ALIAS_URL are required');

const MAX_ALIAS_ATTEMPTS = 24;
const ALIAS_RETRY_DELAY_MS = 5000;
const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function readShell(base) {
  const response = await fetch(new URL('/', base), { cache: 'no-store' });
  if (!response.ok) throw new Error(`Shell request failed for ${base}: HTTP ${response.status}`);
  const html = await response.text();
  const scripts = [...html.matchAll(/<script[^>]+src=["']([^"']+\.js)["']/g)].map((match) => match[1]);
  if (!scripts.length) throw new Error(`No JavaScript entry bundle found at ${base}`);
  return scripts;
}

const publishedEntries = await readShell(deploymentUrl);
const normalize = (paths) => [...new Set(paths)].sort().join('\n');

async function waitForMatchingAliasShell() {
  let lastSeen = [];
  let lastError;
  for (let attempt = 1; attempt <= MAX_ALIAS_ATTEMPTS; attempt += 1) {
    try {
      lastSeen = await readShell(aliasUrl);
      if (normalize(publishedEntries) === normalize(lastSeen)) return lastSeen;
    } catch (error) {
      lastError = error;
    }
    if (attempt < MAX_ALIAS_ATTEMPTS) await delay(ALIAS_RETRY_DELAY_MS);
  }
  throw new Error([
    'Appwrite production alias did not converge to the exact uploaded entry bundle within the retry window.',
    'Published bundles: ' + publishedEntries.join(', '),
    'Last alias bundles: ' + lastSeen.join(', '),
    'Last alias error: ' + String(lastError || 'none'),
  ].join('\n'));
}

const aliasEntries = await waitForMatchingAliasShell();

const requiredMarkers = [
  'terminal-challenge-centre',
  'CHALLENGE CENTRE',
  'trade-challenge',
  'higher-timeframe-context-candle',
  'data-context-candle',
  'supertech-ai-companion-auto-speak',
  'supertech:bubble-history-changed',
  'Financial posting is not active yet',
];
const visited = new Set();
let combinedCode = '';
async function verifyBundleTree(path) {
  const normalizedPath = new URL(path, deploymentUrl).pathname;
  if (visited.has(normalizedPath)) return;
  visited.add(normalizedPath);
  let publishedCode = '';
  let aliasCode = '';
  let matched = false;
  for (let attempt = 1; attempt <= MAX_ALIAS_ATTEMPTS; attempt += 1) {
    const [publishedResponse, aliasResponse] = await Promise.all([
      fetch(new URL(normalizedPath, deploymentUrl), { cache: 'no-store' }),
      fetch(new URL(normalizedPath, aliasUrl), { cache: 'no-store' }),
    ]);
    if (publishedResponse.ok && aliasResponse.ok) {
      [publishedCode, aliasCode] = await Promise.all([publishedResponse.text(), aliasResponse.text()]);
      if (publishedCode === aliasCode) {
        matched = true;
        break;
      }
    }
    if (attempt < MAX_ALIAS_ATTEMPTS) await delay(ALIAS_RETRY_DELAY_MS);
  }
  if (!matched) throw new Error('Production alias bundle differs from deployment after retry window: ' + normalizedPath);
  combinedCode += '\n' + publishedCode;
  const imports = [...publishedCode.matchAll(/(?:from\s*|import\s*\()(["'])([^"']+\.js)\1/g)].map((match) => match[2]);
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
