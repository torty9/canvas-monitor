// The text of a PowerPoint file (extension-only/lib/pptx-text.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { zip } = require('../extension-only/lib/zip');
const { pptxText } = require('../extension-only/lib/pptx-text');

const deck = zip(new Map([
  ['ppt/slides/slide2.xml', '<p:sld><a:p><a:r><a:t>Bebop &amp; after</a:t></a:r></a:p></p:sld>'],
  ['ppt/slides/slide1.xml', '<a:p><a:r><a:t>Swing </a:t></a:r><a:r><a:t xml:space="preserve">era</a:t></a:r></a:p><a:p><a:t>1935 to 1945</a:t></a:p>'],
  ['ppt/slides/_rels/slide1.xml.rels', '<Relationship Target="../notesSlides/notesSlide9.xml"/>'],
  ['ppt/notesSlides/notesSlide9.xml', '<a:p><a:t>Play Sing Sing Sing</a:t></a:p><a:p><a:t>1</a:t></a:p>'],
]));

test('a PowerPoint file is read slide by slide, with its speaker notes', async () => {
  assert.equal(await pptxText(deck), '--- Slide 1 ---\nSwing era\n1935 to 1945\nNotes:\nPlay Sing Sing Sing\n\n--- Slide 2 ---\nBebop & after\n');
  await assert.rejects(async () => pptxText(new TextEncoder().encode('not a zip at all, just some text')), /not a ZIP/);
});
