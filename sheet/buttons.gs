/**
 * The tick boxes: a new client (Project Information or Home) and Save for a payment (Home).
 * onEdit and onOpen are simple triggers, so they ask for no permission. onEdit also runs from the phone app; whether onOpen
 * does is not known.
 * shortcut: Google stops a run after 30 seconds, without a word, if the sheet is still calculating (seen on a fresh copy). The
 * text beside the box says what to do; make the formulas lighter if clients meet this often.
 * The rest of the sheet is formulas and works without this script.
 */
const INFO = 'Project Information', TEMPLATE = 'Client template', HOME = 'Home', HEAD = 8;
const TYPED = [0, 1, 2, 3, 4, 7, 10, 18]; // the columns people fill in: number, name, status, tab, three quotes, notes
// done: the run before this one has already done what a second press asks for. first: the answer's text in a new sheet
const made = cell => (sheet, said) => said.startsWith('Made the tab') && sheet.getRange(cell).getValue() === '';
const saved = (sheet, said) => /^(Saved in|Entries row)/.test(said) && sheet.getRange('B18:B25').getValues().every(r => r[0] === '');
const BOXES = [
  { tab: INFO, box: 'C3', answer: 'D3', wait: 'Making the tab...', fail: 'No tab was made. ', done: made('B3'), run: (book, sheet) => newClient(book, sheet.getRange('B3')) },
  { tab: HOME, box: 'B30', answer: 'C30', wait: 'Making the tab...', fail: 'No tab was made. ', done: made('B29'), run: (book, sheet) => newClient(book, sheet.getRange('B29')),
    first: 'No tab in a minute? Tap the box again.' },
  { tab: HOME, box: 'B26', answer: 'C26', wait: 'Saving...', fail: 'Not saved. ', done: saved, run: savePayment, first: 'Tick the box to save.' },
];

function onEdit(e) {
  const sheet = e.range.getSheet(), name = sheet.getName();
  // a tab name typed by hand (column D) gets its link at once
  if (name === INFO && e.range.getColumn() <= 4 && e.range.getLastColumn() >= 4 && e.range.getLastRow() > HEAD) linkTabs(e.source);
  BOXES.filter(b => b.tab === name).forEach(b => tick(e.source, sheet, b, e.range.getA1Notation() === b.box));
}

function tick(book, sheet, b, pressed) {
  const box = sheet.getRange(b.box), answer = sheet.getRange(b.answer);
  // an edit of the box is a press, even if a second tap has unticked it already. After any other edit the box counts:
  // Google can skip the run for a tick that follows typing quickly
  if (!pressed && box.getValue() !== true) return;
  try {
    LockService.getDocumentLock().waitLock(15000); // one at a time, so two ticks cannot get the same number or row
    if (!pressed && box.getValue() !== true) return; // the run before this one has done it
    box.setValue(false);
    const before = String(answer.getValue());
    if (b.done(sheet, before)) return;
    if (!before.startsWith('Saving in')) answer.setValue(b.wait); // that text is savePayment's note of a stopped run
    SpreadsheetApp.flush();
    answer.setValue(b.run(book, sheet, answer));
    SpreadsheetApp.flush();
  } catch (error) {
    const said = String(answer.getValue());
    if (said.startsWith('Saved in')) return; // only reading the Check failed
    answer.setValue(said.startsWith('Saving in') ? said.split(' Error:')[0] + ' Error: ' + error.message : b.fail + error.message);
  }
}

/** Writes the form on Home into the next free row of Entries, then empties the form. */
function savePayment(book, home, answer) {
  const cells = home.getRange('B17:B25'), formulas = cells.getFormulas();
  // words starting with = or + turn into a formula on Home, so take a description or category as it was typed
  const form = cells.getValues().map(([v], i) => ((i === 4 || i === 6) && formulas[i][0] ? formulas[i][0].replace(/^=(?=[+-])/, '') : typeof v === 'string' ? v.trim() : v));
  const [date, way, amount, account, what, client, category, into, charged] = form;
  const out = way === 'Money out';
  const row = [date, what, client, category, out ? '' : amount, out ? amount : '', account, into, charged];
  const entries = book.getSheetByName('Entries');
  const used = entries.getRange(1, 1, entries.getMaxRows(), 9).getValues();

  // a run that was stopped left its row number. If that row holds this form, it is saved already
  const stopped = /^Saving in Entries row (\d+)/.exec(String(answer.getValue()));
  let n = stopped ? Number(stopped[1]) : 0;
  const same = (a, b) => (a instanceof Date ? b instanceof Date && a.getTime() === b.getTime() : String(a) === String(b));
  const written = n && used[n - 1] && used[n - 1].some(v => v !== '');
  // or the run got as far as emptying the amount
  if (!(written && (amount === '' || row.every((v, i) => same(v, used[n - 1][i]))))) {
    if (!(date instanceof Date)) return 'Not saved. Enter a real date, such as 5-Dec-2026.';
    if (way !== 'Money in' && !out) return 'Not saved. Choose Money in or Money out.';
    if (typeof amount !== 'number' || !(amount > 0)) return 'Not saved. Type the amount as a number above zero.';
    if (!['Current', 'Savings', 'Cash'].includes(account)) return 'Not saved. Choose the account.';
    if (into !== '' && !out) return 'Not saved. To account is only for Money out.';
    n = used.reduce((last, r, i) => (r.some(v => v !== '') ? i + 1 : last), 1) + 1;
    if (n > used.length) return 'Not saved. Entries is full. Add rows at the bottom of it first.';
    home.getRange('B17').setValue(date); // not =TODAY(), so a retry on another day still finds the row
    answer.setValue('Saving in Entries row ' + n + '. If this stays, tick Save again.');
    SpreadsheetApp.flush();
    // the apostrophe keeps text as text: never a formula, a date or a number
    entries.getRange(n, 1, 1, 9).setValues([row.map(v => (typeof v === 'string' && v !== '' ? "'" + v : v))]);
  }
  home.getRange('B19:C19').clearContent(); // the amount first: without it another tick saves nothing
  home.getRange('B18:C25').clearContent();
  home.getRange('B17').setFormula('=TODAY()');
  answer.setValue('Saved in Entries row ' + n + '.');
  SpreadsheetApp.flush();
  const check = String(entries.getRange(n, 10).getValue());
  return check.startsWith('OK') ? 'Saved in Entries row ' + n + '.' : 'Entries row ' + n + ' needs a look: ' + check;
}

function onOpen(e) {
  linkTabs(e.source);
  const home = e.source.getSheetByName(HOME);
  if (!home) return;
  BOXES.filter(b => b.first).forEach(b => {
    const answer = home.getRange(b.answer), said = String(answer.getValue());
    if (said !== b.first && !said.startsWith('Saving in')) answer.setValue(b.first);
  });
}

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
  const name = String(typed.getValue()).trim().replace(/\s+/g, ' ');
  if (!name) return 'Type the name in the yellow cell first, then tick the box.';
  const template = book.getSheetByName(TEMPLATE);
  if (!template) return 'The tab ' + TEMPLATE + ' is missing. File > Version history can bring it back.';

  const rows = info.getRange(HEAD + 1, 1, info.getMaxRows() - HEAD, 19).getValues().map(r => r.map(v => String(v).trim()));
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

  const copy = book.insertSheet(tab, template.getIndex() - 1, { template: template });
  try {
    const project = copy.getRange('B3'), choices = project.getDataValidation();
    project.clearDataValidations().setValue(number + ' ' + name).setDataValidation(choices); // the list has this client only later
    info.getRange(HEAD + 1 + at, 1, 1, 2).setValues([[number, name]]);
    if (!info.getRange(HEAD + 1 + at, 3).getValue()) info.getRange(HEAD + 1 + at, 3).setValue('Active');
    info.getRange(HEAD + 1 + at, 4).setValue(tab); // last: this is what links the tab
  } catch (error) {
    book.deleteSheet(copy);
    throw error;
  }
  typed.clearContent();
  protect(template, copy);
  linkTabs(book);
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

/** The warning before typing over a formula is not copied with a tab. The tab works without it. */
function protect(template, copy) {
  try {
    const from = template.getProtections(SpreadsheetApp.ProtectionType.SHEET)[0];
    if (!from) return;
    const typed = from.getUnprotectedRanges().map(r => copy.getRange(r.getA1Notation()));
    copy.protect().setWarningOnly(true).setUnprotectedRanges(typed);
  } catch (error) {
    console.warn(error);
  }
}
