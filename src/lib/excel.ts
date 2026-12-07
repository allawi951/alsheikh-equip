import type { ReportDoc } from './report'
import { colKind } from './report'

const COLORS = {
  brand: 'FFB45309', brandLight: 'FFFEF3C7', head: 'FF292524', zebra: 'FFF5F5F4',
  green: 'FF047857', red: 'FFBE123C', violet: 'FF6D28D9', border: 'FFD6D3D1', white: 'FFFFFFFF',
}

/** Builds a styled, right-to-left .xlsx from a ReportDoc and downloads it. exceljs is loaded on demand. */
export async function exportExcel(doc: ReportDoc, filename: string, rtl = true) {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  wb.creator = doc.org
  wb.created = new Date()
  const ws = wb.addWorksheet(doc.title.slice(0, 30), {
    views: [{ rightToLeft: rtl, showGridLines: false }],
    pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } },
  })
  const maxCols = Math.max(4, ...doc.tables.map((t) => t.head.length))
  const moneyFmt = `#,##0.00 "${doc.currency}";[Red]-#,##0.00 "${doc.currency}"`
  const thin = { style: 'thin' as const, color: { argb: COLORS.border } }
  const border = { top: thin, bottom: thin, left: thin, right: thin }

  const banner = (text: string, size: number, fill: string, color: string, height: number) => {
    const r = ws.addRow([text])
    ws.mergeCells(r.number, 1, r.number, maxCols)
    const c = r.getCell(1)
    c.font = { bold: true, size, color: { argb: color }, name: 'Arial' }
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } }
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
    r.height = height
  }

  banner(`🚜 ${doc.org}`, 18, COLORS.brand, COLORS.white, 34)
  banner(`${doc.icon} ${doc.title}`, 15, COLORS.brandLight, 'FF92400E', 26)
  banner(`${doc.period}   •   ${doc.issued}`, 11, COLORS.white, 'FF57534E', 20)
  ws.addRow([])

  if (doc.stats?.length) {
    const labels = ws.addRow(doc.stats.map((s) => `${s.icon} ${s.label}`))
    const values = ws.addRow(doc.stats.map((s) => s.value))
    doc.stats.forEach((s, i) => {
      const l = labels.getCell(i + 1)
      l.font = { bold: true, size: 11, color: { argb: 'FF57534E' } }
      l.alignment = { horizontal: 'center' }
      l.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.zebra } }
      l.border = border
      const v = values.getCell(i + 1)
      v.numFmt = moneyFmt
      v.font = { bold: true, size: 16, color: { argb: COLORS[s.tone] } }
      v.alignment = { horizontal: 'center' }
      v.border = border
    })
    labels.height = 22
    values.height = 30
    ws.addRow([])
  }

  for (const tb of doc.tables) {
    if (tb.title) {
      const r = ws.addRow([`${tb.icon ?? '📋'} ${tb.title}`])
      ws.mergeCells(r.number, 1, r.number, maxCols)
      r.getCell(1).font = { bold: true, size: 13, color: { argb: COLORS.brand } }
      r.height = 22
    }
    const h = ws.addRow(tb.head)
    h.height = 24
    tb.head.forEach((_, i) => {
      const c = h.getCell(i + 1)
      c.font = { bold: true, size: 12, color: { argb: COLORS.white } }
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.head } }
      c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
      c.border = border
    })
    tb.rows.forEach((row, ri) => {
      const r = ws.addRow(row.map((v) => (v == null || v === '' ? '' : v)))
      r.height = 20
      row.forEach((v, i) => {
        const tone = tb.colTones?.[i] ?? tb.rowTones?.[ri]
        const c = r.getCell(i + 1)
        const kind = colKind(tb, i, v)
        if (ri % 2) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.zebra } }
        c.border = border
        c.alignment = { horizontal: kind === 'text' ? (rtl ? 'right' : 'left') : 'center', vertical: 'middle', wrapText: true }
        c.font = { size: 11, bold: i === 0 }
        if (typeof v === 'number') {
          c.numFmt = kind === 'money' ? moneyFmt : '#,##0.##'
          if (kind === 'money' && tone && tone !== 'brand') c.font = { size: 11, bold: true, color: { argb: COLORS[tone] } }
        }
      })
    })
    if (tb.foot) {
      const f = ws.addRow(tb.foot.map((v) => (v == null ? '' : v)))
      f.height = 24
      tb.foot.forEach((v, i) => {
        const c = f.getCell(i + 1)
        c.font = { bold: true, size: 12 }
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.brandLight } }
        c.border = { ...border, top: { style: 'medium', color: { argb: COLORS.brand } } }
        c.alignment = { horizontal: typeof v === 'number' ? 'center' : rtl ? 'right' : 'left', vertical: 'middle' }
        if (typeof v === 'number') c.numFmt = colKind(tb, i, v) === 'money' ? moneyFmt : '#,##0.##'
      })
    }
    ws.addRow([])
  }

  // column widths from content
  for (let i = 1; i <= maxCols; i++) {
    let w = 12
    for (const tb of doc.tables) {
      const vals = [tb.head[i - 1], ...tb.rows.map((r) => r[i - 1]), tb.foot?.[i - 1]]
      for (const v of vals) if (v != null) w = Math.max(w, Math.min(45, String(typeof v === 'number' ? v.toFixed(2) : v).length + 6))
    }
    ws.getColumn(i).width = i === 1 ? Math.max(w, 24) : w
  }

  const buf = await wb.xlsx.writeBuffer()
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename.replace(/[\\/:*?"<>|]/g, '-') + '.xlsx'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
