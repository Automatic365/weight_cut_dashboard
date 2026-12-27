import fs from 'fs';
import path from 'path';
import https from 'https';
import os from 'os';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';
import { parseLogContent } from '../src/logParser.js';
export * from '../src/logParser.js';
function fetchUrl(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'WeightCutTracker' } }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(data);
        } else {
          reject(new Error(`Failed to fetch URL. Status code: ${res.statusCode}`));
        }
      });
    }).on('error', reject);
  });
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_LOCAL_PATH = path.join(os.homedir(), 'Repo/Personal AI/combat_nutrition_coach/daily_log.md');
const OUTPUT_PATH = path.resolve(__dirname, '../src/data.json');
const SYNC_META_OUTPUT_PATH = path.resolve(__dirname, '../src/sync-metadata.json');

function resolveLocalLogPath() {
  const configuredPath = process.env.DAILY_LOG_PATH || process.env.SYNC_LOG_PATH;
  if (!configuredPath) return DEFAULT_LOCAL_PATH;
  if (configuredPath.startsWith('~/')) {
    return path.join(os.homedir(), configuredPath.slice(2));
  }
  return path.resolve(configuredPath);
}

function parseOptionalJsonEnv(name) {
  const rawValue = process.env[name];
  if (!rawValue) return null;

  try {
    const parsed = JSON.parse(rawValue);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    console.warn(`Ignoring ${name}: expected a JSON object.`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`Ignoring ${name}: invalid JSON (${message}).`);
  }

  return null;
}

async function main() {
  let content = '';
  let contentSource = 'local_file';

  const REMOTE_URL = process.env.DAILY_LOG_URL;
  if (REMOTE_URL) {
    contentSource = 'remote_url';
    console.log(`Fetching from remote URL: ${REMOTE_URL}`);
    try {
      content = await fetchUrl(REMOTE_URL);
    } catch (e) {
      console.error(e.message);
      process.exit(1);
    }
  } else {
    const localPath = resolveLocalLogPath();
    if (!fs.existsSync(localPath)) {
      console.error(`ERROR: No DAILY_LOG_URL provided and local file ${localPath} not found.`);
      process.exit(1);
    }
    console.log(`Reading from local path: ${localPath}`);
    content = fs.readFileSync(localPath, 'utf-8');
  }

  try {
    const overridesPath = path.resolve(__dirname, '../src/data-overrides.json');
    let overrides = {};
    if (fs.existsSync(overridesPath)) {
      overrides = JSON.parse(fs.readFileSync(overridesPath, 'utf-8'));
      console.log(`Loaded overrides for ${Object.keys(overrides).length} days.`);
    }

    const entries = parseLogContent(content, overrides, { printDiagnostics: true });
    const lastLogDate = entries.length > 0 ? entries[entries.length - 1].date : null;
    const dispatchPayload = parseOptionalJsonEnv('SYNC_DISPATCH_PAYLOAD');
    const syncMetadata = {
      generatedAt: new Date().toISOString(),
      trigger: process.env.GITHUB_EVENT_NAME || process.env.SYNC_TRIGGER || 'manual',
      source: contentSource,
      remoteUrl: REMOTE_URL || null,
      dispatchPayload,
      lastLogDate,
      lastLogDateIso: entries.at(-1)?.isoDate ?? null,
      totalDays: entries.length,
    };

    fs.writeFileSync(OUTPUT_PATH, JSON.stringify(entries, null, 2));
    fs.writeFileSync(SYNC_META_OUTPUT_PATH, JSON.stringify(syncMetadata, null, 2));
    console.log(`Successfully wrote ${entries.length} days to ${OUTPUT_PATH}`);
    console.log(`Sync metadata written to ${SYNC_META_OUTPUT_PATH}`);

    // Copy to any active git worktrees so all dev servers stay in sync
    try {
      const repoRoot = path.resolve(__dirname, '..');
      const wtOutput = execSync('git worktree list --porcelain', { cwd: repoRoot }).toString();
      const worktreePaths = wtOutput.split('\n\n')
        .map(block => block.match(/^worktree (.+)/m)?.[1])
        .filter(Boolean)
        .filter(p => p !== repoRoot);
      for (const wtPath of worktreePaths) {
        const dataDest = path.join(wtPath, 'src/data.json');
        const metadataDest = path.join(wtPath, 'src/sync-metadata.json');
        if (fs.existsSync(path.join(wtPath, 'src'))) {
          fs.copyFileSync(OUTPUT_PATH, dataDest);
          fs.copyFileSync(SYNC_META_OUTPUT_PATH, metadataDest);
          console.log(`  → copied to worktree: ${path.basename(wtPath)}`);
        }
      }
    } catch {
      // not in a git repo or no worktrees — skip silently
    }
  } catch (e) {
    console.error('Error parsing log:', e);
    process.exit(1);
  }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  main();
}

export { main };
