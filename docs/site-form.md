# The form for payments made on site

People on site fill in a Google Form on their phones. The answers land in a tab of the sheet named `Site`. Nothing counts until
someone at a computer adds it with Tally > Add site payments. The form is made by hand, once per sheet: Google's script
service cannot add a photo question. It is free.

## Make it

The sheet's script must be in place first ([sheet.md](sheet.md), "Make a new master", step 4): without it there is no
Add site payments.

1. Open the sheet on a computer and choose Tools > Create a new form. A form opens, and the sheet gets a new tab for its answers.
2. Rename that tab to `Site`.
3. Name the form, then add these questions. The words must be exactly these, because the script finds the columns by them.
   Their order is free.

   | Question | Type | Choices or rule |
   |---|---|---|
   | `Date` | Date | |
   | `Money out or in` | Multiple choice | `Money out`, `Money in` |
   | `Amount` | Short answer | Response validation: Number, greater than 0 |
   | `Account` | Multiple choice | `Current`, `Savings`, `Cash` |
   | `Description` | Short answer | |
   | `Client` | Short answer | The number (P01) or the name as in Project Information. Leave blank for the firm's own |
   | `Category` | Short answer | |
   | `Paid to` | Short answer | |

   Mark Date, Money out or in, Amount and Account as required.
4. Optional: add `Photo of the bill`, type File upload, at most one file. See below first.
5. Press Publish, choose who may answer, then Copy responder link and send it to your own people. They can save it to the
   phone's home screen. An unpublished form cannot be answered.

Do not rename or delete the columns of `Site`. The first use of Add site payments adds a column `Status` after the last one.

## What the photo question changes

- Everyone filling in the form must sign in to a Google account. Without the question, anyone who has the link can answer, so
  share the link with care; an answer still counts only after someone adds it.
- Photos go to a folder in the Drive of whoever owns the form, and use that account's free space.
- A work or school account may not allow the question.
- The person adding the payment opens the photo from the box, so they need access to that folder. Share it with them if they
  are not the owner.

## Tried and not tried

Tried: the script against a stand-in for Google Sheets (`node sheet/check.mjs`), and the box's page in a browser with made-up
answers.

Not tried: making a form, linking it to a sheet, the real `Site` tab (including adding `Status` beside the table Google makes
for the answers), a File upload question, publishing and answering from a phone, and the box inside Google Sheets. The menu
names come from Google's help pages or memory of them and were not clicked through. Do one answer end to end before relying on it.
