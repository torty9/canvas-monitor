// What helper/build.js makes for the project's web pages: the helper as one archive, and
// connect.sh with that archive's checksum in it. Both are public, so the archive must not
// name the person who built it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { build } = require('../helper/build');

test('helper build: the archive names no builder, and connect.sh carries its checksum', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-helper-build-'));
  try {
    const made = build(out);
    const listing = execFileSync('tar', ['-tzvf', made.archive], { encoding: 'utf8' });
    assert.match(listing, /host\/ai-host\.js/);
    const { username } = os.userInfo();
    assert.ok(!listing.includes(username), 'the archive lists the builder\'s user name');
    assert.ok(!fs.readFileSync(made.archive).includes(Buffer.from(username)), 'the archive holds the builder\'s user name');

    const sha = crypto.createHash('sha256').update(fs.readFileSync(made.archive)).digest('hex');
    assert.equal(made.sha, sha);
    const script = fs.readFileSync(made.connect, 'utf8');
    assert.ok(script.includes(`HELPER_SHA="\${EASEL_HELPER_SHA:-${sha}}"`));
    assert.ok(!script.includes('@HELPER_SHA@'));
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
