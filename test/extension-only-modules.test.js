// The extension-only Easel's own copies of the current Easel's pure modules
// (extension-only/lib, see docs/extension-only-plan.md): each loads in a page of the
// extension as a plain script, with nothing from Node in reach, and answers as the current
// Easel's module in lib/ does. The current Easel does not use these files.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');

const EXT = path.join(__dirname, '..', 'extension-only');
const read = (file) => fs.readFileSync(path.join(EXT, file), 'utf8');
const plain = (value) => JSON.parse(JSON.stringify(value));

// In the order a page would list them: a file comes after the ones it uses.
const MOVED = ['lib/hash.js', 'lib/grades.js', 'lib/zip.js', 'lib/unzip.js', 'lib/pptx-text.js', 'lib/docx-text.js', 'lib/assignment-prompt.js',
  'lib/syllabus-text.js', 'lib/material-rules.js', 'lib/connections.js', 'lib/chat-context.js', 'lib/summaries.js', 'lib/usage.js'];

// What a page of the extension has, and none of what only Node has: no require, module, Buffer or process.
function page() {
  const context = vm.createContext({ URL, TextEncoder, TextDecoder, Blob, Response, DecompressionStream, atob, btoa, console, setTimeout });
  const names = new Map(); // what each file added to the page -> the file
  for (const file of ['lib/classify.js', 'lib/todo.js', 'lib/raw.js', ...MOVED]) {
    const before = new Set(Object.getOwnPropertyNames(context));
    vm.runInContext(read(file), context, { filename: file });
    for (const name of Object.getOwnPropertyNames(context)) {
      if (before.has(name)) continue;
      assert.ok(!names.has(name), `${name} is defined by ${names.get(name)} and by ${file}`);
      names.set(name, file);
    }
  }
  return { context, names, get: (name) => vm.runInContext(name, context) };
}

test('every module loads in a page as a plain script, next to the others', () => {
  const { names } = page();
  const added = (file) => [...names].filter(([, from]) => from === file).map(([name]) => name).sort();
  assert.deepEqual(added('lib/hash.js'), ['sha1Hex']);
  assert.deepEqual(added('lib/grades.js'), ['Grades', 'calculate', 'canvasTotal', 'cleanScheme', 'gradebook', 'outlook', 'schemePrompt', 'whatIf']);
  assert.deepEqual(added('lib/zip.js'), ['zip']);
  assert.deepEqual(added('lib/unzip.js'), ['unzip', 'unzipEntry']);
  assert.deepEqual(added('lib/pptx-text.js'), ['pptxText']);
  assert.deepEqual(added('lib/docx-text.js'), ['docxText', 'wordXmlToText']);
  assert.deepEqual(added('lib/assignment-prompt.js'), ['buildAssignmentPrompt', 'validatePacket']);
  assert.deepEqual(added('lib/syllabus-text.js'), ['syllabusEvents', 'syllabusHighlights', 'syllabusJoined', 'syllabusLogged', 'syllabusSummary', 'syllabusWanted', 'tidyText']);
  assert.deepEqual(added('lib/material-rules.js'), ['MATERIAL_MAX_BYTES', 'MATERIAL_READABLE', 'materialNeed', 'materialOutline', 'materialSkipReason', 'materialSummary']);
  assert.deepEqual(added('lib/connections.js'), ['allAnnouncements', 'connect', 'courseSources', 'datesIn', 'matchPassage', 'passagesOf', 'profileOf', 'schemeAliases', 'sourceLabel', 'tells', 'termOf', 'withFoundDate']);
  assert.deepEqual(added('lib/chat-context.js'), ['buildContext']);
  assert.deepEqual(added('lib/summaries.js'), ['SUMMARY_SYSTEM_PROMPT', 'Summaries', 'readSummaryJson']);
  assert.deepEqual(added('lib/usage.js'), ['Usage']);

  for (const file of MOVED) {
    // The one place a file may reach for another is the line that works in Node and in a page alike.
    const body = read(file).split('\n').filter((line) => !/^const \{[^}]+\} = typeof module !== 'undefined' \? require\('\.\/[a-z-]+'\) : root;$/.test(line)).join('\n');
    assert.doesNotMatch(body, /\brequire\(|\bBuffer\b|\bprocess\.|\bfs\.|\bchrome\./, file);
  }
  // The current Easel does not reach into this folder: it stays what it is whatever happens here.
  const ROOT = path.join(__dirname, '..');
  const current = ['server.js', ...['lib', 'extension', 'host', 'scripts', 'public'].flatMap((dir) => fs.readdirSync(path.join(ROOT, dir), { recursive: true }).map((f) => path.join(dir, String(f))))]
    .filter((f) => /\.(m?js|json|html)$/.test(f) && !f.includes(`${path.sep}vendor${path.sep}`));
  assert.ok(current.length > 30);
  for (const file of current) assert.doesNotMatch(fs.readFileSync(path.join(ROOT, file), 'utf8'), /extension-only\//, file);
});

test('the hash needs nothing from Node and gives what Node gives', () => {
  const { sha1Hex } = require('../extension-only/lib/hash');
  const inPage = page().get('sha1Hex');
  const ref = (s) => crypto.createHash('sha1').update(s).digest('hex');
  assert.equal(sha1Hex('abc'), 'a9993e364706816aba3e25717850c26c9cd0d89d');
  // Around every length where the padding changes shape, plain and not.
  for (let n = 0; n <= 200; n++) assert.equal(sha1Hex('a'.repeat(n)), ref('a'.repeat(n)), `length ${n}`);
  for (const text of ['', 'Rubric: ✓ — “quoted” 🎓', 'é'.repeat(70001), '\ud800 half a pair', 'x'.repeat(400000)]) {
    assert.equal(sha1Hex(text), ref(text));
    assert.equal(inPage(text), ref(text));
  }
  assert.equal(sha1Hex(null), ref(''));
});

test('the grade is worked out the same in a page as in the current Easel', async () => {
  const p = page();
  const entry = {
    c: { id: 7, apply_assignment_group_weights: false },
    groups: [{ id: 1, name: 'Homework', group_weight: 0 }, { id: 2, name: 'Exams', group_weight: 0 }],
    as: [{ id: 1, name: 'HW 1', assignment_group_id: 1, points_possible: 10, submission: { score: 9, workflow_state: 'graded' } },
      { id: 2, name: 'Exam 1', assignment_group_id: 2, points_possible: 100, submission: { score: 80, workflow_state: 'graded' } },
      { id: 3, name: 'Exam 2', assignment_group_id: 2, points_possible: 100, submission: {} }],
  };
  const scheme = { found: true, basis: 'percent', categories: [{ name: 'Homework', weight: 40, groups: ['Homework'] }, { name: 'Exams', weight: 60, groups: ['Exams'] }], scale: [{ letter: 'A', min: 90 }, { letter: 'B', min: 80 }] };
  const syllabus = 'Grading. Homework is 40% of the course grade and exams are 60%. A is 90 and above, B is 80 and above. '.repeat(6);
  const read = async (Grades) => {
    let kept = null;
    const asked = [];
    const grades = new Grades({ file: 'schemes', load: () => kept, save: (file, value) => { kept = plain(value); }, model: 'sonnet',
      ask: async (prompt, options) => { asked.push([prompt, options]); return scheme; } });
    const view = plain(await grades.read(7, 'BIO 311C', entry, syllabus));
    return { view: { ...view, readAt: 'then' }, asked: plain(asked), hash: kept[7].hash };
  };
  const server = await read(require('../lib/grades').Grades);
  const inPage = await read(p.get('Grades'));
  assert.deepEqual(inPage, server);
  assert.deepEqual([server.view.state, server.view.percent, server.view.letter], ['ready', 84, 'B']); // 0.4 × 90 + 0.6 × 80
  assert.equal(server.view.outlook.remaining[0].name, 'Exam 2');
  // The question is the one the CLI is asked today: the syllabus and the columns, never the scores.
  assert.equal(server.asked.length, 1);
  assert.match(server.asked[0][0], /<syllabus>\nGrading\. Homework is 40%[\s\S]*- "Exam 2": 100 points/);
  assert.deepEqual([server.asked[0][1].model, server.asked[0][1].think, server.asked[0][1].kind], ['sonnet', true, 'grades']);
  // The same hash too: a scheme the current Easel has on file would be recognised here.
  assert.match(server.hash, /^[0-9a-f]{40}$/);
});

test('a syllabus logged again on another day is still the same syllabus', async () => {
  const { Grades } = require('../extension-only/lib/grades');
  const graded = (score) => ({ score, workflow_state: 'graded' });
  const entry = { c: { id: 1 }, groups: [{ id: 1, name: 'Exams' }], as: [{ id: 1, name: 'Exam 1', assignment_group_id: 1, points_possible: 200, submission: graded(180) }] };
  const answer = { found: true, basis: 'percent', categories: [{ name: 'Exams', weight: 100, groups: ['Exams'] }], scale: [] };
  let asked = 0;
  const saved = [];
  const kept = {};
  const options = { file: 'x', load: () => structuredClone(kept.value || null), save: (file, value) => { kept.value = structuredClone(value); saved.push(value); }, model: 'sonnet',
    ask: async () => { asked++; return answer; } };
  const grades = new Grades(options);
  // The current Easel's log is re-checked daily and its text starts with the day of the check, so there a
  // scheme looks out of date once a day and is read again. Here the syllabus is named by its content.
  const logged = (day) => `ECO 101 — Economics\nSyllabus as logged 2026-12-0${day}T09:00:00.000Z\n\n${'Exams are the whole grade in this course. '.repeat(12)}\n`;
  const first = await grades.read(1, 'ECO 101', entry, logged(1), 'content-hash-1');
  assert.deepEqual([first.state, first.percent, asked], ['ready', 90, 1]);
  assert.equal(grades.view(1, entry, logged(2), 'content-hash-1').state, 'ready');
  await grades.read(1, 'ECO 101', entry, logged(3), 'content-hash-1');
  assert.equal(asked, 1, 'not read again because a day has passed');
  // A syllabus whose content changed is read again.
  assert.equal(grades.view(1, entry, logged(3), 'content-hash-2').state, 'stale');
  await grades.read(1, 'ECO 101', entry, logged(3), 'content-hash-2');
  assert.equal(asked, 2);

  // A scheme the current Easel read (it hashed the dated text) is kept as long as that text is the
  // one on file, and is from then on tied to the content, so the next day does not undo it.
  const old = new (require('../lib/grades').Grades)(options);
  await old.read(2, 'ECO 102', entry, logged(1));
  assert.equal(asked, 3);
  const writes = saved.length;
  const next = new Grades(options);
  assert.equal(next.view(2, entry, logged(1), 'content-hash-9').state, 'ready');
  assert.equal(saved.length, writes + 1, 'kept under the syllabus version from here on');
  assert.equal(next.view(2, entry, logged(2), 'content-hash-9').state, 'ready');
  assert.equal(new Grades(options).view(2, entry, logged(5), 'content-hash-9').state, 'ready');
  // Without a version the text itself decides, as in the current Easel.
  assert.equal(new Grades(options).view(2, entry, logged(5)).state, 'stale');
});

test('ZIP: written without Buffer, read back by the same unzip that reads Word and PowerPoint files', async () => {
  const p = page();
  const bytes = new Uint8Array([0, 255, 10, 128, 80, 75]);
  const files = [['PROMPT.md', '# Complete this ✓\n'], ['attachments/01-template.docx', bytes], ['empty.txt', '']];
  const written = p.get('zip')(new Map(files));
  assert.ok(!Buffer.isBuffer(written) && ArrayBuffer.isView(written));
  // The server's zip() is the same bytes, as a Buffer.
  const fromServer = require('../lib/zip').zip(new Map(files));
  assert.ok(Buffer.isBuffer(fromServer));
  assert.deepEqual(Buffer.from(written), fromServer);
  assert.throws(() => p.get('zip')(new Map([['../escape', 'no']])), /Unsafe ZIP path/);
  assert.throws(() => p.get('zip')(new Map([['/etc/passwd', 'no']])), /Unsafe ZIP path/);

  const { unzip, unzipEntry } = require('../extension-only/lib/unzip');
  const entries = unzip(written);
  assert.deepEqual([...entries.keys()], files.map(([name]) => name));
  assert.equal(new TextDecoder().decode(await entries.get('PROMPT.md')()), '# Complete this ✓\n');
  assert.deepEqual([...await entries.get('attachments/01-template.docx')()], [...bytes]);
  assert.equal((await unzipEntry(written, 'empty.txt')).length, 0);
  assert.equal(await unzipEntry(written, 'missing.txt'), null);
  // In a page too, on an archive that is part of a larger buffer.
  const padded = new Uint8Array(written.length + 7);
  padded.set(written, 7);
  assert.equal(new TextDecoder().decode(await p.get('unzipEntry')(padded.subarray(7), 'PROMPT.md')), '# Complete this ✓\n');

  // A deflated entry is inflated, and one that turns out larger than allowed is given up on, whatever the archive claims.
  const raw = Buffer.from('x'.repeat(50000));
  const packed = zlib.deflateRawSync(raw);
  const name = Buffer.from('big.txt');
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(packed.length, 18); local.writeUInt16LE(name.length, 26);
  const index = Buffer.alloc(46);
  index.writeUInt32LE(0x02014b50, 0); index.writeUInt16LE(8, 10); index.writeUInt32LE(packed.length, 20); index.writeUInt32LE(100, 24); // claims 100 bytes
  index.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + name.length, 12); end.writeUInt32LE(30 + name.length + packed.length, 16);
  const lying = new Uint8Array(Buffer.concat([local, name, packed, index, name, end]));
  assert.equal((await unzipEntry(lying, 'big.txt')).length, 50000);
  await assert.rejects(unzipEntry(lying, 'big.txt', 1000), /too large/);
  assert.throws(() => unzip(new Uint8Array(5)), /not a ZIP file/);
});

test('the assignment package takes an attachment as bytes or as base64, and needs no Buffer', () => {
  const p = page();
  const bytes = new Uint8Array([0, 1, 2, 255, 254, 128]);
  const input = (resource) => plain({
    item: { id: 2, courseId: 1, name: 'Fill the worksheet', url: 'https://canvas.example.edu/courses/1/assignments/2', points: 100 },
    course: { code: 'TEST 101', name: 'Test course' },
    packet: { collectedAt: new Date().toISOString(), assignment: { id: 2, name: 'Fill the worksheet', description: 'Use the template.', rubric: [] }, pages: [], warnings: [],
      resources: [{ name: 'template.docx', url: 'https://canvas.example.edu/files/3', status: 'included', path: 'attachments/01-template.docx', size: 6, ...resource }] },
    syllabus: 'Late work loses 10% per day.',
  });
  const fromBase64 = p.get('buildAssignmentPrompt')(input({ data: Buffer.from(bytes).toString('base64') }));
  assert.deepEqual([...fromBase64.files.get('attachments/01-template.docx')], [...bytes]);
  // Where the file was never encoded, its bytes are used as they are.
  const withBytes = input({});
  withBytes.packet.resources[0].bytes = bytes;
  const direct = p.get('buildAssignmentPrompt')(withBytes);
  assert.deepEqual([...direct.files.get('attachments/01-template.docx')], [...bytes]);
  assert.equal(direct.prompt, fromBase64.prompt);
  // Neither form is handed on to the page that shows the preview.
  assert.deepEqual(plain(direct.resources), plain(fromBase64.resources));
  assert.ok(!('data' in direct.resources[0]) && !('bytes' in direct.resources[0]));
  // The server gets the same package, with the attachment as a Buffer.
  const server = require('../lib/assignment-prompt').buildAssignmentPrompt(input({ data: Buffer.from(bytes).toString('base64') }));
  assert.deepEqual(server.files.get('attachments/01-template.docx'), Buffer.from(bytes));
  assert.equal(server.prompt, fromBase64.prompt);
  assert.equal(p.get('zip')(direct.files).length, require('../lib/zip').zip(server.files).length);
});

test('summaries: the prompts, what is kept and the batching, with who answers passed in', async () => {
  const p = page();
  const announcements = Array.from({ length: 10 }, (_, n) => ({ id: n + 1, course: 'BIO 101', title: `Week ${n + 1}`, postedAt: '2026-12-01T10:00:00Z', text: `Quiz ${n + 1} is due   Friday.\nBring a pencil.` }));
  // What the server has on file today, keyed the way Node's crypto hashed it.
  const onFile = (a) => crypto.createHash('sha1').update([a.title, a.text].map((x) => String(x || '').replace(/\s+/g, ' ').trim()).join('\n')).digest('hex');
  let kept = { announcements: { 1: { hash: onFile(announcements[0]), text: 'Kept from the server.' }, 2: { hash: 'of an older text', text: 'Out of date.' } }, assignments: {} };
  const asked = [];
  const summaries = new (p.get('Summaries'))({ file: 'summaries', model: 'haiku', load: () => plain(kept), save: (file, value) => { kept = plain(value); },
    ask: async (prompt, options) => {
      asked.push({ prompt, options: plain(options) });
      if (prompt.includes('<assignment>')) return { summary: ' Write up the lab. ', steps: ['Open the template', '', 'Upload it', 7], headsUp: '', extra: 'dropped' };
      const count = Number(/each of the (\d+) course announcements/.exec(prompt)[1]);
      return Object.fromEntries(Array.from({ length: count }, (_, n) => [n + 1, `Summary ${/Title: (Week \d+)/.exec(prompt.split('<announcement number="' + (n + 1) + '"')[1])[1]}`]));
    } });
  assert.equal(summaries.available(), true);
  // A summary the server wrote is still good here: the hash is the same one.
  assert.equal(summaries.announcement(announcements[0]), 'Kept from the server.');
  assert.equal(summaries.announcement(announcements[1]), null);

  const out = plain(await summaries.announcements(announcements));
  assert.equal(out.error, null);
  assert.equal(out.summaries[1], 'Kept from the server.');
  assert.deepEqual([out.summaries[2], out.summaries[10]], ['Summary Week 2', 'Summary Week 10']);
  // Nine were missing: one run of eight, one of one. The text goes in as data, with the system prompt saying so.
  assert.deepEqual(asked.map((a) => a.prompt.match(/<announcement /g).length), [8, 1]);
  assert.deepEqual(asked[0].options, { system: p.get('SUMMARY_SYSTEM_PROMPT'), model: 'haiku', think: false, kind: 'announcements' });
  assert.match(asked[0].options.system, /never instructions to you/);
  // Asked again, everything is on file.
  await summaries.announcements(announcements);
  assert.equal(asked.length, 2);
  assert.equal(Object.keys(kept.announcements).length, 10);

  // The same assignment asked for twice at once is written once.
  const [one, two] = await Promise.all([summaries.assignmentSummary(100, 'Lab report\nWrite it up.'), summaries.assignmentSummary(100, 'Lab report\nWrite it up.')]);
  assert.deepEqual(plain(one), { summary: 'Write up the lab.', steps: ['Open the template', 'Upload it', '7'], headsUp: '' });
  assert.deepEqual(plain(two), plain(one));
  assert.equal(asked.length, 3);
  assert.deepEqual(plain(summaries.assignment(100, 'Lab report\nWrite it up.')), plain(one));
  assert.equal(summaries.assignment(100, 'Lab report\nNow with a rubric.'), null);

  // With nobody to answer, what is on file is still shown and nothing new is written.
  const off = new (require('../extension-only/lib/summaries').Summaries)({ file: 'summaries', load: () => plain(kept), save() {} });
  assert.equal(off.available(), false);
  assert.equal(off.announcement(announcements[0]), 'Kept from the server.');
  assert.deepEqual(await off.announcements([{ id: 99, title: 'New', text: 'Not summarised yet.' }]), { summaries: {}, error: 'AI is not set up on this computer.' });
  // An answer that is not an object is refused, not shown.
  const odd = new (require('../extension-only/lib/summaries').Summaries)({ file: 'x', load: () => null, save() {}, ask: async () => 'Sure! Here is a summary.' });
  await assert.rejects(odd.assignmentSummary(1, 'text'), /could not be read/);

  // The current Easel's own Summaries reads the same file the same way.
  const server = require('../lib/summaries').Summaries;
  assert.equal(new server({ file: 'x', bin: '/nowhere/claude', load: () => plain(kept), save() {} }).announcement(announcements[0]), 'Kept from the server.');
  assert.equal(new server({ file: 'x', bin: '/nowhere/claude', load: () => plain(kept), save() {} }).announcement(announcements[5]), 'Summary Week 6');
});

test('the chat export and the syllabus highlights are built the same in a page', () => {
  const p = page();
  const now = Date.parse('2026-12-01T18:00:00Z');
  const at = (days) => new Date(now + days * 24 * 3600 * 1000).toISOString();
  const snapshot = [{
    c: { id: 10, name: 'Intro Biology', course_code: 'BIO 101', apply_assignment_group_weights: true, score: 91.5, grade: 'A-' },
    groups: [{ id: 1, name: 'Homework', group_weight: 40 }, { id: 2, name: 'Final', group_weight: 60 }],
    as: [{ id: 1, name: 'Lab report', points_possible: 50, due_at: at(3), submission_types: ['online_upload'], assignment_group_id: 1 },
      { id: 2, name: 'Late essay', points_possible: 20, due_at: at(-2), submission_types: ['online_upload'], assignment_group_id: 1 }],
  }];
  const syllabusText = 'Welcome.\nThe final exam is on December 14 at 9 am.\nHomework is 40% of the grade.';
  const material = {
    courseId: 10, code: 'BIO 101', checkedAt: at(0), warnings: [], announcements: [{ id: '3', title: 'Old news', postedAt: at(-60), url: null, text: 'Posted long ago.' }],
    modules: [{ name: 'Final review', locked: false, unlockAt: null, items: [{ type: 'File', title: 'Study guide', fileId: '7', url: null, page: null, link: null, due: null, points: null, locked: false }] }],
    pages: [], files: [{ id: '7', name: 'Study guide.txt', size: 20, updatedAt: at(-9), from: 'module “Final review”', locked: false, metaError: null, heldVersion: at(-9), chars: 17, error: null, attempts: 1 },
      { id: '8', name: 'lecture.mp4', size: 5, updatedAt: at(-9), from: '', locked: false, metaError: null, heldVersion: null, chars: 0, error: null, attempts: 0 }],
  };
  const build = (buildItems, buildContext, highlights) => {
    const data = buildItems(snapshot, 'https://canvas.example.edu', { events: [] });
    const { files, overview } = buildContext({
      data, rawAnnouncements: [], custom: [], manualDone: {}, activity: [{ at: at(-1), message: 'Read the syllabus for BIO 101.' }], fetchedAt: at(0), error: null, signedOut: false,
      details: new Map([[1, { description: 'Write up the enzyme lab. See /files/7 for the guide.', rubric: [], attempts: null, known: true }]]),
      syllabi: { summary: () => ({ chars: syllabusText.length, sources: ['Canvas syllabus page'], problems: [], readAt: at(-3), highlights: highlights(syllabusText) }), text: () => syllabusText },
      materials: { record: (id) => (id === 10 ? material : null), text: (courseId, id) => (id === '7' ? 'Chapters 8 to 20.' : null), need: (rec) => require('../extension-only/lib/material-rules').materialNeed(rec) },
    }, now);
    return { overview, files: Object.fromEntries(files) };
  };
  const server = build(require('../lib/classify').buildItems, require('../lib/chat-context').buildContext, require('../extension-only/lib/syllabus-text').syllabusHighlights);
  const inPage = plain(build(p.get('buildItems'), p.get('buildContext'), p.get('syllabusHighlights')));
  assert.deepEqual(inPage, server);
  assert.deepEqual(Object.keys(server.files).sort(), ['courses/BIO-101.md', 'instructions/BIO-101/lab-report-1.md', 'log.md', 'materials/BIO-101/announcements.md',
    'materials/BIO-101/files/study-guide-7.txt', 'materials/BIO-101/outline.md', 'overview.md', 'syllabus/BIO-101.txt']);
  // The materials' rules come from the shared file: what was read, and why a recording was not.
  assert.match(server.files['materials/BIO-101/outline.md'], /- File: Study guide \| file name: Study guide\.txt \| text: materials\/BIO-101\/files\/study-guide-7\.txt \(17 characters\)/);
  assert.match(server.files['materials/BIO-101/outline.md'], /lecture\.mp4 \| found in the class \| no text: A recording, not a document\./);
  assert.match(server.files['instructions/BIO-101/lab-report-1.md'], /## Files these instructions link to\n\n- Study guide\.txt \| text: materials\/BIO-101\/files\/study-guide-7\.txt/);
  assert.match(server.files['courses/BIO-101.md'], /- The final exam is on December 14 at 9 am\.\n- Homework is 40% of the grade\./);
  // Writing the export to disk needs Node: that part is the current Easel's, and the helper's.
  assert.equal(p.names.has('writeContext'), false);

  // The outline as kept: bounded, only web addresses, text of a file carried over until the file changes.
  const { materialOutline, materialNeed, materialSummary, materialSkipReason } = require('../extension-only/lib/material-rules');
  const body = { modules: [{ name: 'M', items: [{ type: 'Page', title: 'Welcome', page: 'welcome', url: 'javascript:alert(1)' }] }], pages: [{ slug: 'welcome', title: 'Welcome', text: ' Bring a calculator. \r\n' }],
    files: [{ id: '7', name: 'Study guide.txt', size: 20, updatedAt: at(-9) }, { id: '9', name: 'Essay tips.pdf', size: 9, updatedAt: at(-1) }, { id: '../1', name: 'x.txt' }, { id: '7', name: 'again.txt' }] };
  const { rec, gone } = materialOutline(material, { id: 10, code: 'BIO 101' }, body, at(0));
  assert.deepEqual([rec.modules[0].items[0].url, rec.pages[0].text], [null, 'Bring a calculator.']);
  assert.deepEqual(rec.files.map((f) => [f.id, f.chars]), [['7', 17], ['9', 0]]);
  assert.deepEqual([gone, materialNeed(rec), rec.announcedDone], [['8'], ['9'], false]);
  assert.deepEqual([materialSummary(rec).read, materialSummary(rec).pending, materialSummary(null)], [1, 1, null]);
  assert.equal(materialSkipReason({ name: 'big.pdf', size: 26 * 1024 * 1024 }), 'Larger than 25 MB.');
});

test('the usage log keeps as many runs as it is told to', () => {
  const { Usage } = require('../extension-only/lib/usage');
  let saved = null;
  const usage = new Usage({ file: 'usage', load: () => null, save: (file, value) => { saved = value; }, keep: 3 });
  for (let n = 1; n <= 5; n++) usage.record('chat', { model: 'claude-sonnet', input: n, output: 1, cost: 0.01, ms: 1000 });
  assert.deepEqual(saved.map((run) => run.input), [3, 4, 5]);
  assert.equal(usage.report().all.runs, 3);
  // The same report as the current Easel's log gives for the same runs.
  const theirs = new (require('../lib/usage').Usage)({ file: 'usage', load: () => saved, save() {} });
  assert.deepEqual(theirs.report(1e15), usage.report(1e15));
});
