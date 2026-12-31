/**
 * The buttons on Home and the Tally menu: add a payment, add the site's payments, a new client, open a client, open a tab,
 * and the check of a bank statement.
 * Goes in the sheet's script together with images.gs. Google asks each person once to allow it, and it runs only for people
 * signed in, on a computer. The rest of the sheet is formulas and works without this script.
 * shortcut: Google stops a run after 30 seconds if the sheet is still calculating (seen on a fresh copy). The box says to
 * press again; make the formulas lighter if clients meet this often.
 *
 * @OnlyCurrentDoc
 */
const INFO = 'Project Information', TEMPLATE = 'Client template', HOME = 'Home', ENTRIES = 'Entries', HEAD = 8;
const SITE = 'Site', BANK = 'Bank check';
const NO_SITE = 'There is no Site tab yet. Help says how to make the form.';
const TYPED = [0, 1, 2, 3, 4, 7, 10, 21, 24]; // the columns people fill in: number, name, status, tab, three quotes, notes, phone
const ACCOUNTS = ['Current', 'Savings', 'Cash'];
const PARTS = ['Labour and execution', 'Material', 'Both']; // as in build.py
// the note of the last save is kept per person, so that someone else's save cannot replace it
const MARK = 'Tally button'; // the start of a button's description, so that set up removes only its own

function onOpen(e) {
  const menu = SpreadsheetApp.getUi().createMenu('Tally');
  IMAGES.forEach(b => menu.addItem(b.label, b.run));
  menu.addItem('Home', 'goHome').addSeparator().addItem('Set up buttons', 'setupButtons').addToUi();
  linkTabs(e.source);
}

function onEdit(e) {
  const sheet = e.range.getSheet();
  // a tab name typed by hand (column D) gets its link at once
  if (sheet.getName() === INFO && e.range.getColumn() <= 4 && e.range.getLastColumn() >= 4 && e.range.getLastRow() > HEAD) linkTabs(e.source);
}

/** Puts the buttons on Home and on Project Information. Safe to run again. */
function setupButtons() {
  const book = SpreadsheetApp.getActive(), home = book.getSheetByName(HOME), info = book.getSheetByName(INFO);
  if (!home || !info) return SpreadsheetApp.getUi().alert('The tab ' + (home ? INFO : HOME) + ' is missing, so no buttons were added.');
  book.toast('This can take three minutes.', 'Setting up the buttons', 180);
  [home, info].forEach(s => s.getImages().filter(i => i.getAltTextDescription().startsWith(MARK)).forEach(i => i.remove()));
  IMAGES.filter(b => b.run !== 'checkBank').forEach(b => button(home, b, b.column, b.row, b.width, b.height));
  const bank = book.getSheetByName(BANK);
  if (bank) {
    bank.getImages().filter(i => i.getAltTextDescription().startsWith(MARK)).forEach(i => i.remove());
    bank.setRowHeight(3, 44);
    const check = IMAGES.find(b => b.run === 'checkBank');
    button(bank, check, check.column, check.row, check.width, check.height);
  }
  // the tick box that used to make a client's tab
  if (String(info.getRange('A3').getValue()).trim().toLowerCase() === 'new client') info.getRange('A3:D3').clearDataValidations().clear();
  info.setRowHeight(3, 44);
  button(info, IMAGES.find(b => b.run === 'showNewClient'), 1, 3, 150, 35);
  linkTabs(book);
  home.activate();
  SpreadsheetApp.getUi().alert('The buttons are set up. If you do not see them, reload the page.');
}

function button(sheet, b, column, row, width, height) {
  const blob = Utilities.newBlob(Utilities.base64Decode(b.png), 'image/png', b.run + '.png');
  sheet.insertImage(blob, column, row, 0, 4).setAltTextTitle(b.label).setAltTextDescription(MARK + ': ' + b.label)
    .setWidth(width).setHeight(height).assignScript(b.run);
}

function go(name) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(name);
  if (sheet) sheet.activate();
  else SpreadsheetApp.getUi().alert('The tab ' + name + ' is missing. File > Version history can bring it back.');
}
function goHome() { go(HOME); }
function goEntries() { go(ENTRIES); }
function goMonthly() { go('Monthly'); }
function goJobPlan() { go('Job plan'); }
function goPeople() { go('People'); }
function goDue() { go('Due'); }
function goStatement() { go('Statement'); }
function goCurrent() { go('Current'); }
function goSavings() { go('Savings'); }
function goCash() { go('Cash'); }
function goProjects() { go(INFO); }
function goRealBalance() { go('Real balance'); }
function goCategories() { go('Categories'); }
function goHelp() { go('Help'); }
function goBankCheck() { go(BANK); }

// ---- the boxes that open over the sheet. Nothing from the sheet is put into their HTML; it arrives as data afterwards

const STYLE = `<base target="_top"><style>
body { font: 14px/1.4 Arial, sans-serif; color: #1f2933; margin: 0; padding: 4px 4px 0 }
form { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 14px }
label, fieldset { display: block; margin: 0; padding: 0; border: 0; color: #52606d }
input, select { box-sizing: border-box; width: 100%; margin-top: 3px; padding: 8px; font: inherit; color: #1f2933; border: 1px solid #9aa5b1; border-radius: 6px; background: #fff }
input:disabled, select:disabled { background: #eef0f2 }
input[type=radio] { width: auto; margin: 0 6px 0 0 }
fieldset label { display: inline-block; margin: 10px 14px 0 0; color: #1f2933 }
.wide { grid-column: 1 / -1 }
form[inert] { opacity: .6 }
button { padding: 10px 20px; font: inherit; font-weight: bold; border: 0; border-radius: 6px; background: #1f5f68; color: #fff; cursor: pointer }
button:disabled { opacity: .5; cursor: default }
#say { min-height: 40px; margin: 10px 0 0 }
.ok { color: #1e6b30 } .bad { color: #a11d1d }
#list button { display: block; width: 100%; margin-top: 6px; text-align: left; font-weight: normal; background: #eceff1; color: #1f2933 }
</style>`;

const COMMON = `
const $ = id => document.getElementById(id);
function say(text, ok) { $('say').textContent = text; $('say').className = ok ? 'ok' : 'bad'; }
function call(name, value, done, failed) {
  google.script.run.withSuccessHandler(done).withFailureHandler(error => failed(error.message))[name](value);
}
function options(select, items) { items.forEach(item => select.add(new Option(item, item))); }
`;

const PAYMENT_HTML = `<form id="form">
<label>Date<input type="date" id="date" required></label>
<fieldset><legend>Money</legend><label><input type="radio" name="way" value="Money in">In</label><label><input type="radio" name="way" value="Money out">Out</label></fieldset>
<label>Amount<input id="amount" inputmode="decimal" autocomplete="off"></label>
<label>Account<select id="account"><option value="">Choose</option></select></label>
<label class="wide">Description<input id="what" autocomplete="off"></label>
<label class="wide">Paid to (optional)<input id="payee" list="names" autocomplete="off"><datalist id="names"></datalist></label>
<label>Client<select id="client"><option value="">None (office or personal)</option></select></label>
<label>Category (your own word is fine)<input id="category" list="categories" autocomplete="off"><datalist id="categories"></datalist></label>
<label>To account (only to move money)<select id="into"><option value="">None</option></select></label>
<label>Charged to client (only if different)<input id="charged" inputmode="decimal" autocomplete="off"></label>
<label>Part (blank follows the category)<select id="part" disabled><option value="">By category</option></select></label>
<label>Material amount (only for Both)<input id="material" inputmode="decimal" autocomplete="off" disabled></label>
<div class="wide"><button id="save" disabled>Save</button></div>
</form><p id="say" role="status">Loading...</p>`;

const PAYMENT_JS = `
const FIELDS = ['date', 'amount', 'account', 'what', 'client', 'category', 'into', 'charged', 'part', 'material', 'payee'];
let id, today, busy = false;
const fresh = () => Date.now() + '-' + Math.random();
const way = () => (document.querySelector('[name=way]:checked') || {}).value || '';
function off(field, when) { $(field).disabled = when; if (when) $(field).value = ''; }
function outOnly() {
  off('into', way() === 'Money in'); off('charged', way() === 'Money in');
  off('part', !$('client').value || !!$('into').value);
  off('material', $('part').value !== 'Both');
}
function lock(on) { busy = on; $('form').inert = on; document.querySelectorAll('button').forEach(b => b.disabled = on); }
function failed(message) {
  lock(false);
  say('Something went wrong: ' + message + ' Press Save again. It will not be written twice.');
}
$('form').onchange = outOnly;
// Enter in a field would send a half-typed payment: only the Save button does
$('form').onkeydown = event => { if (event.key === 'Enter' && event.target.tagName !== 'BUTTON') event.preventDefault(); };
function typed() {
  const form = { id: id, way: way() };
  FIELDS.forEach(f => form[f] = $(f).value);
  return form;
}
function lists(data) {
  options($('account'), data.accounts); options($('into'), data.accounts); options($('client'), data.clients);
  data.categories.forEach(c => $('categories').appendChild(new Option(c, c)));
  data.names.forEach(n => $('names').appendChild(new Option(n, n)));
  options($('part'), data.parts);
}
function fill(form) {
  FIELDS.forEach(f => $(f).value = form[f] || ''); // again: the lists were not all open the first time
  document.querySelectorAll('[name=way]').forEach(r => r.checked = r.value === form.way);
}
`;

const ADD_JS = `
$('form').onsubmit = event => {
  event.preventDefault();
  if (busy) return;
  lock(true); say('Saving...', true);
  call('savePayment', typed(), answer => {
    lock(false);
    say(answer.message, answer.ok);
    if (!answer.saved) return;
    $('form').reset(); $('date').value = today; outOnly(); id = fresh();
  }, failed);
};
call('paymentChoices', null, data => {
  today = data.today;
  lists(data);
  const last = data.unfinished;
  id = last ? last.id : fresh();
  $('date').value = today;
  if (last) fill(last);
  outOnly();
  $('save').disabled = false;
  say(last ? 'The last save did not finish. It is filled in here again: press Save. It will not be written twice.' : '', !last);
}, message => say('Could not open the form: ' + message + ' Close this box and try again.'));
`;

// the same fields, filled from the next answer of the Site tab
const SITE_HTML = PAYMENT_HTML.replace('>Save</button>', '>Save</button> <button type="button" id="skip" disabled>Skip</button>')
  .replace('<form id="form">', '<p><span id="left"></span> <a id="photo" target="_blank" rel="noopener" hidden>Photo of the bill</a></p><form id="form">');

const SITE_JS = `
let row;
const UNPICKED = '?'; // not a client, so Save is refused until one or None is picked
const broken = message => say('Something went wrong: ' + message + ' Close this box and open it again.');
function next(told, ok) { // told: what became of the last one
  lock(true);
  call('nextSitePayment', null, answer => {
    const unpicked = $('client').querySelector('[value="?"]');
    if (unpicked) unpicked.remove();
    $('form').reset(); $('photo').hidden = true; $('left').textContent = '';
    if (!answer) { outOnly(); say((told ? told + ' ' : '') + 'No answer is left to add.', true); return; }
    row = answer.row; id = answer.form.id; fill(answer.form);
    if (answer.problem) { $('client').add(new Option('Choose', UNPICKED), 0); $('client').value = UNPICKED; }
    outOnly();
    $('left').textContent = answer.left + ' left';
    if (answer.photo) { $('photo').href = answer.photo; $('photo').hidden = false; }
    lock(false);
    say(told || '', ok);
    if (!answer.problem) return;
    const todo = document.createElement('span'); // only what is still to do is red, not what was saved
    todo.className = 'bad'; todo.textContent = (told ? ' ' : '') + answer.problem;
    $('say').appendChild(todo);
  }, broken);
}
$('form').onsubmit = event => {
  event.preventDefault();
  if (busy) return;
  lock(true); say('Saving...', true);
  call('saveSitePayment', { row: row, form: typed() }, answer => {
    if (answer.done) return next(answer.message, answer.ok);
    lock(false); say(answer.message, answer.ok);
  }, failed);
};
$('skip').onclick = () => {
  if (busy) return;
  lock(true); say('Skipping...', true);
  call('skipSitePayment', { row: row, id: id }, answer => next(answer.message, answer.ok), broken);
};
call('paymentChoices', null, data => { lists(data); next('', true); }, broken);
`;

const CLIENT_HTML = `<form id="form"><label class="wide">Client's name<input id="name" autocomplete="off" autofocus></label>
<div class="wide"><button id="create">Create</button></div></form><p id="say" role="status"></p>`;

const CLIENT_JS = `
let busy = false;
$('form').onsubmit = event => {
  event.preventDefault();
  if (busy) return;
  busy = true; $('create').disabled = true; say('Making the tab...', true);
  const done = () => { busy = false; $('create').disabled = false; };
  call('createClient', $('name').value, answer => {
    done(); say(answer.message, answer.made);
    if (answer.made) $('name').value = '';
  }, message => { done(); say('No tab was made. ' + message); });
};
`;

const OPEN_HTML = `<label>Search<input id="search" autocomplete="off" autofocus></label><div id="list"></div><p id="say" role="status">Loading...</p>`;

const OPEN_JS = `
let clients = [];
function show() {
  const want = $('search').value.trim().toLowerCase();
  const found = clients.filter(c => c.label.toLowerCase().includes(want));
  $('list').textContent = '';
  found.forEach(c => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = c.label;
    b.onclick = () => call('openClient', c.tab, () => google.script.host.close(), say);
    $('list').appendChild(b);
  });
  say(found.length ? '' : 'No client found.', true);
}
$('search').oninput = show;
$('search').onkeydown = event => { const first = $('list').firstChild; if (event.key === 'Enter' && first) first.click(); };
call('clientTabs', null, data => { clients = data; show(); }, say);
`;

function dialog(title, html, script, height) {
  const page = HtmlService.createHtmlOutput(STYLE + html + '<script>' + COMMON + script + '</script>').setWidth(480).setHeight(height);
  SpreadsheetApp.getUi().showModalDialog(page, title);
}
function showAddPayment() { dialog('Add payment', PAYMENT_HTML, PAYMENT_JS + ADD_JS, 610); }
function showSitePayments() {
  if (!SpreadsheetApp.getActive().getSheetByName(SITE)) return SpreadsheetApp.getUi().alert(NO_SITE);
  dialog('Add site payments', SITE_HTML, PAYMENT_JS + SITE_JS, 660);
}
function showNewClient() { dialog('New client', CLIENT_HTML, CLIENT_JS, 190); }
function showOpenClient() { dialog('Open client', OPEN_HTML, OPEN_JS, 420); }

// ---- what the boxes ask for

/** The list Entries offers in a column, so that the form and the sheet cannot drift apart. */
function choices(entries, column) {
  const rule = entries.getRange(column + '2').getDataValidation();
  const list = rule && rule.getCriteriaValues()[0];
  return list && list.getValues ? list.getValues().map(r => String(r[0])).filter(v => v !== '') : [];
}

function paymentChoices() {
  const book = SpreadsheetApp.getActive(), entries = book.getSheetByName(ENTRIES);
  const last = JSON.parse(PropertiesService.getUserProperties().getProperty('payment') || 'null');
  return {
    today: Utilities.formatDate(new Date(), book.getSpreadsheetTimeZone(), 'yyyy-MM-dd'),
    accounts: ACCOUNTS, clients: choices(entries, 'C'), categories: choices(entries, 'D'), parts: PARTS, names: choices(entries, 'L'),
    unfinished: last && !last.done ? last.form : null,
  };
}

const word = v => String(v == null ? '' : v).trim();
// a comma only where lakhs or thousands have one, so that "1,5" is not read as 15
const amount = v => { const s = word(v); return s === '' ? '' : /^(\d*\.?\d+|\d{1,3}(,\d{2,3})*,\d{3}(\.\d+)?)$/.test(s) ? Number(s.replace(/,/g, '')) : NaN; };

function savePayment(form) {
  LockService.getDocumentLock().waitLock(15000); // one at a time, so two saves cannot get the same row
  return writePayment(form);
}

/**
 * Writes the form into the next free row of Entries; the caller holds the lock. saved: the row is there, ok: and its Check is
 * in order. also(row), for a site answer, writes what goes with that row, in the same flush.
 */
function writePayment(form, also) {
  const book = SpreadsheetApp.getActive(), entries = book.getSheetByName(ENTRIES), zone = book.getSpreadsheetTimeZone();
  const no = why => ({ saved: false, ok: false, message: 'Not saved. ' + why });
  const day = word(form.date);
  const date = /^20\d\d-\d\d-\d\d$/.test(day) ? Utilities.parseDate(day, zone, 'yyyy-MM-dd') : null;
  if (!date || Utilities.formatDate(date, zone, 'yyyy-MM-dd') !== day) return no('Enter a real date.');
  const way = word(form.way), out = way === 'Money out';
  if (way !== 'Money in' && !out) return no('Choose Money in or Money out.');
  const sum = amount(form.amount), charged = amount(form.charged);
  if (!(sum > 0)) return no('Type the amount as a number above zero.');
  if (Number.isNaN(charged)) return no('Type Charged to client as a plain number.');
  const account = word(form.account), into = word(form.into), client = word(form.client);
  if (!ACCOUNTS.includes(account)) return no('Choose the account.');
  if (into !== '' && !ACCOUNTS.includes(into)) return no('Choose To account from the list.');
  if (into !== '' && !out) return no('To account is only for Money out.');
  if (client !== '' && !choices(entries, 'C').includes(client)) return no('Choose the client from the list.');
  const part = word(form.part), material = amount(form.material);
  if (part !== '' && (!PARTS.includes(part) || client === '' || into !== '')) return no('Part is only for a client\'s payment.');
  if (part === 'Both' && !(material > 0 && material < (charged === '' ? sum : charged))) return no('For Both, type a Material amount below the total.');
  if (part !== 'Both' && material !== '') return no('Material amount is only for Both.');
  const row = [date, word(form.what), client, word(form.category), out ? '' : sum, out ? sum : '', account, into, charged, part, material, word(form.payee)];

  const used = entries.getRange(1, 1, entries.getMaxRows(), row.length).getValues();
  // the note of the save under way. Add payment: one per person. A site answer: one the whole sheet sees, under the answer's
  // id until its Status is set, so that whoever takes it up again does not write it twice
  const props = also ? PropertiesService.getDocumentProperties() : PropertiesService.getUserProperties();
  const slot = also ? form.id : 'payment';
  const last = JSON.parse(props.getProperty(slot) || 'null');
  const done = note => (also ? props.deleteProperty(slot) : props.setProperty(slot, JSON.stringify({ ...note, done: true })));
  const key = r => JSON.stringify(r.map(String));
  const held = last && used[last.row - 1] ? key(used[last.row - 1]) : '';
  // the same press again, or a run that was stopped: if its row holds this form, it is saved already
  let n = last && (last.id === form.id || !last.done) && held === key(row) ? last.row : 0;
  // the same box, changed after a save whose answer never arrived: a second row would pay it twice
  if (!n && last && last.id === form.id && held === last.key) {
    if (also) { also(last.row); SpreadsheetApp.flush(); }
    done(last);
    return no(also ? 'This answer is already in Entries row ' + last.row + '. Correct it there if it needs it.'
      : 'This box already saved Entries row ' + last.row + ', before you changed it. Correct that row in Entries, or close this box and open it again for another payment.');
  }
  if (!n) {
    n = used.reduce((end, r, i) => (r.some(v => v !== '') ? i + 1 : end), 1) + 1;
    if (n > used.length) return no('Entries is full. Add rows at the bottom of it first.');
    props.setProperty(slot, JSON.stringify({ id: form.id, row: n, done: false, form: also ? undefined : form, key: key(row) })); // before the write
    // the apostrophe keeps text as text: never a formula, a date or a number
    entries.getRange(n, 1, 1, row.length).setValues([row.map(v => (typeof v === 'string' && v !== '' ? "'" + v : v))]);
    entries.getRange(n, 2).clearNote(); // the row may have been cleared and used again: not the old payment's photo
  }
  if (also) also(n);
  SpreadsheetApp.flush();
  done({ id: form.id, row: n, key: key(row) });

  let check = 'OK';
  try {
    check = String(entries.getRange(n, row.length + 1).getValue()); // the Check column
  } catch (error) {
    console.warn(error); // the row is saved; only reading its Check failed
  }
  const ok = check.startsWith('OK');
  return { saved: true, ok: ok, message: ok ? 'Saved in Entries row ' + n + '.' : 'Entries row ' + n + ' needs a look: ' + check };
}

// ---- payments entered on site: the form's answers wait in the Site tab until someone adds them

/** The Site tab as it is now, its columns found by the question's words. The first run adds Status after the last one. */
function siteTab() {
  const site = SpreadsheetApp.getActive().getSheetByName(SITE);
  if (!site) throw new Error(NO_SITE);
  const rows = site.getRange(1, 1, site.getMaxRows(), site.getMaxColumns()).getValues();
  const heads = rows[0].map(h => word(h).toLowerCase());
  const at = name => heads.indexOf(name.toLowerCase());
  const missing = ['Date', 'Money out or in', 'Amount'].find(name => at(name) < 0);
  if (missing) throw new Error('The Site tab has no column "' + missing + '". Help says what to call each question.');
  let status = at('Status');
  if (status < 0) {
    status = heads.reduce((end, h, i) => (h ? i + 1 : end), 0);
    if (status >= site.getMaxColumns()) site.insertColumnAfter(status);
    site.getRange(1, status + 1).setValue('Status');
  }
  const cell = (row, name) => { const v = rows[row - 1][at(name)]; return v === undefined ? '' : v; };
  const stamps = rows.map(r => { const v = r[Math.max(at('Timestamp'), 0)]; return v instanceof Date ? String(v.getTime()) : word(v); });
  // the time of the answer, so that it stays itself when the tab is sorted; two of one time are told apart by what they say
  const id = row => {
    const stamp = stamps[row - 1], alone = stamp !== '' && stamps.indexOf(stamp) === stamps.lastIndexOf(stamp);
    return 'site-' + stamp + (alone ? '' : '-' + JSON.stringify(rows[row - 1].filter((v, i) => i !== status)));
  };
  const waiting = row => !word(rows[row - 1][status]) && rows[row - 1].some(v => v !== '');
  // why the answer the box shows in that row can no longer be taken, or ''
  const gone = (row, answer) => {
    if (!(row > 1 && row <= rows.length) || answer !== id(row)) return 'The Site tab changed while this box was open.';
    const s = word(rows[row - 1][status]);
    return s && 'This answer was already ' + s[0].toLowerCase() + s.slice(1) + '.';
  };
  return { site: site, rows: rows, status: status, cell: cell, id: id, waiting: waiting, gone: gone };
}

const photoLink = v => word(v).split(/[\s,]+/).find(s => s.startsWith('https://')) || '';

/** The first answer not yet added, as the fields of the payment form. null: none is left. */
function nextSitePayment() {
  const tab = siteTab(), left = tab.rows.map((r, i) => i + 1).slice(1).filter(tab.waiting);
  if (!left.length) return null;
  const book = SpreadsheetApp.getActive(), row = left[0], get = name => tab.cell(row, name);
  // on site they type the number or the name, not both
  const typed = word(get('Client')).replace(/\s+/g, ' '), want = typed.toLowerCase();
  const same = choices(book.getSheetByName(ENTRIES), 'C').filter(c => {
    const l = c.toLowerCase();
    return l === want || l.split(' ')[0] === want || l.slice(l.indexOf(' ') + 1) === want;
  });
  const client = typed && same.length === 1 ? same[0] : '';
  const day = get('Date'), way = word(get('Money out or in')).toLowerCase();
  return {
    row: row, left: left.length, photo: photoLink(get('Photo of the bill')),
    problem: typed && !client ? 'The client typed was "' + typed + '". Choose the client.' : '',
    form: {
      id: tab.id(row), date: day instanceof Date ? Utilities.formatDate(day, book.getSpreadsheetTimeZone(), 'yyyy-MM-dd') : '',
      way: ['Money in', 'Money out'].find(w => w.toLowerCase() === way) || '', amount: word(get('Amount')), account: word(get('Account')),
      what: word(get('Description')), client: client, category: word(get('Category')), into: '', charged: '', part: '', material: '',
      payee: word(get('Paid to')),
    },
  };
}

/** savePayment's answer, and done: the box goes to the next answer. */
function saveSitePayment({ row, form }) {
  LockService.getDocumentLock().waitLock(15000); // the check and the write under one lock: two people cannot add one answer
  const tab = siteTab(), why = tab.gone(row, form.id);
  if (why) return { saved: false, ok: false, done: true, message: 'Not saved. ' + why };
  const photo = photoLink(tab.cell(row, 'Photo of the bill'));
  let marked = false;
  const answer = writePayment(form, n => {
    marked = true;
    tab.site.getRange(row, tab.status + 1).setValue('Added, Entries row ' + n);
    if (photo) SpreadsheetApp.getActive().getSheetByName(ENTRIES).getRange(n, 2).setNote('Bill photo: ' + photo);
  });
  return marked ? { ...answer, done: true } : answer;
}

function skipSitePayment({ row, id }) {
  LockService.getDocumentLock().waitLock(15000);
  const tab = siteTab(), why = tab.gone(row, id);
  if (why) return { ok: false, message: 'Not skipped. ' + why };
  tab.site.getRange(row, tab.status + 1).setValue('Skipped');
  SpreadsheetApp.flush();
  return { ok: true, message: 'Skipped.' };
}

// ---- the bank check: the pasted statement against the account's own tab

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// the whole day a date cell is on in the sheet's time zone, whatever its hour. Each date is asked for once
function daysIn(zone) {
  const seen = new Map();
  return date => {
    const time = date.getTime();
    if (!seen.has(time)) seen.set(time, Date.parse(Utilities.formatDate(date, zone, 'yyyy-MM-dd')) / 864e5);
    return seen.get(time);
  };
}
const dayText = day => {
  const d = new Date(day * 864e5);
  return String(d.getUTCDate()).padStart(2, '0') + '-' + MONTHS[d.getUTCMonth()] + '-' + d.getUTCFullYear();
};

/** A pasted date, as a whole day: a real date, or dd/mm/yyyy, dd-mm-yyyy, dd/mm/yy, dd-mmm-yyyy. null if it is none. */
function pastedDay(v, dayOf) {
  if (v instanceof Date) return dayOf(v);
  const m = /^(\d{1,2})([\/-])(\d{1,2}|[A-Za-z]{3})\2(\d\d|\d{4})$/.exec(word(v));
  if (!m) return null;
  const month = m[3].length === 3 ? MONTHS.findIndex(x => x.toLowerCase() === m[3].toLowerCase()) : m[3] - 1;
  const d = new Date(Date.UTC(m[4].length === 2 ? 2000 + Number(m[4]) : m[4], month, m[1]));
  return d.getUTCMonth() === month && d.getUTCDate() === Number(m[1]) ? d.getTime() / 864e5 : null;
}

/**
 * For each bank line, the index of its row in book, or -1. Both hold { day, out, in }: whole days, and paise. A match has the
 * same direction and amount and is at most 5 days apart; each row is used once, and the nearest dates go first.
 */
function matchBank(bank, book) {
  const free = new Map(), key = (line, day) => line.out + '|' + line.in + '|' + day;
  book.forEach((row, i) => {
    const k = key(row, row.day);
    if (!free.has(k)) free.set(k, []);
    free.get(k).push(i);
  });
  const order = bank.map((l, i) => i).sort((a, b) => bank[a].day - bank[b].day || a - b), found = bank.map(() => -1);
  for (let apart = 0; apart <= 5; apart++) {
    order.forEach(i => {
      if (found[i] >= 0) return;
      for (const day of [bank[i].day - apart, bank[i].day + apart]) {
        const rows = free.get(key(bank[i], day));
        if (rows && rows.length) { found[i] = rows.shift(); return; }
      }
    });
  }
  return found;
}

/** Writes a result beside each pasted line, and the account's rows that the bank does not have. Nothing else changes. */
function checkBank() {
  const book = SpreadsheetApp.getActive(), tab = book.getSheetByName(BANK), ui = SpreadsheetApp.getUi();
  if (!tab) return go(BANK);
  const account = word(tab.getRange('B3').getValue());
  if (account !== 'Current' && account !== 'Savings') return ui.alert('Choose Current or Savings in B3 first.');
  const sheet = book.getSheetByName(account);
  if (!sheet) return go(account);
  const height = tab.getMaxRows() - 5;
  const pasted = tab.getRange(6, 1, height, 4).getValues();
  const shown = sheet.getRange(6, 1, sheet.getMaxRows() - 5, 4).getValues(); // Date, Description, Debit, Credit
  if (shown[0][1] !== 'Brought Forward') return ui.alert('The tab ' + account + ' is not showing its rows. Look at it, then press again.');
  const paise = v => (word(v) === '-' ? 0 : Math.round(Number(amount(v)) * 100)); // blank is 0, and NaN if it is not an amount
  const dayOf = daysIn(book.getSpreadsheetTimeZone());
  const rows = shown.slice(1).filter(r => r[0] instanceof Date) // not the opening line
    .map(r => ({ day: dayOf(r[0]), out: paise(r[2]), in: paise(r[3]), date: r[0], what: r[1], debit: r[2], credit: r[3] }));

  const results = Array.from({ length: height }, () => ['']), lines = [];
  pasted.forEach((r, at) => {
    if (r.every(v => word(v) === '')) return;
    const day = pastedDay(r[0], dayOf), out = paise(r[2]), into = paise(r[3]);
    if (day !== null && out >= 0 && into >= 0 && (out > 0) !== (into > 0)) lines.push({ at: at, day: day, out: out, in: into });
    else results[at] = ['Cannot read this line.'];
  });
  const found = matchBank(lines, rows);
  lines.forEach((line, i) => {
    const r = rows[found[i]], apart = r && Math.abs(r.day - line.day);
    results[line.at] = [!r ? 'Not in the sheet' : apart ? 'Found, but the date is ' + apart + (apart === 1 ? ' day' : ' days') + ' away'
      : ('Found: ' + dayText(r.day) + ' ' + r.what).trim()];
  });
  const days = lines.map(l => l.day), first = Math.min(...days), last = Math.max(...days), used = new Set(found);
  const missing = rows.filter((r, i) => !used.has(i) && r.day >= first && r.day <= last)
    .map(r => [r.date, r.what === '' ? '' : "'" + r.what, r.debit, r.credit]); // the apostrophe: never a formula

  const need = Math.max(height, missing.length);
  if (need > height) tab.insertRowsAfter(tab.getMaxRows(), need - height);
  while (missing.length < need) missing.push(['', '', '', '']); // over the old list
  tab.getRange(6, 5, height, 1).setValues(results);
  tab.getRange(6, 7, need, 4).setValues(missing);
  tab.activate();
}

function createClient(name) {
  LockService.getDocumentLock().waitLock(15000); // one at a time, so two cannot get the same number
  const message = newClient(SpreadsheetApp.getActive(), name);
  return { made: message.startsWith('Made the tab'), message: message };
}

/** The clients that have a tab. */
function clientTabs() {
  const book = SpreadsheetApp.getActive(), info = book.getSheetByName(INFO);
  return info.getRange(HEAD + 1, 1, info.getMaxRows() - HEAD, 4).getValues()
    .map(r => r.map(v => String(v).trim()))
    .filter(r => r[3] && book.getSheetByName(r[3]))
    .map(r => ({ label: (r[0] + ' ' + r[1]).trim(), tab: r[3] }));
}

function openClient(tab) {
  if (!clientTabs().some(c => c.tab === tab)) throw new Error('That tab is no longer there.');
  SpreadsheetApp.getActive().getSheetByName(tab).activate();
}

// ----

/** Puts each client tab's id beside its project, so that Home can link to it. Writes only when something changed. */
function linkTabs(book) {
  try {
    const info = book.getSheetByName(INFO);
    if (!book.getSheetByName(HOME) || !info) return;
    const column = info.getRange(HEAD, 1, 1, info.getMaxColumns()).getValues()[0].indexOf('Tab id') + 1; // hidden
    if (!column) return;
    const count = info.getMaxRows() - HEAD;
    const ids = info.getRange(HEAD + 1, column, count, 1), now = ids.getValues();
    const next = info.getRange(HEAD + 1, 4, count, 1).getValues().map(r => {
      const tab = String(r[0]).trim() && book.getSheetByName(String(r[0]).trim());
      return [tab ? tab.getSheetId() : ''];
    });
    if (next.some((r, i) => String(r[0]) !== String(now[i][0]))) ids.setValues(next);
  } catch (error) {
    console.warn(error); // only the links on Home are lost
  }
}

function newClient(book, typed) {
  const info = book.getSheetByName(INFO);
  const name = String(typed).trim().replace(/\s+/g, ' ');
  if (!name) return 'Type the name first.';
  const template = book.getSheetByName(TEMPLATE);
  if (!template) return 'The tab ' + TEMPLATE + ' is missing. File > Version history can bring it back.';

  const rows = info.getRange(HEAD + 1, 1, info.getMaxRows() - HEAD, 25).getValues().map(r => r.map(v => String(v).trim()));
  const same = rows.findIndex(r => r[1].toLowerCase() === name.toLowerCase());
  if (same >= 0 && rows[same][3]) {
    return book.getSheetByName(rows[same][3])
      ? name + ' already has the tab ' + rows[same][3] + '. For a second project, add something to the name.'
      : 'Row ' + (HEAD + 1 + same) + ' says the tab is ' + rows[same][3] + ', but no tab has that name. Give the tab that name again, or clear Tab name.';
  }
  const at = same >= 0 ? same : rows.findIndex(r => TYPED.every(c => !r[c]));
  if (at < 0) return 'Project Information is full. Add rows at the bottom first.';
  const number = rows[at][0] || nextNumber(rows.map(r => r[0]));

  const wanted = (number + ' ' + name).replace(/[\[\]*?:\/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
  let tab = wanted;
  for (let i = 2; book.getSheetByName(tab); i++) tab = wanted + ' ' + i;

  // The order matters: after a write, a read, a new warning or even a write after flush() waits about 8 s while the
  // sheet recalculates. So read everything, add the warning, then make all the writes and flush once.
  const choices = template.getRange('B3').getDataValidation();
  const typedIn = typedCells(template);
  const idColumn = info.getRange(HEAD, 1, 1, info.getMaxColumns()).getValues()[0].indexOf('Tab id') + 1; // hidden

  const copy = book.insertSheet(tab, template.getIndex() - 1, { template: template });
  protect(copy, typedIn);
  try {
    // the list in B3 has this client only later
    copy.getRange('B3').clearDataValidations().setValue(number + ' ' + name).setDataValidation(choices);
    info.getRange(HEAD + 1 + at, 1, 1, 2).setValues([[number, "'" + name]]); // the apostrophe: a name is never a formula
    if (!rows[at][2]) info.getRange(HEAD + 1 + at, 3).setValue('Active');
    info.getRange(HEAD + 1 + at, 4).setValue(tab); // this is what links the tab
    if (idColumn) info.getRange(HEAD + 1 + at, idColumn).setValue(copy.getSheetId()); // Home links to it
    SpreadsheetApp.flush(); // a write that fails does so here, where the tab can still be taken back
  } catch (error) {
    book.deleteSheet(copy);
    info.getRange(HEAD + 1 + at, 4).clearContent(); // it was empty, and a name with no tab would block trying again
    throw error;
  }
  return 'Made the tab ' + tab + '. Its quotes go in row ' + (HEAD + 1 + at) + '.';
}

/** P01, P02 -> P03. Keeps the letters and the zeros of the highest number in use. */
function nextNumber(used) {
  let best = { letters: 'P', digits: '00' };
  used.forEach(v => {
    const m = /^(.*?)(\d+)$/.exec(v);
    if (m && Number(m[2]) >= Number(best.digits)) best = { letters: m[1], digits: m[2] };
  });
  return best.letters + String(Number(best.digits) + 1).padStart(best.digits.length, '0');
}

/** The cells people type in, by the template's warning before typing over a formula. Nothing: the tab works without it. */
function typedCells(template) {
  try {
    const from = template.getProtections(SpreadsheetApp.ProtectionType.SHEET)[0];
    return from && from.getUnprotectedRanges().map(r => r.getA1Notation());
  } catch (error) {
    console.warn(error);
  }
}

/** That warning is not copied with a tab. */
function protect(copy, cells) {
  if (!cells) return;
  try {
    copy.protect().setWarningOnly(true).setUnprotectedRanges(cells.map(a => copy.getRange(a)));
  } catch (error) {
    console.warn(error);
  }
}
