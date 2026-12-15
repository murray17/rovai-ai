import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useUiText } from './interface-language'
import { ImageContextMenu, type ImageAction, type ImageMenuPosition } from './ImageContextMenu'
import { writeClipboardImage } from './clipboard'
import { useImageGestures } from './useImageGestures'

/** Shared image reading controls; file ownership and image URL lifetime stay with the caller. */
export function PreviewImage({ src, alt, info = '', errorHint, initialScale = null, initialScroll, onScale, onError, copyPath, reveal, copyScale }: {
  src: string; alt: string; info?: string; errorHint?: string; initialScale?: number | null
  initialScroll?: { left: number; top: number }
  onScale?(scale: number | null): void
  onError?(): void
  copyScale?: 1 | 2
  copyPath?(): Promise<boolean>
  reveal?: { label: string; run(): Promise<boolean> }
}): React.JSX.Element {
  const t = useUiText()
  const viewport = useRef<HTMLDivElement>(null)
  const pendingScroll = useRef(initialScroll)
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [scale, setScale] = useState<number | null>(initialScale)
  const [failedSource, setFailedSource] = useState<string | null>(null)
  const [menu, setMenu] = useState<ImageMenuPosition | null>(null)
  const [busy, setBusy] = useState<ImageAction | null>(null)
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null)
  const pending = useRef<symbol | null>(null)
  const failed = failedSource === src
  // A file refresh or Mermaid theme change replaces the pixels without remounting the reader.
  useLayoutEffect(() => {
    pending.current = null
    setMenu(null)
    setBusy(null)
    setNotice(null)
  }, [src])
  useEffect(() => {
    if (!notice || notice.error || busy) return
    const timer = window.setTimeout(() => setNotice(null), 1800)
    return () => window.clearTimeout(timer)
  }, [notice, busy])
  const runAction = async (action: ImageAction): Promise<void> => {
    if (pending.current) return
    const request = Symbol()
    pending.current = request
    setBusy(action)
    setNotice(action === 'copy' ? { text: t('正在复制图片…') } : null)
    let result: typeof notice = null
    try {
      if (action === 'copy') {
        const image = viewport.current?.querySelector('img')
        if (!image) throw new Error('image_unavailable')
        await writeClipboardImage(image, copyScale)
        result = { text: t('已复制图片') }
      } else if (action === 'path') {
        if (!await copyPath?.()) throw new Error('copy_failed')
        result = { text: t('已复制完整路径') }
      } else if (action === 'reveal' && !await reveal?.run()) throw new Error('reveal_failed')
    } catch {
      result = { error: true, text: action === 'copy' ? t('未能复制图片，请重试。')
        : action === 'path' ? t('未能复制路径，请重试。') : t('暂时无法显示这个文件的位置') }
    }
    if (pending.current === request) {
      pending.current = null
      setNotice(result)
      setBusy(null)
    }
  }
  useEffect(() => {
    const element = viewport.current
    if (!element) return
    const resize = () => setSize({ width: element.clientWidth, height: element.clientHeight })
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    // Before the decoded image has its scaled size, the browser clamps scroll offsets to zero.
    if (!pendingScroll.current || !dimensions || !size.width || !size.height || !viewport.current) return
    viewport.current.scrollTo(pendingScroll.current)
    pendingScroll.current = undefined
  }, [dimensions, size])
  const fit = dimensions && size.width && size.height
    ? Math.min(1, Math.max(1, size.width - 48) / dimensions.width, Math.max(1, size.height - 48) / dimensions.height) : 1
  const effectiveScale = scale ?? fit
  const changeScale = (next: number | null): number | null => {
    if (next !== null && next < effectiveScale && effectiveScale <= .1) return null
    const value = next === null ? null : Math.min(8, Math.max(.1, next))
    setScale(value)
    onScale?.(value)
    return value
  }
  const gestures = useImageGestures(viewport, effectiveScale, next =>
    changeScale(next !== null && fit < 1 && Math.abs(next - fit) < .00001 ? null : next))
  return <div className="file-preview-image-stage">
    <div ref={viewport} className="file-preview-image-scroll" tabIndex={0} role="region" aria-label={t('图片区域')} data-dialog-autofocus
      {...gestures}
      onContextMenu={event => {
        if (failed || !(event.target instanceof HTMLImageElement)) return
        event.preventDefault()
        event.stopPropagation()
        setMenu({ x: event.clientX, y: event.clientY, origin: event.currentTarget })
      }}
      onKeyDown={event => {
        if (!failed && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
          event.preventDefault()
          event.stopPropagation()
          const rect = event.currentTarget.getBoundingClientRect()
          setMenu({ x: rect.left + 16, y: rect.top + 16, origin: event.currentTarget })
          return
        }
        gestures.onKeyDown(event)
      }}>
      {failed ? <div className="file-preview-error" role="alert"><strong>{t('无法显示图片')}</strong>{errorHint && <span>{errorHint}</span>}</div>
        : <div className="file-preview-image-content"><img src={src} alt={alt} draggable={false}
          style={dimensions ? { width: dimensions.width * effectiveScale, height: dimensions.height * effectiveScale } : undefined}
          onLoad={event => {
            setFailedSource(null)
            setDimensions({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })
          }}
          onError={() => { setDimensions(null); setFailedSource(src); onError?.() }} /></div>}
    </div>
    <ImageContextMenu position={menu} onClose={() => setMenu(null)} displayName={alt} ready={!!dimensions && !failed}
      busy={busy} hideSave hasPath={!!copyPath} revealLabel={reveal?.label} onAction={action => void runAction(action)} />
    {notice && <div className="image-lightbox-feedback file-preview-image-feedback" data-file-find-exclude
      role={notice.error ? 'alert' : 'status'}>{notice.text}</div>}
    <div className="file-preview-image-toolbar" data-file-find-exclude>
      <div className="file-preview-image-info" aria-live="polite">
        {dimensions ? `${dimensions.width} × ${dimensions.height}` : ''}{info ? ` · ${info}` : ''}
        {dimensions ? ` · ${Math.round(effectiveScale * 100)}%` : ''}
      </div>
      <div className="file-preview-image-controls" role="group" aria-label={t('图片缩放')}>
        <button type="button" aria-label={t('缩小')} disabled={failed || effectiveScale <= .1} onClick={() => changeScale(effectiveScale * .8)}>−</button>
        <button type="button" aria-pressed={scale === null} onClick={() => changeScale(null)}>{t('适应')}</button>
        <button type="button" aria-pressed={scale === 1} onClick={() => changeScale(1)}>100%</button>
        <button type="button" aria-label={t('放大')} disabled={failed || effectiveScale >= 8} onClick={() => changeScale(effectiveScale * 1.25)}>＋</button>
      </div>
    </div>
  </div>
}
