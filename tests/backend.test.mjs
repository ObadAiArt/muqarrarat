import assert from 'node:assert/strict';
import {createHash, createHmac, randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {createContext, runInContext} from 'node:vm';
import {nameParts} from '../js/names.js';

const source = readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');
const env = createContext();
runInContext(source, env);
const normalize = name => env.normalizeName_(name);
const matches = (name, students) => Array.from(env.matchName_(name, students), student => student.FullName);

test('normalizes Arabic variants, spaces, punctuation, and Arabic/Persian digits', () => {
  for (const [input, expected] of [
    ['أحمد إِسْمَاعِيل ٱلـمكيّ', 'احمد اسماعيل المكي'],
    ['هبة هبه يحيى يحيي', 'هبه هبه يحيي يحيي'],
    ['آدم\u00a0  مؤمن\u200bوائل', 'ادم مومن وايل'],
    ['\u200fADEL، ١٢۳۴', 'adel 1234'],
    ['مــحـمّد   عـبد الله', 'محمد عبد الله']
  ]) assert.equal(normalize(input), expected);
});

test('accepts a triple or full name, treats Abdullah variants alike and preserves ambiguity', () => {
  const people = ['أحمد عبد الله هبة النجدي', 'أحمد عبدالله هبه المدني', 'يحيى سالم حسن']
    .map(FullName => ({FullName}));
  assert.deepEqual(matches('احمد عبدالله هبه', people), people.slice(0, 2).map(row => row.FullName));
  assert.deepEqual(matches('أحمد  عبد الله هبة المدني', people), [people[1].FullName]);
  assert.deepEqual(matches('يحيي سَالِم حَسَن', people), [people[2].FullName]);
  assert.deepEqual(matches('احمد عبدالله', people), []);
  assert.deepEqual(matches('احمد', people), []);
});

test('matches the first and last names of short records after stronger matches are exhausted', () => {
  const people = ['أُنْس الرِّئَة', 'عمر عبدالله', 'أحمد سالم الهادي', 'أنس مهند الرئة']
    .map(FullName => ({FullName}));
  assert.deepEqual(matches('  ٱنس\u200bعِماد  الريه  ', people), [people[0].FullName]);
  assert.deepEqual(matches('عُمَر خالد عـبد الله', people), [people[1].FullName]);
  assert.deepEqual(matches('أنس مهند الرئة', people), [people[3].FullName]);
  assert.deepEqual(matches('أحمد صالح الهادي', people), []);
  assert.deepEqual(matches('أُنْس', people), []);
  assert.deepEqual(matches('أنس عماد الرئة', [...people, {FullName: 'انس الريه'}]),
    [people[0].FullName, 'انس الريه']);
});

test('treats a compound given name as one part during lookup and display', () => {
  const FullName = 'عبد القادر التجريبي';
  const students = [{FullName}];
  assert.deepEqual(nameParts(FullName), ['عبد القادر', 'التجريبي']);
  assert.equal(nameParts('عَبْدُ\u00a0القادِر التجريبي')[0], 'عَبْدُ القادِر');
  assert.equal(nameParts('عبدالقادر التجريبي')[0], 'عبدالقادر');
  assert.equal(nameParts('أحمد عبد القادر التجريبي')[0], 'أحمد');
  for (const input of [FullName, 'عبدالقادر التجريبي', 'عبد القادر محمد التجريبي',
    'عَبْدُ القادِر عبد الله التجريبي']) {
    assert.deepEqual(matches(input, students), [FullName]);
  }
  assert.deepEqual(matches('عبد محمد التجريبي', students), []);
});

function sheetMock(name, id) {
  const rows = [];
  let capacity = 40;
  let hidden = false;
  return {
    rows,
    getName: () => name,
    setName(value) { name = value; return this; },
    getSheetId: () => id,
    isSheetHidden: () => hidden,
    showSheet() { hidden = false; },
    hideSheet() { hidden = true; },
    setRightToLeft() { return this; },
    setFrozenRows() { return this; },
    setColumnWidth() {},
    getMaxColumns: () => 26,
    getMaxRows: () => capacity,
    insertRowsAfter(_, count) { capacity += count; },
    getLastRow() {
      return rows.findLastIndex(row => row?.some(value => value != null && value !== '')) + 1;
    },
    deleteRow(row) { rows.splice(row - 1, 1); },
    getRange(row, column, height = 1, width = 1) {
      assert.ok(row >= 1 && row + height - 1 <= capacity);
      const range = {
        setFontWeight: () => range,
        setBackground: () => range,
        setNumberFormat: () => range,
        getValues: () => Array.from({length: height}, (_, i) =>
          Array.from({length: width}, (_, j) => rows[row + i - 1]?.[column + j - 1] ?? '')),
        getDisplayValues: () => range.getValues().map(line => line.map(String)),
        getFormulas: () => range.getValues().map(line => line.map(value =>
          typeof value === 'string' && value.startsWith('=') ? value : '')),
        setValues(values) {
          assert.equal(values.length, height);
          values.forEach((value, i) => {
            assert.equal(value.length, width);
            const line = rows[row + i - 1] ||= [];
            value.forEach((cell, j) => { line[column + j - 1] = cell; });
          });
          return range;
        },
        setValue(value) { range.setValues([[value]]); },
        clearContent() { range.setValues(Array.from({length: height}, () => Array(width).fill(''))); }
      };
      return range;
    }
  };
}

function workbookMock(id) {
  const tabs = [];
  let nextId = 0;
  return {
    getId: () => id,
    getUrl: () => 'https://docs.google.com/spreadsheets/d/' + id + '/edit',
    getSheets: () => [...tabs],
    getSpreadsheetTimeZone: () => 'Asia/Riyadh',
    getSheetByName: name => tabs.find(tab => tab.getName() === name),
    insertSheet(name) {
      const tab = sheetMock(name, nextId++);
      tabs.push(tab);
      return tab;
    },
    deleteSheet(tab) {
      tabs.splice(tabs.indexOf(tab), 1);
    }
  };
}

function fixture() {
  const sheet = workbookMock('test-sheet');
  const reports = new Map();
  const sheets = {get: name => sheet.getSheetByName(name)};
  const properties = new Map();
  const cache = new Map();
  const maps = map => ({getProperty: key => map.get(key), setProperty: (key, value) => map.set(key, value)});
  const context = createContext({
    SpreadsheetApp: {
      getActiveSpreadsheet: () => sheet,
      openById(id) { return id === sheet.getId() ? sheet : reports.get(id); },
      create() {
        const id = 'report-' + (reports.size + 1);
        const report = workbookMock(id);
        report.insertSheet('Sheet1');
        reports.set(id, report);
        return report;
      },
      flush() {}
    },
    PropertiesService: {getScriptProperties: () => maps(properties)},
    CacheService: {getScriptCache: () => ({get: key => cache.get(key), put: (key, value) => cache.set(key, value)})},
    LockService: {getScriptLock: () => ({tryLock: () => true, releaseLock() {}})},
    ContentService: {MimeType: {JSON: 'JSON'}, createTextOutput: body => ({setMimeType: () => body})},
    Utilities: {
      getUuid: randomUUID, Charset: {UTF_8: 'UTF-8'}, DigestAlgorithm: {SHA_256: 'sha256'},
      computeDigest: (algorithm, value) => createHash(algorithm).update(value).digest(),
      computeHmacSha256Signature: (value, key) => createHmac('sha256', key).update(value).digest(),
      base64EncodeWebSafe: value => Buffer.from(value).toString('base64url'),
      base64DecodeWebSafe: value => Buffer.from(value, 'base64url'),
      newBlob: value => ({getDataAsString: () => Buffer.from(value).toString('utf8')}),
      formatDate(value, zone, pattern) {
        const parts = new Intl.DateTimeFormat('en-CA', {timeZone: zone, year: 'numeric', month: '2-digit',
          day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'})
          .formatToParts(value);
        const p = Object.fromEntries(parts.map(part => [part.type, part.value]));
        return pattern === 'HH:mm:ss.SSS' ? `${p.hour}:${p.minute}:${p.second}.000` : `${p.year}-${p.month}-${p.day}`;
      },
      parseDate: value => new Date(value.replace(' ', 'T') + '+03:00'),
      sleep() {}
    },
    Date, console
  });
  const password = 'local test password only';
  runInContext(source.replace("const initialPassword = ''", 'const initialPassword = ' + JSON.stringify(password)), context);
  context.setup();
  const post = (action, fields) => JSON.parse(context.doPost({postData: {contents: JSON.stringify({action, ...fields})}}));
  const ok = (action, fields) => {
    const reply = post(action, fields);
    assert.equal(reply.ok, true, action + ': ' + JSON.stringify(reply));
    return reply.data;
  };
  const {token: adminToken} = ok('adminLogin', {password, deviceId: 'desk'});
  const admin = (action, fields) => ok(action, {adminToken, ...fields});
  return {context, sheet, sheets, reports, cache, password, post, ok, admin, adminToken};
}

test('setup is empty, idempotent and contains a password hash and distinct token secrets', () => {
  const {context, sheets, password, post, admin} = fixture();
  for (const name of ['Students', 'Semesters', 'StudentSemesters', 'Items', 'PersonalItems', 'Progress', 'Audit']) {
    assert.equal(sheets.get(name).getLastRow(), 1);
  }
  assert.ok(!JSON.stringify(sheets.get('Settings').rows).includes(password));
  const before = JSON.stringify(sheets.get('Settings').rows);
  context.setup();
  assert.equal(JSON.stringify(sheets.get('Settings').rows), before);
  assert.deepEqual(admin('adminData').students, []);
  assert.equal(post('home', {token: 'bad'}).error, 'unauthorized');
  assert.equal(post('adminLogin', {deviceId: 'wrongdesk', password: 'wrong'}).error, 'bad_password');
});

test('family scope, idempotent writes, dated edits, archive, roster copy and revocation', () => {
  const {admin, adminToken, post, ok, sheets, password} = fixture();
  const {id: firstTerm} = admin('startSemester', {name: 'الفصل الأول', start: '2021-01-01', end: '2021-06-30', roster: []});
  const student = (name, familyId, group, active = true) => admin('saveStudent',
    {name, familyId, group, active, semesterId: firstTerm}).id;
  const first = student('أحمد عبد الله هبة النجدي', 'familyA', 'أشبال');
  const sibling = student('مازن وليد حسن', 'familyA', 'فتيان 1');
  const outsider = student('أحمد عبدالله هبه المدني', 'familyB', 'أشبال');
  student('طالب غير نشط', 'familyC', 'أشبال', false);
  assert.equal(post('register', {name: 'طالب غير نشط', deviceId: 'phone'}).error, 'name_unknown');
  assert.equal(post('register', {name: 'احمد عبدالله هبه', deviceId: 'phone'}).error, 'name_ambiguous');

  const {token, names} = ok('register', {name: 'احمد عبدالله هبه النجدي', deviceId: 'phone'});
  const tokenB = ok('register', {name: 'احمد عبدالله هبه المدني', deviceId: 'phoneB'}).token;
  assert.deepEqual(names, ['أحمد عبد الله هبة النجدي', 'مازن وليد حسن']);
  assert.deepEqual(ok('home', {token}).children.map(child => child.id), [first, sibling]);
  assert.equal(post('adminData', {adminToken: token}).error, 'unauthorized');
  assert.equal(post('home', {token: adminToken}).error, 'unauthorized');

  const saveItem = (title, type, total) => admin('saveItem', {semesterId: firstTerm, title, type, total, groups: ['أشبال', 'فتيان 1']}).id;
  const book = saveItem('كتاب', 'book', 120);
  const series = saveItem('سلسلة', 'series', 6);
  const payload = (requestId, itemId, kind, value, operation = 'add') =>
    ({token, studentId: first, semesterId: firstTerm, requestId, itemId, kind, value, operation});
  const entry = payload('book1', book, 'page', 30);
  assert.equal(post('logProgress', {...entry, studentId: outsider}).error, 'forbidden');
  const recorded = ok('logProgress', entry);
  assert.deepEqual(ok('logProgress', entry), recorded);
  assert.equal(sheets.get('Progress').getLastRow(), 2);
  assert.match(recorded.date, /^\d{4}-\d{2}-\d{2}$/);
  ok('logProgress', payload('book2', book, 'finish', 120));
  ok('logProgress', payload('book3', book, 'page', 40));
  const add = ok('logProgress', payload('series1', series, 'episode', 2));
  ok('logProgress', payload('series2', series, 'episode', 2, 'remove'));
  const detail = () => admin('adminStudent', {studentId: first, semesterId: firstTerm}).items;
  assert.equal(detail()[0].page, 40);
  assert.equal(detail()[0].finished, false);
  assert.deepEqual(detail()[1].episodes, {});
  const overview = admin('adminOverview', {semesterId: firstTerm});
  const report = admin('adminOverview', {semesterId: firstTerm, includeProgress: true});
  assert.deepEqual(report.map(({items, ...student}) => student), overview);
  assert.deepEqual(report.find(row => row.id === first).items[0].log,
    detail()[0].log.map(({date, kind, value, action}) => ({date, kind, value, action})));
  assert.equal(post('adminOverview', {adminToken: token, semesterId: firstTerm, includeProgress: true}).error, 'unauthorized');
  const progress = {studentId: first, semesterId: firstTerm, itemId: series};
  const {id: corrected} = admin('adminProgress', {...progress, mode: 'edit', eventId: add.eventId,
    date: '2021-03-10', kind: 'episode', value: 3, operation: 'add'});
  assert.equal(detail()[1].episodes[3], '2021-03-10');
  admin('adminProgress', {...progress, mode: 'delete', eventId: corrected});
  assert.deepEqual(detail()[1].episodes, {});
  assert.ok(sheets.get('Audit').rows.filter(row => row[2]?.startsWith('progress:')).length === 2);
  admin('archiveItem', {id: series, semesterId: firstTerm, archived: true});
  assert.equal(detail()[1].archived, true);
  assert.equal(ok('home', {token}).children[0].items.length, 1);

  const {id: nextTerm} = admin('startSemester', {name: 'الفصل الثاني', start: '2021-07-01', end: '2021-12-30',
    sourceId: firstTerm, copyItems: true, roster: [{studentId: first, group: 'فتيان 1'}], makeCurrent: true});
  const latest = ok('home', {token});
  assert.equal(latest.semester.id, nextTerm);
  assert.equal(latest.children[0].group, 'فتيان 1');
  assert.equal(latest.children[0].items.length, 1);
  assert.notEqual(latest.children[0].items[0].id, book);
  assert.equal(latest.children[1].group, '');
  assert.equal(ok('history', {token, studentId: first, semesterId: firstTerm}).items[0].page, 40);
  assert.equal(post('history', {token, studentId: outsider, semesterId: firstTerm}).error, 'forbidden');
  assert.equal(post('logProgress', payload('late', book, 'page', 55)).error, 'semester_changed');
  assert.deepEqual(ok('logProgress', entry), recorded);

  admin('revokeFamily', {familyId: 'familyA'});
  assert.equal(post('home', {token}).error, 'unauthorized');
  assert.equal(ok('home', {token: tokenB}).children.length, 1);
  admin('revokeAll');
  assert.equal(post('home', {token: tokenB}).error, 'unauthorized');
  admin('changePassword', {oldPassword: password, password: 'rotated test password'});
  assert.equal(post('adminData', {adminToken}).error, 'unauthorized');
});

test('limits failed name registration per device and globally', () => {
  const {post} = fixture();
  for (let i = 0; i < 60; i++) {
    assert.equal(post('register', {name: 'اسم مجهول تمامًا', deviceId: 'phone' + Math.floor(i / 8)}).error, 'name_unknown');
    if (i === 7) assert.equal(post('register', {name: 'اسم آخر مجهول', deviceId: 'phone0'}).error, 'rate_limited');
  }
  assert.equal(post('register', {name: 'اسم مجهول جديد', deviceId: 'fresh'}).error, 'rate_limited');
});

test('opens a private per-semester workbook, refreshes its tabs and rejects parent access', () => {
  const {admin, post, ok, reports, sheets} = fixture();
  const {id: semesterId} = admin('startSemester', {
    name:'الفصل التجريبي', start:'2021-01-01', end:'2021-01-10', roster:[]
  });
  const {id: studentId} = admin('saveStudent', {
    name:'طالب تجريبي', active:true, semesterId, group:'فتيان 1'
  });
  const {id: itemId} = admin('saveItem', {
    semesterId, title:'كتاب تجريبي', type:'book', total:10, groups:['فتيان 1']
  });
  const {id: eventId} = admin('adminProgress', {
    semesterId, studentId, itemId, mode:'add', kind:'finish', operation:'add', date:'2021-01-08'
  });
  const {token} = ok('register', {name:'طالب تجريبي', deviceId:'test-phone'});
  assert.equal(post('adminOpenWeeklySheet', {adminToken:token, semesterId}).error, 'unauthorized');
  const result = admin('adminOpenWeeklyActivitySheet', {semesterId, group:'فتيان 1'});
  assert.equal(result.url, 'https://docs.google.com/spreadsheets/d/report-1/edit#gid=1');
  assert.equal(reports.size, 1);
  const report = reports.get('report-1');
  assert.deepEqual(report.getSheets().map(sheet => sheet.getName()), ['أشبال','فتيان 1','فتيان 2']);
  const group = report.getSheetByName('فتيان 1');
  assert.deepEqual(group.getRange(2, 1, 2, 8).getValues(), [
    ['طالب تجريبي', 1, '2021-01-01', '2021-01-07', '', '', '', ''],
    ['طالب تجريبي', 2, '2021-01-08', '2021-01-10', 'كتاب تجريبي', '10 من 10 صفحة', '2021-01-08','2021-01-08']
  ]);
  admin('adminProgress', {semesterId, studentId, itemId, mode:'delete', eventId});
  const previousHeader = ['اسم الطالب', 'الأسبوع', 'بداية الأسبوع', 'نهاية الأسبوع', 'المقرر المُتمّ', 'تاريخ الإتمام'];
  group.getRange(1, 1, 1, 6).setValues([previousHeader]);
  group.getRange(1, 7, 3, 2).clearContent();
  admin('adminProgress', {
    semesterId, studentId, itemId, mode:'add', kind:'page', value:7, operation:'add', date:'2021-01-09'
  });
  assert.deepEqual(admin('adminOpenWeeklySheet', {semesterId, group:'فتيان 1'}), result);
  assert.deepEqual(group.getRange(3, 5, 1, 4).getValues()[0],
    ['كتاب تجريبي', '7 من 10 صفحة', '2021-01-09', '']);
  assert.equal(reports.size, 1);
  const registry = sheets.get('Settings').rows.findIndex(row => row?.[0] === 'WeeklyReport:' + semesterId);
  sheets.get('Settings').getRange(registry + 1, 2).setValue('test-sheet');
  const {token: adminToken} = ok('adminLogin', {password:'local test password only', deviceId:'second-desk'});
  assert.equal(post('adminOpenWeeklySheet', {adminToken, semesterId}).error, 'weekly_sheet_access');
  assert.equal(post('deleteItem', {adminToken:token, semesterId, id:itemId}).error, 'unauthorized');
  assert.equal(post('deleteItem', {adminToken, semesterId, id:itemId}).error, 'item_has_progress');
  const {id: empty} = admin('saveItem', {semesterId, title:'كتاب زائد', type:'book', total:20, groups:['فتيان 1']});
  admin('deleteItem', {semesterId, id:empty});
  assert.deepEqual(admin('adminData', {semesterId}).items.map(row => row.id), [itemId]);
  assert.equal(sheets.get('Audit').rows.at(-1)[2], 'deleteItem');
});

test('personal books and series stay scoped to the assigned student and semester', () => {
  const {sheet, sheets, admin, adminToken, post, ok} = fixture();
  // Existing workbooks have no PersonalItems tab until the first private assignment.
  sheet.deleteSheet(sheets.get('PersonalItems'));
  const {id: firstTerm} = admin('startSemester', {
    name: 'الفصل التجريبي الأول', start: '2021-01-01', end: '2021-06-30', roster: []
  });
  const addStudent = (name, familyId, group) => admin('saveStudent',
    {name, familyId, active: true, semesterId: firstTerm, group}).id;
  const child = addStudent('طالب تجريبي أول', 'familyA', 'أشبال');
  const sibling = addStudent('طالب تجريبي ثان', 'familyA', 'أشبال');
  const outsider = addStudent('طالب تجريبي ثالث', 'familyB', 'أشبال');
  const ungrouped = addStudent('طالب تجريبي رابع', 'familyB', '');
  const {id: common} = admin('saveItem', {semesterId: firstTerm, type: 'book', title: 'المقرر المشترك',
    total: 40, groups: ['أشبال']});
  const {id: book} = admin('saveItem', {semesterId: firstTerm, studentId: child, type: 'book',
    title: 'الكتاب الخاص', total: 20});
  const {id: series} = admin('saveItem', {semesterId: firstTerm, studentId: ungrouped, type: 'series',
    title: 'السلسلة الخاصة', total: 1});
  assert.equal(sheets.get('PersonalItems').getLastRow(), 3);
  assert.equal(admin('adminData', {semesterId: firstTerm}).items.find(item => item.id === book).studentId, child);
  assert.equal(post('saveItem', {adminToken, semesterId: firstTerm, id: book, studentId: sibling, type: 'book',
    title: 'تغيير المالك', total: 20}).error, 'unavailable');

  const {token} = ok('register', {name: 'طالب تجريبي أول', deviceId: 'parent-a'});
  const {token: otherToken} = ok('register', {name: 'طالب تجريبي ثالث', deviceId: 'parent-b'});
  const items = (familyToken, id) => ok('home', {token: familyToken}).children.find(entry => entry.id === id).items;
  assert.deepEqual(items(token, child).map(item => item.id), [common, book]);
  assert.deepEqual(items(token, sibling).map(item => item.id), [common]);
  assert.deepEqual(items(otherToken, outsider).map(item => item.id), [common]);
  assert.deepEqual(items(otherToken, ungrouped).map(item => item.id), [series]);
  const personal = items(token, child)[1];
  assert.equal(personal.personal, true);
  assert.equal(Object.hasOwn(personal, 'studentId'), false);

  const finish = {semesterId: firstTerm, itemId: book, requestId: 'private-book', kind: 'finish', operation: 'add'};
  assert.equal(post('logProgress', {...finish, token, studentId: sibling}).error, 'unavailable');
  assert.equal(post('logProgress', {...finish, token: otherToken, studentId: outsider}).error, 'unavailable');
  assert.equal(post('adminProgress', {adminToken, ...finish, studentId: sibling, mode: 'add', date: '2021-03-04'}).error, 'unavailable');
  ok('logProgress', {...finish, token, studentId: child});
  ok('logProgress', {token: otherToken, semesterId: firstTerm, itemId: series, studentId: ungrouped,
    requestId: 'private-episode', kind: 'episode', value: 1, operation: 'add'});
  const overview = admin('adminOverview', {semesterId: firstTerm});
  assert.equal(overview.find(row => row.id === child).finished, 1);
  assert.equal(overview.find(row => row.id === sibling).total, 1);
  assert.equal(overview.find(row => row.id === ungrouped).finished, 1);

  admin('reorderItems', {semesterId: firstTerm, ids: [series, book, common]});
  assert.deepEqual(items(token, child).map(item => item.id), [book, common]);
  admin('archiveItem', {id: book, semesterId: firstTerm, archived: true});
  assert.deepEqual(items(token, child).map(item => item.id), [common]);
  admin('archiveItem', {id: book, semesterId: firstTerm, archived: false});

  const {id: second} = admin('startSemester', {name: 'الفصل التجريبي الثاني', start: '2021-07-01',
    end: '2021-12-30', sourceId: firstTerm, copyItems: true, makeCurrent: true,
    roster: [{studentId: child, group: 'أشبال'}]});
  assert.equal(admin('adminData', {semesterId: second}).items.length, 1);
  assert.deepEqual(ok('history', {token, studentId: child, semesterId: firstTerm}).items.map(item => item.id), [book, common]);
  assert.deepEqual(ok('history', {token: otherToken, studentId: ungrouped, semesterId: firstTerm}).items
    .map(item => item.id), [series]);
  assert.equal(post('history', {token, studentId: ungrouped, semesterId: firstTerm}).error, 'forbidden');
});

test('student exemptions and excluded episodes preserve records and change assigned progress', () => {
  const {admin, sheet, sheets, post, ok} = fixture();
  const day = '2021-01-03';
  const date = {start: '2021-01-01', end: '2021-01-30'};
  const semesterId = admin('startSemester', {name: 'فصل تجريبي', ...date, roster: []}).id;
  const makeStudent = (name, familyId) => admin('saveStudent',
    {name, semesterId, familyId, group: 'أشبال', active: true}).id;
  const studentId = makeStudent('طالب تجريبي أول', 'a');
  const sibling = makeStudent('طالب تجريبي ثان', 'a');
  const token = ok('register', {name: 'طالب تجريبي أول', deviceId: 'testPhone'}).token;
  const storedItems = sheets.get('Items');
  storedItems.rows[0].pop();
  sheet.deleteSheet(sheets.get('ItemExemptions'));

  const fields = {semesterId, type: 'series', title: 'سلسلة', total: 3, groups: ['أشبال']};
  const itemId = admin('saveItem', fields).id;
  const record = value => admin('adminProgress', {semesterId, studentId, itemId, mode: 'add',
    date: day, kind: 'episode', value, operation: 'add'});
  for (const episode of [1, 2, 3]) record(episode);
  assert.equal(storedItems.rows[0][8], 'ExcludedEpisodes');

  const items = id => ok('home', {token}).children.find(child => child.id === id).items;
  const detail = () => admin('adminStudent', {studentId, semesterId}).items[0];
  const edit = {...fields, id: itemId};
  for (const excludedEpisodes of [[0], [4], [1, 2, 3], ['2']]) {
    assert.throws(() => admin('saveItem', {...edit, excludedEpisodes}), /invalid_episode_exclusions/);
  }
  admin('saveItem', {...edit, excludedEpisodes: [2, 2]});
  assert.deepEqual(items(studentId)[0].excludedEpisodes, [2]);
  assert.deepEqual(Object.keys(items(studentId)[0].episodes), ['1', '3']);
  assert.deepEqual(items(studentId)[0].log.map(entry => entry.value), [1, 3]);
  assert.equal(items(studentId)[0].finished, true);
  const progress = {token, studentId, semesterId, itemId, requestId: 'rejectedEpisode', kind: 'episode', operation: 'add'};
  assert.equal(post('logProgress', {...progress, value: 2}).error, 'unavailable');

  assert.equal(post('setItemExemption', {token, studentId, semesterId, itemId, exempt: true}).error, 'unauthorized');
  const set = exempt => admin('setItemExemption', {studentId, semesterId, itemId, exempt});
  set(true);
  set(true);
  assert.equal(sheets.get('ItemExemptions').getLastRow(), 2);
  assert.deepEqual(items(studentId), []);
  assert.equal(items(sibling)[0].id, itemId);
  assert.equal(detail().exempt, true);
  assert.equal(post('logProgress', {...progress, value: 1}).error, 'unavailable');
  const overview = () => admin('adminOverview', {semesterId, includeProgress: true}).find(row => row.id === studentId);
  assert.equal(overview().total, 0);
  assert.deepEqual(overview().items, []);
  set(false);
  assert.equal(overview().finished, 1);
  assert.equal(items(studentId)[0].finished, true);

  const next = admin('startSemester', {name: 'فصل آخر', start: '2021-02-01', end: '2021-03-01',
    roster: [{studentId, group: 'أشبال'}], sourceId: semesterId, copyItems: true, makeCurrent: true}).id;
  set(true);
  assert.deepEqual(ok('history', {token, studentId, semesterId}).items, []);
  const copied = admin('adminStudent', {studentId, semesterId: next}).items[0];
  assert.deepEqual(copied.excludedEpisodes, [2]);
  assert.equal(copied.exempt, false);
  set(false);
  admin('saveItem', {...edit, excludedEpisodes: []});
  const restored = ok('history', {token, studentId, semesterId}).items[0];
  assert.deepEqual(Object.keys(restored.episodes), ['1', '2', '3']);
  assert.equal(sheets.get('Progress').getLastRow(), 4);
});
