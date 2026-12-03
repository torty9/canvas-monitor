// The assignment sheet's reader (extension-only/assignment.js): its clean-up of instructions
// takes time in step with their length, and linked files and pages are taken only from the class.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { collectAssignment, assignmentText, assignmentLinks } = require('../extension-only/assignment');

const base = 'https://canvas.example.edu';

test('instructions made of tags that never close are read in time that grows with their length', () => {
  for (const html of ['<style>'.repeat(30000), '<a '.repeat(70000) + '>', '<img '.repeat(40000) + '>', '<br '.repeat(50000) + '>',
    '<'.repeat(200000) + 'x>', '<a href="x">'.repeat(20000) + '>', '<script>'.repeat(30000) + '</style>']) {
    const t = Date.now();
    assignmentText(html, base);
    assignmentLinks(html, base);
    assert.ok(Date.now() - t < 1500, `${html.slice(0, 12)}…: ${Date.now() - t} ms`);
  }
  // Far more than any instructions need is cut before it is looked at.
  assert.ok(assignmentText('<p>' + 'word '.repeat(400000) + '</p>', base).length <= 1000000);
});

test('script and style blocks are still left out, whatever their case, and an unclosed one stays as before', () => {
  assert.equal(assignmentText('<p>Read this</p><STYLE type="text/css">p { color: red }</Style><script>alert(1)</script><p>and this.</p>', base), 'Read this\nand this.');
  assert.equal(assignmentText('<p>a</p><style>x</p><script>gone</script><p>b</p>', base), 'a\nx\nb');
  assert.match(assignmentText('<p>See <a href="/courses/1/files/3">the template</a>.</p>', base), /See the template \(https:\/\/canvas\.example\.edu\/courses\/1\/files\/3\)\./);
});

test('a linked file is asked for through the class, and a linked page only from the same class', async (t) => {
  const calls = [];
  const assignment = { id: 2, name: 'Essay', rubric: [], submission: { attachments: [{ id: 55, display_name: 'draft.docx' }] },
    description: `<a href="/files/9">Prompt</a><a href="/courses/99/pages/answers">Other class</a><a href="/courses/1/pages/rules">Rules</a>` };
  t.mock.method(global, 'fetch', async (url) => {
    calls.push(url);
    let body;
    if (url.includes('/assignments/2')) body = assignment;
    else if (url.endsWith('/api/v1/courses/1/files/9')) body = { display_name: 'prompt.txt', size: 3, url: `${base}/download/9` };
    else if (url.endsWith('/api/v1/files/55')) body = { display_name: 'draft.docx', size: 3, url: `${base}/download/55` };
    else if (url.endsWith('/api/v1/courses/1/pages/rules')) body = { title: 'Rules', body: '<p>No AI.</p>' };
    else if (url.includes('/download/')) return new Response('abc');
    else return new Response('{}', { status: 404 });
    return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
  });
  const packet = await collectAssignment(base, 1, 2);
  assert.ok(calls.includes(`${base}/api/v1/courses/1/files/9`));
  assert.ok(!calls.includes(`${base}/api/v1/files/9`));
  assert.ok(!calls.some((url) => url.includes('/courses/99/')), calls.join('\n'));
  // The student's own earlier submission is Canvas's own answer for this assignment, and still comes.
  assert.ok(calls.includes(`${base}/api/v1/files/55`));
  assert.deepEqual(packet.resources.map((r) => [r.name, r.status]),
    [['prompt.txt', 'included'], ['Other class', 'missing'], ['Rules', 'context'], ['draft.docx', 'included']]);
  assert.match(packet.resources[1].error, /another class/);
});
