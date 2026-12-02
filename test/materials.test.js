// Reading the text out of course files, and what is kept of them.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { zip } = require('../lib/zip');
const { pptxText } = require('../lib/unzip');
const { MaterialsStore } = require('../lib/materials');

// The same archive with every entry deflated, by the system's own zip tools.
function deflated(stored) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-pptx-'));
  try {
    fs.writeFileSync(path.join(dir, 'in.zip'), stored);
    execFileSync('/usr/bin/unzip', ['-q', 'in.zip', '-d', 'x'], { cwd: dir });
    execFileSync('/usr/bin/zip', ['-q', '-r', '-9', '../out.zip', '.'], { cwd: path.join(dir, 'x') });
    return fs.readFileSync(path.join(dir, 'out.zip'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const deck = zip(new Map([
  ['ppt/slides/slide2.xml', '<p:sld><a:p><a:r><a:t>Bebop &amp; after</a:t></a:r></a:p></p:sld>'],
  ['ppt/slides/slide1.xml', '<a:p><a:r><a:t>Swing </a:t></a:r><a:r><a:t xml:space="preserve">era</a:t></a:r></a:p><a:p><a:t>1935 to 1945</a:t></a:p>'],
  ['ppt/slides/_rels/slide1.xml.rels', '<Relationship Target="../notesSlides/notesSlide9.xml"/>'],
  ['ppt/notesSlides/notesSlide9.xml', '<a:p><a:t>Play Sing Sing Sing</a:t></a:p><a:p><a:t>1</a:t></a:p>'],
]));

test('a PowerPoint file is read slide by slide, with its speaker notes', async () => {
  assert.equal(await pptxText(deck), '--- Slide 1 ---\nSwing era\n1935 to 1945\nNotes:\nPlay Sing Sing Sing\n\n--- Slide 2 ---\nBebop & after\n');
  await assert.rejects(pptxText(Buffer.from('not a zip at all, just some text')), /not a ZIP/);
  // The way PowerPoint writes one: every entry deflated.
  assert.match(await pptxText(deflated(deck)), /^--- Slide 1 ---\nSwing era\n/);
});

test('materials: priority files first, text kept across re-checks until the file changes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-materials-'));
  try {
    const store = new MaterialsStore(dir);
    const course = { id: 10, code: 'MUS 307' };
    const files = [
      { id: '1', name: 'Lecture 1.pptx', size: 10, updatedAt: '2026-09-01T00:00:00Z' },
      { id: '2', name: 'Lecture 2.pptx', size: 10, updatedAt: '2026-09-02T00:00:00Z' },
      { id: '3', name: 'Essay Tips.pptx', size: 10, updatedAt: '2026-09-03T00:00:00Z' },
      { id: '4', name: 'huge.pdf', size: 99 * 1024 * 1024, updatedAt: '2026-09-03T00:00:00Z' },
      { id: '5', name: 'photo.png', size: 10, updatedAt: '2026-09-03T00:00:00Z' },
    ];
    // What students ask about first, then the newest lectures.
    assert.deepEqual(store.saveOutline(course, { modules: [], files }).need, ['3', '2', '1']);
    assert.deepEqual(store.wanted([10]), [{ courseId: 10, files: ['3', '2', '1'] }]);

    const data = deck.toString('base64');
    assert.equal((await store.saveFile(course, { id: '3', updatedAt: files[2].updatedAt, data })).done, false);
    await store.saveFile(course, { id: '2', error: 'Canvas would not open this file.' });
    await store.saveFile(course, { id: '1', data: Buffer.from('broken').toString('base64') });
    assert.match(store.text(10, '3'), /Swing era/);
    assert.equal(store.record(10).files[0].error, 'Could not read the text out of this file.');
    // The failed download is tried again; the unreadable file is not.
    assert.deepEqual(store.need(store.record(10)), ['2']);
    assert.deepEqual(fs.readdirSync(dir).sort(), ['10.json', 'text'], 'no downloaded file is left behind');

    // A fresh copy of the store, and a re-check: the text is still there, a changed file is asked for again.
    const again = new MaterialsStore(dir);
    files[2].updatedAt = '2026-10-01T00:00:00Z';
    assert.deepEqual(again.saveOutline(course, { modules: [], files: files.slice(1) }).need, ['3', '2']);
    assert.equal(again.summary(10).read, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('chat: a weekday that does not belong to its date is caught, right dates are left alone', () => {
  const { dateSlips } = require('../lib/chat');
  const now = new Date(2026, 11, 1, 17, 0); // Tuesday, December 1, 2026
  assert.deepEqual(dateSlips('first post due **tomorrow, Wed Dec 3, 11:59 PM**', now),
    ['“Wed Dec 3”: Dec 3, 2026 is a Thursday', '“tomorrow, Wed Dec 3”: Dec 3 is not tomorrow']);
  assert.deepEqual(dateSlips('due tomorrow (Dec 3)', now), ['“tomorrow (Dec 3”: Dec 3 is not tomorrow']);
  assert.deepEqual(dateSlips([
    '- Post due **Wed, Dec 2, 11:59 PM** (tomorrow)', '- Thu, Dec 3, 11:00 AM: exam', '- Due tomorrow', '- Thu Dec 10 by 11:59 PM',
    'Next term starts Mon, Jan 4. Scored 3 of 12 on Dec 3. Today, Tue Dec 1.', 'Saturday, December 5 at 11:59 PM',
  ].join('\n'), now), []);
});
