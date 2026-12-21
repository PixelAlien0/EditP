import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const PREVIOUS_INDEX_PATH = path.resolve(process.argv.find(arg => arg.startsWith('--previous='))?.slice('--previous='.length) || '.cache/cdn-asset-index.json');
const OUTPUT_INDEX_PATH = path.resolve(process.argv.find(arg => arg.startsWith('--output='))?.slice('--output='.length) || '.cache/cdn-asset-index.json');
const ASSET_GROUPS = ['unitpics/assets', 'tactical-icons/assets', 'bar-models/assets'];

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function readPreviousIndex() {
  if (!fs.existsSync(PREVIOUS_INDEX_PATH)) return {};
  try {
    return JSON.parse(fs.readFileSync(PREVIOUS_INDEX_PATH, 'utf8')).files || {};
  } catch {
    return {};
  }
}

const previousFiles = readPreviousIndex();
const currentFiles = {};
const toUpload = [];
let totalBytes = 0;

for (const group of ASSET_GROUPS) {
  const dir = path.join(PUBLIC_DIR, ...group.split('/'));
  if (!fs.existsSync(dir)) continue;
  for (const name of fs.readdirSync(dir).sort()) {
    const filePath = path.join(dir, name);
    if (!fs.statSync(filePath).isFile()) continue;
    const key = `${group}/${name}`;
    const size = fs.statSync(filePath).size;
    const hash = sha256File(filePath);
    totalBytes += size;
    currentFiles[key] = { size, sha256: hash };
    if (!previousFiles[key] || previousFiles[key].sha256 !== hash) {
      toUpload.push({ key, size, sha256: hash });
    }
  }
}

const removed = Object.keys(previousFiles).filter(key => !currentFiles[key]);
const uploadBytes = toUpload.reduce((sum, entry) => sum + entry.size, 0);

if (process.argv.includes('--write-index')) {
  fs.mkdirSync(path.dirname(OUTPUT_INDEX_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_INDEX_PATH, `${JSON.stringify({ version: 1, files: currentFiles }, null, 2)}\n`, 'utf8');
}

console.log('CDN asset delta summary');
console.log(`  Tracked files: ${Object.keys(currentFiles).length} (${(totalBytes / 1024 / 1024).toFixed(2)} MB)`);
console.log(`  New/changed to upload: ${toUpload.length} (${(uploadBytes / 1024 / 1024).toFixed(2)} MB)`);
console.log(`  Removed from current manifests: ${removed.length}`);
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ totalFiles: Object.keys(currentFiles).length, totalBytes, toUpload, removed }, null, 2));
}
