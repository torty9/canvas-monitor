// The syllabus page: its title, what it says about a file that could not be read, and what it
// does when everything is erased in another tab.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EaselApi } = require('../extension-only/lib/api');
const { memoryStorage } = require('./support/memory');
const { fakePage } = require('./support/settings-page');

const plain = (value) => JSON.parse(JSON.stringify(value));

async function syllabusPage(answer) {
  const page = fakePage();
  const main = page.doc.createElement('main');
  main.setAttribute('id', 'syllabus');
  page.doc.body.append(main);
  page.doc.title = 'Syllabus · Easel';
  page.answer = answer;
  Object.assign(page.context, { URLSearchParams, location: { search: '?id=10' }, easelFetch: async () => ({ ok: page.answer.status === 200, status: page.answer.status, json: async () => page.answer.body }) });
  page.run('syllabus-page.js');
  await page.settle();
  return { page, main, lines: () => main.kids.map((k) => k.textContent) };
}
const BODY = { code: 'BIO 101', name: 'Intro Biology', savedAt: '2026-11-20T15:00:00.000Z', body: '===== Canvas syllabus page =====\nSee BIO101.pdf', problems: [], url: 'https://canvas.myschool.edu/courses/10/assignments/syllabus' };

test('the syllabus page names a file that could not be read, with the reason and the way to it in Canvas', async () => {
  const { page, main } = await syllabusPage({ status: 200, body: { ...BODY, problems: [{ file: 'Unit 1: rules.pdf', why: 'it is a picture with no text' }, { file: 'old.doc', why: '' }] } });
  const unread = main.all().find((n) => n.className === 'syllabus-unread');
  assert.deepEqual(unread.kids.map((k) => [k.className, k.textContent]), [
    ['why', 'Couldn’t read “Unit 1: rules.pdf”. It is a picture with no text.'], ['why', 'Couldn’t read “old.doc”.'], ['', 'Syllabus in Canvas']]);
  const link = unread.all().find((n) => n.tagName === 'A');
  assert.deepEqual([link.href, link.getAttribute('target'), link.getAttribute('rel')], ['https://canvas.myschool.edu/courses/10/assignments/syllabus', '_blank', 'noopener']);
  // Nothing but a file that could not be read is not "no syllabus text".
  page.answer.body.body = '';
  page.chrome.changed({ 'easel.canvas': {} });
  await page.settle();
  assert.doesNotMatch(main.textContent, /Canvas has no syllabus text/);
  // A class that is no longer in the list has no address: the reason stands alone.
  const gone = await syllabusPage({ status: 200, body: { ...BODY, url: null, problems: [{ file: 'a.pdf', why: 'too big' }] } });
  assert.equal(gone.main.all().some((n) => n.tagName === 'A'), false);
  assert.equal((await syllabusPage({ status: 200, body: BODY })).main.all().some((n) => n.className === 'syllabus-unread'), false);
});

test('the syllabus page is named after its class, and goes when everything is erased in another tab', async () => {
  const { page, lines } = await syllabusPage({ status: 200, body: BODY });
  assert.equal(page.doc.title, 'BIO 101 syllabus · Easel');
  assert.equal((await syllabusPage({ status: 200, body: { ...BODY, code: '' } })).page.doc.title, 'Intro Biology syllabus · Easel');
  page.answer = { status: 404, body: { error: 'No syllabus saved for this class yet.' } };
  page.chrome.changed({ 'easel.custom': {} });
  await page.settle();
  assert.equal(lines()[1], 'Intro Biology');
  page.chrome.changed({ 'easel.canvas': {} });
  await page.settle();
  assert.deepEqual([lines(), page.doc.title], [['Syllabus', 'No syllabus saved for this class yet.'], 'Syllabus · Easel']);
});

test('what the syllabus page is told: the files that could not be read, and where the class is in Canvas', async () => {
  const storage = memoryStorage();
  const api = new EaselApi(storage);
  await api.refresh();
  await api.syllabi.save({ id: 10, code: 'BIO 101', name: 'Intro Biology' }, { bodyText: 'See a.pdf', pages: [], files: [{ id: 2, name: 'b: old.pdf', error: 'it is damaged' }] });
  const { body } = await api.request('/syllabus/10');
  assert.deepEqual([plain(body.problems), body.url], [[{ file: 'b: old.pdf', why: 'it is damaged' }], null]);
  // For a class of now, its address.
  api.state.load = async () => { api.state.data = { courses: [{ id: 10, url: 'https://canvas.myschool.edu/courses/10' }] }; };
  assert.equal((await api.request('/syllabus/10')).body.url, 'https://canvas.myschool.edu/courses/10/assignments/syllabus');
});
