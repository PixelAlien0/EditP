import fs from 'node:fs';
import path from 'node:path';
import postcss from 'postcss';

const root = path.resolve('src');
const baselinePath = path.resolve('scripts/audit-css-baseline.json');
const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));

const tokenFile = path.join(root, 'styles/theme-tokens.css');
const files = [
  tokenFile,
  path.join(root, 'styles/base.css'),
  ...fs.readdirSync(path.join(root, 'styles/features'))
    .filter(file => file.endsWith('.css') && !file.endsWith('.module.css'))
    .sort()
    .map(file => path.join(root, 'styles/features', file)),
  path.join(root, 'components/ui/ui.css')
];

const literalColorPattern = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\s*\(/g;
const selectorOwners = new Map();
const selectorLabels = new Map();
const literalColorCounts = {};
let totalBytes = 0;
let totalImportant = 0;
let totalLiteralColors = 0;

console.log('CSS ownership & ratchet audit');
for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  const relative = path.relative(process.cwd(), file).replaceAll('\\', '/');
  const tree = postcss.parse(source, { from: file });
  let rules = 0;
  let important = 0;
  let literalColors = 0;

  tree.walkRules(rule => {
    rules += 1;
    rule.selectors?.forEach(selector => {
      const context = [];
      let parent = rule.parent;
      while (parent && parent.type !== 'root') {
        if (parent.type === 'atrule') context.push(`${parent.name}:${parent.params}`);
        parent = parent.parent;
      }
      const contextLabel = context.reverse().join(' > ');
      const selectorKey = `${contextLabel}\u0000${selector}`;
      const owners = selectorOwners.get(selectorKey) || new Set();
      owners.add(relative);
      selectorOwners.set(selectorKey, owners);
      selectorLabels.set(selectorKey, contextLabel ? `${selector} [${contextLabel}]` : selector);
    });
  });

  tree.walkDecls(declaration => {
    if (declaration.important) important += 1;
    if (file !== tokenFile) {
      const matches = declaration.value.match(literalColorPattern);
      if (matches) literalColors += matches.length;
    }
  });

  if (literalColors > 0) {
    literalColorCounts[relative] = literalColors;
    totalLiteralColors += literalColors;
  }

  totalBytes += Buffer.byteLength(source);
  totalImportant += important;
  const colorLabel = file === tokenFile ? '  (tokens)' : `${String(literalColors).padStart(3)} colors`;
  console.log(`${relative.padEnd(48)} ${String(rules).padStart(4)} rules  ${String(important).padStart(3)} !important  ${colorLabel}  ${String(Buffer.byteLength(source)).padStart(7)} bytes`);
}

const crossOwned = [...selectorOwners.entries()].filter(([, owners]) => owners.size > 1);
const colorRegressions = [];
for (const [file, count] of Object.entries(literalColorCounts)) {
  const allowed = baseline.literalColors?.[file] ?? 0;
  if (count > allowed) {
    colorRegressions.push(`${file}: ${count} literal colors (baseline ${allowed})`);
  }
}

console.log(`\nTotal: ${files.length} files, ${totalBytes} bytes, ${totalImportant} !important (baseline ${baseline.important}), ${totalLiteralColors} literal colors outside theme-tokens.css`);
console.log(`Selectors owned by more than one file: ${crossOwned.length}`);
crossOwned.slice(0, 20).forEach(([selectorKey, owners]) => console.log(`- ${selectorLabels.get(selectorKey)}: ${[...owners].join(', ')}`));

// Canonical ownership is strict for global CSS; new overhauled workspaces may
// opt into *.module.css or scoped @layer blocks without colliding globally.
const budgets = { bytes: 650000, crossOwned: 0 };
const failures = [
  totalBytes > budgets.bytes && `CSS size ${totalBytes} exceeds ${budgets.bytes} bytes`,
  totalImportant > baseline.important && `${totalImportant} !important declarations exceed ratchet baseline ${baseline.important}`,
  crossOwned.length > budgets.crossOwned && `${crossOwned.length} shared selectors exceed ${budgets.crossOwned}`,
  ...colorRegressions,
].filter(Boolean);

if (failures.length) {
  console.error('\nCSS budgets / ratchet failed:');
  failures.forEach(failure => console.error(`- ${failure}`));
  process.exitCode = 1;
} else {
  const improvements = [];
  if (totalImportant < baseline.important) {
    improvements.push(`!important dropped from ${baseline.important} to ${totalImportant}`);
  }
  for (const [file, allowed] of Object.entries(baseline.literalColors || {})) {
    const current = literalColorCounts[file] ?? 0;
    if (current < allowed) {
      improvements.push(`${file} literal colors dropped from ${allowed} to ${current}`);
    }
  }
  if (improvements.length) {
    console.log('\nRatchet improvement detected (lower scripts/audit-css-baseline.json):');
    improvements.forEach(note => console.log(`- ${note}`));
  }
  console.log('CSS regression budgets and ratchet passed.');
}
