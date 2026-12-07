/** A report described once and rendered both as a printable page (PDF) and as an Excel file. */
export type Cell = string | number | null | undefined
export type ColKind = 'text' | 'money' | 'num'
export type Tone = 'green' | 'red' | 'brand' | 'violet'

export interface ReportTable {
  title?: string
  icon?: string
  head: string[]
  rows: Cell[][]
  foot?: Cell[]
  /** how to format each column; defaults: first column text, numbers as money */
  kinds?: ColKind[]
  /** optional color per row (e.g. green income / red expense) */
  rowTones?: (Tone | null)[]
  /** optional color per column (wins over rowTones), e.g. paid green / remaining red */
  colTones?: (Tone | null)[]
}

export interface ReportDoc {
  org: string
  title: string
  icon: string
  period: string
  issued: string
  currency: string
  stats?: { label: string; value: number; tone: Tone; icon: string }[]
  tables: ReportTable[]
  bars?: { m: string; inc: number; exp: number }[]
  barLabels?: [string, string]
}

export function colKind(tb: ReportTable, i: number, v: Cell): ColKind {
  if (tb.kinds?.[i]) return tb.kinds[i]
  return typeof v === 'number' ? 'money' : 'text'
}
