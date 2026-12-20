import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('feature metadata is valid', () => {
  const metaPath = path.resolve(import.meta.dirname, 'feature.json');
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
  assert.ok(meta.id && typeof meta.id === 'string');
  assert.ok(meta.name && typeof meta.name === 'string');
});
