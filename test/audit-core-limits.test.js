// Limits that hold today and that nothing would have noticed the loss of: where a list or a file may
// come from, how much of a file is taken in, when an erase ends a read, and what an assignment may be called.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { collectAssignment, assignmentText, assignmentLinks } = require('../extension-only/assignment');
Object.assign(global, { assignmentText, assignmentLinks }); // materials.js finds these as globals, as in the background script
const { collectMaterials, fetchCourseFile } = require('../extension-only/materials');
const { collectSyllabus, canvasReader, nextPage } = require('../extension-only/lib/canvas');
const { connect, courseSources } = require('../extension-only/lib/connections');
const { BASE, fakeCanvas } = require('./support/fake-canvas');
const { background } = require('./support/background');
const { fakeOpenAI } = require('./support/fake-openai');

// ----- a list that goes on at another site -----

const ELSEWHERE = 'https://canvas.example.net';
const week = { id: 1, name: 'Week 1', items: [{ type: 'Page', title: 'Syllabus', page_url: 'syllabus' }] };
const leadsAway = () => fakeCanvas([
  [/\/modules\?/, (url) => ({ body: [week], headers: { Link: `<${url.href}>; rel="current", <${ELSEWHERE}${url.pathname}?page=2>; rel="next"` } })],
  [/\/pages\/syllabus$/, () => ({ body: { url: 'syllabus', title: 'Syllabus', body: '<p>Closed book.</p>', updated_at: '2026-11-01T00:00:00Z' } })],
  [/\/courses\/10\?/, () => ({ body: { id: 10, syllabus_body: '<p>Welcome.</p>' } })],
  [/\/announcements\?/, () => ({ body: [] })],
]);

test('the modules list goes on at another site: that site is not asked, and what Canvas itself sent is kept', async () => {
  const canvas = leadsAway();
  try {
    const syllabus = await collectSyllabus(BASE, { courseId: 10 });
    assert.deepEqual(syllabus.pages.map((p) => p.text), ['Closed book.']);
    // Read as far as it can ever be: not a class to look at again every few minutes.
    assert.equal(syllabus.unread, false);
    for (const options of [{}, { reader: canvasReader(BASE) }]) {
      const materials = await collectMaterials(BASE, { courseId: 10 }, options);
      assert.deepEqual([materials.modules.map((m) => m.name), materials.failed], [['Week 1'], ['modules']]);
    }
    assert.equal(await canvasReader(BASE).get(`${ELSEWHERE}/api/v1/courses/10/modules`), null);
    assert.deepEqual(canvas.calls.filter((url) => !url.startsWith(`${BASE}/`)), []);
  } finally {
    canvas.restore();
  }
});

test('where a list goes on: the one link called "next", or nowhere', () => {
  assert.equal(nextPage(`<${BASE}/a?page=1>; rel="current",<${BASE}/a?page=2&per_page=50>; rel="next",<${BASE}/a?page=1>; rel="first"`), `${BASE}/a?page=2&per_page=50`);
  for (const last of [`<${BASE}/a?page=2>; rel="current",<${BASE}/a?page=1>; rel="prev"`, 'rel="next"', '', null, undefined]) assert.equal(nextPage(last), null, String(last));
});

// ----- a file from somewhere else, and one that is too large -----

const MB = 1024 * 1024;
// The one file of a class and of an assignment, as Canvas describes it, and what its address answers.
const withFile = (about, download) => fakeCanvas([
  [/\/assignments\/100\?/, () => ({ body: { id: 100, name: 'Lab', description: `<a href="${BASE}/courses/10/files/7">Template</a>` } })],
  [/\/courses\/10\?/, () => ({ body: { id: 10, syllabus_body: `<a href="${BASE}/courses/10/files/7">Syllabus</a>` } })],
  [/\/files\/7$/, () => ({ body: { id: 7, display_name: 'template.txt', size: 9, updated_at: '2026-11-01T00:00:00Z', url: 'https://files.inscloudgate.net/7', ...about } })],
  [/^https?:\/\/(?!school\.)/, download],
  [/public_url/, () => ({ status: 404 })],
]);

test('a file that is not at Canvas or its file servers is not fetched', async () => {
  for (const url of ['https://files.example.net/7', 'https://inscloudgate.net.example.net/7', 'https://notinscloudgate.net/7', 'http://files.inscloudgate.net/7']) {
    const canvas = withFile({ url }, () => new Response('Template.'));
    try {
      assert.equal((await fetchCourseFile(BASE, 10, '7')).error, 'The file is stored outside Canvas.', url);
      const [resource] = (await collectAssignment(BASE, 10, 100)).resources;
      assert.match(resource.error, /^This file is stored outside Canvas/, url);
      assert.deepEqual(canvas.calls.filter((called) => !called.startsWith(`${BASE}/`)), [], url);
    } finally {
      canvas.restore();
    }
  }
});

test('too large, by what Canvas says or by what arrives: a syllabus is not fetched, and an assignment file is given up on', async () => {
  let canvas = withFile({ size: 15 * MB + 1 }, () => new Response('Syllabus.'));
  try {
    assert.equal((await collectSyllabus(BASE, { courseId: 10 })).files[0].error, 'The file is larger than 15 MB.');
    assert.equal(canvas.calls.includes('https://files.inscloudgate.net/7'), false);
  } finally {
    canvas.restore();
  }
  canvas = withFile({}, () => new Response(new Uint8Array(15 * MB + 1)));
  try {
    const [resource] = (await collectAssignment(BASE, 10, 100)).resources;
    assert.deepEqual([resource.status, resource.error, resource.data], ['missing', 'Too large to attach. Download it yourself.', undefined]);
  } finally {
    canvas.restore();
  }
});

// ----- a read under way when everything is erased -----

test('an erase ends a read under way at once, not only when what was kept is gone', async () => {
  const ai = fakeOpenAI();
  const ext = await background({ answer: (url, init) => (url.startsWith(BASE) ? [] : ai.fetch(url, init)) });
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: BASE } });
  await ext.send({ type: 'ai-provider', provider: 'chatgpt' });
  await ext.send({ type: 'chatgpt-begin' });
  await ext.signedIn(ai);
  const classes = ext.net.gate('/api/v1/courses');
  const read = ext.send({ type: 'sync' });
  await classes.reached();
  // OpenAI takes its time to sign the student out, and only after that is anything removed.
  const signOut = ext.net.gate('/oauth/revoke');
  const erased = ext.send({ type: 'erase' });
  await signOut.reached();
  assert.equal(classes.stopped, 1);
  signOut.open();
  assert.deepEqual([(await erased).ok, (await read).ok, ext.keys()], [true, false, []]);
});

// ----- names with characters that mean something in a search pattern -----

test('an assignment may be called anything: signs in its name are signs, and never a pattern', () => {
  const found = (name, sentence) => {
    const items = [{ id: 1, courseId: 7, name, kind: 'graded', status: 'todo', due: null }, { id: 2, courseId: 7, name: 'Weekly (.*) [journal', kind: 'graded', status: 'todo', due: null }];
    const sources = courseSources({ syllabus: { text: sentence, url: `${BASE}/syllabus` }, announcements: [] });
    const out = connect(items[0], items, sources, { now: Date.parse('2026-12-01T10:00:00Z') });
    return Boolean(out && out.passages.length);
  };
  for (const name of ['Harmon Museum (selfie', 'Harmon Museum) selfie', 'Harmon [Museum selfie', 'Harmon Museum selfie ***', '+Harmon Museum selfie?', 'Harmon \\ Museum {} selfie', '^Harmon Museum | selfie$']) {
    assert.equal(found(name, 'For the Harmon Museum selfie, bring your student card.'), true, name);
  }
  // As a pattern this one would be found in any sentence.
  assert.equal(found('Essay|Museum .*', 'Bring your student card to the library on Friday.'), false);
});
