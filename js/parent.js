import {t} from '../strings.js';
import {
  api, app, badge, brand, button, confirm, date, deviceId, digits, el, footer, get, input,
  label, loading, message, notice, number, readJson, routeFocus, store, top, uid
} from './ui.js';
import {assignedEpisodes, isAssignedEpisode, requiredTotal} from './curriculum.js';
import {canShowInstallGuide, offerInstallGuide, showInstallGuide} from './install.js';

let token = get('parent-token');
let snapshot = cachedHome(token);
let childId = '';
let screen = token ? 'app' : 'register';
let status = '';
let cachedView = false;
let syncing = false;
let refreshing = false;
let retryTimer;
let retryDelay = 4000;
let lastApplied = '';
let registrationNote = '';
let session = 0;
const volatileQueue = new Map();
const historyCache = new Map();
const groupColors = ['أشبال', 'فتيان 1', 'فتيان 2'];

function cachedHome(deviceToken) {
  const cached = deviceToken && readJson('parent-home');
  return cached && cached.signature === deviceToken.split('.')[1] ? cached.data : null;
}

function cacheHome() {
  store('parent-home', JSON.stringify({signature: token.split('.')[1], data: snapshot}));
}

function queue() {
  const entries = new Map(volatileQueue);
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith('jeel:queue:')) {
        const entry = readJson(key.slice(5));
        if (entry?.requestId && !entries.has(entry.requestId)) entries.set(entry.requestId, entry);
      }
    }
  } catch { /* The in-memory queue is still usable in this tab. */ }
  return [...entries.values()].sort((a, b) => a.created - b.created || a.requestId.localeCompare(b.requestId));
}

function saveQueue(entry) {
  const saved = store('queue:' + entry.requestId, JSON.stringify(entry));
  if (saved) volatileQueue.delete(entry.requestId);
  else volatileQueue.set(entry.requestId, entry);
  return saved;
}

function removeQueue(entry) {
  volatileQueue.delete(entry.requestId);
  store('queue:' + entry.requestId, null);
}

function ownEntries() {
  return queue().filter(entry => snapshot?.children.some(child => child.id === entry.studentId));
}

function shell() {
  top.className = 'topbar';
  top.replaceChildren(el('div', {class: 'shell top-inner'}, brand('./')));
  const install = screen === 'app' && snapshot && canShowInstallGuide()
    ? button(t.installFooter, showInstallGuide, 'button ghost', {'data-install-guide': true}) : null;
  footer.replaceChildren(...(screen === 'register' ? [] : [install,
    button(t.sharedDevice, signOut, 'button ghost')].filter(Boolean)));
}

async function signOut() {
  const pending = queue();
  if (pending.length && !await confirm(t.signOutPending)) return;
  pending.forEach(removeQueue);
  resetSession('');
}

function resetSession(note) {
  store('parent-token', null);
  store('parent-home', null);
  setSession(null, note);
}

function setSession(nextToken, note = '') {
  session++;
  token = nextToken;
  snapshot = cachedHome(token);
  childId = '';
  cachedView = Boolean(snapshot);
  refreshing = false;
  syncing = false;
  status = '';
  clearTimeout(retryTimer);
  historyCache.clear();
  registrationNote = note;
  screen = token ? 'app' : 'register';
  render();
  if (token) refresh();
}

async function registerName(name) {
  const device = deviceId();
  try {
    return await api('register', {name, deviceId: device});
  } catch (error) {
    // Older Apps Script deployments can still check an exact two-part name.
    if (error.code !== 'name_unknown' || error.matchesTwoPartNames) throw error;
    const parts = name.normalize('NFKC').replace(/[\u200b-\u200d\u2060\ufeff]/g, ' ')
      .replace(/[\u0610-\u061a\u0640\u064b-\u065f\u0670\u06d6-\u06ed]/g, '')
      .replace(/(^|\s)عبد\s+(?=[اأإآٱ]ل\p{L})/gu, '$1عبد').trim().split(/\s+/);
    if (parts.length < 3) throw error;
    return api('register', {name: parts[0] + ' ' + parts.at(-1), deviceId: device});
  }
}

function registration() {
  const name = input({
    id: 'student-name', name: 'student-name', type: 'text', required: true, maxlength: 160,
    dir: 'auto', placeholder: t.nameExample, autocomplete: 'off', autocorrect: 'off',
    autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'done'
  });
  const field = el('div', {class: 'name-wrap'}, name);
  const submit = button(t.done, null, 'button primary full');
  const feedback = notice(registrationNote, 'error');
  const waiting = el('span', {class: 'visually-hidden', role: 'status'});
  let checking = false;
  let lastTried = '';
  async function register(explicit) {
    const value = name.value.trim();
    if (checking || !value || (!explicit && value === lastTried)) return;
    checking = true;
    lastTried = value;
    feedback.textContent = '';
    name.readOnly = true;
    submit.disabled = true;
    field.classList.add('checking');
    waiting.textContent = t.checking;
    const minimum = new Promise(resolve => setTimeout(resolve, 625));
    const currentSession = session;
    try {
      const result = await registerName(value);
      await minimum;
      if (session !== currentSession) return;
      screen = 'confirmation';
      token = result.token;
      snapshot = null;
      store('parent-home', null);
      const persisted = store('parent-token', token);
      shell();
      const heading = el('h1', null, t.registered(result.names));
      app.replaceChildren(el('section', {class: 'narrow panel stack'},
        el('span', {class: 'badge badge-0'}, t.blessing), heading,
        persisted ? null : notice(t.storageFailed, 'warning'),
        button(t.next, () => {
          screen = 'app';
          render();
          refresh();
        }, 'button primary')));
      routeFocus(heading);
    } catch (error) {
      await minimum;
      feedback.textContent = message(error);
    } finally {
      name.readOnly = false;
      submit.disabled = false;
      field.classList.remove('checking');
      waiting.textContent = '';
      checking = false;
    }
  }
  name.addEventListener('blur', () => register(false));
  const form = el('form', {class: 'stack', autocomplete: 'off', onsubmit: event => {
    event.preventDefault();
    register(true);
  }}, el('div', {class: 'field'}, el('label', {for: name.id}, t.enterName), field), waiting, feedback, submit);
  return el('div', {class: 'registration'},
    el('section', {class: 'hero'},
      el('div', {class: 'hero-illustration', 'aria-hidden': 'true'},
        el('div', {class: 'hero-book'}, el('span', {class: 'hero-bookmark'}))),
      el('div', {class: 'hero-content'}, el('h1', null, t.brandHeading), el('p', null, t.brandDescription))),
    el('section', {class: 'panel login-panel'},
      el('div', {class: 'stack-sm'}, el('h2', null, t.welcome), el('p', {class: 'muted'}, t.registrationHelp)),
      form));
}

function displayItems(child) {
  const pending = ownEntries().filter(entry => !entry.rejected && entry.studentId === child.id &&
    entry.semesterId === snapshot.semester?.id);
  return child.items.map(item => {
    const optimistic = {...item, episodes: {...item.episodes}, log: [...item.log]};
    pending.filter(entry => entry.itemId === item.id && !item.log.some(row => row.requestId === entry.requestId))
      .forEach(entry => apply(optimistic, entry, snapshot.today, entry.requestId));
    return optimistic;
  });
}

function termProgress(items) {
  const total = items.length;
  if (!total) return null;
  const finished = items.filter(item => item.finished).length;
  const percent = Math.floor(finished * 100 / total);
  const summary = t.termCompleted(number(finished), number(total));
  const encouragement = finished === total ? t.termProgressDone :
    finished ? t.termProgressOngoing : t.termProgressStart;
  return el('section', {class: 'card term-progress' + (finished === total ? ' term-progress-complete' : '')},
    el('div', {class: 'term-progress-ring', style: '--completion: ' + percent + '%', role: 'progressbar',
      'aria-label': t.termProgress, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': percent,
      'aria-valuetext': summary},
      el('bdi', {dir: 'ltr', 'aria-hidden': 'true'}, number(percent) + '٪')),
    el('div', {class: 'stack-sm'}, el('h2', null, t.termProgress), el('strong', null, summary),
      el('p', {class: 'muted'}, encouragement)));
}

function apply(item, entry, day, id) {
  if (entry.kind === 'episode') {
    if (!isAssignedEpisode(item, entry.value)) return;
    if (entry.operation === 'remove') delete item.episodes[entry.value];
    else item.episodes[entry.value] = day;
    item.finished = Object.keys(item.episodes).length === requiredTotal(item);
  } else {
    item.page = entry.kind === 'finish' ? item.total : Math.min(item.total, entry.value);
    item.finished = item.page === item.total;
  }
  item.lastDate = day;
  item.log.push({id, requestId: entry.requestId, date: day, kind: entry.kind, value: entry.value, action: entry.operation});
}

function addProgress(child, item, kind, value, operation = 'add') {
  const requestId = uid();
  const entry = {requestId, studentId: child.id, itemId: item.id, semesterId: snapshot.semester.id,
    title: item.title, kind, value, operation, created: Date.now()};
  const saved = saveQueue(entry);
  lastApplied = requestId;
  status = saved ? t.saving : t.storageFailed;
  render();
  sync();
}

function logList(item) {
  return el('ul', {class: 'log-list'}, item.log.slice().reverse().map(entry =>
    el('li', {class: 'row'}, date(entry.date), el('span', null,
      (entry.kind === 'episode' ? t.episode : t.page) + ' ' + number(entry.value),
      entry.action === 'remove' ? ' · ' + t.removed : ''))));
}

function itemCard(child, item, readOnly = false) {
  const book = item.type === 'book';
  const count = book ? item.page : Object.keys(item.episodes).length;
  const progress = (book ? t.progressPages : t.progressEpisodes)(number(count), number(requiredTotal(item)));
  const newest = item.log.at(-1);
  const animate = !readOnly && newest?.id === lastApplied;
  const content = [
    el('div', {class: 'section-heading'}, el('h3', null, item.title),
      el('div', {class: 'row'}, el('span', {class: 'badge ' + (book ? 'badge-0' : 'badge-1')}, book ? t.book : t.series),
        item.personal ? el('span', {class: 'badge badge-2'}, t.personalItem) : null)),
    el('div', {class: 'stack-sm'}, el('strong', null, progress),
      el('progress', {value: count, max: requiredTotal(item), 'aria-label': progress})),
    item.finished ? el('strong', {class: 'muted'}, t.finished) : null,
    item.lastDate ? el('p', {class: 'row muted'}, t.lastUpdate, date(item.lastDate))
      : el('p', {class: 'muted'}, t.noUpdates)
  ];
  if (!readOnly && book) {
    const page = input({name: 'page', inputmode: 'numeric', maxlength: 6, pattern: '[0-9٠-٩۰-۹]+',
      placeholder: number(item.page), required: true, 'data-focus': item.id + '-page'});
    content.push(el('form', {class: 'book-form', onsubmit: event => {
      event.preventDefault();
      const value = Number(digits(page.value));
      if (Number.isSafeInteger(value) && value >= 0) {
        page.value = '';
        addProgress(child, item, 'page', Math.min(value, item.total));
      }
    }}, label(t.reachedPage, page), button(t.save, null, 'button primary', {'data-focus': item.id + '-save'})),
    button(t.finish, () => addProgress(child, item, 'finish', item.total), 'button gold', {
      disabled: item.finished, 'data-focus': item.id + '-finish'
    }));
  }
  if (!book && (!readOnly || Object.keys(item.episodes).length)) {
    const episodes = readOnly ? Object.keys(item.episodes).map(Number) : assignedEpisodes(item);
    content.push(el('div', {class: 'episodes'}, episodes.map(episode => {
      const day = item.episodes[episode];
      const episodeLabel = t.episodeDate(number(episode), day ? number(day) : '');
      const className = 'button episode' + (day ? ' marked' : '') +
        (animate && newest?.value === episode ? ' just-marked' : '');
      if (readOnly) return el('span', {class: className, title: episodeLabel, 'aria-label': episodeLabel}, number(episode) + ' ✓');
      return button(number(episode) + (day ? ' ✓' : ''), async () => {
        if (day && !await confirm(t.undoEpisode(number(episode)))) return;
        addProgress(child, item, 'episode', episode, day ? 'remove' : 'add');
      }, className, {'aria-label': episodeLabel, 'aria-pressed': String(Boolean(day)),
        'data-focus': item.id + '-' + episode, title: episodeLabel});
    })));
  }
  if (item.log.length) content.push(el('details', {'data-details': item.id + '-log'},
    el('summary', null, t.log), logList(item)));
  return el('article', {class: 'card item stack' + (item.finished ? ' finished' : '') +
    (animate && item.finished ? ' celebrate' : '')}, content);
}

function previousTerms(child) {
  if (!child.history.length) return null;
  return el('section', {class: 'stack'},
    el('h2', null, t.previous),
    child.history.map(semester => {
      const key = child.id + ':' + semester.id;
      const area = el('div', {class: 'stack'});
      const details = el('details', {class: 'card', 'data-details': semester.id + '-semester'},
        el('summary', null, semester.name), area);
      const show = data => area.replaceChildren(notice(t.summary(number(data.items.filter(item => item.finished).length))),
        data.items.length ? el('div', {class: 'grid'}, data.items.map(item => itemCard(child, item, true))) : notice(t.noItems));
      if (historyCache.has(key)) show(historyCache.get(key));
      let fetching = false;
      const load = async () => {
        if (!details.open || historyCache.has(key) || fetching) return;
        const currentSession = session;
        fetching = true;
        area.replaceChildren(loading());
        try {
          const data = await api('history', {token, studentId: child.id, semesterId: semester.id});
          if (session !== currentSession) return;
          historyCache.set(key, data);
          show(data);
        } catch (error) {
          area.replaceChildren(notice(message(error), 'error'), button(t.retry, load));
        } finally { fetching = false; }
      };
      details.addEventListener('toggle', load);
      return details;
    }));
}

function syncNotice() {
  const rejected = ownEntries().filter(entry => entry.rejected);
  return el('div', {class: 'stack-sm'}, status ? notice(status, status === t.offline || status === t.storageFailed ? 'warning' : '') : null,
    status === t.offline ? button(t.retry, () => { refresh(); sync(); }) : null,
    rejected.length ? notice(t.rejected, 'warning') : null,
    rejected.map(entry => el('div', {class: 'row'},
      t.queuedEntry(entry.title, entry.kind === 'episode' ? t.episode : t.page, number(entry.value), entry.operation === 'remove'),
      button(t.discard, async () => {
        if (await confirm(t.discardPrompt)) {
          removeQueue(entry);
          render();
        }
      }, 'button ghost'))));
}

function render(focus = false) {
  if (screen === 'confirmation') return;
  const active = document.activeElement?.dataset.focus;
  const open = new Set([...app.querySelectorAll('details[open]')].map(node => node.dataset.details));
  const drafts = new Map([...app.querySelectorAll('input[data-focus]')].map(node => [node.dataset.focus, node.value]));
  shell();
  if (screen === 'register') {
    app.replaceChildren(registration());
    return;
  }
  if (!snapshot) {
    app.replaceChildren(status ? el('div', {class: 'narrow stack'}, notice(status, 'error'),
      button(t.retry, refresh, 'button primary')) : loading());
    return;
  }
  const children = snapshot.children;
  const child = children.find(entry => entry.id === childId) || (children.length === 1 ? children[0] : null);
  const notices = [cachedView ? notice(t.offlineView, 'warning') : null, syncNotice()];
  if (!child) {
    app.replaceChildren(el('section', {class: 'narrow stack'}, el('h1', null, t.children), notices,
      children.map(entry => button([
        el('span', null, entry.name), badge(entry.group, groupColors)
      ], () => {
        childId = entry.id;
        render(true);
      }, 'button raised child-card'))));
  } else {
    const items = displayItems(child);
    app.replaceChildren(el('div', {class: 'stack'},
      children.length > 1 ? el('div', null, button(t.backToChildren, () => { childId = ''; render(true); }, 'button ghost')) : null,
      el('section', {class: 'panel child-heading stack-sm'},
        el('div', {class: 'row'}, el('h1', null, child.name.split(/\s+/)[0]), badge(child.group, groupColors)),
        el('p', null, snapshot.semester?.name || t.noSemester)),
      notices, termProgress(items),
      !items.length ? notice(child.group ? t.noItems : t.noGroup) : null,
      items.length ? el('section', {class: 'grid'}, items.map(item => itemCard(child, item))) : null,
      previousTerms(child)));
  }
  for (const details of app.querySelectorAll('details[data-details]')) {
    if (open.has(details.dataset.details)) details.open = true;
  }
  for (const field of app.querySelectorAll('input[data-focus]')) {
    if (drafts.has(field.dataset.focus)) field.value = drafts.get(field.dataset.focus);
  }
  if (focus) routeFocus(app.querySelector('h1'));
  else if (active) {
    const current = [...app.querySelectorAll('[data-focus]')].find(node => node.dataset.focus === active);
    if (current && !current.disabled) current.focus({preventScroll: true});
  }
}

async function refresh(quiet = false) {
  if (!token || refreshing || syncing || screen !== 'app') return;
  const currentSession = session;
  refreshing = true;
  if (!snapshot && !quiet) {
    status = '';
    render();
  }
  try {
    const data = await api('home', {token});
    if (session !== currentSession) return;
    const changed = snapshot?.semester?.id !== data.semester?.id;
    const differs = JSON.stringify(snapshot) !== JSON.stringify(data);
    const needsRender = !quiet || differs || cachedView;
    snapshot = data;
    cachedView = false;
    if (status !== t.saved && status !== t.storageFailed) status = '';
    if (changed) historyCache.clear();
    cacheHome();
    if (needsRender) render();
    if (!quiet) offerInstallGuide();
  } catch (error) {
    if (session !== currentSession) return;
    if (error.code === 'unauthorized') resetSession(message(error));
    else if (!snapshot) {
      status = message(error);
      render();
    } else if (!cachedView) {
      cachedView = true;
      render();
    }
  } finally { if (session === currentSession) refreshing = false; }
  sync();
}

async function sync() {
  if (syncing || refreshing || !token || !snapshot || !ownEntries().some(entry => !entry.rejected)) return;
  clearTimeout(retryTimer);
  const currentSession = session;
  syncing = true;
  let refreshNeeded = false;
  async function flush() {
    while (session === currentSession) {
      const entry = ownEntries().find(candidate => !candidate.rejected);
      if (!entry) break;
      try {
        const {studentId, semesterId, itemId, kind, value, operation, requestId} = entry;
        const result = await api('logProgress', {token, studentId, semesterId, itemId, kind, value, operation, requestId});
        if (session !== currentSession) return;
        const item = snapshot.children.find(child => child.id === studentId)?.items.find(item => item.id === itemId);
        if (item && !item.log.some(log => log.id === result.eventId)) {
          apply(item, {...entry, kind: result.kind, value: result.value}, result.date, result.eventId);
          snapshot.today = result.date;
          cacheHome();
        }
        removeQueue(entry);
        retryDelay = 4000;
        status = t.saved;
        refreshNeeded = true;
      } catch (error) {
        if (session !== currentSession) return;
        if (error.code === 'unauthorized') {
          resetSession(message(error));
          return;
        }
        if (['semester_changed', 'unavailable', 'forbidden', 'invalid'].includes(error.code)) {
          saveQueue({...entry, rejected: true});
          refreshNeeded = true;
          status = '';
          continue;
        }
        status = volatileQueue.size ? t.storageFailed : t.offline;
        retryTimer = setTimeout(sync, retryDelay);
        retryDelay = Math.min(60000, retryDelay * 2);
        break;
      }
    }
  }
  try {
    if (navigator.locks) await navigator.locks.request('jeel-parent-progress', flush);
    else await flush();
  } finally {
    if (session === currentSession) {
      syncing = false;
      render();
      if (refreshNeeded && !retryTimerPending()) refresh();
    }
  }
}

function retryTimerPending() {
  return status === t.offline || status === t.storageFailed;
}

addEventListener('online', () => { refresh(); sync(); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refresh(true);
});
addEventListener('storage', event => {
  if (event.key === 'jeel:parent-token' && event.newValue !== token) setSession(event.newValue);
  if (event.key?.startsWith('jeel:queue:') && token && snapshot) {
    render();
    if (event.newValue) sync();
    else refresh(true);
  }
});
setInterval(() => { if (!document.hidden) refresh(true); }, 60000);

cachedView = Boolean(snapshot);
render();
if (token) refresh();
