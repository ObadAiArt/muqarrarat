const HEADERS = {
  Settings: ['Key', 'Value'],
  Students: ['StudentId', 'FullName', 'FamilyId', 'TokenVersion', 'Active', 'Notes'],
  Semesters: ['SemesterId', 'Name', 'StartDate', 'EndDate', 'IsCurrent'],
  StudentSemesters: ['StudentId', 'SemesterId', 'Group'],
  Items: ['ItemId', 'SemesterId', 'Groups', 'Type', 'Title', 'Total', 'Order', 'Archived', 'ExcludedEpisodes'],
  PersonalItems: ['ItemId', 'SemesterId', 'StudentId', 'Type', 'Title', 'Total', 'Order', 'Archived', 'ExcludedEpisodes'],
  ItemExemptions: ['StudentId', 'SemesterId', 'ItemId', 'Exempt'],
  Progress: ['Timestamp', 'Date', 'StudentId', 'SemesterId', 'ItemId', 'Kind', 'Value', 'Action', 'Source', 'EventId', 'RequestId', 'VoidsEventId'],
  Audit: ['Timestamp', 'Actor', 'Action', 'Details']
};
const DEFAULT_GROUPS = ['أشبال', 'فتيان 1', 'فتيان 2'];
const DAY_MS = 86400000;
const OLD_WEEKLY_REPORT_COLUMNS = ['اسم الطالب', 'الأسبوع', 'بداية الأسبوع', 'نهاية الأسبوع', 'المقرر المُتمّ', 'تاريخ الإتمام'];
const WEEKLY_REPORT_COLUMNS = ['اسم الطالب', 'الأسبوع', 'بداية الأسبوع', 'نهاية الأسبوع',
  'المقرر', 'آخر تقدّم في الأسبوع', 'آخر تحديث', 'تاريخ الإتمام'];

function setup() {
  const initialPassword = ''; // Enter a unique password here, run setup, then clear this line.
  spreadsheetLock_(function () {
    const book = SpreadsheetApp.getActiveSpreadsheet();
    check_(book, 'setup_required');
    for (const name of Object.keys(HEADERS)) ensureTable_(book, name);
    const db = database_(book);
    if (!db.settings.AdminHash) {
      check_(typeof initialPassword === 'string' && initialPassword.length >= 12 && initialPassword.length <= 200 &&
        initialPassword.trim(), 'weak_password');
      savePassword_(db, initialPassword);
    }
    if (!db.settings.GroupList) setting_(db, 'GroupList', JSON.stringify(DEFAULT_GROUPS));
    if (!db.settings.TimeZone) setting_(db, 'TimeZone', 'Asia/Riyadh');
    if (!Object.prototype.hasOwnProperty.call(db.settings, 'CurrentSemesterId')) setting_(db, 'CurrentSemesterId', '');
    const props = PropertiesService.getScriptProperties();
    if (!props.getProperty('PARENT_SECRET')) props.setProperty('PARENT_SECRET', secret_());
    if (!props.getProperty('ADMIN_SECRET')) props.setProperty('ADMIN_SECRET', secret_());
    props.setProperty('SHEET_ID', book.getId());
  });
}

function doGet() {
  return json_({ok: true, data: {status: 'ready'}});
}

function doPost(e) {
  try {
    const body = e && e.postData && e.postData.contents;
    check_(typeof body === 'string' && body.length <= 300000, 'invalid');
    let req;
    try { req = JSON.parse(body); } catch (_) { fail_('invalid'); }
    check_(req && typeof req === 'object' && !Array.isArray(req), 'invalid');
    const action = string_(req.action, 32);
    const execute = () => dispatch_(database_(), action, req);
    const reads = ['home', 'history', 'logout', 'adminOverview', 'adminStudent', 'adminData', 'exportCsv'];
    const data = reads.includes(action) ? execute() : spreadsheetLock_(execute);
    return json_({ok: true, data});
  } catch (error) {
    if (!error.code) console.error('Request failed', error.name);
    const response = {ok: false, error: error.code || 'server'};
    if (error.code === 'name_unknown') response.matchesTwoPartNames = true;
    return json_(response);
  }
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function spreadsheetLock_(callback) {
  const lock = LockService.getScriptLock();
  check_(lock.tryLock(12000), 'busy');
  try {
    const result = callback();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

function fail_(code) {
  const error = new Error(code);
  error.code = code;
  throw error;
}

function check_(condition, code = 'invalid') {
  if (!condition) fail_(code);
}

function clean_(value) {
  return value == null ? '' : String(value).trim();
}

function string_(value, max, optional = false) {
  if (optional && value == null) return '';
  check_(typeof value === 'string' && value.length <= max);
  const result = value.trim();
  check_(optional || result);
  return result;
}

function id_(value) {
  const id = string_(value, 80);
  check_(/^[a-zA-Z0-9_-]+$/.test(id));
  return id;
}

function int_(value, min, max) {
  check_(Number.isSafeInteger(value) && value >= min && value <= max);
  return value;
}

function bool_(value) {
  return /^(true|1|yes)$/i.test(clean_(value));
}

function list_(value) {
  if (Array.isArray(value)) return value.map(clean_).filter(Boolean);
  const raw = clean_(value);
  if (raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(clean_).filter(Boolean);
    } catch (_) { /* Support comma-separated entries as well. */ }
  }
  return raw.split(/[,،]/).map(clean_).filter(Boolean);
}

function groupList_(value) {
  check_(Array.isArray(value) && value.length >= 1 && value.length <= 20);
  return [...new Set(value.map(group => string_(group, 40)))];
}

function uid_() {
  return Utilities.getUuid().replace(/-/g, '').slice(0, 12);
}

function secret_() {
  return Utilities.getUuid() + Utilities.getUuid();
}

function ensureTable_(book, name) {
  const columns = HEADERS[name];
  const sheet = book.getSheetByName(name) || book.insertSheet(name);
  const capacity = sheet.getMaxColumns();
  if (capacity < columns.length) sheet.insertColumnsAfter(capacity, columns.length - capacity);
  const range = sheet.getRange(1, 1, 1, columns.length);
  const existing = range.getValues()[0].map(clean_);
  check_(existing.every((value, i) => !value || value === columns[i]), 'invalid_headers');
  if (existing.some(value => !value)) range.setValues([columns]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  return sheet;
}

function database_(book) {
  if (!book) {
    const sheetId = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
    check_(sheetId, 'setup_required');
    book = SpreadsheetApp.openById(sheetId);
  }
  const tables = {};
  const db = {
    book,
    rows(name) {
      if (!tables[name]) {
        const sheet = book.getSheetByName(name);
        if (!sheet && ['PersonalItems', 'ItemExemptions'].includes(name)) return [];
        check_(sheet, 'setup_required');
        const columns = HEADERS[name];
        const last = sheet.getLastRow();
        tables[name] = last < 2 ? [] : sheet.getRange(2, 1, last - 1, Math.min(columns.length, sheet.getMaxColumns())).getValues()
          .map((values, i) => Object.assign({_row: i + 2}, Object.fromEntries(columns.map((key, j) => [
            key, values[j] instanceof Date ? values[j] : clean_(values[j])
          ]))))
          .filter(row => columns.some(key => row[key] !== ''));
      }
      return tables[name];
    }
  };
  db.settings = Object.assign(Object.create(null), Object.fromEntries(db.rows('Settings').map(row => [row.Key, row.Value])));
  db.zone = clean_(db.settings.TimeZone) || 'Asia/Riyadh';
  db.groups = list_(db.settings.GroupList);
  return db;
}

function literal_(value) {
  // Sheets interprets strings beginning with "=" as formulas.
  return typeof value === 'string' && /^[=']/.test(value) ? "'" + value : value;
}

function write_(db, table, values, row) {
  writeRows_(db, table, [values], row);
}

function appendRows_(db, table, rows) {
  if (rows.length) writeRows_(db, table, rows);
}

function writeRows_(db, table, rows, row) {
  const sheet = ['Items', 'PersonalItems', 'ItemExemptions'].includes(table)
    ? ensureTable_(db.book, table) : db.book.getSheetByName(table);
  const start = row || sheet.getLastRow() + 1;
  const capacity = sheet.getMaxRows();
  const overflow = start + rows.length - 1 - capacity;
  if (overflow > 0) sheet.insertRowsAfter(capacity, Math.max(overflow, 200));
  const range = sheet.getRange(start, 1, rows.length, HEADERS[table].length);
  range.setNumberFormat('@');
  range.setValues(rows.map(row => row.map(literal_)));
}

function setting_(db, key, value) {
  const row = db.rows('Settings').find(entry => entry.Key === key);
  write_(db, 'Settings', [key, value], row && row._row);
  db.settings[key] = value;
}

function audit_(db, action, details) {
  write_(db, 'Audit', [new Date().toISOString(), 'supervisor', action, JSON.stringify(details)]);
}

function isoDay_(value, zone) {
  if (value instanceof Date) return Utilities.formatDate(value, zone, 'yyyy-MM-dd');
  return clean_(value);
}

function sheetDay_(db, value) {
  return isoDay_(value, db.book.getSpreadsheetTimeZone());
}

function dateInput_(value) {
  const date = string_(value, 10);
  check_(/^\d{4}-\d{2}-\d{2}$/.test(date));
  const parsed = new Date(date + 'T00:00:00Z');
  check_(!isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date);
  return date;
}

function normalizeName_(raw) {
  return clean_(raw).normalize('NFKC').toLowerCase()
    .replace(/[\u0610-\u061a\u0640\u064b-\u065f\u0670\u06d6-\u06ed]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/[ىئ]/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و')
    .replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15))
    .replace(/[\u200b-\u200d\u2060\ufeff]/g, ' ')
    .replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ').trim();
}

function nameParts_(name) {
  return name.replace(/(^| )عبد (?=ال\p{L})/gu, '$1عبد').split(' ');
}

function matchName_(name, students) {
  const typed = normalizeName_(name);
  if (!typed) return [];
  const typedParts = nameParts_(typed);
  const normalized = students.map(student => {
    const name = normalizeName_(student.FullName);
    return {student, name, parts: nameParts_(name)};
  });
  const match = (same) => normalized.filter(({name, parts}) =>
    same(name, typed) || (typedParts.length >= 3 && same(parts.slice(0, 3).join(' '), typedParts.join(' '))));
  const exact = match((a, b) => a === b);
  if (exact.length) return exact.map(row => row.student);
  const compact = match((a, b) => a.replace(/ /g, '') === b.replace(/ /g, ''));
  if (compact.length || typedParts.length < 3) return compact.map(row => row.student);

  // Only short records can match by their first and last names. Keep duplicate matches ambiguous.
  return normalized.filter(({parts}) =>
    parts.length === 2 && parts[0] === typedParts[0] && parts[1] === typedParts[typedParts.length - 1])
    .map(row => row.student);
}

function digest_(text) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8));
}

function hmac_(text, key) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(text, key, Utilities.Charset.UTF_8)).replace(/=+$/, '');
}

function equal_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  let difference = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    difference |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return difference === 0;
}

function passwordHash_(password, salt) {
  // Iterated keyed SHA-256 using the same parameters for setup, login and password changes.
  let value = salt;
  for (let i = 0; i < 2048; i++) value = hmac_(value, password);
  return value;
}

function savePassword_(db, password) {
  const salt = secret_();
  setting_(db, 'AdminSalt', salt);
  setting_(db, 'AdminHash', passwordHash_(password, salt));
}

function token_(claims, role) {
  const key = PropertiesService.getScriptProperties().getProperty(role + '_SECRET');
  check_(key, 'setup_required');
  const payload = Utilities.base64EncodeWebSafe(JSON.stringify(claims), Utilities.Charset.UTF_8).replace(/=+$/, '');
  return payload + '.' + hmac_(payload, key);
}

function claims_(value, role) {
  check_(typeof value === 'string' && /^[\w-]{1,999}\.[\w-]{43}$/.test(value), 'unauthorized');
  const [payload, signature] = value.split('.');
  const key = PropertiesService.getScriptProperties().getProperty(role + '_SECRET');
  check_(key && equal_(signature, hmac_(payload, key)), 'unauthorized');
  try {
    const padded = payload.padEnd(Math.ceil(payload.length / 4) * 4, '=');
    return JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(padded)).getDataAsString());
  } catch (_) { fail_('unauthorized'); }
}

function familyVersion_(db, family) {
  return db.rows('Students').filter(row => row.FamilyId === family)
    .reduce((latest, row) => Math.max(latest, Number(row.TokenVersion) || 1), 1);
}

function family_(db, family) {
  return db.rows('Students').filter(student => student.FamilyId === family && bool_(student.Active));
}

function familyAuth_(db, token) {
  const claims = claims_(token, 'PARENT');
  const students = family_(db, claims.family);
  check_(students.length && claims.version === familyVersion_(db, claims.family), 'unauthorized');
  return students;
}

function supervisorAuth_(db, token) {
  const claims = claims_(token, 'ADMIN');
  check_(claims.expires > Date.now() && claims.salt === db.settings.AdminSalt, 'unauthorized');
}

function rateLimit_(bucket, device, perDevice, globalLimit, attempt) {
  const cache = CacheService.getScriptCache();
  const keys = [bucket, bucket + ':' + digest_(device)];
  const now = Math.floor(Date.now() / 1000);
  const windows = keys.map(key => {
    const [count, expiration] = (cache.get(key) || '').split(':').map(Number);
    return expiration > now ? {count, expiration} : {count: 0, expiration: now + 900};
  });
  check_(windows[0].count < globalLimit && windows[1].count < perDevice, 'rate_limited');
  const result = attempt();
  if (!result.ok) {
    keys.forEach((key, i) => {
      const {count, expiration} = windows[i];
      cache.put(key, (count + 1) + ':' + expiration, Math.max(1, expiration - now));
    });
    fail_(result.error);
  }
  return result.data;
}

function register_(db, req) {
  const device = id_(req.deviceId);
  const started = Date.now();
  return rateLimit_('register', device, 8, 60, () => {
    const name = string_(req.name, 160, true);
    const matches = matchName_(name, db.rows('Students').filter(s => bool_(s.Active) && s.FamilyId));
    const remaining = 120 - (Date.now() - started);
    if (remaining > 0) Utilities.sleep(remaining);
    if (!matches.length) return {error: 'name_unknown'};
    if (matches.length > 1) return {error: 'name_ambiguous'};
    const family = matches[0].FamilyId;
    return {ok: true, data: {
      token: token_({family, version: familyVersion_(db, family)}, 'PARENT'),
      names: family_(db, family).map(s => s.FullName)
    }};
  });
}

function adminLogin_(db, req) {
  return rateLimit_('login', id_(req.deviceId), 6, 25, () => {
    const password = req.password;
    check_(typeof password === 'string' && password.length <= 200 && password.length > 0);
    const hash = passwordHash_(password, clean_(db.settings.AdminSalt));
    if (!equal_(hash, db.settings.AdminHash)) return {error: 'bad_password'};
    return {ok: true, data: {token: token_({expires: Date.now() + 30 * DAY_MS, salt: db.settings.AdminSalt}, 'ADMIN')}};
  });
}

function semesters_(db) {
  return db.rows('Semesters').filter(row => row.SemesterId).map(row => ({
    id: row.SemesterId, name: row.Name, start: sheetDay_(db, row.StartDate), end: sheetDay_(db, row.EndDate), current: bool_(row.IsCurrent)
  }));
}

function current_(db, semesters = semesters_(db)) {
  return semesters.find(s => s.id === db.settings.CurrentSemesterId) || semesters.find(s => s.current) || null;
}

function roster_(db, semesterId) {
  return db.rows('StudentSemesters').filter(row => row.SemesterId === semesterId);
}

function episodeExclusions_(value, total) {
  const episodes = [...new Set(list_(value).map(Number).filter(episode =>
    Number.isSafeInteger(episode) && episode >= 1 && episode <= total))].sort((a, b) => a - b);
  return episodes.length < total ? episodes : [];
}

function exemptions_(db, semesterId) {
  const byStudent = new Map();
  for (const row of db.rows('ItemExemptions')) {
    if (row.SemesterId !== semesterId || !bool_(row.Exempt)) continue;
    if (!byStudent.has(row.StudentId)) byStudent.set(row.StudentId, new Set());
    byStudent.get(row.StudentId).add(row.ItemId);
  }
  return byStudent;
}

function itemData_(row) {
  return {id: row.ItemId, semesterId: row.SemesterId, groups: list_(row.Groups), type: row.Type,
    title: row.Title, total: Number(row.Total), order: Number(row.Order) || 0, archived: bool_(row.Archived),
    studentId: row.StudentId || '', excludedEpisodes: row.Type === 'series'
      ? episodeExclusions_(row.ExcludedEpisodes, Number(row.Total)) : []};
}

function itemRecords_(db, semesterId) {
  const records = new Map();
  for (const table of ['Items', 'PersonalItems']) {
    for (const row of db.rows(table)) {
      if (!row.ItemId || row.SemesterId !== semesterId) continue;
      // An ambiguous ID or an ownerless personal row must never be given to a parent.
      records.set(row.ItemId, records.has(row.ItemId) || (table === 'PersonalItems' && !row.StudentId)
        ? null : {table, row});
    }
  }
  return records;
}

function items_(db, semesterId) {
  return [...itemRecords_(db, semesterId).values()].filter(Boolean)
    .map(({row}) => itemData_(row)).filter(item => ['book', 'series'].includes(item.type) && Number.isSafeInteger(item.total) &&
      item.total > 0 && item.total <= (item.type === 'book' ? 100000 : 1000))
    .sort((a, b) => a.order - b.order);
}

function assignedItem_(item, studentId, group, exempt) {
  return item.studentId ? item.studentId === studentId : item.groups.includes(group) && !exempt?.has(item.id);
}

function requiredTotal_(item) {
  return item.total - (item.excludedEpisodes?.length || 0);
}

function assignedEpisode_(item, episode) {
  return Number.isSafeInteger(episode) && episode >= 1 && episode <= item.total &&
    !item.excludedEpisodes?.includes(episode);
}

function events_(db, semesterId, studentIds) {
  const rows = db.rows('Progress').filter(row => row.SemesterId === semesterId && studentIds.has(row.StudentId));
  const voided = new Set(rows.map(row => row.VoidsEventId).filter(Boolean));
  const duplicateCounts = new Map();
  return rows.filter(row => row.Kind !== 'void').map(row => {
    const timestamp = row.Timestamp instanceof Date ? row.Timestamp.toISOString() : clean_(row.Timestamp);
    const date = sheetDay_(db, row.Date);
    let id = row.EventId;
    if (!id) {
      const hash = digest_(JSON.stringify([timestamp, date, row.StudentId, semesterId, row.ItemId,
        row.Kind, row.Value, row.Action, row.Source])).replace(/=+$/, '');
      const duplicate = (duplicateCounts.get(hash) || 0) + 1;
      duplicateCounts.set(hash, duplicate);
      id = 'legacy-' + hash + '-' + duplicate;
    }
    return {id, timestamp, date, studentId: row.StudentId, itemId: row.ItemId, kind: row.Kind,
      value: Number(row.Value), action: row.Action, source: row.Source, requestId: row.RequestId, row: row._row};
  }).filter(event => !voided.has(event.id) && ['page', 'finish', 'episode'].includes(event.kind))
    .sort((a, b) => (Date.parse(a.timestamp) || 0) - (Date.parse(b.timestamp) || 0) || a.row - b.row);
}

function state_(item, events, trackActivity = false) {
  let page = 0;
  let finished = false;
  let completedDate = '';
  let episodeCount = 0;
  const episodes = {};
  const updates = [];
  let lastDate = '';
  const required = requiredTotal_(item);
  for (const event of events) {
    const wasFinished = finished;
    if (item.type === 'book' && event.action === 'add' && (event.kind === 'page' || event.kind === 'finish')) {
      page = event.kind === 'finish' ? item.total : Math.max(0, Math.min(event.value, item.total));
      finished = page === item.total;
    } else if (item.type === 'series' && event.kind === 'episode' && ['add', 'remove'].includes(event.action) &&
        assignedEpisode_(item, event.value)) {
      const marked = Object.prototype.hasOwnProperty.call(episodes, event.value);
      if (event.action === 'remove' && marked) {
        delete episodes[event.value];
        episodeCount--;
      } else if (event.action === 'add') {
        episodes[event.value] = event.date;
        if (!marked) episodeCount++;
      }
      finished = episodeCount === required;
    } else {
      continue;
    }
    if (event.date > lastDate) lastDate = event.date;
    if (trackActivity) {
      if (wasFinished !== finished) completedDate = finished ? event.date : '';
      updates.push({date: event.date, amount: item.type === 'book' ? page : episodeCount});
    }
  }
  const state = {page, finished, episodes, lastDate};
  if (trackActivity) Object.assign(state, {completedDate, updates});
  return state;
}

function childItems_(items, studentId, group, events, admin, exempt) {
  const byItem = new Map();
  events.forEach(event => {
    if (!byItem.has(event.itemId)) byItem.set(event.itemId, []);
    byItem.get(event.itemId).push(event);
  });
  return items.filter(item => {
    const assigned = assignedItem_(item, studentId, group, exempt);
    if (item.studentId && !assigned) return false;
    return admin ? assigned || byItem.has(item.id) || exempt?.has(item.id) : assigned && !item.archived;
  }).map(item => {
    const log = (byItem.get(item.id) || [])
      .filter(event => event.kind !== 'episode' || assignedEpisode_(item, event.value))
      .map(({row, studentId, itemId, ...entry}) => entry);
    const data = {id: item.id, title: item.title, type: item.type, total: item.total,
      excludedEpisodes: item.excludedEpisodes, log, ...state_(item, log)};
    if (item.studentId) data.personal = true;
    if (admin) {
      data.archived = item.archived;
      data.assigned = assignedItem_(item, studentId, group, exempt);
      data.exempt = !item.studentId && Boolean(exempt?.has(item.id));
      data.canExempt = !item.studentId && item.groups.includes(group) && !item.archived;
      data.studentId = item.studentId;
    }
    return data;
  });
}

function pastTerms_(db, semesters, today) {
  const activated = new Set(db.rows('Audit').filter(row =>
    row.Action === 'startSemester' || row.Action === 'saveSemester').flatMap(row => {
    try {
      const details = JSON.parse(row.Details);
      return details.active ? [details.semesterId] : [];
    } catch (_) { return []; }
  }));
  const currentId = current_(db, semesters)?.id;
  return semesters.filter(semester => semester.id !== currentId &&
    (semester.start <= today || activated.has(semester.id) ||
      db.rows('Progress').some(row => row.SemesterId === semester.id)))
    .sort((a, b) => b.start.localeCompare(a.start));
}

function home_(db, students) {
  const today = isoDay_(new Date(), db.zone);
  const semesters = semesters_(db);
  const semester = current_(db, semesters);
  const roster = semester ? roster_(db, semester.id) : [];
  const items = semester ? items_(db, semester.id) : [];
  const events = semester ? events_(db, semester.id, new Set(students.map(student => student.StudentId))) : [];
  const exemptions = semester ? exemptions_(db, semester.id) : new Map();
  const past = pastTerms_(db, semesters, today);
  return {
    today,
    semester: semester && {id: semester.id, name: semester.name},
    children: students.map(student => {
      const group = roster.find(row => row.StudentId === student.StudentId)?.Group || '';
      const history = past.filter(s =>
        db.rows('StudentSemesters').some(row => row.StudentId === student.StudentId && row.SemesterId === s.id) ||
        db.rows('PersonalItems').some(row => row.StudentId === student.StudentId && row.SemesterId === s.id && row.ItemId))
        .map(s => ({id: s.id, name: s.name}));
      return {id: student.StudentId, name: student.FullName, group,
        items: childItems_(items, student.StudentId, group, events.filter(event => event.studentId === student.StudentId),
          false, exemptions.get(student.StudentId)), history};
    })
  };
}

function history_(db, students, req) {
  const student = students.find(row => row.StudentId === id_(req.studentId));
  check_(student, 'forbidden');
  const semesterId = id_(req.semesterId);
  const semester = pastTerms_(db, semesters_(db), isoDay_(new Date(), db.zone)).find(s => s.id === semesterId);
  check_(semester, 'unavailable');
  const group = roster_(db, semester.id).find(row => row.StudentId === student.StudentId)?.Group || '';
  const items = items_(db, semester.id);
  check_(group || items.some(item => item.studentId === student.StudentId), 'unavailable');
  const events = events_(db, semester.id, new Set([student.StudentId]));
  return {items: childItems_(items, student.StudentId, group, events, false, exemptions_(db, semester.id).get(student.StudentId))};
}

function progressValues_(item, req, parent) {
  const kind = req.kind;
  const action = req.operation;
  if (item.type === 'book') {
    check_((kind === 'page' || kind === 'finish') && action === 'add');
    const page = kind === 'finish' ? item.total : int_(req.value, 0, parent ? 100000 : item.total);
    return {kind, action, value: Math.min(page, item.total)};
  }
  check_(kind === 'episode' && ['add', 'remove'].includes(action));
  check_(assignedEpisode_(item, req.value), 'unavailable');
  return {kind, action, value: req.value};
}

function logProgress_(db, students, req) {
  const studentId = id_(req.studentId);
  check_(students.some(student => student.StudentId === studentId), 'forbidden');
  const itemId = id_(req.itemId);
  const requestId = id_(req.requestId);
  const semesterId = id_(req.semesterId);
  const item = items_(db, semesterId).find(entry => entry.id === itemId);
  check_(!item?.studentId || item.studentId === studentId, 'unavailable');
  const existing = db.rows('Progress').find(row => row.StudentId === studentId && row.ItemId === itemId &&
    row.SemesterId === semesterId && row.Source === 'parent' && row.RequestId === requestId);
  if (existing) return {date: sheetDay_(db, existing.Date), eventId: existing.EventId, kind: existing.Kind, value: Number(existing.Value)};
  check_(current_(db)?.id === semesterId, 'semester_changed');
  const group = roster_(db, semesterId).find(row => row.StudentId === studentId)?.Group;
  const exempt = exemptions_(db, semesterId).get(studentId);
  check_(item && !item.archived && assignedItem_(item, studentId, group, exempt), 'unavailable');
  const {kind, action, value} = progressValues_(item, req, true);
  const now = new Date();
  const date = isoDay_(now, db.zone);
  const eventId = uid_();
  write_(db, 'Progress', [now.toISOString(), date, studentId, semesterId, itemId, kind, value, action, 'parent', eventId, requestId, '']);
  return {date, eventId, kind, value};
}

function semester_(db, req) {
  const semesters = semesters_(db);
  const semester = req.semesterId ? semesters.find(s => s.id === id_(req.semesterId)) : current_(db, semesters);
  check_(!req.semesterId || semester, 'unavailable');
  return semester;
}

function overview_(db, semester, includeProgress) {
  if (!semester) return [];
  const today = isoDay_(new Date(), db.zone);
  const roster = new Map(roster_(db, semester.id).map(row => [row.StudentId, row.Group]));
  const items = items_(db, semester.id);
  items.forEach(item => {
    if (item.studentId && !roster.has(item.studentId)) roster.set(item.studentId, '');
  });
  const events = events_(db, semester.id, new Set(roster.keys()));
  const exemptions = exemptions_(db, semester.id);
  const byStudent = new Map();
  events.forEach(event => {
    if (!byStudent.has(event.studentId)) byStudent.set(event.studentId, []);
    byStudent.get(event.studentId).push(event);
  });
  return db.rows('Students').filter(row => roster.has(row.StudentId)).map(row => {
    const group = roster.get(row.StudentId);
    const log = byStudent.get(row.StudentId) || [];
    const records = childItems_(items, row.StudentId, group, log, includeProgress, exemptions.get(row.StudentId));
    const assigned = includeProgress ? records.filter(item => item.assigned && !item.archived) : records;
    const lastDate = assigned.reduce((max, item) => item.lastDate > max ? item.lastDate : max, '');
    const student = {id: row.StudentId, name: row.FullName, group, active: bool_(row.Active),
      finished: assigned.filter(item => item.finished).length, total: assigned.length, lastDate,
      days: lastDate ? Math.max(0, Math.round((Date.parse(today) - Date.parse(lastDate)) / DAY_MS)) : null};
    if (includeProgress) {
      student.items = records.filter(item => !item.exempt && item.log.length).map(({title, type, total, excludedEpisodes, log}) => ({
        title, type, total, excludedEpisodes, log: log.map(({date, kind, value, action}) => ({date, kind, value, action}))
      }));
    }
    return student;
  });
}

function weeklySheetRows_(db, semester) {
  const start = Date.parse(dateInput_(semester.start));
  const end = Date.parse(dateInput_(semester.end));
  check_(end >= start, 'invalid_dates');
  const weekMs = DAY_MS * 7;
  const weekIndex = date => {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(date) : NaN;
    return day >= start && day <= end && new Date(day).toISOString().slice(0, 10) === date
      ? Math.floor((day - start) / weekMs) : -1;
  };
  const weeks = Array.from({length: Math.floor((end - start) / weekMs) + 1}, (_, index) => {
    const first = start + weekMs * index;
    return [index + 1, new Date(first).toISOString().slice(0, 10),
      new Date(Math.min(first + DAY_MS * 6, end)).toISOString().slice(0, 10)];
  });
  const groups = new Map(db.groups.map(group => [group, [WEEKLY_REPORT_COLUMNS]]));
  const students = overview_(db, semester, true).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  for (const student of students) {
    if (!student.group) continue;
    if (!groups.has(student.group)) groups.set(student.group, [WEEKLY_REPORT_COLUMNS]);
    const rows = groups.get(student.group);
    const activity = weeks.map(() => []);
    for (const item of student.items) {
      const {completedDate, updates} = state_(item, item.log, true);
      const completionWeek = weekIndex(completedDate);
      const lastByWeek = new Map();
      for (const update of updates) {
        const index = weekIndex(update.date);
        if (index >= 0) lastByWeek.set(index, update);
      }
      for (const [index, update] of lastByWeek) {
        const progress = update.amount + ' من ' + requiredTotal_(item) + (item.type === 'book' ? ' صفحة' : ' حلقة');
        activity[index].push([item.title, progress, update.date, completionWeek === index ? completedDate : '']);
      }
    }
    weeks.forEach((week, index) => {
      const entries = activity[index];
      entries.sort((a, b) => a[2].localeCompare(b[2]) || a[0].localeCompare(b[0], 'ar'));
      for (const entry of entries.length ? entries : [['', '', '', '']]) rows.push([student.name, ...week, ...entry]);
    });
  }
  if (!groups.size) groups.set('الإنجازات الأسبوعية', [WEEKLY_REPORT_COLUMNS]);
  return groups;
}

function openWeeklySheet_(db, semester, preferredGroup) {
  check_(semester, 'unavailable');
  const plan = weeklySheetRows_(db, semester);
  const key = 'WeeklyReport:' + semester.id;
  const savedId = clean_(db.settings[key]);
  check_(!savedId || savedId !== db.book.getId(), 'weekly_sheet_access');
  let report;
  try {
    report = savedId ? SpreadsheetApp.openById(savedId) : SpreadsheetApp.create('الإنجازات الأسبوعية - ' + semester.name);
  } catch (_) {
    fail_('weekly_sheet_access');
  }
  if (!savedId) {
    setting_(db, key, report.getId());
    SpreadsheetApp.flush();
  }
  const width = WEEKLY_REPORT_COLUMNS.length;
  function reportWidth(sheet) {
    const header = sheet.getRange(1, 1, 1, Math.min(sheet.getMaxColumns(), width)).getDisplayValues()[0];
    if (WEEKLY_REPORT_COLUMNS.every((name, i) => header[i] === name)) return width;
    if (OLD_WEEKLY_REPORT_COLUMNS.every((name, i) => header[i] === name)) return OLD_WEEKLY_REPORT_COLUMNS.length;
    return 0;
  }
  const used = new Set();
  const tabs = Array.from(plan, ([group, rows]) => {
    const base = group.replace(/[\x00-\x1f\[\]:*?/\\]/g, ' ').trim().slice(0, 90) || 'مجموعة';
    let name = base;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = base + ' (' + i + ')';
    used.add(name.toLowerCase());
    const sheet = report.getSheetByName(name);
    const previousWidth = sheet && sheet.getLastRow() ? reportWidth(sheet) : 0;
    check_(!sheet || !sheet.getLastRow() || previousWidth, 'weekly_sheet_access');
    if (previousWidth && previousWidth < width && sheet.getMaxColumns() > previousWidth) {
      const nextColumns = Math.min(width, sheet.getMaxColumns()) - previousWidth;
      const extra = sheet.getRange(1, previousWidth + 1, sheet.getLastRow(), nextColumns);
      check_(!extra.getFormulas().some(row => row.some(Boolean)) &&
        !extra.getValues().some(row => row.some(value => value !== '')), 'weekly_sheet_access');
    }
    return {group, name, rows, sheet, previousWidth};
  });

  const initialTabs = report.getSheets();
  let blank = initialTabs.length === 1 && !initialTabs[0].getLastRow() &&
    !used.has(initialTabs[0].getName().toLowerCase()) ? initialTabs[0] : null;
  for (const tab of tabs) {
    if (!tab.sheet) {
      tab.sheet = blank ? blank.setName(tab.name) : report.insertSheet(tab.name);
      blank = null;
    }
    const sheet = tab.sheet;
    if (sheet.isSheetHidden()) sheet.showSheet();
    const columnsNeeded = width - sheet.getMaxColumns();
    if (columnsNeeded > 0) sheet.insertColumnsAfter(sheet.getMaxColumns(), columnsNeeded);
    const needed = tab.rows.length - sheet.getMaxRows();
    if (needed > 0) sheet.insertRowsAfter(sheet.getMaxRows(), needed);
    const lastRow = sheet.getLastRow();
    const extra = lastRow - tab.rows.length;
    if (tab.previousWidth !== width) {
      sheet.setRightToLeft(true).setFrozenRows(1);
      [215, 90, 125, 125, 350, 210, 125, 125].forEach((size, i) => sheet.setColumnWidth(i + 1, size));
      sheet.getRange(1, 1, 1, width).setFontWeight('bold').setBackground('#eeeeee');
    }
    sheet.getRange(1, 1, tab.rows.length, width).setValues(tab.rows.map(row => row.map(literal_)));
    if (extra > 0) sheet.getRange(tab.rows.length + 1, 1, extra, width).clearContent();
  }
  for (const sheet of initialTabs) {
    if (used.has(sheet.getName().toLowerCase())) continue;
    const previousWidth = reportWidth(sheet);
    if (!previousWidth) continue;
    if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, previousWidth).clearContent();
    if (!sheet.isSheetHidden()) sheet.hideSheet();
  }
  const tab = tabs.find(entry => entry.group === preferredGroup) || tabs[0];
  return {url: report.getUrl() + '#gid=' + tab.sheet.getSheetId()};
}

function adminStudent_(db, semester, studentId) {
  const student = db.rows('Students').find(row => row.StudentId === studentId);
  check_(student, 'unavailable');
  const group = semester ? roster_(db, semester.id).find(row => row.StudentId === studentId)?.Group || '' : '';
  const events = semester ? events_(db, semester.id, new Set([studentId])) : [];
  const today = isoDay_(new Date(), db.zone);
  const items = semester ? childItems_(items_(db, semester.id), studentId, group, events, true,
    exemptions_(db, semester.id).get(studentId)) : [];
  const lastDate = items.filter(item => !item.exempt).reduce((max, item) => item.lastDate > max ? item.lastDate : max, '');
  return {id: studentId, name: student.FullName, familyId: student.FamilyId, group, today, lastDate,
    groups: db.rows('StudentSemesters').filter(row => row.StudentId === studentId)
      .map(row => ({semesterId: row.SemesterId, group: row.Group})),
    days: lastDate ? Math.max(0, Math.round((Date.parse(today) - Date.parse(lastDate)) / DAY_MS)) : null,
    items};
}

function adminData_(db, semester) {
  const currentId = current_(db)?.id || '';
  const roster = semester ? new Map(roster_(db, semester.id).map(row => [row.StudentId, row.Group])) : new Map();
  return {groups: db.groups, zone: db.zone, today: isoDay_(new Date(), db.zone), currentId, personalItemsSupported: true, curriculumExceptionsSupported: true,
    semesters: semesters_(db).map(s => ({...s, current: s.id === currentId})),
    items: semester ? items_(db, semester.id) : [],
    students: db.rows('Students').filter(row => row.StudentId).map(row => ({
      id: row.StudentId, name: row.FullName, familyId: row.FamilyId, active: bool_(row.Active),
      notes: row.Notes, group: roster.get(row.StudentId) || ''
    }))};
}

function setRoster_(db, studentId, semesterId, value) {
  const rows = roster_(db, semesterId).filter(row => row.StudentId === studentId);
  const group = string_(value, 40, true);
  if (group) {
    check_(db.groups.includes(group) || rows[0]?.Group === group, 'invalid_group');
    write_(db, 'StudentSemesters', [studentId, semesterId, group], rows[0]?._row);
  } else if (rows[0]) {
    db.book.getSheetByName('StudentSemesters').getRange(rows[0]._row, 1, 1, 3).clearContent();
  }
}

function saveStudent_(db, req) {
  const student = req.id ? db.rows('Students').find(row => row.StudentId === id_(req.id)) : null;
  check_(!req.id || student, 'unavailable');
  const id = student?.StudentId || uid_();
  const name = string_(req.name, 160);
  check_(normalizeName_(name).split(' ').length >= 2, 'short_name');
  const family = req.familyId ? id_(req.familyId) : student?.FamilyId || uid_();
  const notes = string_(req.notes, 1500, true);
  check_(typeof req.active === 'boolean');
  const semester = req.semesterId ? semester_(db, req) : null;
  const oldGroup = semester && roster_(db, semester.id).find(row => row.StudentId === id)?.Group;
  const group = string_(req.group, 40, true);
  if (semester && group) check_(db.groups.includes(group) || oldGroup === group, 'invalid_group');
  const moved = student && student.FamilyId !== family;
  const version = familyVersion_(db, family) + (moved ? 1 : 0);
  if (moved) {
    setFamilyVersion_(db, student.FamilyId, familyVersion_(db, student.FamilyId) + 1, [id]);
    setFamilyVersion_(db, family, version);
  }
  write_(db, 'Students', [id, name, family, version, req.active, notes], student?._row);
  if (semester) setRoster_(db, id, semester.id, group);
  audit_(db, 'saveStudent', {id, semesterId: semester?.id, group});
  return {id};
}

function bulkStudents_(db, req) {
  const semester = req.semesterId ? semester_(db, req) : null;
  check_(Array.isArray(req.students) && req.students.length > 0 && req.students.length <= 200);
  const rows = req.students.map(entry => {
    check_(entry && typeof entry === 'object');
    const name = string_(entry.name, 160);
    check_(normalizeName_(name).split(' ').length >= 2, 'short_name');
    const group = string_(entry.group, 40, true);
    check_(!group || (semester && db.groups.includes(group)), 'invalid_group');
    const family = entry.familyId ? id_(entry.familyId) : uid_();
    return {id: uid_(), name, group, family};
  });
  appendRows_(db, 'Students', rows.map(row => [row.id, row.name, row.family, familyVersion_(db, row.family), true, '']));
  if (semester) appendRows_(db, 'StudentSemesters',
    rows.filter(row => row.group).map(row => [row.id, semester.id, row.group]));
  audit_(db, 'bulkStudents', {ids: rows.map(row => row.id), semesterId: semester?.id});
  return {count: rows.length};
}

function deleteStudent_(db, req) {
  const student = db.rows('Students').find(row => row.StudentId === id_(req.id));
  check_(student, 'unavailable');
  check_(!db.rows('Progress').some(row => row.StudentId === student.StudentId) &&
    !db.rows('StudentSemesters').some(row => row.StudentId === student.StudentId) &&
    !db.rows('PersonalItems').some(row => row.StudentId === student.StudentId && row.ItemId), 'has_history');
  // Advance siblings first so removing the row cannot roll the family version back.
  setFamilyVersion_(db, student.FamilyId, familyVersion_(db, student.FamilyId) + 1, [student.StudentId]);
  db.book.getSheetByName('Students').deleteRow(student._row);
  audit_(db, 'deleteStudent', {id: student.StudentId});
  return {};
}

function setFamilyVersion_(db, family, version, excluded = []) {
  const sheet = db.book.getSheetByName('Students');
  db.rows('Students').filter(row => row.FamilyId === family && !excluded.includes(row.StudentId)).forEach(row =>
    sheet.getRange(row._row, 4).setValue(version));
}

function groupSiblings_(db, req) {
  check_(Array.isArray(req.ids) && req.ids.length >= 2 && req.ids.length <= 100);
  const ids = [...new Set(req.ids.map(id_))];
  const students = db.rows('Students');
  const group = ids.map(id => students.find(row => row.StudentId === id));
  check_(group.every(Boolean) && group.length >= 2, 'unavailable');
  const family = req.familyId ? id_(req.familyId) : group[0].FamilyId;
  check_(family && group.some(row => row.FamilyId === family));
  const affected = [...new Set(group.map(row => row.FamilyId).concat(family))].filter(Boolean);
  const version = Math.max(...affected.map(value => familyVersion_(db, value))) + 1;
  affected.forEach(value => setFamilyVersion_(db, value, version, ids));
  const sheet = db.book.getSheetByName('Students');
  group.forEach(row => sheet.getRange(row._row, 3, 1, 2).setValues([[family, version]]));
  audit_(db, 'groupSiblings', {ids, family});
  return {};
}

function saveItem_(db, semester, req) {
  check_(semester, 'unavailable');
  const items = items_(db, semester.id);
  const record = req.id ? itemRecords_(db, semester.id).get(id_(req.id)) : null;
  check_(!req.id || record, 'unavailable');
  const existing = record?.row;
  const requestedStudent = req.studentId ? id_(req.studentId) : '';
  check_(!existing || !requestedStudent || requestedStudent === existing.StudentId, 'unavailable');
  const studentId = existing ? existing.StudentId || '' : requestedStudent;
  const title = string_(req.title, 180);
  check_(['book', 'series'].includes(req.type));
  const groups = studentId ? [] : groupList_(req.groups);
  check_(groups.every(group => db.groups.includes(group) || (existing && list_(existing.Groups).includes(group))), 'invalid_group');
  if (studentId && !existing) check_(db.rows('Students').some(row => row.StudentId === studentId), 'unavailable');
  const total = int_(req.total, 1, req.type === 'book' ? 100000 : 1000);
  const order = existing ? Number(existing.Order) || 0 : Math.max(0, ...items.map(item => item.order)) + 1;
  if (existing && req.type !== existing.Type) {
    check_(!db.rows('Progress').some(row => row.ItemId === existing.ItemId), 'has_history');
  }
  const id = existing?.ItemId || uid_();
  const table = studentId ? 'PersonalItems' : 'Items';
  let excluded = [];
  if (req.type === 'series') {
    if (req.excludedEpisodes === undefined) excluded = episodeExclusions_(existing?.ExcludedEpisodes, total);
    else {
      check_(Array.isArray(req.excludedEpisodes) && req.excludedEpisodes.length <= 1000, 'invalid_episode_exclusions');
      excluded = [...new Set(req.excludedEpisodes)].sort((a, b) => a - b);
      check_(excluded.length < total && excluded.every(episode =>
        Number.isSafeInteger(episode) && episode >= 1 && episode <= total), 'invalid_episode_exclusions');
    }
  }
  write_(db, table, [id, semester.id, studentId || JSON.stringify(groups), req.type, title, total, order,
    typeof req.archived === 'boolean' ? req.archived : bool_(existing?.Archived), JSON.stringify(excluded)], existing?._row);
  audit_(db, 'saveItem', {id, semesterId: semester.id, studentId});
  return {id};
}

function reorderItems_(db, semester, req) {
  check_(semester && Array.isArray(req.ids) && req.ids.length <= 500);
  const items = items_(db, semester.id);
  const ids = req.ids.map(id_);
  check_(ids.length === items.length && new Set(ids).size === ids.length &&
    ids.every(id => items.some(item => item.id === id)), 'unavailable');
  const records = itemRecords_(db, semester.id);
  ids.forEach((id, i) => {
    const {row, table} = records.get(id);
    if (Number(row.Order) !== i + 1) db.book.getSheetByName(table).getRange(row._row, 7).setValue(i + 1);
  });
  audit_(db, 'reorderItems', {semesterId: semester.id, ids});
  return {};
}

function copyItems_(db, source, target) {
  check_(source !== target && semesters_(db).some(semester => semester.id === source), 'unavailable');
  const existing = items_(db, target);
  const order = Math.max(0, ...existing.map(item => item.order));
  const rows = items_(db, source).filter(item => !item.archived && !item.studentId);
  appendRows_(db, 'Items', rows.map((item, i) => [uid_(), target, JSON.stringify(item.groups),
    item.type, item.title, item.total, order + i + 1, false, JSON.stringify(item.excludedEpisodes)]));
  return rows.length;
}

function makeCurrent_(db, semesterId) {
  const sheet = db.book.getSheetByName('Semesters');
  db.rows('Semesters').filter(row => row.SemesterId).forEach(row =>
    sheet.getRange(row._row, 5).setValue(row.SemesterId === semesterId));
  setting_(db, 'CurrentSemesterId', semesterId);
}

function semesterFields_(req) {
  const name = string_(req.name, 120);
  const start = dateInput_(req.start);
  const end = dateInput_(req.end);
  check_(end >= start, 'invalid_dates');
  return {name, start, end};
}

function saveSemester_(db, semester, req) {
  check_(semester, 'unavailable');
  const {name, start, end} = semesterFields_(req);
  const row = db.rows('Semesters').find(entry => entry.SemesterId === semester.id);
  write_(db, 'Semesters', [semester.id, name, start, end, current_(db)?.id === semester.id], row._row);
  if (req.makeCurrent === true) makeCurrent_(db, semester.id);
  audit_(db, 'saveSemester', {semesterId: semester.id, active: req.makeCurrent === true});
  return {id: semester.id};
}

function startSemester_(db, req) {
  const {name, start, end} = semesterFields_(req);
  const previous = req.sourceId ? id_(req.sourceId) : '';
  check_(!previous || semesters_(db).some(semester => semester.id === previous), 'unavailable');
  check_(Array.isArray(req.roster) && req.roster.length <= 200);
  const students = new Set(db.rows('Students').map(row => row.StudentId));
  const oldGroups = new Map(roster_(db, previous).map(row => [row.StudentId, row.Group]));
  const id = uid_();
  const seen = new Set();
  const roster = req.roster.map(row => {
    check_(row && typeof row === 'object');
    const student = id_(row.studentId);
    const group = string_(row.group, 40);
    check_(students.has(student) && !seen.has(student));
    check_(db.groups.includes(group) || oldGroups.get(student) === group, 'invalid_group');
    seen.add(student);
    return [student, id, group];
  });
  const activate = !current_(db) || req.makeCurrent === true;
  write_(db, 'Semesters', [id, name, start, end, false]);
  appendRows_(db, 'StudentSemesters', roster);
  if (previous && req.copyItems === true) copyItems_(db, previous, id);
  if (activate) {
    // The Semesters table was read before insertion, so explicitly mark the new row.
    makeCurrent_(db, id);
    const sheet = db.book.getSheetByName('Semesters');
    sheet.getRange(sheet.getLastRow(), 5).setValue(true);
  }
  audit_(db, 'startSemester', {semesterId: id, previous, count: roster.length, active: activate});
  return {id};
}

function setItemExemption_(db, semester, req) {
  const studentId = id_(req.studentId);
  const itemId = id_(req.itemId);
  check_(semester && typeof req.exempt === 'boolean' &&
    db.rows('Students').some(row => row.StudentId === studentId), 'unavailable');
  const item = items_(db, semester.id).find(entry => entry.id === itemId);
  check_(item && !item.studentId, 'unavailable');
  const group = roster_(db, semester.id).find(row => row.StudentId === studentId)?.Group;
  if (req.exempt) check_(!item.archived && assignedItem_(item, studentId, group), 'unavailable');
  const existing = db.rows('ItemExemptions').find(row =>
    row.StudentId === studentId && row.SemesterId === semester.id && row.ItemId === itemId);
  if (Boolean(existing && bool_(existing.Exempt)) !== req.exempt) {
    write_(db, 'ItemExemptions', [studentId, semester.id, itemId, req.exempt], existing?._row);
    audit_(db, 'setItemExemption', {studentId, semesterId: semester.id, itemId, exempt: req.exempt});
  }
  return {};
}

function adminProgress_(db, req) {
  const semester = semester_(db, req);
  const studentId = id_(req.studentId);
  const itemId = id_(req.itemId);
  check_(semester && db.rows('Students').some(row => row.StudentId === studentId), 'unavailable');
  const item = items_(db, semester.id).find(entry => entry.id === itemId);
  check_(item && (!item.studentId || item.studentId === studentId), 'unavailable');
  const mode = req.mode;
  check_(['add', 'edit', 'delete'].includes(mode));
  const log = events_(db, semester.id, new Set([studentId])).filter(entry => entry.itemId === itemId);
  const before = mode !== 'add' && log.find(entry => entry.id === id_(req.eventId));
  check_(mode === 'add' || before, 'unavailable');
  const group = roster_(db, semester.id).find(row => row.StudentId === studentId)?.Group;
  const exempt = exemptions_(db, semester.id).get(studentId);
  check_(before || (!exempt?.has(itemId) && (assignedItem_(item, studentId, group) || log.length)), 'unavailable');
  const now = new Date();
  const date = mode === 'delete' ? isoDay_(now, db.zone) : dateInput_(req.date);
  const {kind, value, action} = mode === 'delete' ? {kind: 'void', value: '', action: 'remove'} : progressValues_(item, req, false);
  let timestamp = now.toISOString();
  if (mode === 'edit' && before.date === date) timestamp = before.timestamp;
  else if (date !== isoDay_(now, db.zone)) {
    const localTime = Utilities.formatDate(now, db.zone, 'HH:mm:ss.SSS');
    timestamp = Utilities.parseDate(date + ' ' + localTime, db.zone, 'yyyy-MM-dd HH:mm:ss.SSS').toISOString();
  }
  const id = uid_();
  write_(db, 'Progress', [timestamp, date, studentId, semester.id, itemId, kind, value,
    action, 'admin', id, '', before ? before.id : '']);
  audit_(db, 'progress:' + mode, {studentId, semesterId: semester.id, itemId,
    before: before || null, after: {id, date, kind, value, action}});
  return {id};
}

function csvCell_(value) {
  const text = clean_(value);
  return '"' + (/^[=+\-@\t\r]/.test(text) ? "'" : '') + text.replace(/"/g, '""') + '"';
}

function csv_(db) {
  const rows = db.rows('Students').filter(row => row.StudentId).map(row =>
    ['StudentId', 'FullName', 'FamilyId', 'Active', 'Notes'].map(key => csvCell_(row[key])).join(','));
  return 'StudentId,FullName,FamilyId,Active,Notes\r\n' + rows.join('\r\n');
}

function dispatch_(db, action, req) {
  switch (action) {
    case 'register': return register_(db, req);
    case 'adminLogin': return adminLogin_(db, req);
    case 'home': return home_(db, familyAuth_(db, req.token));
    case 'history': return history_(db, familyAuth_(db, req.token), req);
    case 'logProgress': return logProgress_(db, familyAuth_(db, req.token), req);
    case 'logout': familyAuth_(db, req.token); return {};
  }
  supervisorAuth_(db, req.adminToken);
  switch (action) {
    case 'adminData': return adminData_(db, semester_(db, req));
    case 'adminOverview': return overview_(db, semester_(db, req), req.includeProgress === true);
    case 'adminOpenWeeklySheet':
    case 'adminOpenWeeklyActivitySheet':
      return openWeeklySheet_(db, semester_(db, req), string_(req.group, 40, true));
    case 'adminStudent': return adminStudent_(db, semester_(db, req), id_(req.studentId));
    case 'saveStudent': return saveStudent_(db, req);
    case 'bulkStudents': return bulkStudents_(db, req);
    case 'deleteStudent': return deleteStudent_(db, req);
    case 'groupSiblings': return groupSiblings_(db, req);
    case 'setItemExemption': return setItemExemption_(db, semester_(db, req), req);
    case 'saveItem': return saveItem_(db, semester_(db, req), req);
    case 'deleteItem': {
      const semester = semester_(db, req);
      const id = id_(req.id);
      const record = semester && itemRecords_(db, semester.id).get(id);
      check_(record, 'unavailable');
      check_(!db.rows('Progress').some(row => row.ItemId === id && row.SemesterId === semester.id), 'item_has_progress');
      db.book.getSheetByName(record.table).deleteRow(record.row._row);
      audit_(db, action, {id, semesterId: semester.id, title: record.row.Title});
      return {};
    }
    case 'reorderItems': return reorderItems_(db, semester_(db, req), req);
    case 'archiveItem': {
      const semester = semester_(db, req);
      const record = semester && itemRecords_(db, semester.id).get(id_(req.id));
      check_(record && typeof req.archived === 'boolean', 'unavailable');
      db.book.getSheetByName(record.table).getRange(record.row._row, 8).setValue(req.archived);
      audit_(db, action, {id: record.row.ItemId, archived: req.archived});
      return {};
    }
    case 'copyItems': {
      const semester = semester_(db, req);
      check_(semester, 'unavailable');
      const source = id_(req.sourceId);
      const count = copyItems_(db, source, semester.id);
      audit_(db, action, {source, target: semester.id, count});
      return {count};
    }
    case 'startSemester': return startSemester_(db, req);
    case 'saveSemester': return saveSemester_(db, semester_(db, req), req);
    case 'adminProgress': return adminProgress_(db, req);
    case 'saveSettings': {
      const groups = groupList_(req.groups);
      const zone = string_(req.zone, 80);
      check_(zone === 'UTC' || /^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+$/.test(zone), 'invalid_zone');
      try { new Intl.DateTimeFormat('en', {timeZone: zone}).format(); }
      catch (_) { fail_('invalid_zone'); }
      setting_(db, 'GroupList', JSON.stringify(groups));
      setting_(db, 'TimeZone', zone);
      audit_(db, action, {groups, zone});
      return {};
    }
    case 'changePassword': {
      const password = req.password;
      check_(typeof password === 'string' && password.length >= 12 && password.length <= 200 && password.trim(), 'weak_password');
      check_(typeof req.oldPassword === 'string' && req.oldPassword.length <= 200 &&
        equal_(passwordHash_(req.oldPassword, db.settings.AdminSalt), db.settings.AdminHash), 'bad_password');
      savePassword_(db, password);
      audit_(db, action, {});
      return {};
    }
    case 'revokeFamily': {
      const familyId = id_(req.familyId);
      check_(db.rows('Students').some(row => row.FamilyId === familyId), 'unavailable');
      setFamilyVersion_(db, familyId, familyVersion_(db, familyId) + 1);
      audit_(db, action, {familyId});
      return {};
    }
    case 'revokeAll':
      PropertiesService.getScriptProperties().setProperty('PARENT_SECRET', secret_());
      audit_(db, action, {});
      return {};
    case 'exportCsv': return {csv: csv_(db)};
    default: fail_('invalid');
  }
}
