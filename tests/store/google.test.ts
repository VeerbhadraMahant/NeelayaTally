import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { connect, disconnect, googleSheets, isConnected, pickSheet } from '../../src/store/google'
import { NeedsReconnect, Offline, SheetGone } from '../../src/store/sheetsApi'

const SCOPE = 'https://www.googleapis.com/auth/drive.file'
type Call = { method: string; url: URL; body: any; auth: string }
let calls: Call[]
let signIn: { reply?: object; error?: string }

const TABS = { sheets: [{ properties: { title: 'Entries', sheetId: 7 } }, { properties: { title: 'Real balances' } }] }

/** Answers each request with the next reply; a number is a status with an empty body. */
function google(...replies: (object | number | Error | [number, object])[]) {
  return googleSheets(async (url, init) => {
    calls.push({ method: init!.method!, url: new URL(String(url)), body: init!.body && JSON.parse(String(init!.body)),
      auth: new Headers(init!.headers).get('Authorization')! })
    const reply = replies.shift()
    if (reply === undefined) throw new Error('more requests than expected')
    if (reply instanceof Error) throw reply
    const [status, body] = Array.isArray(reply) ? reply : typeof reply === 'number' ? [reply, {}] : [200, reply]
    return new Response(JSON.stringify(body), { status })
  })
}

beforeEach(async () => {
  vi.useFakeTimers()
  calls = []
  signIn = { reply: { access_token: 'abc', expires_in: 3600, scope: SCOPE } }
  vi.stubGlobal('google', { accounts: { oauth2: { initTokenClient: (config: any) => ({
    requestAccessToken: () => (signIn.error ? config.error_callback({ type: signIn.error }) : config.callback(signIn.reply)),
  }) } } })
  await connect()
})
afterEach(() => {
  disconnect()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('connection', () => {
  it('lasts until shortly before the token runs out', () => {
    expect(isConnected()).toBe(true)
    vi.advanceTimersByTime(3530_000)
    expect(isConnected()).toBe(true)
    vi.advanceTimersByTime(20_000)
    expect(isConnected()).toBe(false)
  })

  it('sends nothing without a token', async () => {
    disconnect()
    await expect(google().read('s', ['Entries'])).rejects.toThrow(NeedsReconnect)
    await expect(pickSheet()).rejects.toThrow(NeedsReconnect)
    expect(calls).toEqual([])
  })

  it('says what went wrong with a sign-in', async () => {
    disconnect()
    signIn = { error: 'popup_closed' }
    await expect(connect()).rejects.toThrow('closed before it finished')
    signIn = { error: 'popup_failed_to_open' }
    await expect(connect()).rejects.toThrow('Allow pop-ups')
    signIn = { reply: { error: 'access_denied' } }
    await expect(connect()).rejects.toThrow('did not give the app permission')
    signIn = { reply: { access_token: 'abc', expires_in: 3600, scope: 'openid' } }
    await expect(connect()).rejects.toThrow('did not give the app permission')
    expect(isConnected()).toBe(false)
  })
})

describe('requests', () => {
  it('reads raw values and gives [] for a tab that is not there', async () => {
    const api = google(TABS, { valueRanges: [{ values: [['ID', 46383, true]] }, {}] })
    expect(await api.read('s1', ['Entries', 'Projects', 'Real balances']))
      .toEqual({ Entries: [['ID', 46383, true]], Projects: [], 'Real balances': [] })
    const { url, method, auth } = calls[1]
    expect([method, auth, url.pathname]).toEqual(['GET', 'Bearer abc', '/v4/spreadsheets/s1/values:batchGet'])
    expect(url.searchParams.getAll('ranges')).toEqual(["'Entries'", "'Real balances'"])
    expect(url.searchParams.get('valueRenderOption')).toBe('UNFORMATTED_VALUE')
    expect(url.searchParams.get('dateTimeRenderOption')).toBe('SERIAL_NUMBER')
  })

  it('appends a row with text kept as text', async () => {
    await google(TABS, {}).append('s1', 'Entries', ['=1+1', 12.5, true, '', null])
    expect(calls[1].url.pathname).toBe('/v4/spreadsheets/s1:batchUpdate')
    expect(calls[1].body).toEqual({ requests: [{ appendCells: { sheetId: 7, fields: 'userEnteredValue', rows: [{ values: [
      { userEnteredValue: { stringValue: '=1+1' } }, { userEnteredValue: { numberValue: 12.5 } },
      { userEnteredValue: { boolValue: true } }, {}, {}] }] } }] })
  })

  it('writes rows in one request, as they are', async () => {
    await google({}).writeRows('s1', 'Real balances', [{ row: 2, cells: ['=1+1', null] }, { row: 9, cells: [''] }])
    expect(calls).toHaveLength(1)
    expect([calls[0].method, calls[0].url.pathname]).toEqual(['POST', '/v4/spreadsheets/s1/values:batchUpdate'])
    expect(calls[0].body).toEqual({ valueInputOption: 'RAW', data: [
      { range: "'Real balances'!A2", values: [['=1+1', null]] }, { range: "'Real balances'!A9", values: [['']] }] })
  })

  it('replaces a tab, adding it if it is missing', async () => {
    await google(TABS, {}).replaceTabs('s1', { Entries: [['a', 'b'], []], New: [['c']] })
    const [resize, fill, add, fillNew] = calls[1].body.requests
    expect(resize.updateSheetProperties.properties).toEqual({ sheetId: 7, gridProperties: { rowCount: 2, columnCount: 2 } })
    expect(fill.updateCells).toMatchObject({ range: { sheetId: 7 }, fields: 'userEnteredValue' })
    expect(add.addSheet.properties).toMatchObject({ title: 'New', gridProperties: { rowCount: 1, columnCount: 1 } })
    expect(fillNew.updateCells.range.sheetId).toBe(add.addSheet.properties.sheetId)
  })

  it('creates a sheet and formats dates and amounts', async () => {
    expect(await google({ spreadsheetId: 'new' }, {}).create('Tally', { Entries: [['ID', 'Date', 'Amount']] })).toBe('new')
    expect(calls[0].body.sheets[0].data[0].rowData[0].values[0]).toEqual({ userEnteredValue: { stringValue: 'ID' } })
    expect(calls[1].body.requests.map((r: any) => [r.repeatCell.range.startColumnIndex, r.repeatCell.cell.userEnteredFormat.numberFormat.type]))
      .toEqual([[1, 'DATE'], [2, 'NUMBER']])
    expect(await google({ spreadsheetId: 'new' }, 400).create('Tally', { Entries: [['Date']] })).toBe('new')
  })

  it('reads who the person is and what they may do', async () => {
    const user = { user: { displayName: 'Test user' } }
    expect(await google(user, { name: 'Tally', capabilities: { canEdit: true } }).access('s1'))
      .toEqual({ title: 'Tally', canEdit: true, userName: 'Test user', lastBackup: null })
    expect(await google(user, { name: 'Tally', capabilities: { canEdit: false }, appProperties: { lastBackup: '2026-12-01' } }).access('s1'))
      .toEqual({ title: 'Tally', canEdit: false, userName: 'Test user', lastBackup: '2026-12-01' })
    await expect(google(user, { trashed: true, capabilities: { canEdit: true } }).access('s1')).rejects.toThrow(SheetGone)
  })

  it('makes a named copy and notes the date on the original', async () => {
    await google({ id: 'copy' }, {}).backup('s1', 'Tally backup 2026-12-27', '2026-12-27')
    expect(calls.map((c) => [c.method, c.url.pathname, c.body])).toEqual([
      ['POST', '/drive/v3/files/s1/copy', { name: 'Tally backup 2026-12-27' }],
      ['PATCH', '/drive/v3/files/s1', { appProperties: { lastBackup: '2026-12-27' } }]])
  })
})

describe('failures', () => {
  const read = (...replies: Parameters<typeof google>) => google(...replies).read('s1', ['Entries'])

  it.each([[401, NeedsReconnect], [403, SheetGone], [404, SheetGone]])('turns %i into its own error', async (status, type) => {
    await expect(read(status)).rejects.toThrow(type)
    expect(isConnected()).toBe(status !== 401)
  })

  it('turns a lost connection into Offline', async () => {
    await expect(read(new TypeError('Failed to fetch'))).rejects.toThrow(Offline)
  })

  it('shows what Google says about other errors', async () => {
    await expect(read([400, { error: { message: 'Bad range' } }])).rejects.toThrow('Google refused the request: Bad range')
    await expect(read([403, { error: { message: 'API not enabled', details: [{ reason: 'SERVICE_DISABLED' }] } }]))
      .rejects.toThrow('API not enabled')
    await expect(read([403, { error: { message: 'Drive is full', errors: [{ reason: 'storageQuotaExceeded' }] } }]))
      .rejects.toThrow('Drive is full')
    await expect(read([403, { error: { errors: [{ reason: 'insufficientFilePermissions' }] } }])).rejects.toThrow(SheetGone)
  })

  it.each([429, 503, [403, { error: { errors: [{ reason: 'userRateLimitExceeded' }] } }] as [number, object]])(
    'waits and tries again after %o', async (busy) => {
      const result = read(busy, busy, TABS, { valueRanges: [{ values: [['ID']] }] })
      await vi.runAllTimersAsync()
      expect(await result).toEqual({ Entries: [['ID']] })
    })

  it('gives up after three more tries', async () => {
    const result = expect(read(500, 500, 500, 500)).rejects.toThrow('Google is busy')
    await vi.runAllTimersAsync()
    await result
    expect(calls).toHaveLength(4)
  })

  it.each(['append', 'create', 'backup'])('never repeats %s', async (name) => {
    const first = name === 'append' ? [TABS] : []
    const api = google(...first, 500)
    const job = name === 'append' ? api.append('s1', 'Entries', ['x'])
      : name === 'create' ? api.create('Tally', {}) : api.backup('s1', 'x', '2026-12-27')
    await expect(job).rejects.toThrow('Google is busy')
    expect(calls).toHaveLength(first.length + 1)
  })
})

describe('pickSheet', () => {
  it.each([[{ action: 'picked', docs: [{ id: 'chosen' }] }, 'chosen'], [{ action: 'cancel' }, null], [{ action: 'error' }, 'refused']])(
    'handles %o', async (reply, expected) => {
      const used: Record<string, unknown> = {}
      const chain: any = new Proxy({}, { get: (_, name) => (value: unknown) => {
        used[String(name)] = value
        return name === 'build' ? { setVisible: () => { for (const r of [{ action: 'loaded' }, reply]) (used.setCallback as any)(r) } } : chain
      } })
      vi.stubGlobal('gapi', {})
      vi.stubGlobal('google', { ...globalThis.google, picker: { ViewId: { SPREADSHEETS: 'sheets' }, PickerBuilder: function () { return chain } } })
      expect(await pickSheet().catch(() => 'refused')).toBe(expected)
      expect(used).toMatchObject({ addView: 'sheets', setOAuthToken: 'abc' })
    })
})
