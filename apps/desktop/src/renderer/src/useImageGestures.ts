import { useEffectEvent, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'

type Anchor = { x: number; y: number; fx: number; fy: number; time: number; scale: number }
type Pan = { id: number; x: number; y: number; left: number; top: number }

/** The owner applies its fit/minimum and returns the actual scale, or null at fit. */
export function useImageGestures(
  viewport: RefObject<HTMLDivElement | null>,
  scale: number | null,
  onZoom: (next: number | null, image: HTMLImageElement) => number | null
) {
  const anchor = useRef<Anchor | null>(null)
  const pan = useRef<Pan | null>(null)
  const [pannable, setPannable] = useState(false)

  const handleWheel = useEffectEvent((event: WheelEvent) => {
    const element = viewport.current
    const image = event.target
    if (!element || !(image instanceof HTMLImageElement) || !image.naturalWidth || !event.deltaY) return
    event.preventDefault()
    event.stopPropagation()
    if (pan.current) return
    const rect = image.getBoundingClientRect()
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? element.clientHeight : 1
    const { clientX: x, clientY: y, timeStamp: time } = event
    const last = anchor.current
    // Keep the original pixel across a wheel burst, even while one axis is still centered.
    const same = last && time - last.time < 300 && last.x === x && last.y === y
    const current = same ? last.scale : scale ?? rect.width / image.naturalWidth
    const next = Math.min(8, current * Math.exp(-event.deltaY * unit * .002))
    if (next === current) return
    const fx = same ? last.fx : (x - rect.left) / rect.width
    const fy = same ? last.fy : (y - rect.top) / rect.height
    const applied = onZoom(next, image)
    anchor.current = applied === null ? null : { x, y, fx, fy, time, scale: applied }
  })

  useLayoutEffect(() => {
    const element = viewport.current
    if (!element) return
    const wheel = (event: WheelEvent) => handleWheel(event)
    const observer = new ResizeObserver(() => {
      setPannable(element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight)
    })
    const observeImage = () => {
      observer.disconnect()
      observer.observe(element)
      const image = element.querySelector('img')
      if (image) observer.observe(image)
    }
    observeImage()
    // A failed decode may replace the img node on the next refresh.
    element.addEventListener('load', observeImage, true)
    element.addEventListener('wheel', wheel, { passive: false })
    return () => {
      observer.disconnect()
      element.removeEventListener('load', observeImage, true)
      element.removeEventListener('wheel', wheel)
    }
  }, [viewport])

  useLayoutEffect(() => {
    const element = viewport.current, point = anchor.current
    const image = element?.querySelector('img')
    if (!element || !image || !point || point.scale !== scale) { anchor.current = null; return }
    // Let the native scroll range clamp the anchor at an edge.
    const rect = image.getBoundingClientRect()
    element.scrollLeft += rect.left + point.fx * rect.width - point.x
    element.scrollTop += rect.top + point.fy * rect.height - point.y
  }, [viewport, scale])

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const image = event.currentTarget.querySelector('img')
    if (!image?.naturalWidth) return
    const current = scale ?? image.clientWidth / image.naturalWidth
    let next: number | null
    if (event.key === '+' || event.key === '=') next = Math.min(8, current * 1.25)
    else if (event.key === '-') next = current / 1.25
    else if (event.key === '0') next = null
    else if (event.key === '1') next = 1
    else return
    event.preventDefault()
    anchor.current = null
    onZoom(next, image)
  }
  const move = (event: PointerEvent<HTMLDivElement>): void => {
    const drag = pan.current
    if (!drag || drag.id !== event.pointerId) return
    event.currentTarget.scrollLeft = drag.left + drag.x - event.clientX
    event.currentTarget.scrollTop = drag.top + drag.y - event.clientY
  }
  const end = (event: PointerEvent<HTMLDivElement>): void => {
    if (pan.current?.id === event.pointerId) pan.current = null
  }
  return {
    onKeyDown,
    'data-pannable': pannable || undefined,
    onPointerDown(event: PointerEvent<HTMLDivElement>) {
      const element = event.currentTarget
      // Leave native scrollbar and touch scrolling alone.
      if (event.target === element || event.pointerType === 'touch' || event.button !== 0 || !event.isPrimary) return
      anchor.current = null
      element.focus({ preventScroll: true })
      if (!pannable) return
      event.preventDefault()
      element.setPointerCapture(event.pointerId)
      pan.current = { id: event.pointerId, x: event.clientX, y: event.clientY, left: element.scrollLeft, top: element.scrollTop }
    },
    onPointerMove: move,
    onPointerUp(event: PointerEvent<HTMLDivElement>) { move(event); end(event) },
    onPointerCancel: end,
    onLostPointerCapture: end
  }
}
