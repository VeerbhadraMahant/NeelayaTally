# Payments due, statement, limits, site entry, bank check: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tell the firm who to ask for money, give clients a safe statement, warn on spending limits, take payments from site, and find what the bank has and the sheet does not.

**Architecture:** Due, Statement and limits are formulas over the ledger in `Workings`, checked by `cases.py` and the Test tab like the Job plan. Site entry and the bank check are Apps Script functions in `buttons.gs`, checked by `check.mjs` against a stand-in sheet.

**Tech Stack:** Python 3 with openpyxl and Pillow, Google Sheets formulas, Apps Script, Node.

**Spec:** [docs/superpowers/specs/2026-12-31-due-site-bank-design.md](../specs/2026-12-31-due-site-bank-design.md)

## Global Constraints

- The repository is public: no client names, figures or files. All data is made up. Never open the .xlsx files, the recording, the transcript or `private/`.
- Never change the master or the client's copy. Only test copies made by this plan.
- Everything is free. No new Google permission: `@OnlyCurrentDoc` stays in `buttons.gs`.
- The Statement tab never shows a cost, a charge, a margin, a vendor, an account or a typed description.
- A mistake in Due, a limit, Site or Bank check never changes an account balance or a client's Money left.
- Formulas: follow [docs/sheet.md](../../sheet.md), "What an upload changes". Never use typed text as a SUMIF, COUNTIF or XLOOKUP criterion that reads `*`, `?` and `~` as patterns. Ranges beside typed rows are cut to the list's own length, as `ROOM` does, so deleting rows is safe.
- Nothing is sent by the sheet: a WhatsApp link only opens with the text filled in.
- No emojis. Commits end with the attribution line given to the session.

## Review Focus

1. A client name with `&`, `#` or Marathi letters must arrive whole in the WhatsApp text. (Task 1)
2. A client who pays more than one instalment at once: the rest must flow to the next line, never go below 0 on any. (Task 1)
3. A payment described as "Ply for Vendor A, our margin 5,000" must not reach the Statement through any column. (Task 2)
4. Two people adding the same site answer at once must write one row. (Task 4)
5. Two equal bank payments on one day with only one in the sheet: one is found, the other is missing. (Task 5)

## Layout

| Place | Columns |
|---|---|
| Due | Heading row 5, lines in rows 6 to 1005. A Client, B For, C Amount, D Due date, E Notes, F Received, G Still due, H Status, I Message, J Check. A3:B3 Overdue, C3:D3 Due this week |
| Project Information | Y Phone (typed), after the hidden X |
| Categories | A Name, B Group, **C Monthly limit**, D Check |
| Monthly, category list | A Category, B Group, C Spent in the month, **D Limit, E Over by** |
| Home | Row 4 the overdue line, row 10 the limits line. Row 16 is a new button row, so `HOME_HEAD` becomes 18 and row 17 is the gap |
| Buttons | `('showSitePayments', 'Add site payments', 6, 12, 'next')`, `('goDue', 'Due', 2, 16)`, `('goStatement', 'Statement', 4, 16)`, `('goBankCheck', 'Bank check', 6, 16)`, the last three small |
| Statement | A to D only are for printing. B1 firm's name and B3 client are typed. F holds the note on saving it as a PDF |
| Bank check | B3 account. Heading row 5: A Date, B Description, C Withdrawn, D Deposited (pasted), E Result; G Date, H Description, I Out, J In: in the sheet, not at the bank |

New tabs go after People: Due, Statement, Bank check.

---

### Task 1: The Due tab

**Files:** Modify `sheet/build.py` (new `due_tab(ws, w)`, Workings, `info_tab`, `style`, `fill`, `test_tab`, `finish`, `home`, `BUTTONS`, `help_tab`), `sheet/cases.py`, `sheet/buttons.gs` (`TYPED` gains 24, `newClient` reads 25 columns, `goDue`), `sheet/images.gs`, `sheet/check.mjs`

**Interfaces:**
- Produces: `DUE = 'Due'`, `DUE_HEAD, DUE_END = 5, 1005`; Workings `'Due who'`, `'Due left'`, `'Due for'`, `'Due day'`, `'Due status'` beside the lines (blank unless the line is good), which Task 2 reads; `about(who, 'Party phone')`. cases.py: `solve(..., plan=(), due=())`, `expected['due']` a list of `dict(state, received, left, status, message)`, `expected['dueTotals']` `dict(overdue, week)`.

- [ ] **Step 1: The hand case** `due_money()`, index 7. "+3" is today plus 3 days. D1 has phone `98765 43210` and is called `Asha & Sons`; D2 has none. D1 receives 45,000 Project payment and 20,000 Design fee, and 5,000 goes back to them as Project payment.

| Line | | Expect |
|---|---|---|
| 1 | D1, Project payment, 30000, -10 | received 30000, Paid, no message |
| 2 | D1, Project payment, 30000, +3 | received 0, left 30000, Due this week |
| 3 | D1, Project payment, 40000, -2 | received 10000, left 30000, Overdue |
| 4 | D1, Design fee, 20000, no date | Paid |
| 5 | D1, Execution fee, 10000, no date | left 10000, No date |
| 6 | D2, Project payment, 5000, +30 | left 5000, Later |
| 7 | D2, For `Carpenter` | red |
| 8 | D2, Project payment, no amount | red |

Totals: overdue 30,000, this week 30,000. The link of line 3 is `https://wa.me/919876543210?text=` and the encoded text "Hello Asha & Sons, a gentle reminder: Project payment of Rs 30,000 for your project was due on <date>. Thank you."; line 6 starts `https://wa.me/?text=`. Paise show only when there are any; lakhs have Indian commas (1,50,000).

- [ ] **Step 2:** Random cases get due lines, 10% spoiled. For every client and purpose, Received over the lines is the smaller of what was received (0 if negative) and the sum of the good lines. A mistake in Due changes no other figure: solve with `due=()` gives equal accounts and projects.
- [ ] **Step 3:** Build the tab, the Phone column, Home's row 4 and the button. Status text "Every line is OK." as on the Job plan. Overdue is red, Due this week amber. Lines are sorted by the user, never by the sheet.
- [ ] **Step 4:** `node sheet/check.mjs`; upload cases 0 to 7 (4 once). Expected: Differences 0. Compare the message with `FORMULA` or the hyperlink value. Send `finish` and `home` to case 7.
- [ ] **Step 5:** Help lines, `docs/sheet.md` (eight cases), hand steps group K. Commit `feat: show which client payments are due`.

### Task 2: The Statement tab

**Files:** Modify `sheet/build.py` (new `statement_tab(ws, w)`, `style`, `test_tab`, `finish`, `help_tab`), `sheet/cases.py`, `sheet/buttons.gs`, docs

**Interfaces:**
- Consumes: Task 1's Workings columns; the ledger's Client receipt rows.
- Produces: `STATEMENT = 'Statement'`; `expected['statement']` for the first good project.

- [ ] **Step 1: Tests.** `fill` chooses the first good project of every case. Compare the quotes, received, balance, the number and sum of payments, and the number and sum of dues with the answers. In case 7 the descriptions, vendors and accounts of all rows hold the word `SECRET`, and `SUMPRODUCT(--ISNUMBER(SEARCH("SECRET",Statement!A1:J1000)))` must be 0.
- [ ] **Step 2: Build it.** Blank with "Choose the client." until B3 is a good project. Payments by date, refunds as a minus. Dues in order of date. No gridlines, fits one page wide, prints A to D only (print area).
- [ ] **Step 3:** Upload cases 0, 1, 2 and 7: Differences 0. Read the whole tab of case 7 as the client's client would.
- [ ] **Step 4:** Help, docs. Commit `feat: add a statement that is safe to send to a client`.

### Task 3: Monthly spending limits

**Files:** Modify `sheet/build.py` (Categories, Workings, `monthly_tab`, `home`, `info_tab`, `style`, `finish`, `help_tab`, `test_tab`), `sheet/cases.py`, docs

**Interfaces:**
- Produces: `solve(..., limits={})` by category name; Workings `'Category limit'`; `expected['over']` by category for the chosen month.

- [ ] **Step 1: Tests.** Case 0 (December 2026) gets limits Salary 7000, Tiles 9000, Office 0, Glass 50000. Spent there: Salary 8,000, Tiles 9,000, Glass 19,000. So over: Salary 1,000 and nothing else. A bad limit (`ten`, -5) turns the category's Check red with "Type the monthly limit as a plain number, not below zero." and random cases include one; the category itself must then behave as a red category does today.
- [ ] **Step 2: Build it.** Every reference to the Check column of Categories moves to D. Home's row 10 always speaks of the current month, whatever month Monthly shows; its text is as in the spec, largest first, joined by commas.
- [ ] **Step 3:** Upload cases 0, 1, 2, 3 and 7: Differences 0. Commit `feat: warn when a month's spending passes a limit`.

### Task 4: Payments entered on site

**Files:** Modify `sheet/buttons.gs`, `sheet/build.py` (`BUTTONS`, `help_tab`), `sheet/images.gs`, `sheet/check.mjs`; create `docs/site-form.md`

**Interfaces:**
- Consumes: `savePayment(form)`, `paymentChoices()`.
- Produces: `showSitePayments()`; `nextSitePayment()` returns `{ row, left, form, photo, problem }` or `null`; `saveSitePayment({ row, form })` returns savePayment's answer; `skipSitePayment(row)`. `savePayment`'s body moves to `writePayment(form)`, called by both while holding the lock.

- [ ] **Step 1: Tests in check.mjs,** with a sheet `Site` whose columns are in another order than in the form, and a `Status` column that the first run adds after the last heading:
  - the oldest answer without a status comes first, with the fields filled; `Money out` or `Money in` sets the way; an unknown client leaves Client empty and `problem` names what was typed
  - saving writes one Entries row, sets Status to `Added, Entries row N` and a note with the photo's link on its Description
  - saving the same answer again writes nothing and says it was already added
  - a run stopped after the write and tried again writes one row
  - skip sets `Skipped`; then `null` when none is left; no tab Site gives the message "There is no Site tab yet. Help says how to make the form."
- [ ] **Step 2:** See them fail, then build. The box reuses the payment form's fields and script, titled "Add site payments", with "3 left", a link to the photo (only `https://` links are shown) and a Skip button. The id of an answer's save is `site-<row>-<timestamp>`, so savePayment's own guard also holds.
- [ ] **Step 3:** `docs/site-form.md`: the exact steps and question words to make the form, link it to the sheet, name the tab Site, share the link, and what the photo question changes. State what was tried and what was not.
- [ ] **Step 4:** Help, hand steps group L. Commit `feat: add payments that were entered on site`.

### Task 5: The bank check

**Files:** Modify `sheet/build.py` (new `bank_tab(ws)`, `style`, `BUTTONS`, `help_tab`, `finish`), `sheet/buttons.gs`, `sheet/images.gs`, `sheet/check.mjs`, docs

**Interfaces:**
- Produces: `checkBank()` (menu, and a button on the tab), `matchBank(bank, book)`: both lists hold `{ day, out, in }` with whole days and paise; returns for each bank line the index in `book` or -1.

- [ ] **Step 1: Tests in check.mjs.** `matchBank`: exact day; 5 days apart matches, 6 does not; an equal amount in the other direction does not match; two equal bank lines and one row give one match; with rows on days 1 and 4 and bank lines on days 3 and 5, each gets a different row and 4-3 is taken first. `checkBank` on a stand-in tab: every date form in the spec, `1,50,000.00`, `31/02/2026` and `abc` say "Cannot read this line."; results and the list on the right as the spec words them; a second press replaces the old results; pasted cells are never changed.
- [ ] **Step 2:** See them fail, then build. The account's rows come from its own tab (row 6 down; the opening line is left out). The list on the right covers the days from the first to the last readable line. Read everything first, then write once. With 1,000 lines against 5,000 rows it must not compare every pair: group rows by direction and amount.
- [ ] **Step 3:** `node sheet/check.mjs`; upload cases 0 and 1: Differences 0. Help, hand steps group M2. Commit `feat: compare a bank statement with the sheet`.

### Task 6: All of it on a real sheet

- [ ] **Step 1:** `python sheet/cases.py`, `node sheet/check.mjs`, then all eight cases: Differences 0.
- [ ] **Step 2:** On the fresh test sheet of the Job plan's Task 8, or a new one: run groups K, L, M2, and look at every new tab and Home on screen.
- [ ] **Step 3:** A fresh reviewer reads the whole branch diff against both specs. Fix what is real, rerun what it touches, push, update the pull request.
