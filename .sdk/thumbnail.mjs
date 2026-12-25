// Only accept the SDK's 96 × 96 RGBA PNG format. Never accept a URL or SVG.
// The fixed prefix covers the PNG signature, entire IHDR and its CRC.
export function validThumbnail(value) {
  if (typeof value !== 'string' || value.length > 56 * 1024 ||
      !value.startsWith('iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4') ||
      value.length % 4 || !/^[a-zA-Z0-9+/]+={0,2}$/.test(value)) return false
  const png = atob(value)
  const view = new DataView(Uint8Array.from(png, c => c.charCodeAt(0)).buffer)
  let data = false
  for (let i = 33; i + 12 <= png.length;) {
    const size = view.getUint32(i)
    const type = png.slice(i + 4, i + 8)
    if (type === 'IEND') return data && i + 12 === png.length && size === 0
    if (type === 'IDAT') data = true
    else if (type !== 'pHYs' || size !== 9) return false
    i += size + 12
  }
  return false
}
