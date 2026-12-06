import {t} from '../strings.js';
import {
  api, app, badge, brand, button, check, confirm, date, deviceId, digits, el, footer, get, input,
  label, loading, message, notice, number, option, routeFocus, showDialog, store, top
} from './ui.js';
import {semesterWeeks, weekForDate, weeklyActivity, weeklyWorkbookSheets} from './weekly.js';
import {assignedEpisodes, parseEpisodeExclusions, requiredTotal} from './curriculum.js';
import {createWeeklyXlsx} from './xlsx.js';

const views = ['overview', 'students', 'curriculum', 'semesters', 'settings'];
let token = get('admin-token');
let data;
let view = 'overview';
let studentId = '';
let semesterId = '';
let groupFilter = '';
let query = '';
let sort = 'alphabetical';
let generation = 0;
let flash = '';
let loginNotice = '';
let busy = false;
const studentDisclosures = new Map();

const request = (action, fields = {}) => api(action, {adminToken: token, semesterId, ...fields});
const current = () => data.semesters.find(term => term.id === semesterId);
const families = () => [...new Set(data.students.map(student => student.familyId).filter(Boolean))].sort();
const byName = (a, b) => a.name.localeCompare(b.name, 'ar');

function failure(error, target) {
  if (error.code === 'unauthorized') logout(message(error));
  else target.textContent = message(error);
}

function logout(note = '') {
  token = null;
  data = null;
  semesterId = '';
  generation++;
  loginNotice = note;
  studentDisclosures.clear();
  store('admin-token', null);
  login();
}

function login() {
  top.className = 'topbar';
  top.replaceChildren(el('div', {class: 'shell top-inner'}, brand('admin.html', t.admin),
    el('a', {class: 'top-link', href: './'}, t.parentLink)));
  footer.replaceChildren();
  const password = input({name: 'password', type: 'password', autocomplete: 'current-password', required: true, maxlength: 200});
  const submit = button(t.login, null, 'button primary full');
  const errorBox = notice(loginNotice, 'error');
  const form = el('form', {class: 'stack', onsubmit: async event => {
    event.preventDefault();
    submit.disabled = true;
    submit.textContent = t.loading;
    errorBox.textContent = '';
    try {
      const result = await api('adminLogin', {password: password.value, deviceId: deviceId()});
      token = result.token;
      if (!store('admin-token', token)) flash = t.storageFailed;
      loginNotice = '';
      render();
    } catch (error) { errorBox.textContent = message(error); }
    finally {
      submit.disabled = false;
      submit.textContent = t.login;
    }
  }}, label(t.password, password), errorBox, submit);
  app.replaceChildren(el('section', {class: 'narrow panel login-panel'},
    el('img', {src: 'assets/logo.svg', alt: t.brand, width: 98}),
    el('div', {class: 'stack-sm'}, el('h1', null, t.login), el('p', {class: 'muted'}, t.loginHelp)), form));
}

function switchView(next, id = '') {
  view = next;
  studentId = id;
  flash = '';
  render(true);
}

function termSelect(value, onchange, allowEmpty = false) {
  return el('select', {'aria-label': t.term, onchange},
    allowEmpty || !data.semesters.length ? option('', allowEmpty ? t.withoutCopy : t.selectTerm, !value) : null,
    data.semesters.map(term => option(term.id, term.name + (term.current ? ' · ' + t.currentTerm : ''), term.id === value)));
}

function groupSelect(value, name) {
  const groups = [...new Set([...data.groups, value].filter(Boolean))];
  return el('select', {name, 'aria-label': t.group}, option('', t.noGroupShort, !value),
    groups.map(group => option(group, group, group === value)));
}

function shell() {
  top.className = 'topbar';
  const selector = termSelect(semesterId, event => {
    semesterId = event.target.value;
    groupFilter = '';
    flash = '';
    render();
  });
  top.replaceChildren(el('div', {class: 'shell'},
    el('div', {class: 'top-inner'}, brand('admin.html', t.admin),
      el('div', {class: 'row'}, selector, button(t.signOut, () => logout(), 'button ghost'))),
    el('nav', {class: 'admin-nav', 'aria-label': t.admin}, views.map(key =>
      button(t[key], () => switchView(key), 'button ghost',
        {'aria-current': (view === key || view === 'student' && key === 'overview') ? 'page' : null})))));
  footer.replaceChildren(el('a', {class: 'top-link', href: './'}, t.parentLink));
}

async function render(focus = false) {
  if (!token) { login(); return; }
  const ticket = ++generation;
  if (!data) {
    top.className = 'topbar';
    top.replaceChildren(el('div', {class: 'shell top-inner'}, brand('admin.html', t.admin),
      button(t.signOut, () => logout(), 'button ghost')));
  }
  app.replaceChildren(loading());
  try {
    let result = await request('adminData');
    if (ticket !== generation) return;
    if (!semesterId && result.currentId) semesterId = result.currentId;
    else if (!semesterId && result.semesters.length) {
      semesterId = result.semesters[0].id;
      result = await request('adminData');
      if (ticket !== generation) return;
    }
    data = result;
    shell();
    let content;
    if (view === 'overview') content = overview(await request('adminOverview'));
    else if (view === 'student') content = studentPage(await request('adminStudent', {studentId}));
    else content = ({students, curriculum, semesters, settings})[view]();
    if (ticket !== generation) return;
    app.replaceChildren(el('div', {class: 'stack'}, flash ? notice(flash) : null, content));
    if (focus && app.querySelector('h1')) routeFocus(app.querySelector('h1'));
  } catch (error) {
    if (ticket !== generation) return;
    if (error.code === 'unauthorized') logout(message(error));
    else app.replaceChildren(el('div', {class: 'stack'}, notice(message(error), 'error'),
      button(t.retry, () => render(), 'button primary')));
  }
}

function heading(title, ...actions) {
  return el('div', {class: 'section-heading'}, el('h1', null, title), el('div', {class: 'actions'}, actions));
}

function table(columns, rows) {
  if (!rows.length) return notice(t.empty);
  return el('div', {class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': columns.join('، ')}, el('table', null,
    el('thead', null, el('tr', null, columns.map(col => el('th', {scope: 'col'}, col)))),
    el('tbody', null, rows)));
}

function openForm(title, formContents, callback, submitLabel = t.save) {
  const errorBox = notice('', 'error');
  const submit = button(submitLabel, null, 'button primary');
  const form = el('form', {class: 'stack', onsubmit: async event => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    submit.disabled = true;
    errorBox.textContent = '';
    try {
      await callback(new FormData(form));
      if (modal.open) modal.close();
    } catch (error) { failure(error, errorBox); }
    finally {
      busy = false;
      submit.disabled = false;
    }
  }}, formContents, errorBox, el('div', {class: 'actions'}, submit,
    button(t.cancel, () => modal.close(), 'button ghost')));
  const modal = showDialog(title, form);
  return modal;
}

async function update(action, payload, after) {
  const result = await request(action, payload);
  if (after) after(result);
  else {
    flash = t.saved;
    render();
  }
  return result;
}

async function quick(action, payload, question) {
  if (busy || (question && !await confirm(question)) || busy) return;
  busy = true;
  try { await update(action, payload); }
  catch (error) {
    const target = notice('', 'error');
    app.prepend(target);
    if (action === 'deleteItem' && error.code === 'invalid') target.textContent = t.deleteItemUpdate;
    else failure(error, target);
  } finally { busy = false; }
}

function overview(entries) {
  const region = el('div', {class: 'stack'});
  const groups = [...new Set([...data.groups, ...entries.map(entry => entry.group)])].filter(Boolean);
  function paint() {
    const filtered = entries.filter(entry => !groupFilter || groupFilter === entry.group).sort((a, b) =>
      sort === 'oldest' ? (b.days ?? Infinity) - (a.days ?? Infinity) || byName(a, b) : byName(a, b));
    const tabs = el('div', {class: 'tabs'}, ['', ...groups].map(group =>
      button(group || t.all, () => { groupFilter = group; paint(); }, 'button', {'aria-pressed': String(groupFilter === group)})));
    const selector = el('select', {onchange: event => { sort = event.target.value; paint(); }},
      option('alphabetical', t.alphabetical, sort === 'alphabetical'), option('oldest', t.oldest, sort === 'oldest'));
    const rows = filtered.map(student => {
      const status = student.days == null || student.days > 30 ? 'red' : student.days > 14 ? 'yellow' : 'green';
      const accessible = {red: t.activityRed, yellow: t.activityYellow, green: t.activityGreen}[status];
      const open = () => switchView('student', student.id);
      return el('tr', {onclick: event => { if (!event.target.closest('button')) open(); }},
        el('th', {scope: 'row'}, button(student.name, open, 'button ghost student-link')),
        el('td', null, badge(student.group, data.groups)),
        el('td', null, t.finishedCount(number(student.finished), number(student.total))),
        el('td', null, el('span', {class: 'dot ' + status, title: accessible, role: 'img', 'aria-label': accessible}),
          student.lastDate ? date(student.lastDate) : t.never));
    });
    region.replaceChildren(el('div', {class: 'toolbar'}, tabs, label(t.sortBy, selector)),
      table([t.name, t.group, t.progress, t.lastActivity], rows));
  }
  paint();
  return el('section', {class: 'stack'}, heading(t.overview, weeklyReport(current(), data.groups)), region);
}

function editStudent(student) {
  const familyList = el('datalist', {id: 'families'}, families().map(id => option(id, id)));
  openForm(student ? t.edit : t.addStudent, [
    label(t.fullName, input({name: 'name', value: student?.name, maxlength: 160, required: true, dir: 'auto'})),
    label(t.family, input({name: 'familyId', value: student?.familyId, maxlength: 80, list: 'families', dir: 'ltr',
      pattern: '[a-zA-Z0-9_\\-]+'})), familyList, el('p', {class: 'muted small'}, t.familyHelp),
    current() ? label(t.group, groupSelect(student?.group, 'group')) : null,
    check(t.active, {name: 'active', checked: student?.active ?? true}),
    label(t.notes, el('textarea', {name: 'notes', maxlength: 1500}, student?.notes || ''))
  ], async fields => update('saveStudent', {id: student?.id, name: fields.get('name'), familyId: fields.get('familyId'),
    group: fields.get('group'), active: fields.has('active'), notes: fields.get('notes')}));
}

function bulkStudents() {
  openForm(t.bulk, [el('p', null, t.bulkHelp),
    label(t.bulkRows, el('textarea', {name: 'rows', required: true, maxlength: 50000, rows: 8, dir: 'auto'}))],
  async fields => {
    const students = fields.get('rows').trim().split(/\r?\n/).filter(line => line.trim()).map(line => {
      const [name, group, familyId, ...rest] = line.split(line.includes('\t') ? '\t' : /[,،]/).map(value => value.trim());
      if (rest.length) throw Object.assign(new Error('invalid'), {code: 'invalid'});
      return {name, group, familyId};
    });
    await update('bulkStudents', {students});
  }, t.bulk);
}

function siblings() {
  const chosen = new Map();
  const select = el('select', {name: 'familyId'});
  const familyField = label(t.siblingFamily, select);
  familyField.hidden = true;
  openForm(t.groupSiblings, [el('p', null, t.chooseSiblings),
    el('div', {class: 'stack-sm choice-list'}, [...data.students].sort(byName).map(student =>
      check(student.name, {name: 'ids', value: student.id, onchange: event => {
        if (event.target.checked) chosen.set(student.id, student.familyId);
        else chosen.delete(student.id);
        const families = [...new Set(chosen.values())].filter(Boolean);
        const preferred = families.includes(select.value) ? select.value : families[0];
        select.replaceChildren(...families.map(familyId => option(familyId,
          data.students.filter(entry => entry.familyId === familyId).map(entry => entry.name).join('، '),
          familyId === preferred)));
        familyField.hidden = chosen.size < 2 || families.length < 2;
      }}))),
    familyField
  ], async fields => {
    const ids = fields.getAll('ids');
    if (ids.length < 2) throw Object.assign(new Error('choose_siblings'), {code: 'choose_siblings'});
    await update('groupSiblings', {ids, familyId: fields.get('familyId')});
  }, t.groupSiblings);
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = el('a', {href: url, download: filename});
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportStudents() {
  try {
    const {csv} = await request('exportCsv');
    download(new Blob(['\ufeff', csv], {type: 'text/csv;charset=utf-8'}), 'students.csv');
  } catch (error) {
    const target = notice('', 'error');
    app.prepend(target);
    failure(error, target);
  }
}

function weeklyExport(semester, groups) {
  const weeks = semesterWeeks(semester);
  if (!weeks.length) return null;
  const errorBox = notice('', 'error');
  const action = button(t.exportWeekly, async () => {
    const adminToken = token;
    const fields = {adminToken, semesterId: semester.id};
    action.disabled = true;
    action.textContent = t.preparingWeekly;
    errorBox.textContent = '';
    try {
      const students = await api('adminOverview', {...fields, includeProgress: true});
      const missing = students.filter(student => !Array.isArray(student.items));
      // Older script deployments return only totals in the overview.
      for (let index = 0; index < missing.length && token === adminToken; index += 5) {
        await Promise.all(missing.slice(index, index + 5).map(async student => {
          const entry = await api('adminStudent', {...fields, studentId: student.id});
          student.items = entry.items;
        }));
      }
      if (token !== adminToken) return;
      const sheets = weeklyWorkbookSheets(weeks, groups, students);
      const filename = (t.weeklyAchievements + ' - ' + semester.name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '-');
      download(createWeeklyXlsx(sheets), filename + '.xlsx');
    } catch (error) {
      if (token === adminToken) failure(error, errorBox);
    } finally {
      action.disabled = false;
      action.textContent = t.exportWeekly;
    }
  }, 'button tonal', {'aria-live': 'polite'});
  return el('div', {class: 'stack-sm weekly-export'}, action, errorBox);
}

function weeklyReport(semester, groups, group = '') {
  if (!semesterWeeks(semester).length) return null;
  const errorBox = notice('', 'error');
  const fallback = el('div', {hidden: true});
  const action = button(t.openWeeklySheet, async () => {
    const adminToken = token;
    action.disabled = true;
    action.textContent = t.preparingWeekly;
    errorBox.textContent = '';
    fallback.hidden = true;
    try {
      const result = await request('adminOpenWeeklyActivitySheet', {semesterId: semester.id, group});
      if (token !== adminToken) return;
      const destination = new URL(result.url);
      if (destination.origin !== 'https://docs.google.com' ||
          !/^\/spreadsheets\/d\/[\w-]+\/edit\/?$/.test(destination.pathname)) throw new Error('Invalid report URL');
      location.assign(destination.href);
    } catch (error) {
      if (token !== adminToken) return;
      if (error.code === 'invalid') {
        errorBox.textContent = t.weeklySheetUpdate;
        fallback.replaceChildren(weeklyExport(semester, groups));
        fallback.hidden = false;
      } else {
        failure(error, errorBox);
      }
    } finally {
      action.disabled = false;
      action.textContent = t.openWeeklySheet;
    }
  }, 'button tonal', {'aria-live': 'polite'});
  return el('div', {class: 'stack-sm weekly-export'}, action, errorBox, fallback);
}

function students() {
  const list = el('div');
  function paint() {
    const term = query.trim().toLocaleLowerCase('ar');
    const rows = [...data.students].sort(byName).filter(student =>
      (student.name + ' ' + student.familyId).toLocaleLowerCase('ar').includes(term)).map(student =>
      el('tr', null, el('th', {scope: 'row'}, button(student.name, () => switchView('student', student.id), 'button ghost student-link')),
        el('td', null, el('bdi', null, student.familyId)),
        el('td', null, badge(student.group, data.groups)),
        el('td', null, student.active ? t.active : t.inactive),
        el('td', null, el('div', {class: 'actions'}, button(t.edit, () => editStudent(student)),
          button(t.delete, () => quick('deleteStudent', {id: student.id}, t.deleteStudentPrompt), 'button ghost')))));
    list.replaceChildren(table([t.name, t.family, t.group, t.status, t.recordAction], rows));
  }
  paint();
  return el('section', {class: 'stack'},
    heading(t.students, button(t.addStudent, () => editStudent(), 'button primary'), button(t.bulk, bulkStudents),
      button(t.groupSiblings, siblings), button(t.export, exportStudents)),
    label(t.search, input({type: 'search', value: query, oninput: event => { query = event.target.value; paint(); }})), list);
}

function editItem(item, student) {
  const ownerId = student?.id || item?.studentId;
  const owner = student || (ownerId && data.students.find(entry => entry.id === ownerId));
  if (ownerId && data.personalItemsSupported !== true) {
    showDialog(t.addPersonalItem, notice(t.personalItemUpdate));
    return;
  }
  const type = el('select', {name: 'type'}, option('book', t.book, item?.type !== 'series'),
    option('series', t.series, item?.type === 'series'));
  const total = input({type: 'number', name: 'total', min: 1, step: 1, required: true, value: item?.total});
  const totalLabel = label(t.totalPages, total);
  const exclusions = input({name: 'excludedEpisodes', dir: 'ltr', maxlength: 5000,
    placeholder: t.episodeExclusionsExample, value: item?.excludedEpisodes?.map(number).join('، ')});
  const exclusionField = el('div', {class: 'stack-sm'}, label(t.excludedEpisodes, exclusions),
    el('p', {class: 'muted small'}, data.curriculumExceptionsSupported ? t.episodeExclusionsHint : t.curriculumExceptionsUpdate));
  function adjust() {
    const book = type.value === 'book';
    totalLabel.firstChild.textContent = book ? t.totalPages : t.totalEpisodes;
    total.max = book ? 100000 : 1000;
    exclusionField.hidden = book;
    exclusions.disabled = book || !data.curriculumExceptionsSupported;
  }
  type.addEventListener('change', adjust);
  adjust();
  const groups = [...new Set([...data.groups, ...(item?.groups || [])])];
  openForm(item ? t.edit : ownerId ? t.addPersonalItem : t.addItem, [
    ownerId ? notice(owner ? t.personalItemFor(owner.name) : t.personalItem) : null,
    label(t.itemTitle, input({name: 'title', maxlength: 180, required: true, value: item?.title})),
    label(t.itemType, type), totalLabel, exclusionField,
    ownerId ? null : el('fieldset', null, el('legend', null, t.targetGroups),
      groups.map(group => check(group, {name: 'groups', value: group, checked: item?.groups?.includes(group)})))
  ], async fields => {
    const total = Number(fields.get('total'));
    const excludedEpisodes = fields.has('excludedEpisodes')
      ? parseEpisodeExclusions(digits(fields.get('excludedEpisodes')), total) : undefined;
    await update('saveItem', {id: item?.id, studentId: ownerId, type: fields.get('type'), title: fields.get('title'),
      total, excludedEpisodes, groups: ownerId ? [] : fields.getAll('groups')});
  });
}

function copyItems() {
  const terms = data.semesters.filter(term => term.id !== semesterId);
  if (!terms.length) { showDialog(t.copyItems, notice(t.empty)); return; }
  openForm(t.copyItems, label(t.sourceTerm, el('select', {name: 'sourceId', required: true},
    terms.map(term => option(term.id, term.name)))), async fields =>
    update('copyItems', {sourceId: fields.get('sourceId')}), t.copyItems);
}

function reorder(index, offset) {
  const ids = data.items.map(item => item.id);
  const target = index + offset;
  [ids[index], ids[target]] = [ids[target], ids[index]];
  quick('reorderItems', {ids});
}

function curriculum() {
  if (!current()) return el('section', {class: 'stack'}, heading(t.curriculum), notice(t.termRequired));
  const studentNames = new Map(data.students.map(student => [student.id, student.name]));
  return el('section', {class: 'stack'}, heading(t.curriculum,
    button(t.addItem, () => editItem(), 'button primary'), button(t.copyItems, copyItems)),
  data.items.length ? el('div', {class: 'grid'}, data.items.map((item, index) => el('article', {class: 'card stack'},
    el('div', {class: 'section-heading'}, el('h2', null, item.title),
      item.archived ? el('span', {class: 'badge badge-2'}, t.archived) : null),
    el('p', {class: 'muted'}, (item.type === 'book' ? t.book : t.series) + ' · ' + number(item.total) + ' ' +
      (item.type === 'book' ? t.page : t.episode)),
    item.excludedEpisodes?.length ? el('p', {class: 'muted small'},
      t.exclusionSummary(number(requiredTotal(item)), item.excludedEpisodes.map(number).join('، '))) : null,
    el('div', {class: 'row'}, item.studentId
      ? progressPill(studentNames.has(item.studentId) ? t.personalItemFor(studentNames.get(item.studentId)) : t.personalItem,
        'progress-pill-week')
      : item.groups.map(group => badge(group, data.groups))),
    el('div', {class: 'actions'}, button(t.edit, () => editItem(item)),
      button(t.orderEarlier, () => reorder(index, -1), 'button ghost', {disabled: index === 0}),
      button(t.orderLater, () => reorder(index, 1), 'button ghost', {disabled: index === data.items.length - 1}),
      button(item.archived ? t.restore : t.archive, () => quick('archiveItem',
        {id: item.id, archived: !item.archived}, item.archived ? '' : t.archivePrompt), 'button ghost'),
      button(t.deleteItem, () => quick('deleteItem', {id: item.id}, t.deleteItemPrompt(item.title)), 'button danger'))))) : notice(t.noItems));
}

function semesterFields(term) {
  return [
    label(t.semesterName, input({name: 'name', maxlength: 120, value: term?.name, required: true})),
    el('div', {class: 'grid'}, label(t.start, input({name: 'start', type: 'date', value: term?.start, required: true})),
      label(t.end, input({name: 'end', type: 'date', value: term?.end, required: true})))
  ];
}

function wizard(draft = {}) {
  const sources = [...data.semesters].sort((a, b) => b.start.localeCompare(a.start));
  const suggested = draft.sourceId ?? data.currentId ?? sources[0]?.id ?? '';
  openForm(t.wizardBasics, [semesterFields(draft),
    label(t.sourceTerm, el('select', {name: 'sourceId'}, option('', t.withoutCopy, !suggested),
      sources.map(term => option(term.id, term.name, term.id === suggested)))),
    check(t.copyCurriculum, {name: 'copyItems', checked: Boolean(draft.copyItems)}),
    check(t.makeCurrent, {name: 'makeCurrent', checked: draft.makeCurrent ?? true, disabled: !data.currentId})
  ], async fields => {
    const currentDraft = {name: fields.get('name'), start: fields.get('start'), end: fields.get('end'),
      sourceId: fields.get('sourceId'), copyItems: fields.has('copyItems'), makeCurrent: !data.currentId || fields.has('makeCurrent')};
    if (currentDraft.end < currentDraft.start) throw Object.assign(new Error('invalid_dates'), {code: 'invalid_dates'});
    const source = currentDraft.sourceId ? await request('adminData', {semesterId: currentDraft.sourceId}) : null;
    // Open the second dialog after the first form has closed.
    setTimeout(() => reviewRoster(currentDraft, source, draft.sourceId === currentDraft.sourceId ? draft.roster : undefined), 0);
  }, t.next);
}

function reviewRoster(draft, source, previous) {
  const groups = new Map((source?.students || []).map(student => [student.id, student.group]));
  const controls = [...data.students].sort(byName).map(student => {
    const value = previous?.[student.id] ?? (student.active ? groups.get(student.id) : '') ?? '';
    const select = groupSelect(value, student.id);
    select.setAttribute('aria-label', t.group + ' · ' + student.name);
    return {student, select};
  });
  const modal = openForm(t.wizardReview, [
    notice(t.adjustRoster), el('div', {class: 'choice-list'}, controls.map(({student, select}) =>
      el('div', {class: 'roster-row'}, el('span', null, student.name), select))),
    button(t.wizardBack, () => {
      const roster = Object.fromEntries(controls.map(({student, select}) => [student.id, select.value]));
      modal.close();
      setTimeout(() => wizard({...draft, roster}), 0);
    }, 'button ghost')
  ], async fields => {
    const roster = controls.filter(({student}) => fields.get(student.id))
      .map(({student}) => ({studentId: student.id, group: fields.get(student.id)}));
    await update('startSemester', {...draft, roster}, result => {
      semesterId = result.id;
      flash = t.saved;
      render(true);
    });
  }, t.createSemester);
}

function editSemester(term) {
  openForm(t.editSemester, semesterFields(term), async fields => update('saveSemester', {
    semesterId: term.id, name: fields.get('name'), start: fields.get('start'), end: fields.get('end')
  }));
}

function semesters() {
  return el('section', {class: 'stack'}, heading(t.semesters, button(t.createSemester, () => wizard(), 'button primary')),
    data.semesters.length ? el('div', {class: 'grid'},
      [...data.semesters].sort((a, b) => b.start.localeCompare(a.start)).map(term =>
        el('article', {class: 'card stack'}, el('div', {class: 'section-heading'}, el('h2', null, term.name),
          term.current ? el('span', {class: 'badge badge-1'}, t.currentTerm) : null),
        el('div', {class: 'stack-sm'}, el('p', {class: 'row'}, t.start, date(term.start)),
          el('p', {class: 'row'}, t.end, date(term.end))),
        el('div', {class: 'actions'}, button(t.edit, () => editSemester(term)),
          term.current ? null : button(t.makeCurrent, () => quick('saveSemester', {
            semesterId: term.id, name: term.name, start: term.start, end: term.end, makeCurrent: true
          }, t.makeCurrentPrompt), 'button ghost'))))) : notice(t.empty));
}

function settings() {
  const family = el('select', {name: 'familyId', required: true}, option('', t.selectFamily, true),
    families().map(id => option(id, id)));
  return el('section', {class: 'stack'}, heading(t.settings), el('div', {class: 'grid'},
    el('article', {class: 'panel stack'}, el('h2', null, t.groups), el('p', null, data.groups.join('، ')),
      el('p', {class: 'row'}, t.timezone, el('bdi', null, data.zone)),
      button(t.edit, () => openForm(t.settings, [
        label(t.groupNames, el('textarea', {name: 'groups', required: true, maxlength: 850}, data.groups.join('\n'))),
        label(t.timezone, input({name: 'zone', dir: 'ltr', required: true, maxlength: 80, value: data.zone}))
      ], async fields => update('saveSettings', {
        groups: fields.get('groups').split(/\r?\n/).map(group => group.trim()).filter(Boolean), zone: fields.get('zone')
      })))),
    el('article', {class: 'panel stack'}, el('h2', null, t.devices),
      el('form', {class: 'stack', onsubmit: event => {
        event.preventDefault();
        quick('revokeFamily', {familyId: family.value}, t.revokeFamilyPrompt);
      }}, label(t.family, family), button(t.revokeFamily, null, 'button tonal')),
      button(t.revokeAll, () => quick('revokeAll', {}, t.revokeAllPrompt), 'button danger')),
    el('article', {class: 'panel stack'}, el('h2', null, t.password),
      button(t.changePassword, () => openForm(t.changePassword, [
        label(t.oldPassword, input({name: 'oldPassword', type: 'password', autocomplete: 'current-password', required: true, maxlength: 200})),
        label(t.newPassword, input({name: 'password', type: 'password', autocomplete: 'new-password', required: true, minlength: 12, maxlength: 200}))
      ], async fields => update('changePassword', {
        oldPassword: fields.get('oldPassword'), password: fields.get('password')
      }, () => logout(t.passwordChanged)))))));
}

function progressForm(student, item, entry) {
  const book = item.type === 'book';
  const base = {studentId: student.id, itemId: item.id, eventId: entry?.id, mode: entry ? 'edit' : 'add'};
  const kind = book ? el('select', {name: 'kind'}, option('page', t.page, entry?.kind !== 'finish'),
    option('finish', t.finishEntry, entry?.kind === 'finish')) : null;
  const value = book
    ? input({name: 'value', inputmode: 'numeric', pattern: '[0-9٠-٩۰-۹]+', maxlength: 6, required: true,
      value: entry ? entry.value : item.page})
    : el('select', {name: 'value', required: true}, assignedEpisodes(item).map(episode =>
      option(episode, number(episode), episode === entry?.value)));
  const valueLabel = label(book ? t.reachedPage : t.episode, value);
  if (kind) {
    const adjust = () => {
      value.disabled = kind.value === 'finish';
      valueLabel.hidden = value.disabled;
    };
    kind.addEventListener('change', adjust);
    adjust();
  }
  openForm(entry ? t.editEntry : t.addEntry, [
    label(t.date, input({name: 'date', type: 'date', required: true, value: entry?.date || student.today})),
    kind ? label(t.entryKind, kind) : null, valueLabel,
    book ? null : label(t.recordAction, el('select', {name: 'operation'},
      option('add', t.recordAdd, entry?.action !== 'remove'), option('remove', t.recordRemove, entry?.action === 'remove')))
  ], async fields => update('adminProgress', {...base, date: fields.get('date'), kind: book ? fields.get('kind') : 'episode',
    value: Number(digits(fields.get('value') || '0')), operation: book ? 'add' : fields.get('operation')}));
}

function studentDisclosure(key, defaultOpen, className, ...children) {
  return el('details', {class: 'student-disclosure ' + className,
    open: studentDisclosures.get(key) ?? defaultOpen,
    ontoggle: event => {
      if (event.currentTarget.isConnected) studentDisclosures.set(key, event.currentTarget.open);
    }}, children);
}

const progressPill = (content, tone = '') => el('span', {class: 'progress-pill ' + tone}, content);

function weekPill(weeks, day) {
  const week = weekForDate(weeks, day);
  return progressPill(week?.label || (day && weeks.length ? t.outsideSemester : t.unknownWeek), 'progress-pill-week');
}

function datedList(student, item, weeks) {
  const ordered = [...item.log].reverse().sort((a, b) => b.date.localeCompare(a.date));
  const rows = ordered.map(entry => {
    const title = entry.kind === 'finish' ? t.finishEntry :
      (entry.kind === 'episode' ? t.episode : t.page) + ' ' + number(entry.value);
    const remove = () => quick('adminProgress', {studentId: student.id, itemId: item.id, eventId: entry.id, mode: 'delete'},
      t.deleteEntryPrompt);
    return el('li', {class: 'progress-record'},
      el('div', {class: 'stack-sm'}, el('div', {class: 'record-meta'},
        el('strong', null, title), entry.action === 'remove' ? progressPill(t.removed, 'progress-pill-alert') : null),
        el('div', {class: 'record-meta'}, weekPill(weeks, entry.date), entry.date ? progressPill(date(entry.date)) : null,
          progressPill(entry.source === 'admin' ? t.bySupervisor : t.byParent))),
      el('div', {class: 'actions'}, button(t.edit, () => progressForm(student, item, entry), 'button ghost',
        {'aria-label': t.edit + ' ' + title}),
      button(t.delete, remove, 'button ghost', {'aria-label': t.delete + ' ' + title})));
  });
  return el('ul', {class: 'log-list'}, rows);
}

function episodeSummary(episodes, weeks) {
  const byDay = new Map();
  for (const [episode, day] of Object.entries(episodes)) {
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(episode);
  }
  return el('section', {class: 'episode-summary stack-sm'}, el('h3', null, t.markedEpisodes),
    [...byDay].sort((a, b) => b[0].localeCompare(a[0])).map(([day, numbers]) =>
      el('div', {class: 'episode-day'},
        el('div', {class: 'record-meta'}, weekPill(weeks, day), day ? progressPill(date(day)) : null),
        el('ul', {class: 'episode-capsules'}, numbers.map(episode => el('li', null,
          el('span', {class: 'progress-pill progress-pill-episode', 'aria-label': t.episode + ' ' + number(episode)},
            number(episode))))))));
}

function timeline(student, item, weeks, key, completedDate) {
  const dates = item.log.map(entry => entry.date).filter(Boolean).sort();
  const first = dates[0];
  const last = dates.at(-1);
  const duration = first && Math.round((Date.parse(last) - Date.parse(first)) / 86400000);
  const book = item.type === 'book';
  const count = book ? item.page : Object.keys(item.episodes).length;
  const total = (book ? t.progressPages : t.progressEpisodes)(number(count), number(requiredTotal(item)));
  return el('article', {class: 'card stack course-progress'},
    el('header', {class: 'section-heading'},
      el('div', {class: 'stack-sm'}, el('h2', null, item.title),
        el('div', {class: 'record-meta'}, progressPill(book ? t.book : t.series),
          progressPill(total, 'progress-pill-total'),
          item.personal ? progressPill(t.personalItem, 'progress-pill-week') : null,
          item.finished ? progressPill(t.completedItemStatus, 'progress-pill-week') : null,
          completedDate ? weekPill(weeks, completedDate) : null,
          item.archived ? progressPill(t.archived) : null,
          item.exempt ? progressPill(t.itemExempt, 'progress-pill-alert') :
            !item.assigned ? progressPill(t.unassigned, 'progress-pill-alert') : null)),
      el('div', {class: 'actions'},
        item.exempt ? null : button(t.addEntry, () => progressForm(student, item), 'button tonal'),
        item.canExempt || item.exempt ? button(item.exempt ? t.restoreForStudent : t.exemptForStudent,
          () => quick('setItemExemption', {studentId: student.id, itemId: item.id, exempt: !item.exempt},
            item.exempt ? '' : t.exemptItemPrompt(item.title, student.name)), 'button ghost') : null,
        item.personal ? button(t.edit, () => editItem(item, student), 'button ghost') : null)),
    first ? el('div', {class: 'record-meta'},
      progressPill([first === last ? t.onlyRecordDate : t.firstDate, date(first)]),
      first !== last ? progressPill([t.lastDate, date(last)]) : null,
      completedDate ? null : weekPill(weeks, last),
      Number.isFinite(duration) && duration > 0 ? progressPill(t.duration(number(duration))) : null) : notice(t.noUpdates),
    !book && count ? episodeSummary(item.episodes, weeks) : null,
    item.log.length ? studentDisclosure(key + ':history', false, 'course-history',
      el('summary', null, el('span', {class: 'record-meta'}, t.progressHistory, progressPill(number(item.log.length)))),
      datedList(student, item, weeks)) : null);
}

function studentWeeks(student, semester, weeks, activity, key) {
  if (!weeks.length) return null;
  const latest = activity.findLastIndex(entries => entries.length);
  const currentWeek = weeks.indexOf(weekForDate(weeks, student.today));
  const openWeek = latest >= 0 ? latest : Math.max(currentWeek, 0);
  const periods = weeks.map((week, index) => {
    const entries = activity[index];
    const records = entries.map(entry => {
      const progress = (entry.type === 'book' ? t.progressPages : t.progressEpisodes)(number(entry.amount), number(entry.total));
      const status = entry.completedDate ? t.completedThisWeek : entry.finished ? t.completeAtWeekEnd : t.inProgress;
      return el('li', {class: 'progress-record'},
        el('div', {class: 'stack-sm'}, el('strong', null, entry.title),
          el('div', {class: 'record-meta'}, progressPill(progress, 'progress-pill-total'),
            progressPill(status, entry.finished ? 'progress-pill-week' : 'progress-pill-alert'))),
        el('div', {class: 'record-meta'}, weekPill(weeks, entry.date),
          entry.completedDate !== entry.date ? progressPill([t.lastUpdate, date(entry.date)]) : null,
          entry.completedDate ? progressPill([t.completionDate, date(entry.completedDate)]) : null));
    });
    return studentDisclosure(key + ':week:' + index, index === openWeek, 'weekly-period',
      el('summary', null, el('span', {class: 'weekly-heading'}, week.label,
        el('span', {class: 'weekly-dates muted small'}, date(week.start), ' – ', date(week.end)),
        progressPill(number(entries.length)))),
      records.length ? el('ul', {class: 'log-list'}, records) : el('p', {class: 'muted small weekly-empty'}, t.noWeeklyActivity));
  });
  return studentDisclosure(key + ':weekly', false, 'panel weekly-panel',
    el('summary', null, el('span', {class: 'record-meta'}, el('span', {class: 'weekly-section-title'}, t.weeklyAchievements),
      latest >= 0 ? progressPill(weeks[latest].label, 'progress-pill-week') : null)),
    el('section', {class: 'stack weekly-progress'}, weeklyReport(semester, data.groups, student.group),
      el('div', null, periods)));
}

function studentPage(student) {
  const semester = current();
  const weeks = semesterWeeks(semester);
  const activity = weeklyActivity(weeks, student.items);
  const completionDates = new Map(activity.flat().filter(entry => entry.completedDate)
    .map(entry => [entry.itemId, entry.completedDate]));
  const key = (semester?.id || '') + ':' + student.id;
  const groupHistory = student.groups.filter(group => data.semesters.some(term => term.id === group.semesterId));
  return el('section', {class: 'stack'},
    el('div', null, button(t.back, () => switchView('overview'), 'button ghost')),
    el('header', {class: 'panel child-heading stack'}, heading(student.name,
      semester ? button(t.addPersonalItem, () => editItem(null, student), 'button primary') : null),
      el('div', {class: 'row'}, badge(student.group, data.groups), t.family, el('bdi', null, student.familyId)),
      el('p', null, student.days == null ? t.never : student.days === 0 ? t.activityToday : t.activityDays(number(student.days))),
      groupHistory.length ? el('details', null, el('summary', null, t.groupBySemester),
        el('ul', {class: 'log-list'}, groupHistory.map(group => el('li', {class: 'row'},
          data.semesters.find(term => term.id === group.semesterId).name, badge(group.group, data.groups))))) : null),
    studentWeeks(student, semester, weeks, activity, key),
    student.items.length ? student.items.map(item =>
      timeline(student, item, weeks, key + ':' + item.id, completionDates.get(item.id))) : notice(t.noItems));
}

if (token) render();
else login();
