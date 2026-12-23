// Character codes by name (&ndash;, &eacute;) in the pages and files Easel reads.
const test = require('node:test');
const assert = require('node:assert/strict');
const { htmlToText } = require('../extension-only/lib/canvas.js');
const { assignmentText } = require('../extension-only/assignment.js');
const { SyllabusLog } = require('../extension-only/lib/syllabus-store.js');
const { memoryStorage } = require('./support/memory');

const BASE = 'https://school.instructure.com';

test('character codes by name are read, in both letter cases', () => {
  const html = '<p>Exam 1 &ndash; Oct 4 &mdash; caf&eacute; &Eacute;cole &hellip; &ldquo;x&rdquo; 3&frac12; 20&deg; &uuml;ber &szlig; &bull; a&middot;b &amp;ndash; &nosuch;</p>';
  assert.equal(htmlToText(html), 'Exam 1 – Oct 4 — café École … “x” 3½ 20° über ß • a·b &ndash; &nosuch;');
  assert.equal(assignmentText(html, BASE), 'Exam 1 – Oct 4 — café École … “x” 3½ 20° über ß • a·b &ndash; &nosuch;');
  assert.equal(htmlToText('&Agrave;&Oslash;&THORN;&szlig;&agrave;&divide;&oslash;&thorn;&yuml;&NBSP;&AMP;'), 'ÀØÞßà÷øþÿ &');
  // Instructions keep the curly quotes they have always had.
  assert.equal(assignmentText('it&rsquo;s &lsquo;so&rsquo;', BASE), 'it’s ‘so’');
});

test('a syllabus kept with the codes in it is not called changed once they are read', async () => {
  const course = { id: 1, code: 'BIO 101', name: 'Biology' };
  const log = new SyllabusLog(memoryStorage().cache);
  await log.save(course, { bodyText: 'Exam 1 &ndash; Oct 4', pages: [], files: [] });
  assert.equal(await log.save(course, { bodyText: 'Exam 1 – Oct 4', pages: [], files: [] }), 'same');
  assert.match(log.text(1), /Exam 1 – Oct 4/);
  assert.equal(await log.save(course, { bodyText: 'Exam 1 – Oct 11', pages: [], files: [] }), 'changed');
});
