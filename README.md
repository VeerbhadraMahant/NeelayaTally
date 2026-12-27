# Tally

An installable web app for the accounts of a small project firm, for phone and desktop. The data lives in the
owner's own Google Sheet. There is no server and no other copy.

- Each payment is entered once, with whose money was used.
- Balances, funds held for each project, borrowing, project profit and the monthly tally are worked out from the entries.
- Rows changed by hand in the sheet are checked, and any that cannot be used are listed with the reason.

[The design](docs/superpowers/specs/2026-12-27-tally-app-design.md) explains the calculations.
[The setup guide](docs/setup.md) covers Google Cloud, hosting and handing the app over.

## Working on it

Needs Node 22.22 or later.

| Command | What it does |
|---|---|
| `npm run dev` | Runs the app. `/e2e/fake.html` runs it on made-up data, with no Google account. |
| `npm test` | Checks the calculations, the sheet and the screens |
| `npm run e2e` | Checks the whole app in Chrome, at phone and desktop size |
| `npm run build` | Builds the app into `dist` |

`src/domain` holds the calculations, `src/store` the sheet and Google, and `src/ui` the screens. Only
`src/store/google.ts` talks to Google.

Never commit client data. Sample data in tests is made up.
