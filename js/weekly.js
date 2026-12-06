import {t} from '../strings.js';
import {isAssignedEpisode, requiredTotal} from './curriculum.js';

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

function dateWeekIndex(weeks, date) {
  if (!weeks.length || date < weeks[0].start || date > weeks.at(-1).end) return -1;
  const day = dayNumber(date);
  return Number.isFinite(day) ? Math.floor((day - dayNumber(weeks[0].start)) / WEEK_DAYS) : -1;
}

export function weekForDate(weeks, date) {
  return weeks[dateWeekIndex(weeks, date)] || null;
}

function itemActivity(item) {
  const episodes = new Set();
  const required = requiredTotal(item);
  let complete = false;
  let completedDate = '';
  const updates = [];
  for (const event of item.log) {
    let amount;
    if (item.type === 'book' && event.action === 'add' && (event.kind === 'finish' || event.kind === 'page')) {
      amount = event.kind === 'finish' ? item.total : Math.max(0, Math.min(event.value, item.total));
    } else if (item.type === 'series' && event.kind === 'episode' && ['add', 'remove'].includes(event.action) &&
        isAssignedEpisode(item, event.value)) {
      if (event.action === 'add') episodes.add(event.value);
      else episodes.delete(event.value);
      amount = episodes.size;
    } else {
      continue;
    }
    const next = amount === required;
    if (next && !complete) completedDate = event.date;
    else if (!next) completedDate = '';
    complete = next;
    updates.push({date: event.date, amount, finished: complete});
  }
  return {updates, completedDate};
}

export function weeklyActivity(weeks, items) {
  if (!weeks.length) return [];
  const buckets = weeks.map(() => []);
  for (const item of items) {
    if (item.exempt) continue;
    const {updates, completedDate} = itemActivity(item);
    const completionWeek = dateWeekIndex(weeks, completedDate);
    const lastByWeek = new Map();
    for (const update of updates) {
      const index = dateWeekIndex(weeks, update.date);
      if (index >= 0) lastByWeek.set(index, update);
    }
    for (const [index, update] of lastByWeek) {
      buckets[index].push({itemId: item.id, title: item.title, type: item.type, total: requiredTotal(item), ...update,
        completedDate: index === completionWeek ? completedDate : ''});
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
      [t.name, t.week, t.weekStart, t.weekEnd, t.item, t.weeklyProgress, t.lastUpdate, t.completionDate],
      ...roster.sort((a, b) => a.name.localeCompare(b.name, 'ar')).flatMap(student => {
        const activity = weeklyActivity(weeks, student.items);
        return weeks.flatMap((week, index) => {
          const columns = [student.name, week.label, week.start, week.end];
          const entries = activity[index];
          return entries.length
            ? entries.map(entry => [...columns, entry.title,
              (entry.type === 'book' ? t.progressPages : t.progressEpisodes)(entry.amount, entry.total),
              entry.date, entry.completedDate])
            : [[...columns, '', '', '', '']];
        });
      })
    ]
  }));
}
