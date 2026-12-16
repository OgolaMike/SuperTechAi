const deploymentUrl = process.env.DEPLOYMENT_URL;
const aliasUrl = process.env.ALIAS_URL;
if (!deploymentUrl || !aliasUrl) throw new Error('DEPLOYMENT_URL and ALIAS_URL are required');

async function readShell(base) {
  const response = await fetch(new URL('/', base), { cache: 'no-store' });
  if (!response.ok) throw new Error(`Shell request failed for ${base}: HTTP ${response.status}`);
  const html = await response.text();
  const scripts = [...html.matchAll(/<script[^>]+src=["']([^"']+\.js)["']/g)].map((match) => match[1]);
  if (!scripts.length) throw new Error(`No JavaScript entry bundle found at ${base}`);
  return { html, scripts };
}

const [published, alias] = await Promise.all([readShell(deploymentUrl), readShell(aliasUrl)]);
const normalize = (paths) => [...new Set(paths)].sort().join('\n');
if (normalize(published.scripts) !== normalize(alias.scripts)) {
  throw new Error([
    'Appwrite production alias is not serving the exact bundle uploaded by this workflow.',
    `Published bundles: ${published.scripts.join(', ')}`,
    `Alias bundles: ${alias.scripts.join(', ')}`,
  ].join('\n'));
}

const requiredMarkers = [
  'terminal-challenge-centre',
  'CHALLENGE CENTRE',
  'trade-challenge',
  'higher-timeframe-context-candle',
  'data-context-candle',
];
for (const assetPath of published.scripts) {
  const [publishedResponse, aliasResponse] = await Promise.all([
    fetch(new URL(assetPath, deploymentUrl), { cache: 'no-store' }),
    fetch(new URL(assetPath, aliasUrl), { cache: 'no-store' }),
  ]);
  if (!publishedResponse.ok || !aliasResponse.ok) {
    throw new Error(`Could not retrieve the published/alias bundle ${assetPath}`);
  }
  const [publishedCode, aliasCode] = await Promise.all([publishedResponse.text(), aliasResponse.text()]);
  if (publishedCode !== aliasCode) throw new Error(`Production alias bundle differs from deployment: ${assetPath}`);
  for (const marker of requiredMarkers) {
    if (!publishedCode.includes(marker)) {
      throw new Error(`Published JavaScript bundle is missing required feature marker: ${marker}`);
    }
  }
}
console.log('PASS: main.supertechai.pages.dev serves the exact JavaScript bundle uploaded by this Appwrite deployment.');
console.log('PASS: deployed bundle contains the Challenge Centre and live context-candle runtime markers.');
