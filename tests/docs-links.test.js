'use strict';
// RC 1 — documentation publique : liens relatifs valides.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('Liens relatifs des documents', () => {
  const root = path.join(__dirname, '..');
  const files = ['README.md', 'SECURITY.md', 'CONTRIBUTING.md', 'ROADMAP.md', 'CODE_OF_CONDUCT.md', 'THIRD_PARTY_NOTICES.md']
    .concat(fs.readdirSync(path.join(root, 'docs')).filter(f => f.endsWith('.md')).map(f => 'docs/' + f));
  const broken = [];
  for (const f of files) {
    const text = fs.readFileSync(path.join(root, f), 'utf8');
    for (const [, link] of text.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
      if (/^[a-z]+:/.test(link)) continue;
      if (!fs.existsSync(path.join(root, path.dirname(f), link))) broken.push(`${f} → ${link}`);
    }
  }
  assert.deepEqual(broken, []);
});
