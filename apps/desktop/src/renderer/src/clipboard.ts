import { encodeImagePNG } from './image-png'

function execClipboardWrite(text: string, html?: string): boolean {
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  const handleCopy = (event: ClipboardEvent): void => {
    if (!event.clipboardData) return
    event.clipboardData.setData('text/plain', text)
    if (html !== undefined) event.clipboardData.setData('text/html', html)
    event.preventDefault()
  }
  document.addEventListener('copy', handleCopy)
  try {
    return document.execCommand('copy')
  } finally {
    document.removeEventListener('copy', handleCopy)
    textarea.remove()
  }
}

export async function writeClipboardText(text: string, html?: string): Promise<boolean> {
  try {
    await window.rovai.clipboard.write({ text, html: html ?? null })
    return true
  } catch {
    try {
      if (
        html !== undefined
        && typeof ClipboardItem !== 'undefined'
        && typeof navigator.clipboard.write === 'function'
      ) {
        await navigator.clipboard.write([new ClipboardItem({
          'text/plain': new Blob([text], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' })
        })])
        return true
      }
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      try {
        return execClipboardWrite(text, html)
      } catch {
        return false
      }
    }
  }
}

/** Start the write in the user gesture. Observe encoding separately so its error survives a rejected ClipboardItem. */
export async function writeClipboardPNG(render: () => Promise<Blob>): Promise<void> {
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
    throw new Error('image_clipboard_unavailable')
  }
  const png = render()
  const write = async () => navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
  await Promise.all([png, write()])
}

/** Always copy the full decoded image. Only vector diagrams opt into higher raster resolution. */
export async function writeClipboardImage(image: HTMLImageElement, scale: 1 | 2 = 1): Promise<void> {
  if (!image.complete || !image.naturalWidth || !image.naturalHeight) {
    throw new Error('image_unavailable')
  }
  const { naturalWidth: width, naturalHeight: height } = image
  // Do not multiply canvas memory for diagrams already near the reader's limits.
  const ratio = width * height * scale * scale <= 32_000_000 && Math.max(width, height) * scale <= 16_384 ? scale : 1
  await writeClipboardPNG(() => encodeImagePNG(image, width * ratio, height * ratio))
}
