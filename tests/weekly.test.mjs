import assert from 'node:assert/strict';
import {test} from 'node:test';
import {semesterWeeks, weekForDate, weeklyActivity, weeklyWorkbookSheets} from '../js/weekly.js';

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
  assert.equal(weekForDate(weeks, '2024-03-03'), weeks[0]);
  assert.equal(weekForDate(weeks, '2024-03-04'), weeks[1]);
  assert.equal(weekForDate(weeks, '2024-03-12'), weeks[2]);
  assert.equal(weekForDate(weeks, '2024-03-13'), null);
  assert.equal(weekForDate(weeks, '2024-02-30'), null);
  assert.deepEqual(semesterWeeks({start: '2024-02-30', end: '2024-03-01'}), []);
  assert.deepEqual(semesterWeeks({start: '2024-03-01', end: '2024-02-29'}), []);
});

test('shows weekly progress and identifies the last completion that still stands', () => {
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
  const activity = weeklyActivity(weeks, items);
  assert.deepEqual(activity[0].map(({title, completedDate}) => [title, completedDate]),
    [['تصحيح كتاب', ''], ['سلسلة', ''], ['كتاب', '2024-03-03']]);
  assert.deepEqual(activity[1].map(({title, amount, date, completedDate}) => [title, amount, date, completedDate]), [
    ['كتاب', 40, '2024-03-05', ''], ['سلسلة', 2, '2024-03-06', '2024-03-06'],
    ['تصحيح كتاب', 20, '2024-03-07', '']
  ]);
  assert.deepEqual(activity[2].map(({title, completedDate}) => [title, completedDate]), [['آخر يوم', '2024-03-12']]);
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
  assert.deepEqual(sheets[0].rows.slice(1).map(row => [row[1], row[4], row[5], row[7]]), [
    ['الأسبوع الأول', '', '', ''], ['الأسبوع الثاني', 'تجربة ١', '10 من 10 صفحة', '2024-03-04'],
    ['الأسبوع الثاني', 'تجربة ٢', '1 من 1 حلقة', '2024-03-05'], ['الأسبوع الثالث', '', '', '']
  ]);
  assert.equal(sheets[1].rows.length, 1);
  assert.equal(sheets[2].rows.length, 4);
});

test('weekly reports use the assigned episode count and omit courses exempted for the student', () => {
  const items = [
    {id: 'series', title: 'سلسلة', type: 'series', total: 3, excludedEpisodes: [2], log: [
      event('2024-02-27', 'episode', 1), event('2024-03-04', 'episode', 3), event('2024-03-12', 'episode', 2)
    ]},
    {id: 'book', title: 'كتاب', type: 'book', total: 50, exempt: true, log: [
      event('2024-02-28', 'finish', 50)
    ]}
  ];
  assert.deepEqual(weeklyActivity(weeks, items).map(entries => entries.map(({itemId, amount, total, completedDate}) =>
    [itemId, amount, total, completedDate])), [[['series', 1, 2, '']], [['series', 2, 2, '2024-03-04']], []]);
});
