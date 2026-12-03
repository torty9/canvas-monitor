// Which assignment a sentence names, where one name is the start of another ("Essay 1", "Essay 1
// Draft"), where a roman numeral is also a word ("Exam I", "the exam I will"), and where the
// teacher writes the short form ("HW 3" for "Homework 3").
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { courseSources, connect } = require('../extension-only/lib/connections');

const CANVAS = 'https://canvas.example.edu';
const local = (y, m, d, h = 23, min = 59) => new Date(y, m - 1, d, h, min).toISOString();
const NOW = Date.parse(local(2026, 11, 30, 12, 0));
const it = (id, name) => ({ id, courseId: 7, name, kind: 'graded', status: 'todo', due: null });
// The day of the month each assignment is given from one announcement (with its title), or '-'.
function found(names, text, title = 'News') {
  const items = names.map((n, k) => it(k + 1, n));
  const sources = courseSources({ base: CANVAS, announcements: [{ id: 1, title, postedAt: local(2026, 11, 30, 9, 0), url: `${CANVAS}/a/1`, text }] });
  return Object.fromEntries(items.map((i) => {
    const f = connect(i, items, sources, { now: NOW, language: 'en-US' });
    return [i.name, f.due ? new Date(f.due.at).getDate() : '-'];
  }));
}

test('a name that begins another assignment’s name is not found inside that name', () => {
  const essays = ['Essay 1', 'Essay 1 Draft', 'Essay 2'];
  assert.deepEqual(found(essays, 'Essay 1 Draft is due Friday, December 4.'), { 'Essay 1': '-', 'Essay 1 Draft': 4, 'Essay 2': '-' });
  assert.deepEqual(found(essays, 'The Essay 1 draft is due by December 2.'), { 'Essay 1': '-', 'Essay 1 Draft': 2, 'Essay 2': '-' });
  assert.deepEqual(found(essays, 'Submit it on Canvas. Due Friday, December 4.', 'Essay 1 Draft'), { 'Essay 1': '-', 'Essay 1 Draft': 4, 'Essay 2': '-' });
  // Each sentence to its own.
  assert.deepEqual(found(essays, 'Essay 1 Draft is due December 2. Essay 1 is due December 9.'), { 'Essay 1': 9, 'Essay 1 Draft': 2, 'Essay 2': '-' });
  // The other way round: a sentence that names only the shorter one is about the shorter one.
  const both = found(essays, 'Essay 1 is due Friday, December 4; the draft is due Wednesday, December 2.');
  assert.equal(both['Essay 1'], 4);
  assert.equal(both['Essay 1 Draft'], '-'); // never Friday: that is Essay 1's
  assert.deepEqual(found(essays, 'Essay #1 is due by December 9.'), { 'Essay 1': 9, 'Essay 1 Draft': '-', 'Essay 2': '-' });
  // A longer name that only shares the number's words is not this one's: "Exam 1 Review" is not "Exam #1 (in-class)".
  assert.deepEqual(found(['Exam #1 (in-class)', 'Exam 1 Review', 'Exam #2 (in-class)'], 'The Exam 1 review is due December 3.'),
    { 'Exam #1 (in-class)': '-', 'Exam 1 Review': 3, 'Exam #2 (in-class)': '-' });
});

test('“the exam I will” is the writer speaking, not “Exam I”; a roman numeral counts where the text names the assignment', () => {
  const exams = ['Exam I', 'Exam II'];
  const exam1 = (text) => found(exams, text)['Exam I'];
  assert.equal(exam1('After the exam I will post grades by December 4.'), '-');
  assert.equal(exam1('After the Exam I will post grades by December 4.'), '-');
  assert.equal(exam1('It was an exam I gave last year; study it before December 4.'), '-');
  assert.equal(exam1('The exam I’ll post is due December 4.'), '-');
  assert.equal(found(['Exam I'], 'After the exam I will post grades by December 4.')['Exam I'], '-');
  // What really names it.
  assert.equal(exam1('Exam I is due December 4.'), 4);
  assert.equal(exam1('Exam I: December 4'), 4);
  assert.equal(exam1('Exam I (chapters 1-4) is due December 4.'), 4);
  assert.equal(exam1('Exam I will be held on December 4, due by 5pm.'), 4);
  assert.equal(exam1('Reminder: the Exam I due date is December 4.'), 4);
  assert.equal(exam1('Reminder: the exam I is due December 4.'), 4);
  assert.deepEqual(found(exams, 'Exam II is due December 4.'), { 'Exam I': '-', 'Exam II': 4 });
  // The other one-letter numerals: a word that starts with the letter is not the numeral.
  assert.equal(found(['Project X', 'Project IX'], 'The project x-ray images are due by December 4.')['Project X'], '-');
  assert.equal(found(['Project X', 'Project IX'], 'Project X is due by December 4.')['Project X'], 4);
  assert.equal(found(['Paper V', 'Paper IV'], 'Hand in the paper v-neck pattern by December 4.')['Paper V'], '-');
  assert.equal(found(['Paper V', 'Paper IV'], 'Paper V is due December 4.')['Paper V'], 4);
});

test('“HW 3” names Homework 3, and the other short forms name theirs, where the class has only one they can mean', () => {
  assert.deepEqual(found(['Homework 3', 'Homework 4'], 'HW 3 is due Thursday, December 3.'), { 'Homework 3': 3, 'Homework 4': '-' });
  assert.equal(found(['Homework 3', 'Homework 4'], 'HW3 is due Thursday, December 3.')['Homework 3'], 3);
  assert.equal(found(['Homework 3', 'Homework 4'], 'Hwk #3 is due Thursday, December 3.')['Homework 3'], 3);
  assert.equal(found(['Homework 3'], 'HW 3 is due Thursday, December 3.')['Homework 3'], 3);
  assert.equal(found(['Homework 3'], 'HW 4 is due Thursday, December 3.')['Homework 3'], '-');
  assert.equal(found(['Project 2', 'Project 3'], 'Proj 2 is due Thursday, December 3.')['Project 2'], 3);
  assert.equal(found(['Discussion 2', 'Discussion 3'], 'Disc 2 posts are due Thursday, December 3.')['Discussion 2'], 3);
  assert.equal(found(['Assignment 2', 'Assignment 3'], 'Asgmt 2 is due Thursday, December 3.')['Assignment 2'], 3);
  // A chapter is not a kind of assignment: "Ch 3" is no quiz and no homework.
  assert.deepEqual(found(['Quiz 3', 'Homework 3', 'Quiz 4'], 'Ch 3 problems are due Thursday, December 3.'), { 'Quiz 3': '-', 'Homework 3': '-', 'Quiz 4': '-' });
  // Two it could mean: the one the text gives all of.
  const two = ['Homework 3', 'Written Homework 3', 'Homework 4', 'Written Homework 4'];
  assert.deepEqual(found(two, 'HW 3 is due Thursday, December 3.'), { 'Homework 3': 3, 'Written Homework 3': '-', 'Homework 4': '-', 'Written Homework 4': '-' });
  assert.deepEqual(found(two, 'Written HW 3 is due Thursday, December 3.'), { 'Homework 3': '-', 'Written Homework 3': 3, 'Homework 4': '-', 'Written Homework 4': '-' });
  assert.deepEqual(found(two, 'Written Homework 3 is due Thursday, December 3.'), { 'Homework 3': '-', 'Written Homework 3': 3, 'Homework 4': '-', 'Written Homework 4': '-' });
});

test('connections.js no longer says two versions of Easel carry it', () => {
  const head = fs.readFileSync(path.join(__dirname, '../extension-only/lib/connections.js'), 'utf8').split('(function')[0];
  assert.doesNotMatch(head, /Both versions/);
});
