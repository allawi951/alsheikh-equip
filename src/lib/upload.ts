import { supabase } from './supabase'

/** Shrinks a photo to max 1600px JPEG so uploads are fast on mobile data. */
async function compress(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) return file
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas')
    c.width = Math.round(bmp.width * scale)
    c.height = Math.round(bmp.height * scale)
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    return await new Promise((res) => c.toBlob((b) => res(b ?? file), 'image/jpeg', 0.75))
  } catch {
    return file
  }
}

export async function uploadInvoice(file: File, userId: string) {
  const blob = await compress(file)
  const ext = blob.type === 'image/jpeg' ? 'jpg' : (file.name.split('.').pop() || 'bin')
  const path = `${userId}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from('invoices').upload(path, blob, { contentType: blob.type || file.type })
  if (error) throw error
  return path
}

export async function openInvoice(path: string) {
  const w = window.open('', '_blank')
  const { data, error } = await supabase.storage.from('invoices').createSignedUrl(path, 300)
  if (error || !data) { w?.close(); alert(error?.message); return }
  if (w) w.location.href = data.signedUrl
  else window.location.href = data.signedUrl
}

/** Short-lived link to view an invoice photo or PDF. */
export async function invoiceUrl(path: string) {
  const { data, error } = await supabase.storage.from('invoices').createSignedUrl(path, 600)
  if (error || !data) throw error ?? new Error('no url')
  return data.signedUrl
}
