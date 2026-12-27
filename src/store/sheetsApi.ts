export type Cell = string | number | boolean | null

export type Access = { title: string; canEdit: boolean; userName: string; lastBackup: string | null }

/** Everything the app needs from Google Sheets. Rows are 1-based, as in the sheet. */
export interface SheetsApi {
  /** Returns the new sheet's id. */
  create(title: string, tabs: Record<string, Cell[][]>): Promise<string>
  access(sheetId: string): Promise<Access>
  /** A tab that is not there reads as []. */
  read(sheetId: string, tabs: string[]): Promise<Record<string, Cell[][]>>
  append(sheetId: string, tab: string, row: Cell[]): Promise<void>
  /** All rows or none. A null cell leaves what is there; '' clears it. */
  writeRows(sheetId: string, tab: string, rows: { row: number; cells: Cell[] }[]): Promise<void>
  /** Replaces whole tabs and creates missing ones. */
  replaceTabs(sheetId: string, tabs: Record<string, Cell[][]>): Promise<void>
  backup(sheetId: string, title: string, date: string): Promise<void>
}

export class NeedsReconnect extends Error {}
export class SheetGone extends Error {}
export class Offline extends Error {}
