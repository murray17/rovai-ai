/** Rasterize the whole decoded image, independent of its visible crop or CSS size. */
export async function encodeImagePNG(image: HTMLImageElement, width: number, height: number): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  try {
    const context = canvas.getContext('2d')
    if (!context) throw new Error('canvas_unavailable')
    context.drawImage(image, 0, 0, width, height)
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('image_encoding_failed')
    return blob
  } finally {
    canvas.width = canvas.height = 0
  }
}
