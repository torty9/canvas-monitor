const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { collectAssignment, assignmentText, assignmentLinks } = require('../extension-only/assignment');
const { buildAssignmentPrompt, validatePacket } = require('../extension-only/lib/assignment-prompt');
const { zip } = require('../extension-only/lib/zip');
const base = 'https://utexas.instructure.com';
const item = { id: 2, courseId: 1, name: 'Fill the worksheet', url: base + '/courses/1/assignments/2', points: 100 };
const course = { code: 'TEST 101', name: 'Test course' };

test('HTML retains single-quoted links, images, table cells and numeric entities', () => {
  const html = `<p>Complete &#x41; &amp; B</p><a href='/files/3?download=1&amp;x=2'>Template</a><img src="/files/4" alt="Diagram"><table><tr><td>One</td><td>Two</td></tr></table>`;
  assert.match(assignmentText(html, base), /Complete A & B/);
  assert.match(assignmentText(html, base), /One \| Two/);
  assert.match(assignmentText(html, base), /Image: Diagram/);
  assert.equal(assignmentLinks(html, base)[0].url, base + '/files/3?download=1&x=2');
  assert.equal(assignmentLinks(`<a href="javascript:alert(1)">bad</a><img src="data:foo">`, base).length, 0);
});

test('cut-off or unclosed markup does not stall the reader', () => {
  const started = Date.now();
  for (const html of ['<'.repeat(200000), '<a href="x">'.repeat(16000), '<img src="x" '.repeat(15000), '<a href='.repeat(25000)]) {
    assignmentText(html, base);
    assignmentLinks(html, base);
  }
  // A page with thousands of ordinary links is read in one pass, each link keeping its own text.
  const links = assignmentLinks(Array.from({ length: 5000 }, (_, i) => `<p><a href="/files/${i}">File ${i}</a></p>`).join(''), base);
  assert.deepEqual([links.length, links[4999].name], [5000, 'File 4999']);
  assert.ok(Date.now() - started < 3000, `took ${Date.now() - started} ms`);
});

test('collector follows nested pages, deduplicates files, preserves bytes, and reports locked/external materials', async (t) => {
  const calls = [];
  const bytes = Buffer.from([0, 1, 2, 255, 254, 128]);
  const assignment = { id: 2, name: item.name, description: `<a href='/courses/1/pages/worksheet'>Worksheet</a><a href='/files/3'>Duplicate</a><a href='/files/4'>Locked</a><a href='https://docs.google.com/document/d/example'>Google doc</a>`,
    rubric: Array.from({ length: 25 }, (_, i) => ({ description: `Criterion ${i}`, points: 4, ratings: [{ description: 'Full marks', points: 4 }] })),
    submission_types: ['online_upload'], allowed_extensions: ['docx'], allowed_attempts: 2, due_at: '2026-12-10T23:00:00Z' };
  t.mock.method(global, 'fetch', async (url, options) => {
    calls.push(url);
    assert.equal(options.method, undefined, 'Canvas reads must use GET');
    let body;
    if (url.includes('/assignments/2')) body = assignment;
    else if (url.endsWith('/pages/worksheet')) body = { title: 'Worksheet instructions', body: `<p>Use this exact template.</p><a href='/files/3/download'>Template</a><a href='/courses/1/pages/worksheet'>Cycle</a>` };
    else if (url.endsWith('/files/3')) body = { display_name: '../../template.docx', size: bytes.length, url: base + '/download/3' };
    else if (url.endsWith('/files/4')) body = { locked_for_user: true };
    else if (url.endsWith('/download/3')) return new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream' } });
    else throw new Error('Unexpected request: ' + url);
    return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
  });
  const packet = validatePacket(await collectAssignment(base, 1, 2));
  assert.equal(packet.assignment.rubric.length, 25);
  assert.equal(packet.pages.length, 1);
  assert.equal(packet.resources.filter((r) => r.status === 'included').length, 1);
  assert.equal(packet.resources.filter((r) => r.status === 'missing').length, 2);
  assert.equal(calls.filter((url) => url.endsWith('/download/3')).length, 1);
  assert.ok(calls.every((url) => url.startsWith(base)), 'External links must not be fetched');
  const included = packet.resources.find((r) => r.status === 'included');
  assert.deepEqual(Buffer.from(included.data, 'base64'), bytes);
  assert.ok(!included.path.includes('..'));
  const syllabus = ['Welcome to the course.', 'Use APA references.', 'Late work loses ten percent a day.', 'The worksheet you fill in counts for a tenth of the grade.',
    ...Array.from({ length: 400 }, (_, i) => `Lecture ${i} covers a topic that has nothing to do with it.`)].join('\n');
  const result = buildAssignmentPrompt({ item, course, packet, syllabus, announcements: [
    { title: 'Update', text: 'Submit a DOCX file.', posted_at: '2026-12-01' }, { title: 'Reminder', text: 'Fill the worksheet in full sentences.', posted_at: '2026-12-01' }] });
  for (const expected of ['Criterion 24', 'Full marks', 'docx', 'Allowed attempts: 2', 'Use APA references.', 'Late work loses', 'counts for a tenth', 'full sentences', 'Use this exact template.', 'preserve its structure', 'NOT INCLUDED']) assert.ok(result.prompt.includes(expected), expected);
  // The prompt carries only what bears on this assignment; the whole syllabus and every announcement stay in the package.
  for (const left_out of ['Lecture 7 covers', 'Welcome to the course.', 'Submit a DOCX file.', 'Not specified']) assert.ok(!result.prompt.includes(left_out), left_out);
  for (const kept of ['Lecture 399 covers', 'Welcome to the course.', 'Submit a DOCX file.']) assert.ok(result.files.get('course-context.md').includes(kept), kept);
  assert.ok(result.prompt.length < 9000, `prompt is ${result.prompt.length} characters`);
  assert.deepEqual([result.facts.submission, result.facts.extensions, result.facts.attempts, result.facts.rubric], [['online_upload'], ['docx'], 2, 25]);
  assert.ok(result.hasInstructions && result.source.includes('Criterion 24') && !result.source.includes('Assignment source checked'));
  assert.equal(result.missingCount, 2);
  assert.deepEqual(Buffer.from(result.files.get(included.path)), bytes);
  assert.ok(result.resources.every((r) => !('data' in r)), 'Do not send binary data in preview');
});

test('partial context, locked assignments, stale data, and missing rubrics are explicit', () => {
  const result = buildAssignmentPrompt({ item, course, raw: { locked_for_user: true }, fetchedAt: '2020-01-01', syncError: 'Signed out' });
  for (const expected of ['have not been collected yet', 'instructions are unavailable', 'No rubric', 'locked', 'No syllabus', 'more than a day', 'Signed out']) assert.ok(result.warnings.some((w) => w.includes(expected)), expected);
  assert.match(result.prompt, /Do not invent experiences/);
});

test('packet validation rejects mismatched assignment, unsafe URLs and oversized attachments', () => {
  const body = { courseId: 1, assignmentId: 2, assignment: { id: 2 }, collectedAt: new Date().toISOString(), resources: [] };
  assert.throws(() => validatePacket({ ...body, assignment: { id: 3 } }), /Invalid assignment/);
  assert.throws(() => validatePacket({ ...body, resources: [{ url: 'javascript:alert(1)' }] }), /Invalid resource/);
  assert.throws(() => validatePacket({ ...body, resources: [{ url: base, status: 'included', data: Buffer.alloc(15 * 1024 * 1024 + 1).toString('base64') }] }), /size limit/);
});

test('ZIP opens with a standard unzip implementation and preserves names and binary bytes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-zip-test-'));
  try {
    const files = new Map([['PROMPT.md', '# Complete this assignment\n'], ['attachments/01-template.docx', Buffer.from([0, 255, 10, 128])], ['course-context.md', 'Rubric: ✓']]);
    const filename = path.join(dir, 'packet.zip');
    fs.writeFileSync(filename, zip(files));
    execFileSync('/usr/bin/unzip', ['-t', filename]);
    for (const [name, content] of files) assert.deepEqual(execFileSync('/usr/bin/unzip', ['-p', filename, name]), Buffer.from(content));
    assert.throws(() => zip(new Map([['../escape', 'no']])));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
