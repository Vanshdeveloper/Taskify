const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const targetDir = path.resolve(process.argv[2] || 'release-all');
const version = (process.argv[3] || '').replace(/^v/i, '').trim() || '0.0.0';

const BINARY_EXTENSIONS = new Set(['.exe', '.dmg', '.appimage', '.apk', '.deb', '.pkg']);

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const buf = fs.readFileSync(filePath);
  hash.update(buf);
  return hash.digest('hex');
}

function buildUpdateManifest(dir, ver) {
  const assets = {};
  if (fs.existsSync(dir)) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!BINARY_EXTENSIONS.has(ext)) continue;
      const fullPath = path.join(dir, entry.name);
      const stat = fs.statSync(fullPath);
      assets[entry.name] = {
        size: stat.size,
        sha256: sha256File(fullPath),
      };
    }
  }

  return {
    version: ver,
    generatedAt: new Date().toISOString(),
    assets,
  };
}

if (require.main === module) {
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }
  const manifest = buildUpdateManifest(targetDir, version);
  const outPath = path.join(targetDir, 'update-manifest.json');
  fs.writeFileSync(outPath, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`[update-manifest] Wrote ${outPath} (${Object.keys(manifest.assets).length} assets)`);
}

module.exports = { buildUpdateManifest };
