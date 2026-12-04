import assert from 'node:assert/strict';
import {test} from 'node:test';
import {semesterWeeks, weeklyCompletions, weeklyWorkbookSheets} from '../js/weekly.js';

const term = {start: '2024-02-26', end: '2024-03-12'};
const weeks = semesterWeeks(term);
const event = (date, kind, value, action = 'add') => ({date, kind, value, action});

test('weeks use the selected first day and include a shortened last week', () => {
  assert.deepEqual(weeks, [
    {label: 'الأسبوع الأول', start: '2024-02-26', end: '2024-03-03'},
    {label: 'الأسبوع الثاني', start: '2024-03-04', end: '2024-03-10'},
    {label: 'الأسبوع الثالث', start: '2024-03-11', end: '2024-03-12'}
  ]);
  assert.equal(semesterWeeks({start: '2024-02-29', end: '2024-02-29'}).length, 1);
  assert.deepEqual(semesterWeeks({start: '2024-02-30', end: '2024-03-01'}), []);
  assert.deepEqual(semesterWeeks({start: '2024-03-01', end: '2024-02-29'}), []);
});

test('counts completed books and series once at the last completion that still stands', () => {
  const items = [
    {title: 'كتاب', type: 'book', total: 40, log: [
      event('2024-02-27', 'page', 10), event('2024-03-03', 'page', 40), event('2024-03-05', 'finish', 40)
    ]},
    {title: 'تصحيح كتاب', type: 'book', total: 40, log: [
      event('2024-03-03', 'finish', 40), event('2024-03-07', 'page', 20)
    ]},
    {title: 'سلسلة', type: 'series', total: 2, log: [
      event('2024-03-01', 'episode', 2), event('2024-03-01', 'episode', 2),
      event('2024-03-03', 'episode', 1), event('2024-03-04', 'episode', 1, 'remove'),
      event('2024-03-06', 'episode', 1)
    ]},
    {title: 'آخر يوم', type: 'book', total: 40, log: [event('2024-03-12', 'finish', 40)]},
    {title: 'بعد النهاية', type: 'book', total: 40, log: [event('2024-03-13', 'finish', 40)]},
    {title: 'قبل البداية', type: 'book', total: 40, log: [event('2024-02-25', 'finish', 40)]}
  ];
  assert.deepEqual(weeklyCompletions(weeks, items), [
    [{title: 'كتاب', type: 'book', date: '2024-03-03'}],
    [{title: 'سلسلة', type: 'series', date: '2024-03-06'}],
    [{title: 'آخر يوم', type: 'book', date: '2024-03-12'}]
  ]);
});

test('workbook rows cover every rostered student-week and each group', () => {
  const students = [
    {name: 'طالب تجريبي', group: 'أشبال', items: [
      {title: 'تجربة ١', type: 'book', total: 10, log: [event('2024-03-04', 'finish', 10)]},
      {title: 'تجربة ٢', type: 'series', total: 1, log: [event('2024-03-05', 'episode', 1)]}
    ]},
    {name: 'طالب سابق', group: 'مجموعة سابقة', items: []},
    {name: 'طالب بلا مجموعة', group: '', items: []}
  ];
  const sheets = weeklyWorkbookSheets(weeks, ['أشبال', 'فتيان'], students);
  assert.deepEqual(sheets.map(sheet => sheet.name), ['أشبال', 'فتيان', 'مجموعة سابقة']);
  assert.deepEqual(sheets[0].rows.slice(1).map(row => [row[1], row[4], row[5]]), [
    ['الأسبوع الأول', '', ''], ['الأسبوع الثاني', 'تجربة ١', '2024-03-04'],
    ['الأسبوع الثاني', 'تجربة ٢', '2024-03-05'], ['الأسبوع الثالث', '', '']
  ]);
  assert.equal(sheets[1].rows.length, 1);
  assert.equal(sheets[2].rows.length, 4);
});
