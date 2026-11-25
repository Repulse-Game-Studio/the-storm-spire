// Texture tinting for the DOM HUD: the client multiplies a texture by its tint colour, CSS can't, so each
// (image, colour) pair is drawn once into a canvas and cached as a data URL. Colours are rounded to 1/128 so the
// pulsing tints don't fill the cache.
type Color = { r: number; g: number; b: number; a: number }

const images = new Map<string, HTMLImageElement>()
const cache = new Map<string, string>()

/** Load every texture before the first frame (tinting needs the pixels). */
export async function preload(srcs: string[]) {
  await Promise.all(
    srcs.map(
      (src) =>
        new Promise<void>((done) => {
          const img = new Image()
          img.onload = () => {
            images.set(src, img)
            done()
          }
          img.onerror = () => done()
          img.src = src
        })
    )
  )
}

export function texSize(src: string): [number, number] {
  const img = images.get(src)
  return img ? [img.naturalWidth, img.naturalHeight] : [64, 64]
}

const q = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 128) / 128

export function tinted(src: string, c: Color): string {
  const r = q(c.r)
  const g = q(c.g)
  const b = q(c.b)
  if (r === 1 && g === 1 && b === 1) return src
  const key = `${src}|${r},${g},${b}`
  const hit = cache.get(key)
  if (hit) return hit
  const img = images.get(src)
  if (!img) return src
  const cv = document.createElement('canvas')
  cv.width = img.naturalWidth
  cv.height = img.naturalHeight
  const x = cv.getContext('2d')!
  x.drawImage(img, 0, 0)
  const d = x.getImageData(0, 0, cv.width, cv.height)
  const px = d.data
  for (let i = 0; i < px.length; i += 4) {
    px[i] *= r
    px[i + 1] *= g
    px[i + 2] *= b
  }
  x.putImageData(d, 0, 0)
  const url = cv.toDataURL()
  cache.set(key, url)
  return url
}
