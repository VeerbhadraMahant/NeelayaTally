import { NeedsReconnect, Offline, SheetGone, type Cell, type SheetsApi } from './sheetsApi'

const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets'
const DRIVE = 'https://www.googleapis.com/drive/v3'

// ---- Sign-in and sheet picker ----

type TokenReply = { access_token?: string; expires_in?: number; scope?: string; error?: string }
type PickerReply = { action: string; docs?: { id: string }[] }
type Builder = {
  addView(v: unknown): Builder; setOAuthToken(t: string): Builder; setDeveloperKey(k: string): Builder
  setAppId(id: string): Builder; setCallback(f: (r: PickerReply) => void): Builder
  build(): { setVisible(v: boolean): void }
}
// The parts of Google's two scripts that are used here.
declare global {
  var google: {
    accounts?: { oauth2: { initTokenClient(config: {
      client_id: string; scope: string; prompt: string
      callback(r: TokenReply): void; error_callback(e: { type: string }): void
    }): { requestAccessToken(): void } } }
    picker?: { PickerBuilder: new () => Builder; ViewId: { SPREADSHEETS: unknown } }
  } | undefined
  var gapi: { load(name: string, options: {
    callback(): void; onerror(): void; timeout: number; ontimeout(): void
  }): void } | undefined
}

let token: { value: string; until: number } | null = null

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = src
    script.onload = () => resolve()
    script.onerror = () => {
      script.remove()
      reject(new Offline('Could not reach Google.'))
    }
    document.head.append(script)
  })
}

/** Call at start-up. Browsers block the sign-in window if it opens too long after the tap. */
export async function prepare(): Promise<void> {
  if (!globalThis.google?.accounts) await loadScript('https://accounts.google.com/gsi/client')
}

/** Must be called from a tap, because it may open a window. */
export async function connect(): Promise<void> {
  if (!globalThis.google?.accounts) await prepare()
  const reply = await new Promise<TokenReply>((resolve, reject) => {
    globalThis.google!.accounts!.oauth2.initTokenClient({
      client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
      scope: SCOPE,
      prompt: '', // ask for permission the first time only
      callback: resolve,
      error_callback: (e) => reject(new Error(e.type === 'popup_failed_to_open'
        ? 'The browser blocked the Google window. Allow pop-ups for this app and try again.'
        : 'Google sign-in was closed before it finished.')),
    }).requestAccessToken()
  })
  if (!reply.access_token || !reply.scope?.split(' ').includes(SCOPE))
    throw new Error('Google did not give the app permission to use its sheets.')
  token = { value: reply.access_token, until: Date.now() + (Number(reply.expires_in) - 60) * 1000 }
}

export const isConnected = (): boolean => token !== null && Date.now() < token.until

/** Only forgets the sign-in here. Revoking it would also cut off the person's other devices. */
export function disconnect(): void {
  token = null
}

/** Picking a sheet is also what lets the app open it. */
export async function pickSheet(): Promise<string | null> {
  if (!isConnected()) throw new NeedsReconnect('Connect to Google first.')
  if (!globalThis.gapi) await loadScript('https://apis.google.com/js/api.js')
  if (!globalThis.google?.picker) {
    await new Promise<void>((resolve, reject) => {
      const onerror = () => reject(new Offline('Could not reach Google.'))
      globalThis.gapi!.load('picker', { callback: resolve, onerror, timeout: 30_000, ontimeout: onerror })
    })
  }
  const { PickerBuilder, ViewId } = globalThis.google!.picker!
  return new Promise((resolve, reject) => {
    new PickerBuilder()
      .addView(ViewId.SPREADSHEETS)
      .setOAuthToken(token!.value)
      .setDeveloperKey(import.meta.env.VITE_GOOGLE_API_KEY)
      .setAppId(import.meta.env.VITE_GOOGLE_APP_ID)
      .setCallback((r) => {
        if (r.action === 'picked') resolve(r.docs?.[0]?.id ?? null)
        if (r.action === 'cancel') resolve(null)
        if (r.action === 'error') reject(new Error('Google could not show your sheets. Try again.'))
      })
      .build().setVisible(true)
  })
}

// ---- Sheets and Drive calls ----

type ErrorBody = { error?: { message?: string; errors?: { reason?: string }[]; details?: { reason?: string }[] } }

const DATE_COLUMNS = ['Date', 'Date typed']
const MONEY_COLUMNS = ['Amount', 'Design quote', 'Execution quote', 'Project quote', 'Received before',
  'Spent before', 'Real balance']

const range = (tab: string) => `'${tab.replaceAll("'", "''")}'`
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** stringValue is never read as a formula, whatever it starts with. */
const rowData = (row: Cell[]) => ({ values: row.map((c) => ({
  userEnteredValue: c === null || c === '' ? undefined
    : typeof c === 'number' ? { numberValue: c }
    : typeof c === 'boolean' ? { boolValue: c }
    : { stringValue: c },
})) })

export function googleSheets(fetchFn: typeof fetch = (...a) => fetch(...a)): SheetsApi {
  /** once: for calls that would do the same thing twice if a lost reply made us repeat them. */
  async function call<T>(method: string, url: string, body?: unknown, once = false): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      if (!isConnected()) throw new NeedsReconnect('Connect to Google again.')
      let status: number
      let reply: unknown
      try {
        const response = await fetchFn(url, {
          method,
          cache: 'no-store', // no figures left in the browser's files
          headers: { Authorization: `Bearer ${token!.value}`, 'Content-Type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(30_000),
        })
        status = response.status
        const text = await response.text()
        reply = text.startsWith('{') ? JSON.parse(text) : {}
      } catch {
        throw new Offline('Could not reach Google.')
      }
      if (status >= 200 && status < 300) return reply as T

      const { error } = reply as ErrorBody
      const reasons = [...(error?.errors ?? []), ...(error?.details ?? [])].map((r) => r.reason ?? '')
      const busy = status === 429 || status >= 500 || (status === 403 && reasons.some((r) => /rateLimit/i.test(r)))
      if (busy && !once && attempt < 3) {
        await wait(1000 * 2 ** attempt)
        continue
      }
      if (busy) throw new Error('Google is busy. Wait a minute and try again.')
      if (status === 401) {
        token = null
        throw new NeedsReconnect('Connect to Google again.')
      }
      // Other reasons, such as a full Drive or an API that is not switched on, come with their own message.
      const noAccess = reasons.every((r) => /forbidden|permission|notAuthorized/i.test(r))
      if (status === 404 || (status === 403 && noAccess))
        throw new SheetGone('This sheet is not there, or is not shared with you.')
      throw new Error(`Google refused the request: ${error?.message ?? status}`)
    }
  }

  const tabIds = async (id: string): Promise<Map<string, number>> => {
    const { sheets } = await call<{ sheets: { properties: { title: string; sheetId?: number } }[] }>(
      'GET', `${SHEETS}/${id}?fields=sheets.properties(sheetId,title)`)
    return new Map(sheets.map((s) => [s.properties.title, s.properties.sheetId ?? 0]))
  }

  return {
    async create(title, tabs) {
      const names = Object.keys(tabs)
      const { spreadsheetId } = await call<{ spreadsheetId: string }>('POST', `${SHEETS}?fields=spreadsheetId`, {
        properties: { title, locale: 'en_IN', timeZone: 'Asia/Kolkata' },
        sheets: names.map((name, i) => ({
          properties: { sheetId: i + 1, title: name, gridProperties: { frozenRowCount: 1 } },
          data: [{ rowData: tabs[name].map(rowData) }],
        })),
      }, true)
      const requests = names.flatMap((name, i) => tabs[name][0].flatMap((heading, column) => {
        const numberFormat = DATE_COLUMNS.includes(String(heading)) ? { type: 'DATE', pattern: 'dd-mmm-yyyy' }
          : MONEY_COLUMNS.includes(String(heading)) ? { type: 'NUMBER', pattern: '#,##0.00' } : null
        return numberFormat ? [{ repeatCell: {
          range: { sheetId: i + 1, startRowIndex: 1, startColumnIndex: column, endColumnIndex: column + 1 },
          cell: { userEnteredFormat: { numberFormat } }, fields: 'userEnteredFormat.numberFormat',
        } }] : []
      }))
      // Only looks. Failing here would hide a sheet that is already made and works.
      if (requests.length > 0)
        await call('POST', `${SHEETS}/${spreadsheetId}:batchUpdate`, { requests }).catch(() => {})
      return spreadsheetId
    },

    async access(id) {
      const [{ user }, file] = await Promise.all([
        call<{ user: { displayName: string } }>('GET', `${DRIVE}/about?fields=user(displayName)`),
        call<{ name: string; trashed?: boolean; capabilities: { canEdit: boolean }; appProperties?: { lastBackup?: string } }>(
          'GET', `${DRIVE}/files/${id}?fields=name,trashed,capabilities(canEdit),appProperties`),
      ])
      if (file.trashed) throw new SheetGone('This sheet is in the Google Drive bin.')
      return { title: file.name, canEdit: file.capabilities.canEdit, userName: user.displayName,
        lastBackup: file.appProperties?.lastBackup ?? null }
    },

    async read(id, tabs) {
      const there = await tabIds(id) // asking for a missing tab would fail the whole read
      const names = tabs.filter((t) => there.has(t))
      const query = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER' })
      for (const name of names) query.append('ranges', range(name))
      const { valueRanges } = names.length === 0 ? { valueRanges: [] }
        : await call<{ valueRanges: { values?: Cell[][] }[] }>('GET', `${SHEETS}/${id}/values:batchGet?${query}`)
      return Object.fromEntries(tabs.map((t) => [t, valueRanges[names.indexOf(t)]?.values ?? []]))
    },

    // appendCells always starts at the first column. values:append guesses where the table is, and
    // can shift the row sideways when the sheet has gaps.
    async append(id, tab, row) {
      const sheetId = (await tabIds(id)).get(tab)
      if (sheetId === undefined) throw new SheetGone(`The "${tab}" tab is not in the sheet.`)
      await call('POST', `${SHEETS}/${id}:batchUpdate`,
        { requests: [{ appendCells: { sheetId, rows: [rowData(row)], fields: 'userEnteredValue' } }] }, true)
    },

    async writeRows(id, tab, rows) {
      await call('POST', `${SHEETS}/${id}/values:batchUpdate`, {
        valueInputOption: 'RAW', // text stays text
        data: rows.map(({ row, cells }) => ({ range: `${range(tab)}!A${row}`, values: [cells] })),
      })
    },

    async replaceTabs(id, tabs) {
      const there = await tabIds(id)
      const requests = Object.entries(tabs).flatMap(([title, rows]) => {
        const old = there.get(title)
        const sheetId = old ?? Math.floor(Math.random() * 2 ** 31)
        const gridProperties = { rowCount: Math.max(rows.length, 1), columnCount: Math.max(...rows.map((r) => r.length), 1) }
        return [
          old === undefined ? { addSheet: { properties: { sheetId, title, gridProperties } } }
            : { updateSheetProperties: { properties: { sheetId, gridProperties },
              fields: 'gridProperties(rowCount,columnCount)' } },
          { updateCells: { range: { sheetId }, rows: rows.map(rowData), fields: 'userEnteredValue' } },
        ]
      })
      await call('POST', `${SHEETS}/${id}:batchUpdate`, { requests })
    },

    async backup(id, title, date) {
      await call('POST', `${DRIVE}/files/${id}/copy?fields=id`, { name: title }, true)
      await call('PATCH', `${DRIVE}/files/${id}?fields=id`, { appProperties: { lastBackup: date } })
    },
  }
}
