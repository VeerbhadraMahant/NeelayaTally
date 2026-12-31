# Payments due, statement, limits, site entry and bank check: design

Status: the client approved the seven ideas, and the user asked for all of them to be built without further questions
(30 December 2026). Every choice below is therefore a call made here, open to change. Follows the
[job plan](2026-12-30-job-plan-design.md) design; its constraints hold here too: free, no real data, test copies only, payments
typed once, and formulas unless a script is named.

## B1. Payments due

**Why:** the firm asks for the next instalment late, or not at all, and then runs short.

A tab **Due**, one line per expected client payment.

| Column | |
|---|---|
| Client, For, Amount, Due date, Notes | Typed. For is Design fee, Execution fee or Project payment |
| Received | Automatic. What the client has paid for that purpose fills their lines in order of due date, then line order. A line without a date comes last |
| Still due | Amount less Received |
| Status | Paid; Overdue (date before today); Due this week (today to 6 days ahead); Later; No date |
| Message | A WhatsApp link, for every line that is not Paid |
| Check | As on the other tabs. A red line is left out |

- Red when: client unknown, For not one of the three, amount missing or not above 0 with at most two decimals, or a due date that
  is not a real date.
- Refunds to the client lower what was received. Money received beyond all lines is not shown here.
- The message opens WhatsApp with the text filled in. The person presses Send; nothing is sent by the sheet. Text:
  "Hello <client name>, a gentle reminder: <For> of Rs <still due> for your project <is due on dd-mmm-yyyy | was due on
  dd-mmm-yyyy | is due>. Thank you." It never mentions costs, margin or Short by.
- A new typed column **Phone** in Project Information (Y). Ten digits, after dropping one leading 0, get 91 in front; spaces, dashes and a leading
  + are removed. Any other length is used only when typed with + (91 and ten digits needs none). Without a usable phone the link lets the person choose the contact.
- Above the list: total overdue, and total due this week. Home gets one line: "Overdue from clients: <amount>", blank at 0, and a
  button Due.

## B2. Client statement

**Why:** clients ask where their payments stand, and the working tabs must never be shown to them.

A tab **Statement**: choose the client, and optionally type the firm's name (kept for the next time).

It shows only: firm's name, client's name, today's date, the three quotes with received and balance, each payment received (date, what
for, amount), and the lines from Due that are not Paid (for, still due, due date). A refund shows as a minus. While money has come for something with no quote, the total balance is
blank, and the side note says which quote to type.

It never shows a cost, a charge, a margin, a vendor, an account, or a typed description, because with a fixed quote even the total
charged would reveal the firm's profit. The tab says at the side, outside the printed columns, how to save it: select columns A to D,
then File > Download > PDF, Selected cells, Fit to width. The PDF is made by hand because doing it from the script needs wider Google access.

## B3. Monthly spending limits

**Why:** the firm wants to see where it should hold back, such as food and fuel.

- Categories gets a typed column **Monthly limit** before Check. Blank means no limit. Only a number of 0 or more is good. A limit
  on a receipt, fee or income category is ignored, and Check says so in orange.
- Monthly shows Limit and Over by beside each category spent on in the chosen month; Over by is red.
- Home shows a line for the current month, blank when nothing is over: "Over this month's limit: Site food by 1,200.00, Fuel by 300.00".
- A limit counts all spending in the category, for clients and for the firm. It never blocks a payment.

## C. Entry from site

**Why:** payments are made on site, and the buttons do not work in the phone app.

- A Google Form on the phone: Date, Money out or in, Amount, Account, Description, Client, Category, Paid to, and a photo of the bill.
  Its answers land in a tab of the sheet named **Site**.
- An answer does not count until someone at a computer adds it. Tally > Add site payments opens a box with the first answer not yet
  added, filled into the same fields as Add payment. They correct it, press Save, and the next one comes. Skip marks it as skipped.
- Saving uses the same function as Add payment, so all its rules and its guard against writing twice hold. The answer is marked
  Added with the Entries row, in a column of Site. The photo's link goes in a note on the row's Description.
- Columns of Site are found by their question's words, so their order does not matter.
- The form is made by hand once per sheet, with written steps: Google's script service cannot add a photo question. The photo question
  makes Google ask people to sign in. Without that question the form works for anyone who has its link.

## D. Bank check

**Why:** the balance here and at the bank differ, and nobody knows which payment is missing.

- A tab **Bank check**: choose Current or Savings, and paste the statement's Date, Description, Withdrawn and Deposited.
- A button Check the statement compares it with that account's rows and writes a result beside each line:
  "Found: <date> <description>", "Found, but the date is N days away", or "Not in the sheet".
- Beside it, the sheet's rows for that account within the statement's dates that the bank does not have.
- A match has the same direction and exactly the same amount, and dates at most 5 days apart. Each row is used once; the nearest date
  goes first, over all possible pairs.
- Pasted dates may be real dates or text as dd/mm/yyyy, dd-mm-yyyy, dd/mm/yy or dd-mmm-yyyy; amounts may have commas. A line that
  cannot be read says so and is left out of the matching.
- It changes nothing outside this tab.

## How it is checked

- B: new hand cases in `cases.py` compared by the Test tab, as for the job plan; random due lines in the random cases. Dates that depend on
  today are tested with due dates set from TODAY() in the test copy.
- B2: a test that no cost, margin, vendor or typed description from the case appears anywhere on the Statement tab.
- C and D: `check.mjs` runs the script code against the stand-in sheet: saving, skipping, a second press, moved columns; and each
  matching rule, repeated equal amounts, and unreadable lines.
- Everything once by hand on the test sheet.
