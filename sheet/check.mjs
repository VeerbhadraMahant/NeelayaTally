// Runs the buttons' server code against a small stand-in for Google Sheets: node sheet/check.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');

function Sheet(name, rows, cols) {
  const data = Array.from({ length: rows }, () => Array(cols).fill(''));
  const rules = {};
  const images = [], notes = {};
  const sheet = {
    name, data, rules, images, notes, active: false,
    getName: () => name, getMaxRows: () => data.length, getMaxColumns: () => data[0].length,
    insertColumnAfter: () => data.forEach(r => r.push('')),
    insertRowsAfter: (after, n) => data.push(...Array.from({ length: n }, () => Array(data[0].length).fill(''))), getIndex: () => 1, getSheetId: () => name.length,
    activate: () => { sheet.active = true; }, setRowHeight: () => {}, getProtections: () => [],
    getImages: () => [...images],
    insertImage: (blob, column, row) => {
      const image = { column, row };
      const chain = key => value => { image[key] = value; return image; };
      Object.assign(image, {
        setAltTextTitle: chain('title'), setAltTextDescription: chain('about'), setWidth: chain('width'), setHeight: chain('height'),
        assignScript: chain('script'), getAltTextDescription: () => image.about, remove: () => images.splice(images.indexOf(image), 1),
      });
      images.push(image);
      return image;
    },
    getRange(a, b, h = 1, w = 1) {
      if (typeof a === 'string') {
        const [from, to = from] = a.split(':').map(s => [Number(s.slice(1)), s.charCodeAt(0) - 64]);
        [a, b, h, w] = [from[0], from[1], to[0] - from[0] + 1, to[1] - from[1] + 1];
      }
      assert.ok(a - 1 + h <= data.length && b - 1 + w <= data[0].length, `outside ${name}: ${a},${b},${h},${w}`);
      const each = write => { for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) write(r, c); };
      // as Sheets: an apostrophe keeps text as text and is not read back; a bare = would be a formula
      const keep = v => {
        assert.ok(!(typeof v === 'string' && v.startsWith('=')), 'typed text became a formula: ' + v);
        return typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v;
      };
      const range = {
        getValue: () => data[a - 1][b - 1],
        getValues: () => Array.from({ length: h }, (_, r) => Array.from({ length: w }, (_, c) => data[a - 1 + r][b - 1 + c])),
        setValue: v => { each((r, c) => { data[a - 1 + r][b - 1 + c] = keep(v); }); return range; },
        setValues: v => { each((r, c) => { data[a - 1 + r][b - 1 + c] = keep(v[r][c]); }); return range; },
        clear: () => { each((r, c) => { data[a - 1 + r][b - 1 + c] = ''; }); return range; },
        clearContent: () => range.clear(),
        setNote: note => { notes[`${a},${b}`] = note; return range; },
        clearNote: () => { delete notes[`${a},${b}`]; return range; },
        getDataValidation: () => rules[`${a},${b}`] ?? null,
        setDataValidation: () => range, clearDataValidations: () => range,
      };
      return range;
    },
  };
  return sheet;
}

const list = items => ({ getCriteriaValues: () => [{ getValues: () => items.map(v => [v]) }] });
const entries = Sheet('Entries', 8, 13);
entries.data[0].splice(0, 3, 'Date', 'Description', 'Client');
entries.data.forEach(r => { r[12] = 'OK'; }); // the Check formula
entries.rules['2,3'] = list(['P01 Sample', '']);
entries.rules['2,4'] = list(['Plywood']);
entries.rules['2,12'] = list(['Ram']);
const info = Sheet('Project Information', 14, 25);
info.data[7][23] = 'Tab id';
info.data[2][0] = 'New Client'; // as the master has it, with a capital C
const sheets = [entries, info, Sheet('Home', 20, 7), Sheet('Client template', 20, 9)];
let zone = 'UTC';
const book = {
  getSheetByName: n => sheets.find(s => s.name === n) ?? null,
  getSpreadsheetTimeZone: () => zone,
  toast: m => { toasted = m; },
  insertSheet: n => { const s = Sheet(n, 20, 9); sheets.push(s); return s; },
  deleteSheet: s => sheets.splice(sheets.indexOf(s), 1),
};
const store = new Map(), shared = new Map(); // one person's notes, and the whole sheet's
const properties = map => () => ({ getProperty: k => map.get(k) ?? null, setProperty: (k, v) => map.set(k, v), deleteProperty: k => map.delete(k) });
let stopAt = null, page = '', told = null, toasted = '';
const google = {
  SpreadsheetApp: {
    getActive: () => book, ProtectionType: { SHEET: 1 },
    flush: () => { if (stopAt === 'flush') { stopAt = null; throw new Error('stopped'); } },
    getUi: () => ({ showModalDialog: () => {}, alert: m => { told = m; } }),
  },
  PropertiesService: { getUserProperties: properties(store), getDocumentProperties: properties(shared) },
  LockService: { getDocumentLock: () => ({ waitLock: () => {} }) },
  Utilities: {
    parseDate: s => new Date(s + 'T00:00:00Z'),
    formatDate: (d, timeZone) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d),
    base64Decode: s => Buffer.from(s, 'base64'), newBlob: bytes => bytes,
  },
  HtmlService: { createHtmlOutput: html => { page = html; const o = { setWidth: () => o, setHeight: () => o }; return o; } },
};
const names = ['savePayment', 'paymentChoices', 'createClient', 'clientTabs', 'openClient', 'setupButtons', 'showAddPayment', 'showNewClient', 'showOpenClient', 'IMAGES',
  'showSitePayments', 'nextSitePayment', 'saveSitePayment', 'skipSitePayment', 'matchBank', 'checkBank'];
const run = new Function(...Object.keys(google), read('images.gs') + read('buttons.gs') + `\nreturn { ${names} };`)(...Object.values(google));

const form = (more = {}) => ({ id: 'a', date: '2026-12-05', way: 'Money in', amount: '30,000', account: 'Current', what: 'Advance', client: 'P01 Sample', category: 'Design fee', into: '', charged: '', ...more });
const filled = () => entries.data.filter(r => r.slice(0, 12).some(v => v !== '')).length - 1;

// save, and the same press again
assert.equal(run.savePayment(form()).message, 'Saved in Entries row 2.');
assert.equal(entries.data[1][4], 30000);
assert.deepEqual(run.savePayment(form()), { saved: true, ok: true, message: 'Saved in Entries row 2.' });
assert.equal(filled(), 1);
// the reply was lost and the box was changed before pressing Save again: not a second row
assert.match(run.savePayment(form({ amount: '31,000' })).message, /already saved Entries row 2/);
assert.equal(filled(), 1);
// the same payment typed again on purpose is a new one
run.savePayment(form({ id: 'b' }));
assert.equal(filled(), 2);

// a run stopped after the write: the form comes back, and saving it (same date) does not write it twice
stopAt = 'flush';
const out = form({ id: 'c', way: 'Money out', amount: '9000', what: '=Ply + glue', category: '+Plywood' });
assert.throws(() => run.savePayment(out), /stopped/);
assert.deepEqual(run.paymentChoices().unfinished, out);
assert.equal(run.savePayment({ ...out, id: 'd' }).saved, true);
assert.equal(filled(), 3);
assert.equal(entries.data[3][1], '=Ply + glue');
assert.equal(run.paymentChoices().unfinished, null);
// stopped before the row was there: it is written
store.set('payment', JSON.stringify({ id: 'e', row: 5, done: false, form: form({ id: 'e' }) }));
run.savePayment(form({ id: 'e' }));
assert.equal(filled(), 4);
entries.data[5][12] = 'Choose two different accounts.';
const look = run.savePayment(form({ id: 'f', way: 'Money out', account: 'Cash', into: 'Cash' }));
assert.deepEqual([look.saved, look.ok, look.message], [true, false, 'Entries row 6 needs a look: Choose two different accounts.']);

// lakh and thousand commas are read
for (const [typed, number] of [['1,50,000', 150000], ['1,500,000.50', 1500000.5]]) {
  const answer = run.savePayment(form({ id: typed, amount: typed }));
  assert.equal(entries.data[Number(/row (\d+)/.exec(answer.message)[1]) - 1][4], number);
  entries.data[Number(/row (\d+)/.exec(answer.message)[1]) - 1].fill('', 0, 12);
}
// bad input writes nothing
for (const bad of [{ date: '' }, { date: '2026-02-31' }, { way: '' }, { amount: '' }, { amount: 'abc' }, { amount: '-5' }, { amount: '0' }, { amount: '1,5' }, { amount: '12,50' }, { date: '0026-12-05' },
  { account: 'Other' }, { into: 'Savings' }, { into: 'x', way: 'Money out' }, { charged: 'x' }, { client: '=1+1' },
  { part: 'Other' }, { part: 'Material', client: '' }, { part: 'Material', way: 'Money out', into: 'Savings' }, { material: '5' },
  { part: 'Material', material: '5' }, { part: 'Both' }, { part: 'Both', material: 'x' }, { part: 'Both', material: '30,000' },
  { part: 'Both', material: '600', way: 'Money out', charged: '500' }]) {
  const answer = run.savePayment(form({ id: 'z', ...bad }));
  assert.ok(!answer.saved && answer.message.startsWith('Not saved.'), JSON.stringify(bad));
}
assert.equal(filled(), 5);
// Part and Material amount go in the two columns before Check
const split = run.savePayment(form({ id: 'p', part: 'Both', material: '12,000' }));
assert.equal(split.saved, true);
assert.deepEqual(entries.data[Number(/row (\d+)/.exec(split.message)[1]) - 1].slice(9, 11), ['Both', 12000]);
entries.data[Number(/row (\d+)/.exec(split.message)[1]) - 1].fill('', 0, 12);
// Paid to is offered from the list in Entries, goes in the column before Check, and any word is fine and stays text
assert.deepEqual(run.paymentChoices().names, ['Ram']);
const paid = run.savePayment(form({ id: 'q', payee: '=Ram' }));
assert.equal(entries.data[Number(/row (\d+)/.exec(paid.message)[1]) - 1][11], '=Ram');
entries.data[Number(/row (\d+)/.exec(paid.message)[1]) - 1].fill('', 0, 12);
run.savePayment(form({ id: 'g' }));
run.savePayment(form({ id: 'h' }));
assert.match(run.savePayment(form({ id: 'i' })).message, /Entries is full/);

// new client, the same name again, and a name that looks like a formula
assert.equal(run.createClient('  ').message, 'Type the name first.');
assert.deepEqual(run.createClient('Test  Client'), { made: true, message: 'Made the tab P01 Test Client. Its quotes go in row 9.' });
assert.equal(run.createClient('test client').made, false);
assert.equal(run.createClient('=HYPERLINK("x")').made, true);
assert.equal(info.data[9][1], '=HYPERLINK("x")');
assert.equal(run.clientTabs().length, 2);
assert.equal(run.clientTabs()[0].label, 'P01 Test Client');
run.openClient('P01 Test Client');
assert.ok(book.getSheetByName('P01 Test Client').active);
assert.throws(() => run.openClient('Entries'));

// a new client reads everything before it writes anything: a read after a write waits for the sheet to recalculate
let wrote = false;
const watch = (target, wrap) => new Proxy(target, { get: (t, key) => (typeof t[key] === 'function' ? wrap(key, t[key]) : t[key]) });
const watchRange = range => watch(range, (key, fn) => (...args) => {
  if (key.startsWith('get')) assert.ok(!wrote, 'read after write: ' + key);
  else wrote = true;
  const out = fn(...args);
  return out === range ? watchRange(range) : out;
});
const real = sheets.map(s => [s, s.getRange]);
const watched = s => { const getRange = s.getRange.bind(s); s.getRange = (...args) => watchRange(getRange(...args)); return s; };
sheets.forEach(watched);
const insert = book.insertSheet;
book.insertSheet = n => { wrote = true; return watched(insert(n)); };
info.data[10][24] = '98765 43210'; // a row with only a phone typed is in use
assert.ok(run.createClient('Read First').made);
assert.equal(info.data[10][1], '');
const first = info.data.find(r => r[1] === 'Read First');
assert.equal(first[23], book.getSheetByName(first[3]).getSheetId()); // linked
real.forEach(([s, getRange]) => { s.getRange = getRange; });
book.insertSheet = insert;

// a write that fails takes back the tab and its name, so that the same name can be tried again
stopAt = 'flush';
assert.throws(() => run.createClient('Rolled Back'));
assert.equal(info.data.find(r => r[1] === 'Rolled Back')[3], '');
assert.ok(!sheets.some(s => s.name.includes('Rolled Back')));
assert.ok(run.createClient('Rolled Back').made);

// the buttons: set up twice gives one of each, and the old tick box goes
run.setupButtons();
run.setupButtons();
const home = book.getSheetByName('Home');
assert.equal(home.images.length, run.IMAGES.length - 1); // Check the statement is on its own tab
assert.ok(['showSitePayments', 'goBankCheck', 'goJobPlan', 'goPeople', 'goDue', 'goStatement'].every(f => run.IMAGES.some(i => i.run === f)));
assert.ok(home.images.every(i => i.title && i.script));
assert.equal(info.images.length, 1);
assert.equal(info.data[2][0], '');
assert.match(toasted, /about a minute/);
assert.match(told, /set up.*reload the page/);

// payments entered on site
told = null;
run.showSitePayments();
assert.equal(told, 'There is no Site tab yet. Help says how to make the form.');
const site = Sheet('Site', 5, 10);
sheets.push(site);
const heads = ['Timestamp', 'Amount', 'Client', 'Date', 'Money out or in', 'Photo of the bill', 'Account', 'Description', 'Paid to', 'Category'];
const answer = (stamp, amount, client, way, photo, what) =>
  [new Date(stamp), amount, client, new Date('2026-12-07T00:00:00Z'), way, photo, 'Cash', what, '=Ram', 'Plywood'];
site.data.splice(0, 4, [...heads], answer('2026-12-07T10:00:00Z', 500, 'sample', 'Money out', 'https://drive.example/a, https://drive.example/b', '=1+1'),
  answer('2026-12-07T11:00:00Z', 700, 'Nobody', 'Money in', 'javascript:alert(1)', 'Tea'),
  answer('2026-12-07T12:00:00Z', 900, '', 'Money out', '', 'Sand'));
entries.data.slice(1).forEach(r => r.fill('', 0, 12));
store.clear();
let next = run.nextSitePayment();
assert.equal(site.data[0][10], 'Status');
assert.deepEqual([next.row, next.left, next.photo, next.problem], [2, 3, 'https://drive.example/a', '']);
assert.deepEqual(next.form, { id: next.form.id, date: '2026-12-07', way: 'Money out', amount: '500', account: 'Cash', what: '=1+1', client: 'P01 Sample',
  category: 'Plywood', into: '', charged: '', part: '', material: '', payee: '=Ram' });
assert.match(next.form.id, /^site-\d+$/);
let saved = run.saveSitePayment(next);
assert.deepEqual([saved.saved, saved.done, saved.message], [true, true, 'Saved in Entries row 2.']);
assert.equal(filled(), 1);
assert.equal(entries.data[1][1], '=1+1');
assert.equal(site.data[1][10], 'Added, Entries row 2');
assert.equal(entries.notes['2,2'], 'Bill photo: https://drive.example/a');
// the same answer again, also by another person who has no note of the first save
store.clear();
saved = run.saveSitePayment(next);
assert.deepEqual([saved.saved, saved.done, saved.message], [false, true, 'Not saved. This answer was already added, Entries row 2.']);
assert.equal(filled(), 1);
assert.equal(run.skipSitePayment({ row: 2, id: next.form.id }).message, 'Not skipped. This answer was already added, Entries row 2.');
assert.equal(site.data[1][10], 'Added, Entries row 2');
// an unknown client; a link that is not https is not shown
next = run.nextSitePayment();
assert.deepEqual([next.row, next.left, next.form.way, next.form.client, next.photo], [3, 2, 'Money in', '', '']);
assert.match(next.problem, /"Nobody"/);
// a client that was not recognised has to be chosen: the box starts on "Choose", which is not saved
assert.match(run.saveSitePayment({ row: 3, form: { ...next.form, client: '?' } }).message, /Choose the client/);
assert.equal(filled(), 1);

// a stopped save where the Entries row landed and Status did not: whoever takes it up, it stays one row
const added = () => entries.data.filter(r => r[1] === 'Tea').length;
const stopped = () => {
  stopAt = 'flush';
  assert.throws(() => run.saveSitePayment(next), /stopped/);
  site.data[next.row - 1][10] = '';
};
const undo = () => {
  entries.data.slice(2).forEach(r => r.fill('', 0, 12));
  site.data[next.row - 1][10] = '';
};
const takenUp = (again = next) => {
  assert.equal(run.saveSitePayment(again).message, 'Saved in Entries row 3.');
  assert.deepEqual([added(), site.data[again.row - 1][10], shared.size], [1, 'Added, Entries row 3', 0]);
};
stopped();
assert.equal(run.paymentChoices().unfinished, null); // Add payment is not filled with it
store.clear(); // another person
takenUp();
undo();
stopped();
run.savePayment(form({ id: 'between' })); // an Add payment in between
takenUp();
undo();
stopped();
const [ply, tea, sand] = site.data.slice(1, 4);
site.data.splice(1, 3, sand, ply, tea); // sorted
assert.equal(run.saveSitePayment(next).message, 'Not saved. The Site tab changed while this box was open.');
assert.equal(run.skipSitePayment({ row: 3, id: next.form.id }).message, 'Not skipped. The Site tab changed while this box was open.');
assert.deepEqual(site.data.slice(1, 4).map(r => r[10] ?? ''), ['', 'Added, Entries row 2', '']);
site.data.splice(1, 3, ply, sand, tea);
const moved = { row: 4, form: next.form };
takenUp(moved);
site.data.splice(1, 3, ply, tea, sand);
// and changed before trying again: no second row, and the answer is marked
undo();
stopped();
let saved2 = run.saveSitePayment({ row: 3, form: { ...next.form, amount: '701' } });
assert.deepEqual([saved2.saved, saved2.done, site.data[2][10], added(), shared.size], [false, true, 'Added, Entries row 3', 1, 0]);
assert.match(saved2.message, /already in Entries row 3/);
// two answers of the same second are told apart by what they say
site.data[3][0] = site.data[2][0];
site.data[2][10] = '';
const twin = run.nextSitePayment().form.id;
assert.match(twin, /^site-\d+-\[/);
site.data[3][0] = new Date('2026-12-07T12:00:00Z');
site.data[2][10] = 'Added, Entries row 3';

// a site answer is not taken for an Add payment that did not finish, although both say the same
next = run.nextSitePayment();
stopAt = 'flush';
assert.throws(() => run.savePayment({ ...next.form, id: 'own' }), /stopped/);
assert.equal(run.saveSitePayment(next).message, 'Saved in Entries row 5.');
undo();
run.savePayment({ ...next.form, id: 'own' }); // ends the unfinished one
entries.data.slice(3).forEach(r => r.fill('', 0, 12));

// a row that is used again loses the note of the payment that was there
entries.notes['4,2'] = 'Bill photo: https://drive.example/old';
run.savePayment(form({ id: 'fresh' }));
assert.equal(entries.notes['4,2'], undefined);
entries.data[3].fill('', 0, 12);

// an answer that is not good stays waiting; a row that holds another answer is not written
assert.equal(run.saveSitePayment({ row: 4, form: { ...next.form, amount: '' } }).done, undefined);
assert.equal(run.saveSitePayment({ row: 4, form: { ...next.form, id: 'site-1' } }).saved, false);
assert.deepEqual([filled(), site.data[3][10]], [2, '']);
assert.equal(run.skipSitePayment({ row: 4, id: next.form.id }).message, 'Skipped.');
assert.equal(site.data[3][10], 'Skipped');
assert.equal(run.nextSitePayment(), null);

// the bank check: matching
const day = (d, out = 100, into = 0) => ({ day: d, out, in: into });
assert.deepEqual(run.matchBank([day(10)], [day(10)]), [0]);
assert.deepEqual(run.matchBank([day(10)], [day(15)]), [0]);
assert.deepEqual(run.matchBank([day(10)], [day(16)]), [-1]);
assert.deepEqual(run.matchBank([day(10)], [day(10, 0, 100)]), [-1]);
assert.deepEqual(run.matchBank([day(10), day(10)], [day(10)]), [0, -1]);
assert.deepEqual(run.matchBank([day(3), day(5)], [day(1), day(4)]), [1, 0]);
assert.deepEqual(run.matchBank([day(5), day(3)], [day(1), day(4)]), [0, 1]); // a statement with the newest first

// the bank check: the tab
const on = d => new Date(`2026-12-${d}T00:00:00Z`);
const current = Sheet('Current', 20, 7), bank = Sheet('Bank check', 14, 10);
sheets.push(current, bank);
current.data.splice(5, 8, [on('01'), 'Brought Forward', '', 150000], [on('05'), 'Ply', 500, ''], [on('05'), 'Advance', '', 150000],
  [on('06'), 'Glue', 20, ''], [on('07'), '=Sand', 900, ''], [on('08'), 'Paint', 40, ''], [on('08'), 'Tiles', 60, ''], [on('30'), 'Later', 5, '']);
const pasted = [
  [on('05'), 'a', 500, ''], ['05/12/2026', 'b', '', '1,50,000.00'], ['08-12-2026', 'c', '20.00', '0.00'], ['08/12/26', 'd', 33, ''],
  ['08-Dec-2026', 'e', '40', ''], ['31/02/2026', 'f', 5, ''], ['08/12/2026', 'g', 'abc', ''], ['', '', '', ''], ['05/12/2026', 'h', 500, ''],
];
pasted.forEach((r, i) => bank.data[5 + i].splice(0, 4, ...r));
told = null;
run.checkBank();
assert.match(told, /Current or Savings/);
bank.data[2][1] = 'Current';
run.checkBank();
const results = () => bank.data.slice(5, 14).map(r => r[4]);
assert.deepEqual(results(), ['Found: 05-Dec-2026 Ply', 'Found: 05-Dec-2026 Advance', 'Found, but the date is 2 days away', 'Not in the sheet',
  'Found: 08-Dec-2026 Paint', 'Cannot read this line.', 'Cannot read this line.', '', 'Not in the sheet']);
const listed = () => bank.data.slice(5).map(r => r.slice(6, 10)).filter(r => r.some(v => v !== ''));
assert.deepEqual(listed(), [[on('07'), '=Sand', 900, ''], [on('08'), 'Tiles', 60, '']]);
assert.deepEqual(bank.data.slice(5, 14).map(r => r.slice(0, 4)), pasted);
// a second press replaces the old results
bank.data.slice(6, 14).forEach(r => r.fill('', 0, 4));
run.checkBank();
assert.deepEqual(results(), ['Found: 05-Dec-2026 Ply', '', '', '', '', '', '', '', '']);
assert.deepEqual(listed(), [[on('05'), 'Advance', '', 150000]]);
// an evening time stays on its own day, and a lone dash is a blank
zone = 'Asia/Kolkata';
const late = new Date('2026-12-05T23:30:00+05:30');
current.data.splice(6, 14, [late, 'Evening', 70, ''], ...Array.from({ length: 13 }, () => Array(7).fill('')));
bank.data[5].splice(0, 4, late, 'late', '70', '-');
bank.data[6].splice(0, 4, '05/12/2026', 'dash', '-', 5);
run.checkBank();
assert.deepEqual(results().slice(0, 2), ['Found: 05-Dec-2026 Evening', 'Not in the sheet']);
bank.data[6].fill('', 0, 4);
bank.data[5].splice(0, 4, '05/12/2026', 'a', 500, '');
zone = 'UTC';
// more rows missing at the bank than the tab has rows for
current.data.splice(6, 14, ...Array.from({ length: 14 }, () => [on('05'), 'Small', 1, '']));
run.checkBank();
assert.equal(listed().length, 14);
assert.equal(bank.data.length, 19);

// each box's page script is at least valid JavaScript, and every id it asks for is in the page
for (const show of [run.showAddPayment, run.showNewClient, run.showOpenClient, run.showSitePayments]) {
  show();
  const script = page.split('<script>')[1].split('</script>')[0];
  new Function(script);
  for (const [, id] of script.matchAll(/\$\('(\w+)'\)/g)) assert.ok(page.includes(`id="${id}"`), id);
}
// the payment boxes against a stand-in page
function box(show) {
  show();
  const made = () => {
    let text = '';
    const e = { value: '', className: '', disabled: false, inert: false, children: [], add: () => {}, appendChild: c => e.children.push(c),
      reset: () => {}, querySelector: () => null };
    return Object.defineProperty(e, 'textContent', { get: () => text, set: v => { text = v; e.children = []; } });
  };
  const all = {}, calls = [];
  const document = { getElementById: id => (all[id] ??= made()), querySelector: () => null, querySelectorAll: () => [], createElement: made };
  const script = { run: { withSuccessHandler: done => ({ withFailureHandler: () => new Proxy({}, { get: (t, name) => () => calls.push({ name, done }) }) }) } };
  new Function('document', 'google', 'Option', page.split('<script>')[1].split('</script>')[0])(document, { script }, function Option() {});
  const reply = (name, answer) => { const call = calls.shift(); assert.equal(call.name, name); call.done(answer); };
  reply('paymentChoices', { today: '2026-12-05', accounts: [], clients: [], categories: [], parts: [], names: [] });
  const enter = tagName => { let stopped = false; all.form.onkeydown({ key: 'Enter', target: { tagName }, preventDefault: () => { stopped = true; } }); return stopped; };
  return { all, reply, enter, submit: () => all.form.onsubmit({ preventDefault: () => {} }) };
}
// Enter in a field sends nothing, and nothing can be typed while saving
const add = box(run.showAddPayment);
assert.deepEqual([add.enter('INPUT'), add.enter('BUTTON')], [true, false]);
add.submit();
assert.equal(add.all.form.inert, true);
add.reply('savePayment', { saved: true, ok: true, message: 'Saved in Entries row 2.' });
assert.equal(add.all.form.inert, false);
// what was saved stays in the normal colour; only what is still to do is red
const fromSite = box(run.showSitePayments);
const waiting = { row: 2, left: 1, problem: 'The client typed was "x". Choose the client.', form: { id: 's' } };
fromSite.reply('nextSitePayment', waiting);
fromSite.submit();
fromSite.reply('saveSitePayment', { done: true, ok: true, message: 'Saved in Entries row 12.' });
fromSite.reply('nextSitePayment', waiting);
const said = fromSite.all.say;
assert.deepEqual([said.textContent, said.className, ...said.children.map(c => [c.textContent, c.className])],
  ['Saved in Entries row 12.', 'ok', [' ' + waiting.problem, 'bad']]);
console.log('All checks passed.');
