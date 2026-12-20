#!/usr/bin/env node
/**
 * Taskify Ongoing Features Automation Script
 *
 * Usage:
 *   node scripts/features-sync.cjs                 # Regenerate registry.json, STATUS.md, index.ts
 *   node scripts/features-sync.cjs --check         # Validate manifests & fail if generated files drifted
 *   node scripts/features-sync.cjs --test          # Run node --test across features/<slug>/feature.test.mjs
 *   node scripts/features-sync.cjs --new <slug> [--name "..."] [--status in-progress] [--target all] [--summary "..."]
 *   node scripts/features-sync.cjs --status <slug> <draft|in-progress|ready|shipped|archived>
 */

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const FEATURES_DIR = path.join(ROOT, 'features');
const TEMPLATE_DIR = path.join(FEATURES_DIR, '_template');
const REGISTRY_PATH = path.join(FEATURES_DIR, 'registry.json');
const STATUS_MD_PATH = path.join(FEATURES_DIR, 'STATUS.md');
const INDEX_TS_PATH = path.join(FEATURES_DIR, 'index.ts');
const LEDGER_PATH = path.join(ROOT, 'PROJECT_LEDGER.md');

const VALID_STATUSES = ['draft', 'in-progress', 'ready', 'shipped', 'archived'];
const VALID_TARGETS = ['all', 'web', 'android', 'ios', 'desktop'];
const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;

const STATUS_ORDER = {
  'in-progress': 0,
  ready: 1,
  draft: 2,
  shipped: 3,
  archived: 4,
};

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function getArgValue(args, flag) {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

function titleCaseSlug(slug) {
  return slug
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function readNormalized(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return fs.readFileSync(filePath, 'utf-8').replace(/\r\n/g, '\n');
}

function writeIfChanged(filePath, content) {
  const normalized = content.replace(/\r\n/g, '\n');
  const existing = readNormalized(filePath);
  if (existing === normalized) return false;
  fs.writeFileSync(filePath, normalized, 'utf-8');
  return true;
}

function nextTaskId() {
  if (!fs.existsSync(LEDGER_PATH)) return 'TASK-NEW';
  const raw = fs.readFileSync(LEDGER_PATH, 'utf-8');
  let maxNum = 0;
  for (const match of raw.matchAll(/\[TASK-(\d+)\]/g)) {
    const n = Number(match[1]);
    if (Number.isFinite(n) && n > maxNum) maxNum = n;
  }
  return `TASK-${maxNum + 1}`;
}

function appendLedgerEntry({ title, request, scope, details, status }) {
  if (!fs.existsSync(LEDGER_PATH)) return;
  const taskId = nextTaskId();
  const dateStr = todayIso();
  const entry = [
    '',
    `### [${taskId}] ${dateStr}: ${title}`,
    `- **User Request**: ${request}`,
    `- **Scope**: ${scope}`,
    `- **Changes Implemented**: ${details}`,
    `- **Verification Evidence**: Pending feature verification (\`npm run features:check\` & \`npm run features:test\`).`,
    `- **Status**: ${status}`,
    '---',
    '',
  ].join('\n');
  fs.appendFileSync(LEDGER_PATH, entry, 'utf-8');
}

function validateFeatureMeta(meta, dirName) {
  const errors = [];
  if (!meta || typeof meta !== 'object') {
    return [`${dirName}/feature.json must be a JSON object`];
  }
  if (!meta.id || typeof meta.id !== 'string' || meta.id !== dirName) {
    errors.push(`${dirName}/feature.json: "id" must match folder name "${dirName}"`);
  }
  if (!SLUG_RE.test(dirName)) {
    errors.push(`features/${dirName}: folder name must match ${SLUG_RE}`);
  }
  if (!meta.name || typeof meta.name !== 'string') {
    errors.push(`${dirName}/feature.json: "name" is required`);
  }
  if (!VALID_STATUSES.includes(meta.status)) {
    errors.push(`${dirName}/feature.json: invalid status "${meta.status}" (expected ${VALID_STATUSES.join('|')})`);
  }
  if (meta.target && !VALID_TARGETS.includes(meta.target)) {
    errors.push(`${dirName}/feature.json: invalid target "${meta.target}" (expected ${VALID_TARGETS.join('|')})`);
  }
  if (typeof meta.enabled !== 'boolean') {
    errors.push(`${dirName}/feature.json: "enabled" must be a boolean`);
  }
  if (typeof meta.summary !== 'string') {
    errors.push(`${dirName}/feature.json: "summary" must be a string`);
  }
  return errors;
}

function collectFeatures() {
  if (!fs.existsSync(FEATURES_DIR)) {
    fs.mkdirSync(FEATURES_DIR, { recursive: true });
  }
  const entries = fs.readdirSync(FEATURES_DIR, { withFileTypes: true });
  const features = [];
  const errors = [];

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === '_template' || entry.name.startsWith('.')) {
      continue;
    }
    const metaPath = path.join(FEATURES_DIR, entry.name, 'feature.json');
    if (!fs.existsSync(metaPath)) {
      errors.push(`features/${entry.name}: missing feature.json`);
      continue;
    }
    let meta;
    try {
      meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
    } catch (err) {
      errors.push(`features/${entry.name}/feature.json: invalid JSON (${err.message})`);
      continue;
    }
    const fieldErrors = validateFeatureMeta(meta, entry.name);
    if (fieldErrors.length > 0) {
      errors.push(...fieldErrors);
      continue;
    }
    features.push({
      id: meta.id,
      name: meta.name,
      status: meta.status,
      owner: meta.owner || 'developer',
      target: meta.target || 'all',
      enabled: meta.enabled,
      entry: meta.entry || `./${entry.name}/index.ts`,
      summary: meta.summary,
      createdAt: meta.createdAt || todayIso(),
      updatedAt: meta.updatedAt || todayIso(),
      files: Array.isArray(meta.files) ? meta.files : [],
      tests: Array.isArray(meta.tests) ? meta.tests : [],
    });
  }

  features.sort((a, b) => {
    const orderDiff = (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9);
    if (orderDiff !== 0) return orderDiff;
    return a.id.localeCompare(b.id);
  });

  return { features, errors };
}

function generateRegistryJson(features) {
  return JSON.stringify(
    {
      schemaVersion: 1,
      directory: 'features',
      validStatuses: VALID_STATUSES,
      count: features.length,
      features,
    },
    null,
    2
  ) + '\n';
}

function generateStatusMarkdown(features) {
  const counts = {
    draft: 0,
    'in-progress': 0,
    ready: 0,
    shipped: 0,
    archived: 0,
  };
  for (const f of features) {
    if (counts[f.status] !== undefined) counts[f.status]++;
  }

  const lines = [
    '# Ongoing Features Status',
    '',
    '> Auto-generated by `scripts/features-sync.cjs`. Do not edit manually.',
    '> AI agents: read this file alongside `PROJECT_LEDGER.md` before starting any task.',
    '',
    `**Summary:** ${features.length} total | ${counts['in-progress']} in-progress | ${counts.ready} ready | ${counts.draft} draft | ${counts.shipped} shipped | ${counts.archived} archived`,
    '',
  ];

  if (features.length === 0) {
    lines.push('_No ongoing features registered yet. Create one with `npm run feature:new -- <slug>`._');
    lines.push('');
    return lines.join('\n');
  }

  lines.push('| Feature | Status | Target | Enabled | Updated | Summary |');
  lines.push('| :--- | :--- | :--- | :---: | :--- | :--- |');
  for (const f of features) {
    const summarySafe = String(f.summary || '').replace(/\|/g, '\\|');
    lines.push(
      `| [\`${f.id}\`](./${f.id}/SPEC.md) — ${f.name} | \`${f.status}\` | \`${f.target}\` | ${f.enabled ? 'yes' : 'no'} | ${f.updatedAt} | ${summarySafe} |`
    );
  }
  lines.push('');
  return lines.join('\n');
}

function generateIndexTs(features) {
  const lines = [
    '// Auto-generated by scripts/features-sync.cjs — do not edit manually.',
    'export type FeatureStatus = \'draft\' | \'in-progress\' | \'ready\' | \'shipped\' | \'archived\';',
    '',
    'export interface FeatureRegistryItem {',
    '  id: string;',
    '  name: string;',
    '  status: FeatureStatus;',
    '  owner: string;',
    '  target: string;',
    '  enabled: boolean;',
    '  entry: string;',
    '  summary: string;',
    '  createdAt: string;',
    '  updatedAt: string;',
    '  files: string[];',
    '  tests: string[];',
    '}',
    '',
    `export const FEATURE_REGISTRY: readonly FeatureRegistryItem[] = ${JSON.stringify(features, null, 2)} as const;`,
    '',
    'export const ACTIVE_FEATURES: readonly FeatureRegistryItem[] = FEATURE_REGISTRY.filter(',
    '  (feature) => feature.enabled && (feature.status === \'in-progress\' || feature.status === \'ready\' || feature.status === \'shipped\')',
    ');',
    '',
    'export function getFeatureById(id: string): FeatureRegistryItem | undefined {',
    '  return FEATURE_REGISTRY.find((feature) => feature.id === id);',
    '}',
    '',
  ];
  return lines.join('\n');
}

function runSync(checkOnly = false) {
  const { features, errors } = collectFeatures();
  if (errors.length > 0) {
    console.error('[features-sync] Validation errors:');
    for (const err of errors) console.error(`  - ${err}`);
    process.exit(1);
  }

  const expectedRegistry = generateRegistryJson(features);
  const expectedStatusMd = generateStatusMarkdown(features);
  const expectedIndexTs = generateIndexTs(features);

  if (checkOnly) {
    const drifted = [];
    if (readNormalized(REGISTRY_PATH) !== expectedRegistry) drifted.push('features/registry.json');
    if (readNormalized(STATUS_MD_PATH) !== expectedStatusMd) drifted.push('features/STATUS.md');
    if (readNormalized(INDEX_TS_PATH) !== expectedIndexTs) drifted.push('features/index.ts');
    if (drifted.length > 0) {
      console.error(`[features-sync] Out of sync: ${drifted.join(', ')}. Run "npm run features:sync".`);
      process.exit(1);
    }
    console.log(`[features-sync] OK (${features.length} features verified)`);
    return;
  }

  const changed = [];
  if (writeIfChanged(REGISTRY_PATH, expectedRegistry)) changed.push('features/registry.json');
  if (writeIfChanged(STATUS_MD_PATH, expectedStatusMd)) changed.push('features/STATUS.md');
  if (writeIfChanged(INDEX_TS_PATH, expectedIndexTs)) changed.push('features/index.ts');

  if (changed.length > 0) {
    console.log(`[features-sync] Updated ${changed.join(', ')} (${features.length} features)`);
  } else {
    console.log(`[features-sync] Already up to date (${features.length} features)`);
  }
}

function runNew(args) {
  const newIdx = args.indexOf('--new');
  const slug = args[newIdx + 1];
  if (!slug || slug.startsWith('--') || !SLUG_RE.test(slug)) {
    console.error('[features-sync] Usage: npm run feature:new -- <lowercase-kebab-slug> [--name "..."] [--status in-progress] [--target all] [--summary "..."]');
    process.exit(1);
  }
  const targetDir = path.join(FEATURES_DIR, slug);
  if (fs.existsSync(targetDir)) {
    console.error(`[features-sync] Feature "${slug}" already exists at features/${slug}`);
    process.exit(1);
  }
  if (!fs.existsSync(TEMPLATE_DIR)) {
    console.error('[features-sync] Missing features/_template blueprint directory.');
    process.exit(1);
  }

  const name = getArgValue(args, '--name') || titleCaseSlug(slug);
  const status = getArgValue(args, '--status') || 'in-progress';
  const target = getArgValue(args, '--target') || 'all';
  const summary = getArgValue(args, '--summary') || `Ongoing feature work for ${name}.`;

  if (!VALID_STATUSES.includes(status)) {
    console.error(`[features-sync] Invalid status "${status}". Expected: ${VALID_STATUSES.join(', ')}`);
    process.exit(1);
  }
  if (!VALID_TARGETS.includes(target)) {
    console.error(`[features-sync] Invalid target "${target}". Expected: ${VALID_TARGETS.join(', ')}`);
    process.exit(1);
  }

  const dateStr = todayIso();
  const replacements = {
    '{{SLUG}}': slug,
    '{{NAME}}': name,
    '{{STATUS}}': status,
    '{{TARGET}}': target,
    '{{SUMMARY}}': summary,
    '{{DATE}}': dateStr,
  };

  fs.mkdirSync(targetDir, { recursive: true });
  for (const fileName of fs.readdirSync(TEMPLATE_DIR)) {
    const srcPath = path.join(TEMPLATE_DIR, fileName);
    const destPath = path.join(targetDir, fileName);
    if (!fs.statSync(srcPath).isFile()) continue;
    let body = fs.readFileSync(srcPath, 'utf-8');
    for (const [token, value] of Object.entries(replacements)) {
      body = body.split(token).join(value);
    }
    fs.writeFileSync(destPath, body.replace(/\r\n/g, '\n'), 'utf-8');
  }

  console.log(`[features-sync] Scaffolded features/${slug}/ (${status})`);
  runSync(false);
  appendLedgerEntry({
    title: `Feature Created — ${name} (\`features/${slug}\`)`,
    request: `Scaffold ongoing feature \`${slug}\` via \`npm run feature:new\`.`,
    scope: `\`features/${slug}/\`, \`features/registry.json\`, \`features/STATUS.md\`, \`features/index.ts\``,
    details: summary,
    status: status === 'shipped' ? 'Completed' : 'In Progress',
  });
}

function runStatusUpdate(args) {
  const statusIdx = args.indexOf('--status');
  const slug = args[statusIdx + 1];
  const nextStatus = args[statusIdx + 2];
  if (!slug || !nextStatus || !VALID_STATUSES.includes(nextStatus)) {
    console.error(`[features-sync] Usage: npm run feature:status -- <slug> <${VALID_STATUSES.join('|')}>`);
    process.exit(1);
  }

  const metaPath = path.join(FEATURES_DIR, slug, 'feature.json');
  if (!fs.existsSync(metaPath)) {
    console.error(`[features-sync] Feature not found: features/${slug}/feature.json`);
    process.exit(1);
  }

  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
  const prevStatus = meta.status;
  meta.status = nextStatus;
  meta.updatedAt = todayIso();
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2) + '\n', 'utf-8');

  console.log(`[features-sync] Updated ${slug}: ${prevStatus} -> ${nextStatus}`);
  runSync(false);
  appendLedgerEntry({
    title: `Feature Status — ${meta.name} (\`${slug}\`: ${prevStatus} -> ${nextStatus})`,
    request: `Update feature \`${slug}\` status via \`npm run feature:status\`.`,
    scope: `\`features/${slug}/feature.json\`, \`features/registry.json\`, \`features/STATUS.md\`, \`features/index.ts\``,
    details: `Transitioned feature status from \`${prevStatus}\` to \`${nextStatus}\`.`,
    status: nextStatus === 'shipped' ? 'Completed' : 'In Progress',
  });
}

function runFeatureTests() {
  const { features, errors } = collectFeatures();
  if (errors.length > 0) {
    console.error('[features-sync] Validation errors:');
    for (const err of errors) console.error(`  - ${err}`);
    process.exit(1);
  }

  const testFiles = [];
  for (const f of features) {
    const candidate = path.join(FEATURES_DIR, f.id, 'feature.test.mjs');
    if (fs.existsSync(candidate)) {
      testFiles.push(path.relative(ROOT, candidate));
    }
  }

  if (testFiles.length === 0) {
    console.log('[features-test] No ongoing feature tests found (0 files).');
    return;
  }

  const result = spawnSync(process.execPath, ['--test', ...testFiles], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  process.exit(result.status ?? 1);
}

const args = process.argv.slice(2);
if (args.includes('--new')) {
  runNew(args);
} else if (args.includes('--status')) {
  runStatusUpdate(args);
} else if (args.includes('--check')) {
  runSync(true);
} else if (args.includes('--test')) {
  runFeatureTests();
} else {
  runSync(false);
}
