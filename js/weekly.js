import {t} from '../strings.js';

const DAY_MS = 86400000;
const WEEK_DAYS = 7;
const arabicNumber = new Intl.NumberFormat('ar-SA', {numberingSystem: 'arab', useGrouping: false});
const isoDay = day => new Date(day * DAY_MS).toISOString().slice(0, 10);

function dayNumber(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const day = Date.parse(date) / DAY_MS;
  return Number.isFinite(day) && isoDay(day) === date ? day : NaN;
}

export function semesterWeeks(semester) {
  const start = dayNumber(semester?.start);
  const end = dayNumber(semester?.end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return [];

  return Array.from({length: Math.floor((end - start) / WEEK_DAYS) + 1}, (_, index) => {
    const first = start + index * WEEK_DAYS;
    return {
      label: t.weekLabel(t.weekOrdinals[index] || arabicNumber.format(index + 1)),
      start: isoDay(first),
      end: isoDay(Math.min(end, first + WEEK_DAYS - 1))
    };
  });
}

function completionDay(item) {
  const episodes = new Set();
  let complete = false;
  let day = '';
  for (const event of item.log) {
    let next;
    if (item.type === 'book' && event.action === 'add' && (event.kind === 'finish' || event.kind === 'page')) {
      next = event.kind === 'finish' || event.value >= item.total;
    } else if (item.type === 'series' && event.kind === 'episode' && event.value >= 1 && event.value <= item.total) {
      if (event.action === 'add') episodes.add(event.value);
      else if (event.action === 'remove') episodes.delete(event.value);
      next = episodes.size === item.total;
    } else {
      continue;
    }
    if (next && !complete) day = event.date;
    else if (!next) day = '';
    complete = next;
  }
  return day;
}

export function weeklyCompletions(weeks, items) {
  if (!weeks.length) return [];
  const start = dayNumber(weeks[0].start);
  const end = dayNumber(weeks.at(-1).end);
  const buckets = weeks.map(() => []);
  for (const item of items) {
    const date = completionDay(item);
    const day = dayNumber(date);
    if (day >= start && day <= end) {
      buckets[Math.floor((day - start) / WEEK_DAYS)].push({title: item.title, type: item.type, date});
    }
  }
  return buckets.map(entries => entries.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'ar')));
}

export function weeklyWorkbookSheets(weeks, groups, students) {
  const byGroup = new Map(groups.map(group => [group, []]));
  for (const student of students) {
    if (!student.group) continue;
    if (!byGroup.has(student.group)) byGroup.set(student.group, []);
    byGroup.get(student.group).push(student);
  }
  if (!byGroup.size) byGroup.set(t.weeklyAchievements, []);
  return Array.from(byGroup, ([name, roster]) => ({
    name,
    rows: [
      [t.name, t.week, t.weekStart, t.weekEnd, t.completedItem, t.completionDate],
      ...roster.sort((a, b) => a.name.localeCompare(b.name, 'ar')).flatMap(student => {
        const completions = weeklyCompletions(weeks, student.items);
        return weeks.flatMap((week, index) => {
          const columns = [student.name, week.label, week.start, week.end];
          const entries = completions[index];
          return entries.length
            ? entries.map(entry => [...columns, entry.title, entry.date])
            : [[...columns, '', '']];
        });
      })
    ]
  }));
}
