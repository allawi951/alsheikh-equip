import { useEffect, useState } from 'react'
import { useI18n } from '../lib/i18n'
import { buildDailyReport } from '../lib/dailyReport'
import { ymd } from '../lib/format'
import { waLink } from '../lib/whatsapp'
import { Button, Input, Loading, Sheet, toast } from './ui'

/** Today's entries as a short WhatsApp text: copy it or open WhatsApp with it. */
export function DailyReportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n()
  const [day, setDay] = useState(ymd())
  const [text, setText] = useState<string | null>(null)

  useEffect(() => { if (open) setDay(ymd()) }, [open])
  useEffect(() => {
    if (!open) return
    let live = true
    setText(null)
    buildDailyReport(new Date(day + 'T00:00:00')).then((x) => live && setText(x)).catch((e) => { toast(String(e), true); live && setText('') })
    return () => { live = false }
  }, [open, day])

  async function copy() {
    if (!text) return
    try { await navigator.clipboard.writeText(text); toast(t('copied')) }
    catch {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select()
      try { document.execCommand('copy'); toast(t('copied')) } catch { toast(t('copyFailed'), true) } finally { ta.remove() }
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={`📤 ${t('dailyReport')}`}>
      <div className="flex items-center gap-2 mb-3">
        <Input type="date" value={day} max={ymd()} onChange={(e) => e.target.value && setDay(e.target.value)} className="flex-1" />
        {day !== ymd() && <button onClick={() => setDay(ymd())} className="rounded-xl border-2 px-3 py-2 font-bold">{t('today')}</button>}
      </div>
      {text === null ? <Loading /> : (
        <>
          <div className="rounded-2xl bg-[#e7ffdb] border border-green-200 p-3 mb-3 whitespace-pre-wrap text-[15px] leading-relaxed">{text}</div>
          <div className="grid grid-cols-2 gap-2">
            <Button big variant="light" onClick={copy}>📋 {t('copy')}</Button>
            <a href={waLink('', text)} target="_blank" rel="noreferrer"
              className="flex items-center justify-center gap-2 rounded-2xl bg-green-600 text-white font-extrabold text-lg">💬 {t('whatsapp')}</a>
          </div>
        </>
      )}
    </Sheet>
  )
}
