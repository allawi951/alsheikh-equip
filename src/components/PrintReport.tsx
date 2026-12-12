import { money } from '../lib/format'
import { colKind, type Cell, type ReportDoc, type Tone } from '../lib/report'

const toneText: Record<Tone, string> = { green: 'text-emerald-700', red: 'text-rose-700', brand: 'text-amber-800', violet: 'text-violet-700' }
const toneBg: Record<Tone, string> = { green: 'bg-emerald-50 border-emerald-300', red: 'bg-rose-50 border-rose-300', brand: 'bg-amber-50 border-amber-300', violet: 'bg-violet-50 border-violet-300' }

/** Print-only layout (A4). Hidden on screen; shown when the user taps "PDF / Print". */
export function PrintReport({ doc }: { doc: ReportDoc | null }) {
  if (!doc) return null
  const fmt = (v: Cell, kind: string) => {
    if (v == null || v === '') return '—'
    if (typeof v !== 'number') return v
    return kind === 'money' ? <><span className="num">{money(v)}</span> <span className="text-[0.7em] opacity-70">{doc.currency}</span></> : <span className="num">{money(v)}</span>
  }
  const max = Math.max(1, ...(doc.bars ?? []).flatMap((b) => [b.inc, b.exp]))
  return (
    <div className="hidden print:block print-doc text-stone-900">
      <header className="flex items-center gap-4 border-b-4 border-amber-700 pb-4 mb-5">
        <img src={`${import.meta.env.BASE_URL}icon.svg`} className="w-20 h-20 rounded-2xl" alt="" />
        <div className="flex-1">
          <div className="text-3xl font-extrabold">{doc.org}</div>
          <div className="text-2xl font-bold text-amber-800 mt-1">{doc.icon} {doc.title}</div>
        </div>
        <div className="text-end text-base text-stone-600 leading-relaxed">
          <div className="font-bold">📅 {doc.period}</div>
          <div>🖨️ {doc.issued}</div>
        </div>
      </header>

      {doc.stats && doc.stats.length > 0 && (
        <div className="grid gap-3 mb-6" style={{ gridTemplateColumns: `repeat(${Math.min(doc.stats.length, 3)}, minmax(0,1fr))` }}>
          {doc.stats.map((s, i) => (
            <div key={i} className={`rounded-2xl border-2 p-4 text-center ${toneBg[s.tone]}`}>
              <div className="text-5xl leading-none mb-2">{s.icon}</div>
              <div className="text-lg font-bold text-stone-600">{s.label}</div>
              <div className={`text-3xl font-extrabold mt-1 ${toneText[s.tone]}`}>{fmt(s.value, 'money')}</div>
            </div>
          ))}
        </div>
      )}

      {doc.bars && doc.bars.length > 1 && (
        <div className="rounded-2xl border-2 border-stone-200 p-4 mb-6 break-inside-avoid">
          <div className="flex gap-6 text-base font-bold mb-3">
            <span className="flex items-center gap-2"><span className="w-4 h-4 rounded bg-emerald-600 inline-block" />{doc.barLabels?.[0]}</span>
            <span className="flex items-center gap-2"><span className="w-4 h-4 rounded bg-rose-500 inline-block" />{doc.barLabels?.[1]}</span>
          </div>
          <div className="flex items-end gap-4 h-44">
            {doc.bars.map((b) => (
              <div key={b.m} className="flex flex-col items-center flex-1 h-full justify-end">
                <div className="flex items-end gap-1 h-full">
                  <div className="w-5 bg-emerald-600 rounded-t" style={{ height: `${(b.inc / max) * 100}%` }} />
                  <div className="w-5 bg-rose-500 rounded-t" style={{ height: `${(b.exp / max) * 100}%` }} />
                </div>
                <div className="text-sm font-bold mt-1 num">{b.m}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {doc.tables.map((tb, ti) => {
        const wide = tb.head.length >= 7
        const pad = wide ? 'p-1.5' : 'p-3'
        return (
        <section key={ti} className={`mb-6 ${tb.rows.length <= 12 ? 'break-inside-avoid-page' : ''}`}>
          {tb.title && <h2 className="text-2xl font-extrabold mb-2">{tb.icon ?? '📋'} {tb.title}</h2>}
          <table className={`w-full border-collapse ${wide ? 'text-[13px] leading-snug' : 'text-lg'}`}>
            <thead>
              <tr>{tb.head.map((h, i) => <th key={i} className={`bg-stone-800 text-white ${pad} font-extrabold text-start border border-stone-700`}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {tb.rows.length === 0 && <tr><td colSpan={tb.head.length} className="p-6 text-center text-stone-400 border border-stone-200">—</td></tr>}
              {tb.rows.map((r, ri) => {
                const tone = tb.rowTones?.[ri]
                return (
                  <tr key={ri} className={ri % 2 ? 'bg-stone-100' : 'bg-white'}>
                    {r.map((c, ci) => {
                      const kind = colKind(tb, ci, c)
                      const ct = tb.colTones?.[ci] ?? tone
                      return <td key={ci} className={`${pad} border border-stone-200 whitespace-pre-line ${ci === 0 ? 'font-bold' : ''} ${kind !== 'text' ? 'font-bold whitespace-nowrap' : ''} ${kind === 'money' && ct ? toneText[ct] : ''} ${typeof c === 'number' && c < 0 ? 'text-rose-700' : ''}`}>{fmt(c, kind)}</td>
                    })}
                  </tr>
                )
              })}
            </tbody>
            {tb.foot && (
              <tfoot>
                <tr className="bg-amber-100">
                  {tb.foot.map((c, ci) => <td key={ci} className={`${pad} border-t-4 border-amber-700 border-x border-b border-stone-200 font-extrabold whitespace-nowrap ${wide ? 'text-sm' : 'text-xl'} ${tb.colTones?.[ci] ? toneText[tb.colTones[ci]!] : ''}`}>{c === '' || c == null ? '' : fmt(c, colKind(tb, ci, c))}</td>)}
                </tr>
              </tfoot>
            )}
          </table>
        </section>
        )
      })}
      <footer className="text-center text-stone-400 text-sm mt-8">{doc.org}</footer>
    </div>
  )
}
