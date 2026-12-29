/**
 * One tap for a new client: type the name in Project Information B3 and tick C3.
 * onEdit is a simple trigger, so it asks for no permission and also runs from the phone app.
 * shortcut: Google stops it after 30 seconds, without a word, if the sheet is still calculating (seen on a fresh copy). The
 * text beside the box says to tick again; make the formulas lighter if clients meet this often.
 * The rest of the sheet is formulas and works without this script.
 */
const INFO = 'Project Information', TEMPLATE = 'Client template', HEAD = 8;
const TYPED = [0, 1, 2, 3, 4, 7, 10, 18]; // the columns people fill in: number, name, status, tab, three quotes, notes

function onEdit(e) {
  const sheet = e.range.getSheet();
  if (sheet.getName() !== INFO || e.range.getRow() !== 3) return;
  const box = sheet.getRange('C3'), answer = sheet.getRange('D3');
  if (box.getValue() !== true) return; // the box, not the edit: Google can skip the run for a tick that follows the name quickly
  try {
    LockService.getDocumentLock().waitLock(15000); // one at a time, so two ticks cannot get the same number
    if (box.getValue() !== true) return; // the run before this one has done it
    box.setValue(false);
    answer.setValue('Making the tab...');
    SpreadsheetApp.flush();
    answer.setValue(newClient(e.source, sheet));
    SpreadsheetApp.flush();
  } catch (error) {
    answer.setValue('No tab was made. ' + error.message);
  }
}

function newClient(book, info) {
  const name = String(info.getRange('B3').getValue()).trim().replace(/\s+/g, ' ');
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
  info.getRange('B3').clearContent();
  protect(template, copy);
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
