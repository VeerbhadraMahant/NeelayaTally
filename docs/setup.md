# Setting up Tally

The app needs one Google Cloud project, which identifies it to Google, and a place to host its files. Do this once
with a test project while developing, and once with the client's own Google account to go live.

Menu names were checked against Google's documentation in December 2026.

## Keeping it free

The app costs nothing to run, as long as these stay true:

- **No billing account** is linked to the Google Cloud project. Skip any free trial that asks for a card.
- Firebase stays on the **Spark** plan. Do not upgrade to Blaze.
- The paid **Scaled Tier** for Google's APIs stays off. The default Standard Tier
  [never produces charges](https://developers.google.com/workspace/guides/quota-pricing).
- The app uses its free `PROJECT_ID.web.app` address. A custom domain costs money every year.

Going over a free limit slows the app down or stops it until the limit resets. It does not create a bill.

## 1. Google Cloud project

At [console.cloud.google.com](https://console.cloud.google.com), signed in as whoever will own the app:

1. Create a project.
2. Under **APIs & Services > Library**, turn on **Google Sheets API**, **Google Drive API** and **Google Picker API**.
3. Under **Google Auth Platform > Branding**, enter an app name and a support email.
4. Under **Audience**, choose **External**. While the status is Testing, only the test users listed there can connect,
   so add each person's Google account. To go live, publish the app to production.
5. Under **Data Access**, add one scope: `https://www.googleapis.com/auth/drive.file`. It lets the app open only the
   files it made or that the person picked. Google lists it as non-sensitive. Add no other scope.
6. Under **Clients**, create a client of type **Web application**. Under **Authorized JavaScript origins**, add each
   address the app runs at, such as `http://localhost:5173` for development and `https://PROJECT_ID.web.app`. No
   redirect address is needed.
7. Under **APIs & Services > Credentials**, create an API key and restrict it:
   - Application restriction **Websites**: the same addresses as above, and `https://docs.google.com/*`, which the
     sheet picker needs.
   - API restriction: **Google Picker API** and **Google Drive API** only.

## 2. Tell the app about it

Copy `.env.example` to `.env.local` and fill in:

| Name | Where it is |
|---|---|
| `VITE_GOOGLE_CLIENT_ID` | The client from step 6 |
| `VITE_GOOGLE_API_KEY` | The key from step 7 |
| `VITE_GOOGLE_APP_ID` | The project **number**, under **IAM & Admin > Settings** |

All three can be seen in the built app. That is normal: the restrictions above protect them. They are read when the
app is built, so build again after a change.

## 3. Hosting

Firebase Hosting fits, because it belongs to the same Google project that the client will own. Its free plan
includes 10 GB of storage and 360 MB of transfer a day; one visit to this app is well under 1 MB. Any host for static
files works if it sends the headers in `firebase.json`.

1. At [console.firebase.google.com](https://console.firebase.google.com), add Firebase to the Google Cloud project.
2. Sign in: `npx firebase-tools login`
3. Build: `npm ci`, then `npm run build`
4. Publish: `npx firebase-tools deploy --only hosting --project PROJECT_ID`
5. Check that the address is in both lists from steps 6 and 7, then open it.

Repeat steps 3 and 4 for each new version. The next time the app is opened it still shows the old version while it
fetches the new one, so close it and open it once more.

## 4. First use

1. Open the address and connect to Google. On a phone, use **Add to Home screen** in the browser menu to install it.
2. Create a new sheet. It is made in the Drive of the person who is signed in, so the client should do this.
3. In **Settings**, add the projects, then check the categories.
4. In **Add**, enter an **Opening** entry for the money in each account, split by whose it is, and an **Opening loan**
   for each debt that already exists.
5. In **Accounts**, compare each balance with the bank. In **Settings**, make a backup copy.

To let someone else in, share the sheet with them in Google Sheets. They open the app and use **Choose a shared
sheet**. Someone with view access can read everything and change nothing.

Google's access lasts about an hour. After that the app asks to reconnect, and keeps what was typed.

## 5. Handing over

The client should own the Google Cloud project, the hosting and the sheet. The simplest way is to create all three
from the client's account. To move an existing project, go to **IAM & Admin > IAM**, give that account the **Owner** role, wait
until it can open the project, then remove your own access. Before that, change the support and contact emails under
**Google Auth Platform > Branding**. If the client's sheet was shared with you, ask for that to be removed too.

## Limits

- Google allows 60 reads and 60 writes a minute for each person. The app uses a few for each save.
- Two people changing the same row in the same second is not caught. The app compares the row with the sheet just
  before each save, but Google Sheets cannot lock it.
